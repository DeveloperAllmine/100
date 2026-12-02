import { date, pgTable, primaryKey, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

export const challenges = pgTable(
  'challenges',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Multi Auth kullanıcı kimliği */
    userId: text().notNull(),
    /** Kullanıcının saat dilimine göre 1. gün (YYYY-MM-DD) */
    startDate: date().notNull(),
    /** IANA saat dilimi; "bugün" challenge boyunca buna göre hesaplanır */
    timezone: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.userId, t.startDate)],
);

export const photos = pgTable(
  'photos',
  {
    id: uuid().primaryKey().defaultRandom(),
    challengeId: uuid()
      .notNull()
      .references(() => challenges.id, { onDelete: 'cascade' }),
    day: date().notNull(),
    /** Depolama diskindeki anahtar */
    key: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.challengeId, t.day)],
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
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
