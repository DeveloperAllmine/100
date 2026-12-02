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

  const as = (user: string) => ({
    get: (path: string) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${user}`),
    put: (path: string) => request(app.getHttpServer()).put(path).set('Authorization', `Bearer ${user}`),
    delete: (path: string) => request(app.getHttpServer()).delete(path).set('Authorization', `Bearer ${user}`),
  });

  describe('profile', () => {
    it('needs a token', async () => {
      await request(app.getHttpServer()).get('/me').expect(401);
      await request(app.getHttpServer()).put('/me/profile').send({ username: 'ada' }).expect(401);
    });

    it('has no profile until a username is chosen', async () => {
      await as('ada').get('/me').expect(200, { profile: null });
    });

    it('sets the username in lowercase and lets it change', async () => {
      await as('ada').put('/me/profile').send({ username: ' Ada_L ' }).expect(200, { profile: { userId: 'ada', username: 'ada_l' } });
      await as('ada').put('/me/profile').send({ username: 'ada' }).expect(200);
      await as('ada').get('/me').expect(200, { profile: { userId: 'ada', username: 'ada' } });
    });

    it('refuses invalid usernames', async () => {
      for (const username of ['ab', 'a'.repeat(21), 'ada lovelace', 'ada!', 42, undefined]) {
        await as('grace').put('/me/profile').send({ username }).expect(400);
      }
    });

    it('refuses a username someone else has, whatever its case', async () => {
      await as('grace').put('/me/profile').send({ username: 'ADA' }).expect(409);
      await as('grace').put('/me/profile').send({ username: 'grace' }).expect(200);
      await as('linus').put('/me/profile').send({ username: 'linus' }).expect(200);
    });
  });

  describe('follows and feed', () => {

    it('needs a token', async () => {
      await request(app.getHttpServer()).get('/feed').expect(401);
      await request(app.getHttpServer()).get('/users/suggested').expect(401);
      await request(app.getHttpServer()).put('/follows/ada').expect(401);
    });

    it('suggests people who are not followed and shows their photos in the feed', async () => {
      await upload('grace').expect(201);
      const { body: suggested } = await as('linus').get('/users/suggested').expect(200);
      expect(suggested.users.map((user: { userId: string }) => user.userId).sort()).toEqual(['ada', 'grace']);
      expect(suggested.users.find((user: { userId: string }) => user.userId === 'ada').name).toBe('ada');

      const { body } = await as('linus').get('/feed').expect(200);
      // Yeni olan önce: grace, ada'dan sonra yükledi.
      expect(body.posts.map((post: { userId: string }) => post.userId)).toEqual(['grace', 'ada']);
      expect(body.posts[0]).toMatchObject({ dayNumber: 1, following: false, name: 'grace' });
      expect(body.next).toBeNull();
      await request(app.getHttpServer()).get(new URL(body.posts[0].url).pathname).expect(200);
    });

    it('leaves your own photos out of your feed', async () => {
      const { body } = await as('ada').get('/feed').expect(200);
      expect(body.posts.map((post: { userId: string }) => post.userId)).toEqual(['grace']);
    });

    it('follows and unfollows', async () => {
      await as('linus').put('/follows/ada').expect(200, { following: true });
      await as('linus').put('/follows/ada').expect(200, { following: true });
      const { body: suggested } = await as('linus').get('/users/suggested').expect(200);
      expect(suggested.users.map((user: { userId: string }) => user.userId)).toEqual(['grace']);
      const { body } = await as('linus').get('/feed').expect(200);
      expect(body.posts.map((post: { userId: string; following: boolean }) => [post.userId, post.following])).toEqual([
        ['grace', false],
        ['ada', true],
      ]);

      await as('linus').delete('/follows/ada').expect(200, { following: false });
      const after = await as('linus').get('/feed').expect(200);
      expect(after.body.posts.every((post: { following: boolean }) => !post.following)).toBe(true);
    });

    it('refuses to follow yourself or someone who does not exist', async () => {
      await as('ada').put('/follows/ada').expect(400);
      await as('ada').put('/follows/nobody').expect(404);
      // Challenge'ı olsa da kullanıcı adı seçmemiş kişi takip edilemez ve akışta görünmez.
      await upload('hopper').expect(201);
      await as('ada').put('/follows/hopper').expect(404);
      const { body } = await as('ada').get('/feed').expect(200);
      expect(body.posts.map((post: { userId: string }) => post.userId)).not.toContain('hopper');
    });

    it('pages with before', async () => {
      const { body } = await as('linus').get('/feed').expect(200);
      const older = await as('linus').get('/feed').query({ before: body.posts[0].createdAt }).expect(200);
      expect(older.body.posts.map((post: { userId: string }) => post.userId)).toEqual(['ada']);
      await as('linus').get('/feed').query({ before: 'yesterday-ish' }).expect(400);
    });
  });
});
