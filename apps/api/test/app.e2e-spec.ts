import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { AuthService } from '../src/auth/auth.service.js';

// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

describe('100 API (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    process.env.DATABASE_URL = 'memory://';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AuthService)
      // Belirteç = kullanıcı kimliği; gerçek doğrulama Multi Auth SDK'sının işi.
      .useValue({ api: { verifyAccessToken: async (token?: string) => (token ? { id: token } : null) } })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(() => app.close());

  const upload = (user: string, file = PNG, name = 'a.png') =>
    request(app.getHttpServer()).post('/photos').set('Authorization', `Bearer ${user}`).field('timezone', 'Europe/Istanbul').attach('photo', file, name);

  it('rejects requests without a token', async () => {
    await request(app.getHttpServer()).get('/challenge').expect(401);
    await request(app.getHttpServer()).post('/photos').attach('photo', PNG, 'a.png').expect(401);
  });

  it('has no challenge before the first photo', async () => {
    await request(app.getHttpServer()).get('/challenge').set('Authorization', 'Bearer ada').expect(200, { challenge: null });
  });

  it('starts the challenge with the first photo and serves it', async () => {
    const { body } = await upload('ada').expect(201);
    expect(body.challenge).toMatchObject({ dayNumber: 1, totalDays: 100, completed: 1, streak: 1, uploadedToday: true, finished: false });
    expect(body.challenge.startDate).toBe(body.challenge.today);
    const photo = await request(app.getHttpServer()).get(new URL(body.challenge.photos[0].url).pathname).expect(200);
    expect(photo.headers['content-type']).toBe('image/png');
  });

  it('replaces the photo of the same day and keeps users apart', async () => {
    const { body } = await upload('ada').expect(201);
    expect(body.challenge.photos).toHaveLength(1);
    await request(app.getHttpServer()).get('/challenge').set('Authorization', 'Bearer grace').expect(200, { challenge: null });
  });

  it('refuses files that are not images, whatever they are called', async () => {
    await upload('ada', Buffer.from('<script>alert(1)</script>'), 'a.png').expect(415);
  });

  it('refuses an invalid time zone', async () => {
    await request(app.getHttpServer()).post('/photos').set('Authorization', 'Bearer linus').field('timezone', 'Not/AZone').attach('photo', PNG, 'a.png').expect(400);
  });
});
