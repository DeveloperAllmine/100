import { date, foreignKey, index, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

/** Birinin kurduğu challenge; başkaları katılır. Her üye kendi 1. gününden başlar. */
export const challenges = pgTable('challenges', {
  id: uuid().primaryKey().defaultRandom(),
  /** Kuran kişinin Multi Auth kimliği */
  ownerId: text().notNull(),
  title: text().notNull(),
  description: text().notNull().default(''),
  /** private: katılmak için kuranın onayı gerekir; fotoğrafları yalnızca üyeler görür. */
  visibility: text({ enum: ['public', 'private'] }).notNull().default('public'),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Challenge'a katılan kişi ve onun 100 günü. */
export const challengeMembers = pgTable(
  'challenge_members',
  {
    challengeId: uuid()
      .notNull()
      .references(() => challenges.id, { onDelete: 'cascade' }),
    /** Multi Auth kullanıcı kimliği */
    userId: text().notNull(),
    /** Üyenin saat dilimine göre 1. günü (YYYY-MM-DD) */
    startDate: date().notNull(),
    /** IANA saat dilimi; "bugün" challenge boyunca buna göre hesaplanır */
    timezone: text().notNull(),
    /** pending: private challenge'a katılma isteği, kuranın onayını bekliyor. 1. gün onaylandığı gündür. */
    status: text({ enum: ['active', 'pending'] }).notNull().default('active'),
    joinedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.challengeId, t.userId] })],
);

export const photos = pgTable(
  'photos',
  {
    id: uuid().primaryKey().defaultRandom(),
    challengeId: uuid().notNull(),
    userId: text().notNull(),
    day: date().notNull(),
    /** Depolama diskindeki anahtar */
    key: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique().on(t.challengeId, t.userId, t.day),
    foreignKey({ name: 'photos_member_fkey', columns: [t.challengeId, t.userId], foreignColumns: [challengeMembers.challengeId, challengeMembers.userId] }).onDelete('cascade'),
  ],
);

/** Kim kimi takip ediyor; kullanıcılar Multi Auth kimlikleriyle anılır (ayrı kullanıcı tablosu yok). */
export const follows = pgTable(
  'follows',
  {
    followerId: text().notNull(),
    followeeId: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.followerId, t.followeeId] })],
);

/** Kullanıcının herkese görünen adı. Kayıt Multi Auth kimliğine bağlı; kullanıcı adı küçük harfle saklanır. */
export const profiles = pgTable('profiles', {
  userId: text().primaryKey(),
  username: text().notNull().unique(),
  /** Profil fotoğrafının depolama anahtarı; yoksa null */
  avatarKey: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Bir fotoğrafa atılan alev (beğeni); kişi başına bir tane. */
export const fires = pgTable(
  'fires',
  {
    photoId: uuid()
      .notNull()
      .references(() => photos.id, { onDelete: 'cascade' }),
    /** Alevi atan kişinin Multi Auth kimliği */
    userId: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.photoId, t.userId] })],
);

/** Bir fotoğrafa yazılan yorum. */
export const comments = pgTable(
  'comments',
  {
    id: uuid().primaryKey().defaultRandom(),
    photoId: uuid()
      .notNull()
      .references(() => photos.id, { onDelete: 'cascade' }),
    /** Yorumu yazan kişinin Multi Auth kimliği */
    userId: text().notNull(),
    body: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.photoId), index().on(t.userId)],
);
