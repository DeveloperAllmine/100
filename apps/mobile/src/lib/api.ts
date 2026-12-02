import { File } from 'expo-file-system';

import { auth } from './auth';

export type Challenge = {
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

async function challengeFrom(response: Response): Promise<Challenge | null> {
  if (!response.ok) throw new Error(`API ${response.status}`);
  return ((await response.json()) as { challenge: Challenge | null }).challenge;
}

export const getChallenge = async () => challengeFrom(await auth.fetch('/challenge'));

export async function uploadPhoto(uri: string) {
  const form = new FormData();
  // Expo'nun fetch'i React Native'in { uri } parçalarını kabul etmez; dosya Blob arayüzlü File olarak verilir.
  form.append('photo', new File(uri) as unknown as Blob);
  form.append('timezone', Intl.DateTimeFormat().resolvedOptions().timeZone);
  return (await challengeFrom(await auth.fetch('/photos', { method: 'POST', body: form })))!;
}

export type FeedPost = {
  id: string;
  userId: string;
  name: string;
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
