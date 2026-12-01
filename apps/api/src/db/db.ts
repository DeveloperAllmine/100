import path from 'node:path';
import type { DrizzleModuleOptions } from '@nestjs/drizzle';
import { drizzle as pg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import { drizzle as pglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';

export type Database = NodePgDatabase;

/**
 * DATABASE_URL postgres adresiyse ona, değilse gömülü PGlite'a bağlanır (geliştirme: Docker gerekmez)
 * ve bekleyen migration'ları uygular.
 * shortcut: migration açılışta çalışıyor; birden çok instance aynı anda açılacaksa ayrı release adımına taşı.
 */
export async function createDb(): Promise<DrizzleModuleOptions> {
  const url = process.env.DATABASE_URL?.trim();
  const migrationsFolder = process.env.MIGRATIONS_DIR ?? path.resolve('drizzle');
  if (url?.startsWith('postgres')) {
    const db = pg(url);
    await migratePg(db, { migrationsFolder });
    return { db };
  }
  if (process.env.NODE_ENV === 'production') throw new Error('DATABASE_URL is not set');
  const db = pglite(url || '.data/pg');
  await migratePglite(db, { migrationsFolder });
  return { db: db as unknown as Database };
}
