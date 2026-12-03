import { BadRequestException, Body, Controller, Get, Put, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { StorageDisk, type StoredUpload, uploadToDisk } from '@nestjs/storage';
import { AuthGuard, UserId } from '../auth/auth.guard.js';
import { ProfileService } from './profile.service.js';

@Controller('me')
@UseGuards(AuthGuard)
export class ProfileController {
  constructor(
    private readonly profileService: ProfileService,
    private readonly disk: StorageDisk,
  ) {}

  /** Profil null ise uygulama önce kullanıcı adı seçtirir. */
  @Get()
  async me(@UserId() userId: string) {
    return { profile: await this.profileService.get(userId) };
  }

  @Put('profile')
  async update(@UserId() userId: string, @Body('username') username: unknown) {
    return { profile: await this.profileService.setUsername(userId, username) };
  }

  @Put('avatar')
  @UseInterceptors(
    FileInterceptor('photo', {
      // Tür dosyanın baytlarından anlaşılır; istemcinin beyanına güvenilmez.
      storage: uploadToDisk({ contentTypes: ['image/jpeg', 'image/png', 'image/webp'], cacheControl: 'public, max-age=31536000, immutable' }),
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  async avatar(@UserId() userId: string, @UploadedFile() file: StoredUpload | undefined) {
    if (!file) throw new BadRequestException('photo is required');
    try {
      return await this.profileService.setAvatar(userId, file.key);
    } catch (error) {
      await this.disk.delete(file.key).catch(() => {});
      throw error;
    }
  }
}
