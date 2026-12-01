// main.ts'in İLK import'u olmalı: diğer modüller yüklenirken process.env hazır olsun.
try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
