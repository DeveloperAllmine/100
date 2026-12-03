import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { alias, type SelectedFields } from 'drizzle-orm/pg-core';
import { and, asc, count, desc, eq, exists, ilike, inArray, notInArray, or } from 'drizzle-orm';
import type { Database } from '../db/db.js';
import { challengeMembers, challenges, photos, profiles } from '../db/schema.js';
import { CHALLENGE_DAYS, daysBetween, likePattern, localDate, summarize } from './challenge.js';

const TITLE_MAX = 60;
const DESCRIPTION_MAX = 500;
/** Ana ekranda önerilen, katılınmamış challenge sayısı */
const DISCOVER = 20;

type Member = typeof challengeMembers.$inferSelect;

/** Profili açılan kişinin üyeliği; üye sayısını tutan challengeMembers'tan ayrı */
const member = alias(challengeMembers, 'member');
/** Profile bakan kişinin üyeliği */
const viewerMember = alias(challengeMembers, 'viewer_member');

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
  private cards<E extends SelectedFields>(extra = {} as E) {
    return this.db
      .select({
        ...extra,
        id: challenges.id,
        title: challenges.title,
        description: challenges.description,
        ownerId: challenges.ownerId,
        ownerName: profiles.username,
        visibility: challenges.visibility,
        memberCount: count(challengeMembers.userId),
      })
      .from(challenges)
      .leftJoin(profiles, eq(profiles.userId, challenges.ownerId))
      .leftJoin(challengeMembers, and(eq(challengeMembers.challengeId, challenges.id), eq(challengeMembers.status, 'active')))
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

  /** Kişinin katıldığı challenge'lar (ilerlemesiyle) ve katılabileceği yeni challenge'lar; private olanların yalnızca bilgileri görünür. */
  async list(userId: string) {
    const all = await this.db.select().from(challengeMembers).where(eq(challengeMembers.userId, userId)).orderBy(desc(challengeMembers.joinedAt));
    const memberships = all.filter((member) => member.status === 'active');
    const requested = new Set(all.filter((member) => member.status === 'pending').map((member) => member.challengeId));
    const joined = this.db
      .select({ id: challengeMembers.challengeId })
      .from(challengeMembers)
      .where(and(eq(challengeMembers.userId, userId), eq(challengeMembers.status, 'active')));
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
      discover: discover.map((card) => ({ ...card, requested: requested.has(card.id) })),
    };
  }

  /**
   * Kişinin üyesi olduğu challenge'lar, yeni katıldığı önce; private olanların yalnızca bilgileri görünür.
   * `dayNumber`: kişinin o challenge'daki günü; `joined`: bakan kişi de üye.
   */
  async ofUser(userId: string, viewerId: string) {
    const rows = await this.cards({ startDate: member.startDate, timezone: member.timezone, viewerId: viewerMember.userId })
      .innerJoin(
        member,
        and(
          eq(member.challengeId, challenges.id),
          eq(member.userId, userId),
          eq(member.status, 'active'),
          // Profilde sadece başlanmış challenge'lar: en az bir fotoğraf
          exists(this.db.select().from(photos).where(and(eq(photos.challengeId, challenges.id), eq(photos.userId, userId)))),
        ),
      )
      .leftJoin(
        viewerMember,
        and(eq(viewerMember.challengeId, challenges.id), eq(viewerMember.userId, viewerId), eq(viewerMember.status, 'active')),
      )
      .groupBy(challenges.id, profiles.username, member.joinedAt, member.startDate, member.timezone, viewerMember.userId)
      .orderBy(desc(member.joinedAt));
    return rows.map(({ startDate, timezone, viewerId: viewer, ...card }) => ({
      ...card,
      dayNumber: Math.min(daysBetween(startDate, localDate(new Date(), timezone)) + 1, CHALLENGE_DAYS),
      joined: viewer !== null,
    }));
  }

  /** Başlığında ya da açıklamasında `query` geçen public challenge'lar, yeni olan önce. */
  search(query: string) {
    const pattern = likePattern(query);
    return this.cards()
      .where(and(eq(challenges.visibility, 'public'), or(ilike(challenges.title, pattern), ilike(challenges.description, pattern))))
      .orderBy(desc(challenges.createdAt))
      .limit(DISCOVER);
  }

  private async card(challengeId: string) {
    const [card] = await this.cards().where(eq(challenges.id, challengeId));
    if (!card) throw new NotFoundException();
    return card;
  }

  /** Challenge; isteyen kişi üyeyse onun ilerlemesi, katılma isteği bekliyorsa `requested`. */
  async get(challengeId: string, userId: string) {
    const card = await this.card(challengeId);
    const member = await this.member(challengeId, userId);
    const active = member?.status === 'active';
    return {
      ...card,
      requested: member?.status === 'pending',
      progress: active ? this.progress(member, await this.memberPhotos(challengeId, userId)) : null,
    };
  }

  /** Challenge'ı kurar; kuran kişi bugünden başlayarak ilk üyesi olur. */
  async create(userId: string, input: { title?: unknown; description?: unknown; visibility?: unknown; timezone?: unknown }) {
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const description = typeof input.description === 'string' ? input.description.trim() : '';
    if (!title || title.length > TITLE_MAX) throw new BadRequestException(`title must be 1-${TITLE_MAX} characters`);
    if (description.length > DESCRIPTION_MAX) throw new BadRequestException(`description must be at most ${DESCRIPTION_MAX} characters`);
    const visibility = input.visibility ?? 'public';
    if (visibility !== 'public' && visibility !== 'private') throw new BadRequestException('visibility must be public or private');
    if (typeof input.timezone !== 'string') throw new BadRequestException('timezone is required');
    const startDate = today(input.timezone);
    const id = await this.db.transaction(async (tx) => {
      const [challenge] = await tx.insert(challenges).values({ ownerId: userId, title, description, visibility }).returning({ id: challenges.id });
      await tx.insert(challengeMembers).values({ challengeId: challenge.id, userId, startDate, timezone: input.timezone as string });
      return challenge.id;
    });
    return this.get(id, userId);
  }

  /**
   * Katılan kişinin 1. günü katıldığı gündür. Private challenge'da istek olarak kaydedilir; 1. gün onaylandığı gündür.
   * Zaten üyeyse ya da istek bekliyorsa bir şey değişmez.
   */
  async join(challengeId: string, userId: string, timezone: unknown) {
    if (typeof timezone !== 'string') throw new BadRequestException('timezone is required');
    const startDate = today(timezone);
    const card = await this.card(challengeId);
    const status = card.visibility === 'private' && card.ownerId !== userId ? 'pending' : 'active';
    await this.db.insert(challengeMembers).values({ challengeId, userId, startDate, timezone, status }).onConflictDoNothing();
    return this.get(challengeId, userId);
  }

  private async owned(challengeId: string, userId: string) {
    const card = await this.card(challengeId);
    if (card.ownerId !== userId) throw new ForbiddenException();
  }

  /** Bekleyen katılma istekleri; yalnızca kuran kişi görür. */
  async requests(challengeId: string, userId: string) {
    await this.owned(challengeId, userId);
    return this.db
      .select({ userId: challengeMembers.userId, name: profiles.username, requestedAt: challengeMembers.joinedAt })
      .from(challengeMembers)
      .leftJoin(profiles, eq(profiles.userId, challengeMembers.userId))
      .where(and(eq(challengeMembers.challengeId, challengeId), eq(challengeMembers.status, 'pending')))
      .orderBy(asc(challengeMembers.joinedAt));
  }

  /** İsteği onaylar; kişinin 1. günü, kendi saat diliminde onaylandığı gündür. */
  async approve(challengeId: string, userId: string, memberId: string) {
    await this.owned(challengeId, userId);
    const member = await this.member(challengeId, memberId);
    if (member?.status !== 'pending') throw new NotFoundException();
    await this.db
      .update(challengeMembers)
      .set({ status: 'active', startDate: localDate(new Date(), member.timezone) })
      .where(and(eq(challengeMembers.challengeId, challengeId), eq(challengeMembers.userId, memberId), eq(challengeMembers.status, 'pending')));
  }

  async decline(challengeId: string, userId: string, memberId: string) {
    await this.owned(challengeId, userId);
    const deleted = await this.db
      .delete(challengeMembers)
      .where(and(eq(challengeMembers.challengeId, challengeId), eq(challengeMembers.userId, memberId), eq(challengeMembers.status, 'pending')))
      .returning({ userId: challengeMembers.userId });
    if (!deleted.length) throw new NotFoundException();
  }

  /** Yüklenen dosyayı üyenin bugünkü fotoğrafı yapar; aynı gün ikinci yükleme öncekinin yerine geçer. */
  async addPhoto(challengeId: string, userId: string, key: string) {
    const member = await this.member(challengeId, userId);
    if (member?.status !== 'active') throw new NotFoundException();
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
