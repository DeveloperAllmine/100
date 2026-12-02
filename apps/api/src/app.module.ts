import { Module } from '@nestjs/common';
import { DrizzleModule } from '@nestjs/drizzle';
import { StorageModule } from '@nestjs/storage';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { ChallengeController } from './challenge/challenge.controller.js';
import { ChallengeService } from './challenge/challenge.service.js';
import { FeedController } from './feed/feed.controller.js';
import { FeedService } from './feed/feed.service.js';
import { createDb } from './db/db.js';
import { ProfileController } from './profile/profile.controller.js';
import { ProfileService } from './profile/profile.service.js';
import { SearchController } from './search/search.controller.js';
import { storageOptions } from './storage.js';

@Module({
  imports: [DrizzleModule.forRootAsync({ useFactory: createDb }), StorageModule.forRootAsync({ useFactory: storageOptions })],
  controllers: [AuthController, ChallengeController, FeedController, ProfileController, SearchController],
  providers: [AuthService, ChallengeService, FeedService, ProfileService],
})
export class AppModule {}
