import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { and, asc, count, desc, eq, inArray, notInArray } from 'drizzle-orm';
import type { Database } from '../db/db.js';
import { challengeMembers, challenges, photos, profiles } from '../db/schema.js';
import { localDate, summarize } from './challenge.js';

const TITLE_MAX = 60;
const DESCRIPTION_MAX = 500;
/** Ana ekranda önerilen, katılınmamış challenge sayısı */
const DISCOVER = 20;

type Member = typeof challengeMembers.$inferSelect;

/** Geçersiz saat dilimi 400 olsun; hata yalnızca burada yakalanır. */
function today(timezone: string) {
  try {
    return localDate(new Date(), timezone);
  } catch {
    throw new BadRequestException('Invalid timezone');
  }
}

@Injectable()
export class ChallengeService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly disk: StorageDisk,
  ) {}

  /** Challenge'ın bilgileri, kuranın kullanıcı adı ve üye sayısıyla. */
  private cards() {
    return this.db
      .select({
        id: challenges.id,
        title: challenges.title,
        description: challenges.description,
        ownerId: challenges.ownerId,
        ownerName: profiles.username,
        memberCount: count(challengeMembers.userId),
      })
      .from(challenges)
      .leftJoin(profiles, eq(profiles.userId, challenges.ownerId))
      .leftJoin(challengeMembers, eq(challengeMembers.challengeId, challenges.id))
      .groupBy(challenges.id, profiles.username)
      .$dynamic();
  }

  /** Üyenin 100 günü: gün, seri ve fotoğraflar. Gün, üyenin katıldığı saat dilimine göre sayılır: saat dilimi değiştirerek gün atlanamaz. */
  private progress(member: Member, days: { day: string; key: string }[]) {
    const now = localDate(new Date(), member.timezone);
    return {
      startDate: member.startDate,
      today: now,
      ...summarize(
        member.startDate,
        now,
        days.map((row) => row.day),
      ),
      photos: days.map((row) => ({ day: row.day, url: this.disk.url(row.key) })),
    };
  }

  private async member(challengeId: string, userId: string) {
    const [member] = await this.db
      .select()
      .from(challengeMembers)
      .where(and(eq(challengeMembers.challengeId, challengeId), eq(challengeMembers.userId, userId)));
    return member;
  }

  private memberPhotos(challengeId: string, userId: string) {
    return this.db
      .select({ day: photos.day, key: photos.key })
      .from(photos)
      .where(and(eq(photos.challengeId, challengeId), eq(photos.userId, userId)))
      .orderBy(asc(photos.day));
  }

  /** Kişinin katıldığı challenge'lar (ilerlemesiyle) ve katılabileceği yeni challenge'lar. */
  async list(userId: string) {
    const memberships = await this.db.select().from(challengeMembers).where(eq(challengeMembers.userId, userId)).orderBy(desc(challengeMembers.joinedAt));
    const joined = this.db.select({ id: challengeMembers.challengeId }).from(challengeMembers).where(eq(challengeMembers.userId, userId));
    const [cards, discover, days] = await Promise.all([
      memberships.length ? this.cards().where(inArray(challenges.id, joined)) : [],
      this.cards().where(notInArray(challenges.id, joined)).orderBy(desc(challenges.createdAt)).limit(DISCOVER),
      this.db.select({ challengeId: photos.challengeId, day: photos.day, key: photos.key }).from(photos).where(eq(photos.userId, userId)).orderBy(asc(photos.day)),
    ]);
    const cardById = new Map(cards.map((card) => [card.id, card]));
    return {
      mine: memberships.map((member) => ({
        ...cardById.get(member.challengeId)!,
        progress: this.progress(
          member,
          days.filter((row) => row.challengeId === member.challengeId),
        ),
      })),
      discover,
    };
  }

  /** Challenge ve isteyen kişi üyeyse onun ilerlemesi. */
  async get(challengeId: string, userId: string) {
    const [card] = await this.cards().where(eq(challenges.id, challengeId));
    if (!card) throw new NotFoundException();
    const member = await this.member(challengeId, userId);
    return { ...card, progress: member ? this.progress(member, await this.memberPhotos(challengeId, userId)) : null };
  }

  /** Challenge'ı kurar; kuran kişi bugünden başlayarak ilk üyesi olur. */
  async create(userId: string, input: { title?: unknown; description?: unknown; timezone?: unknown }) {
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const description = typeof input.description === 'string' ? input.description.trim() : '';
    if (!title || title.length > TITLE_MAX) throw new BadRequestException(`title must be 1-${TITLE_MAX} characters`);
    if (description.length > DESCRIPTION_MAX) throw new BadRequestException(`description must be at most ${DESCRIPTION_MAX} characters`);
    if (typeof input.timezone !== 'string') throw new BadRequestException('timezone is required');
    const startDate = today(input.timezone);
    const id = await this.db.transaction(async (tx) => {
      const [challenge] = await tx.insert(challenges).values({ ownerId: userId, title, description }).returning({ id: challenges.id });
      await tx.insert(challengeMembers).values({ challengeId: challenge.id, userId, startDate, timezone: input.timezone as string });
      return challenge.id;
    });
    return this.get(id, userId);
  }

  /** Katılan kişinin 1. günü katıldığı gündür. Zaten üyeyse bir şey değişmez. */
  async join(challengeId: string, userId: string, timezone: unknown) {
    if (typeof timezone !== 'string') throw new BadRequestException('timezone is required');
    const startDate = today(timezone);
    const [exists] = await this.db.select({ id: challenges.id }).from(challenges).where(eq(challenges.id, challengeId));
    if (!exists) throw new NotFoundException();
    await this.db.insert(challengeMembers).values({ challengeId, userId, startDate, timezone }).onConflictDoNothing();
    return this.get(challengeId, userId);
  }

  /** Yüklenen dosyayı üyenin bugünkü fotoğrafı yapar; aynı gün ikinci yükleme öncekinin yerine geçer. */
  async addPhoto(challengeId: string, userId: string, key: string) {
    const member = await this.member(challengeId, userId);
    if (!member) throw new NotFoundException();
    const day = localDate(new Date(), member.timezone);
    if (summarize(member.startDate, day, []).finished) throw new BadRequestException('This challenge is finished');
    const [previous] = await this.db
      .select({ key: photos.key })
      .from(photos)
      .where(and(eq(photos.challengeId, challengeId), eq(photos.userId, userId), eq(photos.day, day)));
    await this.db
      .insert(photos)
      .values({ challengeId, userId, day, key })
      .onConflictDoUpdate({ target: [photos.challengeId, photos.userId, photos.day], set: { key, createdAt: new Date() } });
    if (previous && previous.key !== key) await this.disk.delete(previous.key).catch(() => {});
    return this.get(challengeId, userId);
  }
}
