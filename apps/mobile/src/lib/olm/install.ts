import * as Application from 'expo-application';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

import { storage } from '../storage';
import { reportInstall } from './client';

const OLM_URL = process.env.EXPO_PUBLIC_OLM_URL;
const INSTALL_ID_KEY = 'olm.installId';
const REPORTED_KEY = 'olm.installReported';

/** Play'den OLM linkiyle yapılan kurulumu ilk açılışta bir kez bildirir (OLM rehberi §6). Hata fırlatmaz. */
export async function reportOlmInstallOnce(): Promise<void> {
  if (Platform.OS !== 'android' || !OLM_URL) return;
  try {
    if (storage.getString(REPORTED_KEY)) return;

    let installId = storage.getString(INSTALL_ID_KEY);
    if (!installId) {
      installId = Crypto.randomUUID();
      storage.set(INSTALL_ID_KEY, installId);
    }

    const referrer = await Application.getInstallReferrerAsync();
    await reportInstall({ endpoint: OLM_URL, installId, platform: 'android', referrer });
    // Bayrak denemeden sonra yazılır (başarılı olsun olmasın): her açılışta istek atılmasın.
    storage.set(REPORTED_KEY, '1');
  } catch {
    // Kurulum bildirimi uygulama açılışını asla bozmamalı.
  }
}
