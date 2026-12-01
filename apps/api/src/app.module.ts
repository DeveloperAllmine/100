import { Module } from '@nestjs/common';
import { DrizzleModule } from '@nestjs/drizzle';
import { StorageModule } from '@nestjs/storage';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { ChallengeController } from './challenge/challenge.controller.js';
import { ChallengeService } from './challenge/challenge.service.js';
import { createDb } from './db/db.js';
import { storageOptions } from './storage.js';

@Module({
  imports: [DrizzleModule.forRootAsync({ useFactory: createDb }), StorageModule.forRootAsync({ useFactory: storageOptions })],
  controllers: [AuthController, ChallengeController],
  providers: [AuthService, ChallengeService],
})
export class AppModule {}
