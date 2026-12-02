import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { AuthGuard, UserId } from '../auth/auth.guard.js';
import { ProfileService } from './profile.service.js';

@Controller('me')
@UseGuards(AuthGuard)
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  /** Profil null ise uygulama önce kullanıcı adı seçtirir. */
  @Get()
  async me(@UserId() userId: string) {
    return { profile: await this.profileService.get(userId) };
  }

  @Put('profile')
  async update(@UserId() userId: string, @Body('username') username: unknown) {
    return { profile: await this.profileService.setUsername(userId, username) };
  }
}
