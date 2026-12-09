import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, UserId } from '../auth/auth.guard.js';
import { ChallengeService } from '../challenge/challenge.service.js';
import { FeedService } from './feed.service.js';

@Controller()
@UseGuards(AuthGuard)
export class FeedController {
  constructor(
    private readonly feedService: FeedService,
    private readonly challenges: ChallengeService,
  ) {}

  @Get('feed')
  feed(@UserId() userId: string, @Query('before') before?: string, @Query('tab') tab?: string) {
    if (tab !== undefined && tab !== 'following' && tab !== 'foryou') throw new BadRequestException('Invalid tab');
    const cursor = before === undefined ? undefined : new Date(before);
    if (cursor && Number.isNaN(cursor.getTime())) throw new BadRequestException('Invalid before');
    return this.feedService.feed(userId, cursor, tab);
  }

  @Get('users/suggested')
  async suggested(@UserId() userId: string) {
    return { users: await this.feedService.suggested(userId) };
  }

  /** `users/suggested`'dan sonra tanımlı olmalı; yoksa `suggested` kullanıcı kimliği sanılır. */
  @Get('users/:userId')
  async profile(@UserId() viewerId: string, @Param('userId') userId: string) {
    const [profile, challenges] = await Promise.all([this.feedService.profile(viewerId, userId), this.challenges.ofUser(userId, viewerId)]);
    return { profile, challenges };
  }

  @Get('users/:userId/followers')
  async followers(@Param('userId') userId: string) {
    return { users: await this.feedService.followList(userId, 'followers') };
  }

  @Get('users/:userId/following')
  async following(@Param('userId') userId: string) {
    return { users: await this.feedService.followList(userId, 'following') };
  }

  @Put('follows/:userId')
  async follow(@UserId() userId: string, @Param('userId') followeeId: string) {
    await this.feedService.follow(userId, followeeId);
    return { following: true };
  }

  @Put('photos/:photoId/fire')
  fire(@UserId() userId: string, @Param('photoId', ParseUUIDPipe) photoId: string) {
    return this.feedService.fire(userId, photoId, true);
  }

  @Delete('photos/:photoId/fire')
  unfire(@UserId() userId: string, @Param('photoId', ParseUUIDPipe) photoId: string) {
    return this.feedService.fire(userId, photoId, false);
  }

  @Get('photos/:photoId/comments')
  async comments(@UserId() userId: string, @Param('photoId', ParseUUIDPipe) photoId: string) {
    return { comments: await this.feedService.comments(userId, photoId) };
  }

  @Post('photos/:photoId/comments')
  async comment(@UserId() userId: string, @Param('photoId', ParseUUIDPipe) photoId: string, @Body('body') body: unknown) {
    return { comment: await this.feedService.comment(userId, photoId, body) };
  }

  /** Başkalarının fotoğraflarına yazdığın yorumlar; profilinde görünür. */
  @Get('me/comments')
  async myComments(@UserId() userId: string) {
    return { comments: await this.feedService.myComments(userId) };
  }

  @Delete('follows/:userId')
  async unfollow(@UserId() userId: string, @Param('userId') followeeId: string) {
    await this.feedService.unfollow(userId, followeeId);
    return { following: false };
  }
}
