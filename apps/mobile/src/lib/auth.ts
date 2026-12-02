import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useState } from 'react';

import { createAppAuthClient, type Tokens, type User } from './multi-auth';

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

const TOKENS_KEY = 'auth.tokens';

/** Multi Auth App SDK: kendi API'mizin /auth/* uçlarıyla konuşur, belirteçleri anahtar zincirinde tutar. */
export const auth = createAppAuthClient({
  baseUrl: API_URL,
  mode: 'token',
  tokenStorage: {
    get: async () => {
      const raw = await SecureStore.getItemAsync(TOKENS_KEY);
      return raw ? (JSON.parse(raw) as Tokens) : null;
    },
    set: (tokens) => SecureStore.setItemAsync(TOKENS_KEY, JSON.stringify(tokens)),
    clear: () => SecureStore.deleteItemAsync(TOKENS_KEY),
  },
});

/** undefined = henüz bilinmiyor, null = giriş yapılmamış */
export function useSessionState() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  useEffect(() => {
    // shortcut: ağ hatasında giriş ekranı gösterilir (belirteçler silinmez); çevrimdışı açılış gerekince ayrıştır.
    auth.getSession().then(setUser, () => setUser(null));
    return auth.onAuthStateChange((_event, next) => setUser(next));
  }, []);
  return user;
}

export const SessionContext = createContext<User | null>(null);
export const useUser = () => useContext(SessionContext);

/** Kullanıcı adı seçme ekranı, ad kaydedilince bunu çağırır; kök düzen uygulamayı açar. */
export const UsernameChosenContext = createContext<() => void>(() => {});
