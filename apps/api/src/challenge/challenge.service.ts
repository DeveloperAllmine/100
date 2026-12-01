import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { asc, desc, eq } from 'drizzle-orm';
import type { Database } from '../db/db.js';
import { challenges, photos } from '../db/schema.js';
import { CHALLENGE_DAYS, addDays, localDate, summarize } from './challenge.js';

@Injectable()
export class ChallengeService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly disk: StorageDisk,
  ) {}

  private async latest(userId: string) {
    const [challenge] = await this.db.select().from(challenges).where(eq(challenges.userId, userId)).orderBy(desc(challenges.startDate)).limit(1);
    return challenge;
  }

  /** Kullanıcının son challenge'ı, günleri ve serisiyle; hiç başlamadıysa null. */
  async current(userId: string) {
    const challenge = await this.latest(userId);
    if (!challenge) return null;
    const rows = await this.db.select().from(photos).where(eq(photos.challengeId, challenge.id)).orderBy(asc(photos.day));
    const today = localDate(new Date(), challenge.timezone);
    return {
      startDate: challenge.startDate,
      today,
      ...summarize(challenge.startDate, today, rows.map((row) => row.day)),
      photos: rows.map((row) => ({ day: row.day, url: this.disk.url(row.key) })),
    };
  }

  /**
   * Yüklenen dosyayı bugünün fotoğrafı yapar. İlk fotoğraf challenge'ı başlatır; 100 gün dolduysa yenisini.
   * Aynı gün ikinci yükleme öncekinin yerine geçer.
   */
  async addPhoto(userId: string, key: string, timezone: string) {
    let challenge = await this.latest(userId);
    let today: string;
    try {
      // Gün, challenge'ın başladığı saat dilimine göre sayılır: saat dilimi değiştirerek gün atlanamaz/geri alınamaz.
      today = localDate(new Date(), challenge?.timezone ?? timezone);
    } catch {
      throw new BadRequestException('Invalid timezone');
    }
    if (!challenge || today > addDays(challenge.startDate, CHALLENGE_DAYS - 1)) {
      today = localDate(new Date(), timezone);
      // Aynı anda gelen iki ilk yükleme tek challenge'da buluşsun.
      await this.db.insert(challenges).values({ userId, startDate: today, timezone }).onConflictDoNothing();
      challenge = (await this.latest(userId))!;
    }
    const [previous] = await this.db.select().from(photos).where(eq(photos.challengeId, challenge.id)).orderBy(desc(photos.day)).limit(1);
    await this.db
      .insert(photos)
      .values({ challengeId: challenge.id, day: today, key })
      .onConflictDoUpdate({ target: [photos.challengeId, photos.day], set: { key, createdAt: new Date() } });
    if (previous?.day === today && previous.key !== key) await this.disk.delete(previous.key).catch(() => {});
    return (await this.current(userId))!;
  }
}
