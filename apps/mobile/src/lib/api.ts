import { File } from 'expo-file-system';

import { auth } from './auth';

/** Üyenin bir challenge'daki 100 günü */
export type Progress = {
  startDate: string;
  today: string;
  totalDays: number;
  dayNumber: number;
  finished: boolean;
  completed: number;
  streak: number;
  uploadedToday: boolean;
  photos: { day: string; url: string }[];
};

export type ChallengeCard = {
  id: string;
  title: string;
  description: string;
  ownerId: string;
  /** Kuran kişi kullanıcı adı seçmediyse null */
  ownerName: string | null;
  /** private: katılmak için kuranın onayı gerekir */
  visibility: 'public' | 'private';
  memberCount: number;
};

/** `progress` null ise kişi bu challenge'a katılmamış. */
export type Challenge = ChallengeCard & { progress: Progress | null; /** katılma isteği onay bekliyor */ requested: boolean };

async function json<T>(response: Response) {
  if (!response.ok) throw new Error(`API ${response.status}`);
  return (await response.json()) as T;
}

const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const send = (path: string, body: object) => auth.fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Katıldığın challenge'lar ve katılabileceğin yeniler */
export const listChallenges = async () =>
  json<{ mine: (ChallengeCard & { progress: Progress })[]; discover: (ChallengeCard & { requested: boolean })[] }>(await auth.fetch('/challenges'));

export const getChallenge = async (id: string) => (await json<{ challenge: Challenge }>(await auth.fetch(`/challenges/${encodeURIComponent(id)}`))).challenge;

export const createChallenge = async (title: string, description: string, visibility: ChallengeCard['visibility']) =>
  (await json<{ challenge: Challenge }>(await send('/challenges', { title, description, visibility, timezone: timezone() }))).challenge;

export const joinChallenge = async (id: string) =>
  (await json<{ challenge: Challenge }>(await send(`/challenges/${encodeURIComponent(id)}/join`, { timezone: timezone() }))).challenge;

export type JoinRequest = { userId: string; name: string | null; requestedAt: string };

/** Private challenge'a katılma istekleri; yalnızca kuran kişi okuyabilir. */
export const getRequests = async (id: string) =>
  (await json<{ requests: JoinRequest[] }>(await auth.fetch(`/challenges/${encodeURIComponent(id)}/requests`))).requests;

export async function answerRequest(id: string, userId: string, approve: boolean) {
  const response = await auth.fetch(`/challenges/${encodeURIComponent(id)}/requests/${encodeURIComponent(userId)}`, { method: approve ? 'PUT' : 'DELETE' });
  if (!response.ok) throw new Error(`API ${response.status}`);
}

export async function uploadPhoto(id: string, uri: string) {
  const form = new FormData();
  // Expo'nun fetch'i React Native'in { uri } parçalarını kabul etmez; dosya Blob arayüzlü File olarak verilir.
  form.append('photo', new File(uri) as unknown as Blob);
  const response = await auth.fetch(`/challenges/${encodeURIComponent(id)}/photos`, { method: 'POST', body: form });
  return (await json<{ challenge: Challenge }>(response)).challenge;
}

export type FeedPost = {
  id: string;
  userId: string;
  name: string;
  challengeId: string;
  challengeTitle: string;
  url: string;
  dayNumber: number;
  createdAt: string;
  following: boolean;
};

/** Akışın bir sayfası; `before` önceki sayfanın `next` değeridir. */
export async function getFeed(before?: string) {
  const response = await auth.fetch(before ? `/feed?before=${encodeURIComponent(before)}` : '/feed');
  if (!response.ok) throw new Error(`API ${response.status}`);
  return (await response.json()) as { posts: FeedPost[]; next: string | null };
}

export async function setFollowing(userId: string, following: boolean) {
  const response = await auth.fetch(`/follows/${encodeURIComponent(userId)}`, {
    method: following ? 'PUT' : 'DELETE',
  });
  if (!response.ok) throw new Error(`API ${response.status}`);
}

export type Profile = { userId: string; username: string };

/** Giriş yapmış kullanıcının profili; kullanıcı adı seçmediyse null. */
export async function getMyProfile() {
  const response = await auth.fetch('/me');
  if (!response.ok) throw new Error(`API ${response.status}`);
  return ((await response.json()) as { profile: Profile | null }).profile;
}

/** Ad alınmışsa null döner. */
export async function setUsername(username: string) {
  const response = await auth.fetch('/me/profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username }),
  });
  if (response.status === 409) return null;
  if (!response.ok) throw new Error(`API ${response.status}`);
  return ((await response.json()) as { profile: Profile }).profile;
}

export type UserResult = { userId: string; name: string; following: boolean };

/** Kullanıcı adına göre kişiler, başlığa göre public challenge'lar */
export const search = async (query: string, signal?: AbortSignal) =>
  json<{ users: UserResult[]; challenges: ChallengeCard[] }>(await auth.fetch(`/search?q=${encodeURIComponent(query)}`, { signal }));

export type UserProfile = {
  userId: string;
  name: string;
  followerCount: number;
  followingCount: number;
  /** Sen onu takip ediyorsun */
  following: boolean;
  /** O seni takip ediyor */
  followsYou: boolean;
};

/** Kişinin profili ve üyesi olduğu challenge'lar */
export const getUser = async (userId: string) =>
  json<{ profile: UserProfile; challenges: ChallengeCard[] }>(await auth.fetch(`/users/${encodeURIComponent(userId)}`));
