import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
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

  @Get('challenges')
  @UseGuards(AuthGuard)
  list(@UserId() userId: string) {
    return this.challenge.list(userId);
  }

  @Post('challenges')
  @UseGuards(AuthGuard)
  async create(@UserId() userId: string, @Body() body: { title?: unknown; description?: unknown; visibility?: unknown; timezone?: unknown } = {}) {
    return { challenge: await this.challenge.create(userId, body) };
  }

  @Get('challenges/:id')
  @UseGuards(AuthGuard)
  async get(@UserId() userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return { challenge: await this.challenge.get(id, userId) };
  }

  @Post('challenges/:id/join')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  async join(@UserId() userId: string, @Param('id', ParseUUIDPipe) id: string, @Body('timezone') timezone: unknown) {
    return { challenge: await this.challenge.join(id, userId, timezone) };
  }

  @Get('challenges/:id/requests')
  @UseGuards(AuthGuard)
  async requests(@UserId() userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return { requests: await this.challenge.requests(id, userId) };
  }

  @Put('challenges/:id/requests/:userId')
  @UseGuards(AuthGuard)
  async approve(@UserId() userId: string, @Param('id', ParseUUIDPipe) id: string, @Param('userId') memberId: string) {
    await this.challenge.approve(id, userId, memberId);
    return { approved: true };
  }

  @Delete('challenges/:id/requests/:userId')
  @UseGuards(AuthGuard)
  async decline(@UserId() userId: string, @Param('id', ParseUUIDPipe) id: string, @Param('userId') memberId: string) {
    await this.challenge.decline(id, userId, memberId);
    return { declined: true };
  }

  @Post('challenges/:id/photos')
  @UseGuards(AuthGuard)
  @UseInterceptors(
    FileInterceptor('photo', {
      // Tür dosyanın baytlarından anlaşılır; istemcinin beyanına güvenilmez.
      storage: uploadToDisk({ contentTypes: ['image/jpeg', 'image/png', 'image/webp'], cacheControl: 'public, max-age=31536000, immutable' }),
      limits: { fileSize: MAX_PHOTO_SIZE, files: 1 },
    }),
  )
  async upload(@UserId() userId: string, @Param('id') id: string, @UploadedFile() file: StoredUpload | undefined) {
    if (!file) throw new BadRequestException('photo is required');
    try {
      // Dosya bu noktada diske yazılmış oluyor; kimlik burada denetlenir ki hatada dosya silinsin.
      await new ParseUUIDPipe().transform(id, { type: 'param' });
      return { challenge: await this.challenge.addPhoto(id, userId, file.key) };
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
