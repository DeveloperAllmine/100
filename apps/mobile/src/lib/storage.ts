import { createMMKV } from 'react-native-mmkv';

type KeyValue = { getString(key: string): string | undefined; set(key: string, value: string): void; delete(key: string): void };

const open = (id: string): KeyValue => {
  try {
    const mmkv = createMMKV({ id });
    return { getString: (key) => mmkv.getString(key), set: (key, value) => mmkv.set(key, value), delete: (key) => void mmkv.remove(key) };
  } catch {
    // Expo Go'da MMKV native modülü yok: bellek içi depoya düşülür, değerler uygulama kapanınca kaybolur.
    const memory = new Map<string, string>();
    return { getString: (key) => memory.get(key), set: (key, value) => void memory.set(key, value), delete: (key) => void memory.delete(key) };
  }
};

/** Gizli olmayan kalıcı değerler (kurulum bayrakları). Oturum belirteçleri burada DURMAZ: bkz. auth.ts */
export const storage = open('app');
export const tmsStorage = open('tms-translations');
