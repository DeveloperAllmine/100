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

  const as = (user: string) => ({
    get: (path: string) => request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${user}`),
    post: (path: string) => request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${user}`),
    put: (path: string) => request(app.getHttpServer()).put(path).set('Authorization', `Bearer ${user}`),
    delete: (path: string) => request(app.getHttpServer()).delete(path).set('Authorization', `Bearer ${user}`),
  });

  /** Kişinin kendi kurduğu challenge; ilk istekte kurulur. */
  const own = new Map<string, string>();
  const ownChallenge = async (user: string) => {
    if (!own.has(user)) {
      const { body } = await as(user).post('/challenges').send({ title: `${user}'s 100`, timezone: 'Europe/Istanbul' }).expect(201);
      own.set(user, body.challenge.id);
    }
    return own.get(user)!;
  };
  const uploadTo = (user: string, id: string, file = PNG, name = 'a.png') => as(user).post(`/challenges/${id}/photos`).attach('photo', file, name);
  /** Kişinin kendi challenge'ına yükler; `.expect(status)` supertest'teki gibi. */
  const upload = (user: string, file = PNG, name = 'a.png') => ({
    expect: (status: number) => ownChallenge(user).then((id) => uploadTo(user, id, file, name).expect(status)),
  });

  it('rejects requests without a token', async () => {
    await request(app.getHttpServer()).get('/challenges').expect(401);
    await request(app.getHttpServer()).post('/challenges').send({ title: 'x', timezone: 'UTC' }).expect(401);
    await request(app.getHttpServer()).post('/challenges/00000000-0000-0000-0000-000000000000/photos').attach('photo', PNG, 'a.png').expect(401);
  });

  it('has no challenges before one is created', async () => {
    await as('ada').get('/challenges').expect(200, { mine: [], discover: [] });
  });

  it('refuses a challenge without a title, with a long one or with a bad time zone', async () => {
    await as('ada').post('/challenges').send({ title: '  ', timezone: 'UTC' }).expect(400);
    await as('ada').post('/challenges').send({ title: 'a'.repeat(61), timezone: 'UTC' }).expect(400);
    await as('ada').post('/challenges').send({ title: 'ok', description: 'a'.repeat(501), timezone: 'UTC' }).expect(400);
    await as('ada').post('/challenges').send({ title: 'ok' }).expect(400);
    await as('ada').post('/challenges').send({ title: 'ok', timezone: 'Not/AZone' }).expect(400);
    await as('ada').get('/challenges').expect(200, { mine: [], discover: [] });
  });

  it('creates a challenge and makes its owner the first member, on day 1', async () => {
    const { body } = await as('ada').post('/challenges').send({ title: ' Morning walks ', description: 'A photo on every walk', timezone: 'Europe/Istanbul' }).expect(201);
    own.set('ada', body.challenge.id);
    expect(body.challenge).toMatchObject({ title: 'Morning walks', description: 'A photo on every walk', ownerId: 'ada', memberCount: 1 });
    expect(body.challenge.progress).toMatchObject({ dayNumber: 1, totalDays: 100, completed: 0, streak: 0, uploadedToday: false, photos: [] });
    expect(body.challenge.progress.startDate).toBe(body.challenge.progress.today);
  });

  it("takes today's photo and serves it", async () => {
    const { body } = await upload('ada').expect(201);
    expect(body.challenge.progress).toMatchObject({ dayNumber: 1, completed: 1, streak: 1, uploadedToday: true, finished: false });
    const photo = await request(app.getHttpServer()).get(new URL(body.challenge.progress.photos[0].url).pathname).expect(200);
    expect(photo.headers['content-type']).toBe('image/png');
  });

  it('replaces the photo of the same day', async () => {
    const { body } = await upload('ada').expect(201);
    expect(body.challenge.progress.photos).toHaveLength(1);
  });

  it('refuses files that are not images, whatever they are called', async () => {
    await upload('ada', Buffer.from('<script>alert(1)</script>'), 'a.png').expect(415);
  });

  it('lets others find, join and post to a challenge, each from their own day 1', async () => {
    const id = await ownChallenge('ada');
    const { body: list } = await as('turing').get('/challenges').expect(200);
    expect(list.mine).toEqual([]);
    expect(list.discover).toEqual([expect.objectContaining({ id, title: 'Morning walks', memberCount: 1 })]);
    const { body: before } = await as('turing').get(`/challenges/${id}`).expect(200);
    expect(before.challenge.progress).toBeNull();
    await uploadTo('turing', id).expect(404);

    await as('turing').post(`/challenges/${id}/join`).send({ timezone: 'Not/AZone' }).expect(400);
    const { body: joined } = await as('turing').post(`/challenges/${id}/join`).send({ timezone: 'America/New_York' }).expect(200);
    expect(joined.challenge).toMatchObject({ memberCount: 2, progress: { dayNumber: 1, completed: 0 } });
    await as('turing').post(`/challenges/${id}/join`).send({ timezone: 'UTC' }).expect(200);

    const { body: posted } = await uploadTo('turing', id).expect(201);
    expect(posted.challenge.progress.completed).toBe(1);
    const { body: ada } = await as('ada').get(`/challenges/${id}`).expect(200);
    expect(ada.challenge).toMatchObject({ memberCount: 2, progress: { completed: 1 } });
    expect(ada.challenge.progress.photos[0].url).not.toBe(posted.challenge.progress.photos[0].url);

    const { body: after } = await as('turing').get('/challenges').expect(200);
    expect(after.mine).toEqual([expect.objectContaining({ id, progress: expect.objectContaining({ completed: 1 }) })]);
    expect(after.discover).toEqual([]);
  });

  it('answers unknown and malformed challenge ids', async () => {
    await as('ada').get('/challenges/00000000-0000-0000-0000-000000000000').expect(404);
    await as('ada').post('/challenges/00000000-0000-0000-0000-000000000000/join').send({ timezone: 'UTC' }).expect(404);
    await as('ada').get('/challenges/nope').expect(400);
    await uploadTo('ada', 'nope').expect(400);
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
      await as('ada').put('/me/profile').send({ username: ' Ada_L ' }).expect(200, { profile: { userId: 'ada', username: 'ada_l', avatarUrl: null } });
      await as('ada').put('/me/profile').send({ username: 'ada' }).expect(200);
      await as('ada').get('/me').expect(200, { profile: { userId: 'ada', username: 'ada', avatarUrl: null } });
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

    it('sets a profile photo, only once a username is chosen, only images', async () => {
      await as('nobody').put('/me/avatar').attach('photo', PNG, 'a.png').expect(404);
      await as('ada').put('/me/avatar').attach('photo', Buffer.from('not an image'), 'a.png').expect(415);
      const { body } = await as('ada').put('/me/avatar').attach('photo', PNG, 'a.png').expect(200);
      await request(app.getHttpServer()).get(new URL(body.avatarUrl).pathname).expect(200);
      // Yenisi konunca eskisi silinir.
      const { body: next } = await as('ada').put('/me/avatar').attach('photo', PNG, 'b.png').expect(200);
      await request(app.getHttpServer()).get(new URL(body.avatarUrl).pathname).expect(404);
      const { body: me } = await as('ada').get('/me').expect(200);
      expect(me.profile.avatarUrl).toBe(next.avatarUrl);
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
      expect(body.posts[0]).toMatchObject({ dayNumber: 1, following: false, name: 'grace', challengeTitle: "grace's 100" });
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

    it('splits the feed into people you follow and people suggested to you', async () => {
      await as('linus').put('/follows/ada').expect(200);
      const following = await as('linus').get('/feed?tab=following').expect(200);
      expect(following.body.posts.map((post: { userId: string }) => post.userId)).toEqual(['ada']);
      expect(following.body.posts[0]).toMatchObject({ joined: false, avatarUrl: expect.stringContaining('http') });
      const foryou = await as('linus').get('/feed?tab=foryou').expect(200);
      expect(foryou.body.posts.map((post: { userId: string }) => post.userId)).toEqual(['grace']);
      await as('linus').get('/feed?tab=popular').expect(400);
      await as('linus').delete('/follows/ada').expect(200);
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

    it('lets you fire a photo once and take it back, and shows the count in the feed', async () => {
      const { body } = await as('linus').get('/feed').expect(200);
      const photo = body.posts[0];
      expect(photo).toMatchObject({ fireCount: 0, fired: false });
      await request(app.getHttpServer()).put(`/photos/${photo.id}/fire`).expect(401);
      await as('linus').put(`/photos/${photo.id}/fire`).expect(200, { fired: true, fireCount: 1 });
      await as('linus').put(`/photos/${photo.id}/fire`).expect(200, { fired: true, fireCount: 1 });
      await as('ada').put(`/photos/${photo.id}/fire`).expect(200, { fired: true, fireCount: 2 });
      const { body: after } = await as('linus').get('/feed').expect(200);
      expect(after.posts[0]).toMatchObject({ id: photo.id, fireCount: 2, fired: true });
      await as('linus').delete(`/photos/${photo.id}/fire`).expect(200, { fired: false, fireCount: 1 });
      await as('linus').put('/photos/00000000-0000-4000-8000-000000000000/fire').expect(404);
      await as('linus').put('/photos/not-a-uuid/fire').expect(400);
      await as('ada').delete(`/photos/${photo.id}/fire`).expect(200);
    });

    it('takes comments on a photo, counts them in the feed and lists yours on others\' photos', async () => {
      const { body } = await as('linus').get('/feed').expect(200);
      const photo = body.posts[0];
      expect(photo.commentCount).toBe(0);
      await request(app.getHttpServer()).post(`/photos/${photo.id}/comments`).send({ body: 'hi' }).expect(401);
      for (const bad of ['  ', 'a'.repeat(501), 42, undefined]) await as('linus').post(`/photos/${photo.id}/comments`).send({ body: bad }).expect(400);
      await as('linus').post('/photos/00000000-0000-4000-8000-000000000000/comments').send({ body: 'hi' }).expect(404);
      const { body: made } = await as('linus').post(`/photos/${photo.id}/comments`).send({ body: ' Keep going! ' }).expect(201);
      expect(made.comment).toMatchObject({ userId: 'linus', name: 'linus', body: 'Keep going!' });
      // Fotoğrafın sahibi kendi fotoğrafına yazar: kendi "yorumlarım" listesine girmez.
      await as(photo.userId).post(`/photos/${photo.id}/comments`).send({ body: 'Thanks' }).expect(201);
      const { body: thread } = await as('ada').get(`/photos/${photo.id}/comments`).expect(200);
      expect(thread.comments.map((comment: { body: string }) => comment.body)).toEqual(['Keep going!', 'Thanks']);
      const { body: after } = await as('linus').get('/feed').expect(200);
      expect(after.posts[0]).toMatchObject({ id: photo.id, commentCount: 2 });
      const { body: mine } = await as('linus').get('/me/comments').expect(200);
      expect(mine.comments).toEqual([expect.objectContaining({ id: made.comment.id, photoId: photo.id, body: 'Keep going!', ownerName: photo.name, challengeTitle: photo.challengeTitle })]);
      expect(mine.comments[0].photoUrl).toBe(photo.url);
      await as(photo.userId).get('/me/comments').expect(200, { comments: [] });
    });

    it('pages with before', async () => {
      const { body } = await as('linus').get('/feed').expect(200);
      const older = await as('linus').get('/feed').query({ before: body.posts[0].createdAt }).expect(200);
      expect(older.body.posts.map((post: { userId: string }) => post.userId)).toEqual(['ada']);
      await as('linus').get('/feed').query({ before: 'yesterday-ish' }).expect(400);
    });
  });

  describe('private challenges', () => {
    let id: string;

    it('refuses an unknown visibility', async () => {
      await as('hamilton').post('/challenges').send({ title: 'Secret', visibility: 'hidden', timezone: 'UTC' }).expect(400);
    });

    it('shows a private challenge to others without its photos, and joining asks the owner', async () => {
      const { body } = await as('hamilton').post('/challenges').send({ title: 'Secret garden', visibility: 'private', timezone: 'UTC' }).expect(201);
      id = body.challenge.id;
      expect(body.challenge).toMatchObject({ visibility: 'private', memberCount: 1, requested: false, progress: { dayNumber: 1 } });
      await uploadTo('hamilton', id).expect(201);

      const { body: list } = await as('knuth').get('/challenges').expect(200);
      expect(list.discover).toContainEqual(expect.objectContaining({ id, visibility: 'private', requested: false }));

      const { body: joined } = await as('knuth').post(`/challenges/${id}/join`).send({ timezone: 'UTC' }).expect(200);
      expect(joined.challenge).toMatchObject({ memberCount: 1, requested: true, progress: null });
      await uploadTo('knuth', id).expect(404);
      const { body: after } = await as('knuth').get('/challenges').expect(200);
      expect(after.mine).toEqual([]);
      expect(after.discover).toContainEqual(expect.objectContaining({ id, requested: true }));
    });

    it('lets only the owner see and answer requests', async () => {
      await as('knuth').get(`/challenges/${id}/requests`).expect(403);
      await as('knuth').put(`/challenges/${id}/requests/knuth`).expect(403);
      const { body } = await as('hamilton').get(`/challenges/${id}/requests`).expect(200);
      expect(body.requests).toEqual([expect.objectContaining({ userId: 'knuth' })]);
      await as('hamilton').put(`/challenges/${id}/requests/nobody`).expect(404);
      await as('hamilton').delete(`/challenges/${id}/requests/hamilton`).expect(404);
    });

    it('declines a request, and the person can ask again', async () => {
      await as('hamilton').delete(`/challenges/${id}/requests/knuth`).expect(200);
      const { body } = await as('knuth').get(`/challenges/${id}`).expect(200);
      expect(body.challenge).toMatchObject({ requested: false, progress: null });
      await as('knuth').post(`/challenges/${id}/join`).send({ timezone: 'UTC' }).expect(200);
    });

    it('approves a request, starting day 1 then', async () => {
      await as('hamilton').put(`/challenges/${id}/requests/knuth`).expect(200);
      const { body } = await as('knuth').get(`/challenges/${id}`).expect(200);
      expect(body.challenge).toMatchObject({ memberCount: 2, requested: false, progress: { dayNumber: 1, completed: 0 } });
      await uploadTo('knuth', id).expect(201);
      const { body: requests } = await as('hamilton').get(`/challenges/${id}/requests`).expect(200);
      expect(requests.requests).toEqual([]);
    });

    it('shows private photos in the feed only to members', async () => {
      for (const [user, name] of [['hamilton', 'hamilton'], ['knuth', 'knuth'], ['lamport', 'lamport']]) {
        await as(user).put('/me/profile').send({ username: name }).expect(200);
      }
      await as('lamport').put('/follows/hamilton').expect(200);
      await as('knuth').put('/follows/hamilton').expect(200);
      const outsider = await as('lamport').get('/feed').expect(200);
      expect(outsider.body.posts.map((post: { challengeId: string }) => post.challengeId)).not.toContain(id);
      const member = await as('knuth').get('/feed').expect(200);
      expect(member.body.posts).toContainEqual(expect.objectContaining({ userId: 'hamilton', challengeId: id }));
      const secret = member.body.posts.find((post: { challengeId: string }) => post.challengeId === id);
      await as('lamport').put(`/photos/${secret.id}/fire`).expect(404);
      await as('knuth').put(`/photos/${secret.id}/fire`).expect(200, { fired: true, fireCount: 1 });
      await as('lamport').post(`/photos/${secret.id}/comments`).send({ body: 'hi' }).expect(404);
      await as('lamport').get(`/photos/${secret.id}/comments`).expect(404);
      await as('knuth').post(`/photos/${secret.id}/comments`).send({ body: 'hi' }).expect(201);
    });
  });

  describe('search', () => {
    it('needs a token and a query', async () => {
      await request(app.getHttpServer()).get('/search?q=ada').expect(401);
      await as('linus').get('/search').expect(200, { users: [], challenges: [] });
      await as('linus').get('/search?q=%20%20').expect(200, { users: [], challenges: [] });
    });

    it('finds people by username, those starting with the query first, never yourself', async () => {
      const { body } = await as('linus').get('/search?q=A').expect(200);
      expect(body.users.map((user: { name: string }) => user.name)).toEqual(['ada', 'grace', 'hamilton', 'lamport']);
      const { body: self } = await as('linus').get('/search?q=linus').expect(200);
      expect(self.users).toEqual([]);
    });

    it('says whether you follow them', async () => {
      const { body } = await as('lamport').get('/search?q=ham').expect(200);
      expect(body.users).toEqual([{ userId: 'hamilton', name: 'hamilton', avatarUrl: null, following: true }]);
    });

    it('takes % and _ literally', async () => {
      for (const q of ['_', '%']) {
        const { body } = await as('linus').get('/search').query({ q }).expect(200);
        expect(body).toEqual({ users: [], challenges: [] });
      }
    });

    it('finds public challenges by title, not private ones', async () => {
      const { body } = await as('linus').get('/search?q=WALK').expect(200);
      expect(body.challenges).toEqual([expect.objectContaining({ title: 'Morning walks', ownerName: 'ada', visibility: 'public' })]);
      const { body: secret } = await as('linus').get('/search?q=secret').expect(200);
      expect(secret.challenges).toEqual([]);
    });

    it('finds public challenges by description too', async () => {
      const { body } = await as('linus').get('/search?q=every%20WALK').expect(200);
      expect(body.challenges).toEqual([expect.objectContaining({ title: 'Morning walks' })]);
    });
  });

  describe('profiles', () => {
    it('needs a token and an existing username', async () => {
      await request(app.getHttpServer()).get('/users/hamilton').expect(401);
      await as('lamport').get('/users/nobody').expect(404);
      // Kullanıcı adı seçmemiş kişinin profili yok.
      await as('lamport').get('/users/hopper').expect(404);
    });

    it('shows counts, whether you follow each other, and the challenges the person is in', async () => {
      const { body } = await as('lamport').get('/users/hamilton').expect(200);
      expect(body.profile).toEqual({ userId: 'hamilton', name: 'hamilton', avatarUrl: null, followerCount: 2, followingCount: 0, following: true, followsYou: false });
      expect(body.challenges).toEqual([expect.objectContaining({ title: 'Secret garden', visibility: 'private', memberCount: 2 })]);
      expect(body.challenges[0]).not.toHaveProperty('progress');
      expect(body.challenges[0]).toMatchObject({ dayNumber: 1, joined: false });

      await as('hamilton').put('/follows/lamport').expect(200);
      const { body: after } = await as('lamport').get('/users/hamilton').expect(200);
      expect(after.profile).toMatchObject({ followingCount: 1, following: true, followsYou: true });
    });

    it('lists followers and followed people, newest first', async () => {
      await request(app.getHttpServer()).get('/users/hamilton/followers').expect(401);
      const { body: followers } = await as('hamilton').get('/users/hamilton/followers').expect(200);
      expect(followers.users).toEqual([
        { userId: 'knuth', name: 'knuth', avatarUrl: null },
        { userId: 'lamport', name: 'lamport', avatarUrl: null },
      ]);
      const { body: following } = await as('hamilton').get('/users/hamilton/following').expect(200);
      expect(following.users).toEqual([{ userId: 'lamport', name: 'lamport', avatarUrl: null }]);
      await as('hamilton').get('/users/knuth/followers').expect(200, { users: [] });
    });

    it('shows your own profile without follow state', async () => {
      const { body } = await as('knuth').get('/users/knuth').expect(200);
      expect(body.profile).toMatchObject({ following: false, followsYou: false, followingCount: 1 });
      expect(body.challenges.map((challenge: { title: string }) => challenge.title)).toEqual(['Secret garden']);
      expect(body.challenges[0].joined).toBe(true);
    });

    it('leaves out challenges the person has not posted a photo in yet', async () => {
      await as('knuth').post('/challenges').send({ title: 'Not started', timezone: 'UTC' }).expect(201);
      const { body } = await as('knuth').get('/users/knuth').expect(200);
      expect(body.challenges.map((challenge: { title: string }) => challenge.title)).toEqual(['Secret garden']);
    });
  });
});
