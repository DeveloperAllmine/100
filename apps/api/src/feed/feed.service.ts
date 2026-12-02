import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, lt, ne, notInArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { daysBetween, likePattern } from '../challenge/challenge.js';
import type { Database } from '../db/db.js';
import { challengeMembers, challenges, follows, photos, profiles } from '../db/schema.js';

/** Akışı isteyen kişinin üyeliği */
const viewer = alias(challengeMembers, 'viewer');

const PAGE_SIZE = 20;
/** Akışa ve öneri listesine katılan, takip edilmeyen kişi sayısı */
const SUGGESTED = 20;

@Injectable()
export class FeedService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly disk: StorageDisk,
  ) {}

  async follow(userId: string, followeeId: string) {
    if (followeeId === userId) throw new BadRequestException('You cannot follow yourself');
    const [exists] = await this.db.select({ id: profiles.userId }).from(profiles).where(eq(profiles.userId, followeeId));
    if (!exists) throw new NotFoundException();
    await this.db.insert(follows).values({ followerId: userId, followeeId }).onConflictDoNothing();
  }

  async unfollow(userId: string, followeeId: string) {
    await this.db.delete(follows).where(and(eq(follows.followerId, userId), eq(follows.followeeId, followeeId)));
  }

  /** Kişinin profili: takipçi ve takip ettiği sayısı, onu takip edip etmediğin ve seni takip edip etmediği. */
  async profile(viewerId: string, userId: string) {
    const [user] = await this.db.select({ userId: profiles.userId, name: profiles.username }).from(profiles).where(eq(profiles.userId, userId));
    if (!user) throw new NotFoundException();
    const [[followers], [followees], edges] = await Promise.all([
      this.db.select({ count: count() }).from(follows).where(eq(follows.followeeId, userId)),
      this.db.select({ count: count() }).from(follows).where(eq(follows.followerId, userId)),
      this.db
        .select({ followerId: follows.followerId })
        .from(follows)
        .where(
          or(and(eq(follows.followerId, viewerId), eq(follows.followeeId, userId)), and(eq(follows.followerId, userId), eq(follows.followeeId, viewerId))),
        ),
    ]);
    return {
      ...user,
      followerCount: followers.count,
      followingCount: followees.count,
      following: edges.some((edge) => edge.followerId === viewerId && viewerId !== userId),
      followsYou: edges.some((edge) => edge.followerId === userId && viewerId !== userId),
    };
  }

  /** Kullanıcı adında `query` geçen kişiler; adı `query` ile başlayanlar önce. */
  async search(userId: string, query: string) {
    const rows = await this.db
      .select({ userId: profiles.userId, name: profiles.username, followerId: follows.followerId })
      .from(profiles)
      .leftJoin(follows, and(eq(follows.followerId, userId), eq(follows.followeeId, profiles.userId)))
      .where(and(ne(profiles.userId, userId), ilike(profiles.username, likePattern(query))))
      .orderBy(sql`${profiles.username} not ilike ${likePattern(query, 'prefix')}`, asc(profiles.username))
      .limit(SUGGESTED);
    return rows.map(({ followerId, ...user }) => ({ ...user, following: followerId !== null }));
  }

  /**
   * Takip edilmeyen, challenge'ı olan rastgele kişiler. Sıra kişiye ve güne göre sabit: sayfalar arasında akış değişmesin.
   * Kullanıcı adı seçmemiş kişiler gösterilmez.
   */
  async suggested(userId: string) {
    const followees = this.db.select({ id: follows.followeeId }).from(follows).where(eq(follows.followerId, userId));
    const rows = await this.db
      .select({ userId: challengeMembers.userId, name: profiles.username })
      .from(challengeMembers)
      .innerJoin(profiles, eq(profiles.userId, challengeMembers.userId))
      .where(and(ne(challengeMembers.userId, userId), eq(challengeMembers.status, 'active'), notInArray(challengeMembers.userId, followees)))
      .groupBy(challengeMembers.userId, profiles.username)
      .orderBy(sql`md5(${challengeMembers.userId} || ${userId}::text || current_date::text)`)
      .limit(SUGGESTED);
    return rows;
  }

  /**
   * Takip edilenlerin ve önerilen kişilerin fotoğrafları, yeni olan önce.
   * shortcut: imleç milisaniye hassasiyetinde; sayfa sınırında aynı milisaniyeye düşen fotoğraf atlanabilir, sorun olursa (createdAt, id) imlecine geç.
   */
  async feed(userId: string, before?: Date) {
    const suggested = (await this.suggested(userId)).map((user) => user.userId);
    const rows = await this.db
      .select({
        id: photos.id,
        userId: photos.userId,
        name: profiles.username,
        challengeId: photos.challengeId,
        challengeTitle: challenges.title,
        startDate: challengeMembers.startDate,
        day: photos.day,
        key: photos.key,
        createdAt: photos.createdAt,
        followerId: follows.followerId,
      })
      .from(photos)
      .innerJoin(challengeMembers, and(eq(challengeMembers.challengeId, photos.challengeId), eq(challengeMembers.userId, photos.userId)))
      .innerJoin(challenges, eq(challenges.id, photos.challengeId))
      .innerJoin(profiles, eq(profiles.userId, photos.userId))
      .leftJoin(follows, and(eq(follows.followerId, userId), eq(follows.followeeId, photos.userId)))
      .leftJoin(viewer, and(eq(viewer.challengeId, photos.challengeId), eq(viewer.userId, userId), eq(viewer.status, 'active')))
      .where(
        and(
          or(isNotNull(follows.followerId), inArray(photos.userId, suggested)),
          // Private challenge'ların fotoğraflarını yalnızca üyeleri görür.
          or(eq(challenges.visibility, 'public'), isNotNull(viewer.userId)),
          before ? lt(photos.createdAt, before) : undefined,
        ),
      )
      .orderBy(desc(photos.createdAt))
      .limit(PAGE_SIZE);
    return {
      posts: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        name: row.name,
        challengeId: row.challengeId,
        challengeTitle: row.challengeTitle,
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
