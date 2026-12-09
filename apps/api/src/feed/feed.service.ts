import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { StorageDisk } from '@nestjs/storage';
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, lt, ne, notInArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { daysBetween, likePattern } from '../challenge/challenge.js';
import type { Database } from '../db/db.js';
import { challengeMembers, challenges, comments, fires, follows, photos, profiles } from '../db/schema.js';

/** Akışı isteyen kişinin üyeliği */
const viewer = alias(challengeMembers, 'viewer');

const PAGE_SIZE = 20;
/** Akışa ve öneri listesine katılan, takip edilmeyen kişi sayısı */
const SUGGESTED = 20;
const COMMENT_MAX = 500;

@Injectable()
export class FeedService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly disk: StorageDisk,
  ) {}

  private avatar(key: string | null) {
    return key ? this.disk.url(key) : null;
  }

  async follow(userId: string, followeeId: string) {
    if (followeeId === userId) throw new BadRequestException('You cannot follow yourself');
    const [exists] = await this.db.select({ id: profiles.userId }).from(profiles).where(eq(profiles.userId, followeeId));
    if (!exists) throw new NotFoundException();
    await this.db.insert(follows).values({ followerId: userId, followeeId }).onConflictDoNothing();
  }

  async unfollow(userId: string, followeeId: string) {
    await this.db.delete(follows).where(and(eq(follows.followerId, userId), eq(follows.followeeId, followeeId)));
  }

  /** Bakan kişinin görebildiği fotoğraf değilse 404; private challenge'ın fotoğrafını yalnızca üyeler görür. */
  private async assertVisible(userId: string, photoId: string) {
    const [photo] = await this.db
      .select({ id: photos.id })
      .from(photos)
      .innerJoin(challenges, eq(challenges.id, photos.challengeId))
      .leftJoin(viewer, and(eq(viewer.challengeId, photos.challengeId), eq(viewer.userId, userId), eq(viewer.status, 'active')))
      .where(and(eq(photos.id, photoId), or(eq(challenges.visibility, 'public'), isNotNull(viewer.userId))));
    if (!photo) throw new NotFoundException();
  }

  /** Fotoğrafa yorum yazar. Kullanıcı adı seçmemiş kişi yazamaz: yorumlar adla gösterilir. */
  async comment(userId: string, photoId: string, input: unknown) {
    const body = typeof input === 'string' ? input.trim() : '';
    if (!body || body.length > COMMENT_MAX) throw new BadRequestException('Invalid comment');
    await this.assertVisible(userId, photoId);
    const [author] = await this.db.select({ name: profiles.username, avatarKey: profiles.avatarKey }).from(profiles).where(eq(profiles.userId, userId));
    if (!author) throw new NotFoundException();
    const [row] = await this.db.insert(comments).values({ photoId, userId, body }).returning({ id: comments.id, createdAt: comments.createdAt });
    return { ...row, userId, name: author.name, avatarUrl: this.avatar(author.avatarKey), body };
  }

  /**
   * Fotoğrafın yorumları, eski olan önce.
   * shortcut: ilk 200 yorum, sayfalama yok; bir fotoğraf bunu aşarsa feed'deki gibi imleç ekle.
   */
  async comments(userId: string, photoId: string) {
    await this.assertVisible(userId, photoId);
    const rows = await this.db
      .select({ id: comments.id, userId: comments.userId, name: profiles.username, avatarKey: profiles.avatarKey, body: comments.body, createdAt: comments.createdAt })
      .from(comments)
      .innerJoin(profiles, eq(profiles.userId, comments.userId))
      .where(eq(comments.photoId, photoId))
      .orderBy(asc(comments.createdAt))
      .limit(200);
    return rows.map(({ avatarKey, ...row }) => ({ ...row, avatarUrl: this.avatar(avatarKey) }));
  }

  /**
   * Kişinin başkalarının fotoğraflarına yazdığı yorumlar, yeni olan önce; artık göremediği fotoğraflarınkiler çıkmaz.
   * shortcut: son 50 yorum, sayfalama yok.
   */
  async myComments(userId: string) {
    const rows = await this.db
      .select({
        id: comments.id,
        photoId: comments.photoId,
        body: comments.body,
        createdAt: comments.createdAt,
        key: photos.key,
        ownerName: profiles.username,
        challengeTitle: challenges.title,
      })
      .from(comments)
      .innerJoin(photos, eq(photos.id, comments.photoId))
      .innerJoin(challenges, eq(challenges.id, photos.challengeId))
      .innerJoin(profiles, eq(profiles.userId, photos.userId))
      .leftJoin(viewer, and(eq(viewer.challengeId, photos.challengeId), eq(viewer.userId, userId), eq(viewer.status, 'active')))
      .where(and(eq(comments.userId, userId), ne(photos.userId, userId), or(eq(challenges.visibility, 'public'), isNotNull(viewer.userId))))
      .orderBy(desc(comments.createdAt))
      .limit(50);
    return rows.map(({ key, ...row }) => ({ ...row, photoUrl: this.disk.url(key) }));
  }

  /** Fotoğrafa alev atar ya da geri alır; private challenge'ın fotoğrafına yalnızca üyeler atabilir. Fotoğrafın güncel alev sayısını döner. */
  async fire(userId: string, photoId: string, on: boolean) {
    await this.assertVisible(userId, photoId);
    if (on) await this.db.insert(fires).values({ photoId, userId }).onConflictDoNothing();
    else await this.db.delete(fires).where(and(eq(fires.photoId, photoId), eq(fires.userId, userId)));
    const [{ fireCount }] = await this.db.select({ fireCount: count() }).from(fires).where(eq(fires.photoId, photoId));
    return { fired: on, fireCount };
  }

  /** Fotoğrafların alev sayısı ve bakan kişinin alev atıp atmadığı. */
  private async fireCounts(userId: string, photoIds: string[]) {
    if (!photoIds.length) return new Map<string, { fireCount: number; fired: boolean }>();
    const rows = await this.db
      .select({ photoId: fires.photoId, fireCount: count(), fired: sql<boolean>`bool_or(${fires.userId} = ${userId})` })
      .from(fires)
      .where(inArray(fires.photoId, photoIds))
      .groupBy(fires.photoId);
    return new Map(rows.map(({ photoId, ...rest }) => [photoId, rest]));
  }

  /** Kişinin profili: takipçi ve takip ettiği sayısı, onu takip edip etmediğin ve seni takip edip etmediği. */
  async profile(viewerId: string, userId: string) {
    const [row] = await this.db
      .select({ userId: profiles.userId, name: profiles.username, avatarKey: profiles.avatarKey })
      .from(profiles)
      .where(eq(profiles.userId, userId));
    if (!row) throw new NotFoundException();
    const { avatarKey, ...user } = row;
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
      avatarUrl: this.avatar(avatarKey),
      followerCount: followers.count,
      followingCount: followees.count,
      following: edges.some((edge) => edge.followerId === viewerId && viewerId !== userId),
      followsYou: edges.some((edge) => edge.followerId === userId && viewerId !== userId),
    };
  }

  /**
   * Kişinin takipçileri ya da takip ettikleri, yeni olan önce. Hesaplar herkese açık: listeyi herkes görür.
   * Kullanıcı adı seçmemiş kişiler gösterilmez.
   * shortcut: ilk 200 kişi, sayfalama yok; biri bunu aşarsa feed'deki gibi imleç ekle.
   */
  async followList(userId: string, kind: 'followers' | 'following') {
    const [other, self] = kind === 'followers' ? [follows.followerId, follows.followeeId] : [follows.followeeId, follows.followerId];
    const rows = await this.db
      .select({ userId: profiles.userId, name: profiles.username, avatarKey: profiles.avatarKey })
      .from(follows)
      .innerJoin(profiles, eq(profiles.userId, other))
      .where(eq(self, userId))
      .orderBy(desc(follows.createdAt))
      .limit(200);
    return rows.map(({ avatarKey, ...user }) => ({ ...user, avatarUrl: this.avatar(avatarKey) }));
  }

  /** Kullanıcı adında `query` geçen kişiler; adı `query` ile başlayanlar önce. */
  async search(userId: string, query: string) {
    const rows = await this.db
      .select({ userId: profiles.userId, name: profiles.username, avatarKey: profiles.avatarKey, followerId: follows.followerId })
      .from(profiles)
      .leftJoin(follows, and(eq(follows.followerId, userId), eq(follows.followeeId, profiles.userId)))
      .where(and(ne(profiles.userId, userId), ilike(profiles.username, likePattern(query))))
      .orderBy(sql`${profiles.username} not ilike ${likePattern(query, 'prefix')}`, asc(profiles.username))
      .limit(SUGGESTED);
    return rows.map(({ followerId, avatarKey, ...user }) => ({ ...user, avatarUrl: this.avatar(avatarKey), following: followerId !== null }));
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
   * `tab`: following = yalnız takip edilenler, foryou = yalnız önerilenler; verilmezse ikisi birlikte.
   * shortcut: imleç milisaniye hassasiyetinde; sayfa sınırında aynı milisaniyeye düşen fotoğraf atlanabilir, sorun olursa (createdAt, id) imlecine geç.
   */
  async feed(userId: string, before?: Date, tab?: 'following' | 'foryou') {
    const suggested = tab === 'following' ? [] : (await this.suggested(userId)).map((user) => user.userId);
    const rows = await this.db
      .select({
        id: photos.id,
        userId: photos.userId,
        name: profiles.username,
        avatarKey: profiles.avatarKey,
        challengeId: photos.challengeId,
        challengeTitle: challenges.title,
        startDate: challengeMembers.startDate,
        day: photos.day,
        key: photos.key,
        createdAt: photos.createdAt,
        commentCount: this.db.$count(comments, eq(comments.photoId, photos.id)),
        followerId: follows.followerId,
        viewerId: viewer.userId,
      })
      .from(photos)
      .innerJoin(challengeMembers, and(eq(challengeMembers.challengeId, photos.challengeId), eq(challengeMembers.userId, photos.userId)))
      .innerJoin(challenges, eq(challenges.id, photos.challengeId))
      .innerJoin(profiles, eq(profiles.userId, photos.userId))
      .leftJoin(follows, and(eq(follows.followerId, userId), eq(follows.followeeId, photos.userId)))
      .leftJoin(viewer, and(eq(viewer.challengeId, photos.challengeId), eq(viewer.userId, userId), eq(viewer.status, 'active')))
      .where(
        and(
          tab === 'foryou'
            ? inArray(photos.userId, suggested)
            : tab === 'following'
              ? isNotNull(follows.followerId)
              : or(isNotNull(follows.followerId), inArray(photos.userId, suggested)),
          // Private challenge'ların fotoğraflarını yalnızca üyeleri görür.
          or(eq(challenges.visibility, 'public'), isNotNull(viewer.userId)),
          before ? lt(photos.createdAt, before) : undefined,
        ),
      )
      .orderBy(desc(photos.createdAt))
      .limit(PAGE_SIZE);
    const fireCounts = await this.fireCounts(
      userId,
      rows.map((row) => row.id),
    );
    return {
      posts: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        name: row.name,
        avatarUrl: this.avatar(row.avatarKey),
        challengeId: row.challengeId,
        challengeTitle: row.challengeTitle,
        url: this.disk.url(row.key),
        dayNumber: daysBetween(row.startDate, row.day) + 1,
        createdAt: row.createdAt.toISOString(),
        following: row.followerId !== null,
        /** Akışı isteyen kişi bu challenge'ın üyesi */
        joined: row.viewerId !== null,
        fireCount: fireCounts.get(row.id)?.fireCount ?? 0,
        commentCount: row.commentCount,
        /** Akışı isteyen kişi bu fotoğrafa alev atmış */
        fired: fireCounts.get(row.id)?.fired ?? false,
      })),
      /** Sonraki sayfa için `before`; null = son sayfa */
      next: rows.length === PAGE_SIZE ? rows[rows.length - 1].createdAt.toISOString() : null,
    };
  }
}
