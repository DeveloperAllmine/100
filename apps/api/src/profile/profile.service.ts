import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import type { Database } from '../db/db.js';
import { profiles } from '../db/schema.js';

/** Instagram'daki gibi: küçük harf, rakam, alt çizgi ve nokta; 3-20 karakter. */
export const USERNAME = /^[a-z0-9_.]{3,20}$/;

@Injectable()
export class ProfileService {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  async get(userId: string) {
    const [profile] = await this.db.select({ userId: profiles.userId, username: profiles.username }).from(profiles).where(eq(profiles.userId, userId));
    return profile ?? null;
  }

  /** Kullanıcı adını koyar ya da değiştirir. Büyük harfle yazılsa da küçük harfle saklanır: "Ada" ile "ada" aynı ad. */
  async setUsername(userId: string, input: unknown) {
    const username = typeof input === 'string' ? input.trim().toLowerCase() : '';
    if (!USERNAME.test(username)) throw new BadRequestException('Invalid username');
    try {
      await this.db.insert(profiles).values({ userId, username }).onConflictDoUpdate({ target: profiles.userId, set: { username } });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Username is taken');
      throw error;
    }
    return { userId, username };
  }
}

const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && ((error as { code?: string }).code === '23505' || isUniqueViolation((error as { cause?: unknown }).cause));
