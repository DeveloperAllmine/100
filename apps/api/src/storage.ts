import { LocalDisk, S3Disk, type StorageModuleOptions } from '@nestjs/storage';

/**
 * S3_BUCKET tanımlıysa S3 uyumlu depo (R2: S3_ENDPOINT=https://<hesap>.r2.cloudflarestorage.com, S3_REGION=auto;
 * kimlik AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY'den okunur), değilse geliştirmede yerel disk.
 */
export function storageOptions(): StorageModuleOptions {
  const bucket = process.env.S3_BUCKET?.trim();
  if (bucket) {
    return {
      default: 'photos',
      disks: {
        photos: new S3Disk({
          bucket,
          region: process.env.S3_REGION ?? 'auto',
          endpoint: process.env.S3_ENDPOINT,
          publicUrl: process.env.S3_PUBLIC_URL,
        }),
      },
    };
  }
  // Konteyner diski kalıcı değil: yayında yerel diske sessizce düşmek fotoğraf kaybı demek.
  if (process.env.NODE_ENV === 'production') throw new Error('S3_BUCKET is not set');
  const appUrl = (process.env.APP_URL ?? `http://localhost:${process.env.PORT ?? 3000}`).replace(/\/+$/, '');
  return {
    default: 'photos',
    disks: { photos: new LocalDisk({ root: '.data/photos', publicUrl: `${appUrl}/files` }) },
  };
}
