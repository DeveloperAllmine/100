import { BadRequestException, Body, Controller, Get, Param, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { StorageDisk, type StoredUpload, serveFile, uploadToDisk } from '@nestjs/storage';
import type { Request, Response } from 'express';
import { AuthGuard, UserId } from '../auth/auth.guard.js';
import { ChallengeService } from './challenge.service.js';

const MAX_PHOTO_SIZE = 10 * 1024 * 1024;

@Controller()
export class ChallengeController {
  constructor(
    private readonly challenge: ChallengeService,
    private readonly disk: StorageDisk,
  ) {}

  @Get('challenge')
  @UseGuards(AuthGuard)
  async current(@UserId() userId: string) {
    return { challenge: await this.challenge.current(userId) };
  }

  @Post('photos')
  @UseGuards(AuthGuard)
  @UseInterceptors(
    FileInterceptor('photo', {
      // Tür dosyanın baytlarından anlaşılır; istemcinin beyanına güvenilmez.
      storage: uploadToDisk({ contentTypes: ['image/jpeg', 'image/png', 'image/webp'], cacheControl: 'public, max-age=31536000, immutable' }),
      limits: { fileSize: MAX_PHOTO_SIZE, files: 1 },
    }),
  )
  async upload(@UserId() userId: string, @UploadedFile() file: StoredUpload | undefined, @Body('timezone') timezone: unknown) {
    if (!file) throw new BadRequestException('photo is required');
    try {
      if (typeof timezone !== 'string' || !timezone) throw new BadRequestException('timezone is required');
      return { challenge: await this.challenge.addPhoto(userId, file.key, timezone) };
    } catch (error) {
      await this.disk.delete(file.key).catch(() => {});
      throw error;
    }
  }

  /**
   * Yerel diskteki fotoğraflar (geliştirme); S3'te adresler doğrudan bucket'a gider.
   * Girişsiz: anahtar tahmin edilemez bir UUID ve profiller açık olacak.
   */
  @Get('files/:key')
  file(@Param('key') key: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return serveFile(this.disk, key, { req, res, disposition: 'inline' });
  }
}
