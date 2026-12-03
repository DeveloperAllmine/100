/**
 * Geliştirme verisi: başka kullanıcıların kurduğu, katılınabilir public challenge'lar; profil fotoğrafları
 * ve başladıkları günden bugüne her günün fotoğrafı (üretilmiş gradyan görseller).
 * Gömülü PGlite'a (.data/pg) ve yerel diske (.data/photos) yazar; API kapalıyken çalıştır: `pnpm db:seed`.
 * Tekrar çalıştırmak bir şey eklemez.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';

import { challengeMembers, challenges, photos, profiles } from '../src/db/schema.ts';

if (process.env.DATABASE_URL?.trim()) throw new Error('Seed is only for the embedded dev database; unset DATABASE_URL');

const TIMEZONE = 'Europe/Istanbul';
const PHOTO_DIR = '.data/photos';
const DAY_MS = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toLocaleDateString('en-CA', { timeZone: TIMEZONE });

/** Kullanıcı adı ve profil rengi (hue) */
const users: [string, number][] = [
  ['patates', 30],
  ['kosucu_ayse', 340],
  ['kitap_kurdu', 200],
  ['erkenci_mert', 45],
  ['su_icen_zeynep', 185],
];
// Sabit id'ler: ikinci çalıştırmada çakışır ve atlanır.
const seeded = [
  { id: '5eed0000-0000-4000-8000-000000000001', owner: 'patates', title: '100 gün diyet', description: 'Şekersiz, hamursuz 100 gün. Her gün tabağının fotoğrafı.', startedDaysAgo: 11, hue: 110, members: ['kosucu_ayse'] },
  { id: '5eed0000-0000-4000-8000-000000000002', owner: 'kosucu_ayse', title: 'Her gün 5 km koşu', description: 'Yağmur, kar fark etmez. Koşu sonrası fotoğraf.', startedDaysAgo: 23, hue: 15, members: ['erkenci_mert', 'patates'] },
  { id: '5eed0000-0000-4000-8000-000000000003', owner: 'kitap_kurdu', title: 'Günde 20 sayfa', description: 'Okuduğun sayfanın fotoğrafını at.', startedDaysAgo: 5, hue: 265, members: [] },
  { id: '5eed0000-0000-4000-8000-000000000004', owner: 'erkenci_mert', title: "Her sabah 6'da kalk", description: 'Saatin ve gün doğumunun fotoğrafı.', startedDaysAgo: 40, hue: 35, members: ['su_icen_zeynep'] },
  { id: '5eed0000-0000-4000-8000-000000000005', owner: 'su_icen_zeynep', title: 'Günde 2 litre su', description: 'Boş şişelerinin fotoğrafı.', startedDaysAgo: 2, hue: 195, members: [] },
];

/** hsl → rgb, 0-255 */
function rgb(hue: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return [f(0), f(8), f(4)];
}

/** Çapraz gradyan ve yumuşak bir ışık lekesi: iki renk tonu arasında, 600x600 PNG. */
function png(hue: number, seed: number, size = 600): Buffer {
  const from = rgb(hue, 0.75, 0.35);
  const to = rgb((hue + 50) % 360, 0.85, 0.6);
  const cx = size * (0.25 + ((seed * 37) % 50) / 100);
  const cy = size * (0.25 + ((seed * 61) % 50) / 100);
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1);
    for (let x = 0; x < size; x++) {
      const t = (x + y) / (2 * size);
      const glow = Math.max(0, 1 - Math.hypot(x - cx, y - cy) / (size * 0.45)) * 0.35;
      for (let c = 0; c < 3; c++) raw[row + 1 + x * 3 + c] = Math.min(255, from[c] + (to[c] - from[c]) * t + 255 * glow);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bit, RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function crc32(data: Buffer) {
  let crc = ~0;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

/** Yoksa yazar, anahtarı döner. */
function photo(key: string, hue: number, seed: number) {
  const file = `${PHOTO_DIR}/${key}`;
  if (!existsSync(file)) writeFileSync(file, png(hue, seed));
  return key;
}

mkdirSync(PHOTO_DIR, { recursive: true });
const client = new PGlite('.data/pg');
const db = drizzle({ client });

for (const [name, hue] of users) {
  const avatarKey = photo(`seed-avatar-${name}.png`, hue, name.length);
  await db.insert(profiles).values({ userId: `seed_${name}`, username: name, avatarKey }).onConflictDoUpdate({ target: profiles.userId, set: { avatarKey } });
}
await db
  .insert(challenges)
  .values(seeded.map(({ id, owner, title, description }) => ({ id, ownerId: `seed_${owner}`, title, description, visibility: 'public' as const })))
  .onConflictDoNothing();

let photoCount = 0;
for (const [index, { id, owner, startedDaysAgo, hue, members }] of seeded.entries()) {
  for (const [order, name] of [owner, ...members].entries()) {
    const started = startedDaysAgo - order;
    const userId = `seed_${name}`;
    await db.insert(challengeMembers).values({ challengeId: id, userId, startDate: daysAgo(started), timezone: TIMEZONE }).onConflictDoNothing();
    // Başladığı günden bugüne her gün bir fotoğraf; sabah saatleri kişiden kişiye kayar.
    const rows = Array.from({ length: started + 1 }, (_, back) => {
      const day = daysAgo(back);
      return {
        challengeId: id,
        userId,
        day,
        key: photo(`seed-${index + 1}-${name}-${day}.png`, hue + order * 25, back + order * 7),
        createdAt: new Date(Date.now() - back * DAY_MS - (index * 3 + order + 1) * 3_600_000),
      };
    });
    await db.insert(photos).values(rows).onConflictDoNothing();
    photoCount += rows.length;
  }
}
await client.close();
console.log(`Seeded ${seeded.length} public challenges, ${users.length} users and ${photoCount} daily photos`);
