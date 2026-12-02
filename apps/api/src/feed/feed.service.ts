import { createHash } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { and, desc, eq, inArray, isNotNull, lt, ne, notInArray, or, sql } from 'drizzle-orm';
import { daysBetween } from '../challenge/challenge.js';
import type { Database } from '../db/db.js';
import { challenges, follows, photos } from '../db/schema.js';

const PAGE_SIZE = 20;
/** Akışa ve öneri listesine katılan, takip edilmeyen kişi sayısı */
const SUGGESTED = 20;

/**
 * Başkalarına gösterilen ad.
 * shortcut: ad kimlikten türetiliyor, kullanıcı seçemiyor; profil düzenleme gelince `profiles` tablosuna taşı.
 */
const displayName = (userId: string) => `user_${createHash('sha256').update(userId).digest('hex').slice(0, 8)}`;

@Injectable()
export class FeedService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly disk: StorageDisk,
  ) {}

  async follow(userId: string, followeeId: string) {
    if (followeeId === userId) throw new BadRequestException('You cannot follow yourself');
    // Ayrı kullanıcı tablosu yok: "kullanıcı" = challenge başlatmış kişi.
    const [exists] = await this.db.select({ id: challenges.id }).from(challenges).where(eq(challenges.userId, followeeId)).limit(1);
    if (!exists) throw new NotFoundException();
    await this.db.insert(follows).values({ followerId: userId, followeeId }).onConflictDoNothing();
  }

  async unfollow(userId: string, followeeId: string) {
    await this.db.delete(follows).where(and(eq(follows.followerId, userId), eq(follows.followeeId, followeeId)));
  }

  /** Takip edilmeyen rastgele kişiler. Sıra kişiye ve güne göre sabit: sayfalar arasında akış değişmesin. */
  private async suggestedIds(userId: string) {
    const followees = this.db.select({ id: follows.followeeId }).from(follows).where(eq(follows.followerId, userId));
    const rows = await this.db
      .select({ userId: challenges.userId })
      .from(challenges)
      .where(and(ne(challenges.userId, userId), notInArray(challenges.userId, followees)))
      .groupBy(challenges.userId)
      .orderBy(sql`md5(${challenges.userId} || ${userId}::text || current_date::text)`)
      .limit(SUGGESTED);
    return rows.map((row) => row.userId);
  }

  async suggested(userId: string) {
    return (await this.suggestedIds(userId)).map((id) => ({ userId: id, name: displayName(id) }));
  }

  /**
   * Takip edilenlerin ve önerilen kişilerin fotoğrafları, yeni olan önce.
   * shortcut: imleç milisaniye hassasiyetinde; sayfa sınırında aynı milisaniyeye düşen fotoğraf atlanabilir, sorun olursa (createdAt, id) imlecine geç.
   */
  async feed(userId: string, before?: Date) {
    const suggested = await this.suggestedIds(userId);
    const rows = await this.db
      .select({
        id: photos.id,
        userId: challenges.userId,
        startDate: challenges.startDate,
        day: photos.day,
        key: photos.key,
        createdAt: photos.createdAt,
        followerId: follows.followerId,
      })
      .from(photos)
      .innerJoin(challenges, eq(photos.challengeId, challenges.id))
      .leftJoin(follows, and(eq(follows.followerId, userId), eq(follows.followeeId, challenges.userId)))
      .where(and(or(isNotNull(follows.followerId), inArray(challenges.userId, suggested)), before ? lt(photos.createdAt, before) : undefined))
      .orderBy(desc(photos.createdAt))
      .limit(PAGE_SIZE);
    return {
      posts: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        name: displayName(row.userId),
        url: this.disk.url(row.key),
        dayNumber: daysBetween(row.startDate, row.day) + 1,
        createdAt: row.createdAt.toISOString(),
        following: row.followerId !== null,
      })),
      /** Sonraki sayfa için `before`; null = son sayfa */
      next: rows.length === PAGE_SIZE ? rows[rows.length - 1].createdAt.toISOString() : null,
    };
  }
}
