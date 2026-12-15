# 100

100 günlük challenge: her gün en az bir fotoğraf. İlk fotoğraf challenge'ı başlatır, yüklenen günler takvimde
dolu görünür, 100 gün bitince sıradaki fotoğraf yeni challenge başlatır.

## Yapı

| Yol | İçerik |
| --- | --- |
| `apps/api` | NestJS API: Multi Auth uçları (`/auth/*`), `GET /challenge`, `POST /photos` |
| `apps/mobile` | Expo (React Native) uygulaması: e-posta koduyla giriş, fotoğraf yükleme, 100 günlük takvim |

## Geliştirme

```bash
pnpm install
cp apps/api/.env.example apps/api/.env        # AUTH_SECRET_KEY doldurulmalı
cp apps/mobile/.env.example apps/mobile/.env
pnpm api        # http://localhost:3000
pnpm mobile     # Expo
pnpm test       # API birim testleri; uçtan uca: pnpm --filter api test:e2e
pnpm typecheck
pnpm lint
```

`DATABASE_URL` boşsa API gömülü bir Postgres (PGlite, `apps/api/.data/pg`) kullanır; `S3_BUCKET` boşsa fotoğraflar
`apps/api/.data/photos` altına yazılır. İkisi de yalnızca geliştirme içindir: `NODE_ENV=production` iken eksikse API
açılmaz. Şema değişince `pnpm --filter api db:generate` yeni migration üretir; API açılışta bekleyenleri uygular.

Kalıcı depolama (çeviri cache'i) MMKV kullandığı için gerçek kullanımda development build gerekir
(`pnpm --filter mobile exec expo run:ios`). Expo Go'da uygulama açılır ama bu değerler bellekte tutulur.

## Dış servisler

| Servis | Nerede | Ayar |
| --- | --- | --- |
| Multi Auth | `apps/api/src/auth`, `apps/mobile/src/lib/auth.ts` | API: `AUTH_SECRET_KEY` (sk_…). Projede e-posta koduyla giriş açık olmalı |
| TMS | `apps/mobile/src/lib/tms.ts`, gömülü `src/locales/en.json` | `EXPO_PUBLIC_TMS_PUBLIC_KEY`; boşsa yalnızca gömülü çeviriler |
| OLM | `apps/mobile/src/lib/olm` | `EXPO_PUBLIC_OLM_URL`; boşsa kapalı. Şimdilik yalnızca Android kurulum bildirimi |
| Coolify | kökteki `Dockerfile` | API'yi yayınlar (`api-100.happynation.ai`); env değerleri Coolify panelinde |
| PostgreSQL | `apps/api/src/db` | `DATABASE_URL`; yayında zorunlu |
| S3 uyumlu depo (R2 veya S3) | `apps/api/src/storage.ts` | `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_PUBLIC_URL`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` |
| picsum.photos | `apps/api/src/storage.ts` | `MOCK_PHOTOS=1`: bucket açılana kadar yer tutucu görseller, fotoğraflar saklanmaz |
| Expo EAS (Build, Submit) | `apps/mobile/eas.json`, `app.json` | `production` profili; yayın API adresi ve TMS anahtarı `eas.json` içinde |
| App Store Connect | `apps/mobile/eas.json` (`submit`) | iOS dağıtımı; bundle `com.baltech.hundreddev` |

`src/auth/multi-auth` (API) ve `src/lib/multi-auth`, `src/lib/olm/client.ts` (mobil) ilgili SDK'ların kopyasıdır;
elle düzenlenmez, yenisiyle değiştirilir. API kopyasında göreli import'lara `.js` eklenmiştir (Node ESM).

## Günün hesabı

"Bugün", challenge başlarken telefonun bildirdiği saat dilimine göre sunucuda hesaplanır ve challenge boyunca
değişmez. İstemci tarih göndermez; geçmiş günlere fotoğraf eklenemez.
