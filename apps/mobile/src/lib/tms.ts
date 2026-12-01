import { createNativeTmsClient } from 'localizator-sdk/react-native';

import en from '@/locales/en.json';

import { tmsStorage } from './storage';

/**
 * OTA çeviri istemcisi (TMS: https://localization.happynation.ai). Kurulurken ağa çıkmaz: cache'i, yoksa gömülü
 * en.json'u okur. Anahtar public'tir (binary'den zaten okunur), o yüzden gizli tutulmaz; boşsa yalnızca gömülü
 * çeviriler kullanılır.
 */
export const TMS_PUBLIC_KEY = process.env.EXPO_PUBLIC_TMS_PUBLIC_KEY ?? '';

export const tms = createNativeTmsClient({
  mmkv: tmsStorage,
  publicKey: TMS_PUBLIC_KEY,
  manifestUrl: process.env.EXPO_PUBLIC_TMS_MANIFEST_URL ?? 'https://localization-api.happynation.ai/api/v1/ota/manifest',
  environment: 'production',
  bundledTranslations: { en },
});

/** Açılışta ve uygulama öne gelince çağrılır; ağ hatası beklenen bir durumdur. */
export const syncTranslations = () => {
  if (TMS_PUBLIC_KEY) tms.sync().catch(() => {});
};
