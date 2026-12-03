import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, UserId } from '../auth/auth.guard.js';
import { ChallengeService } from '../challenge/challenge.service.js';
import { FeedService } from '../feed/feed.service.js';

/** Aranan metnin en uzun hali; kullanıcı adı en çok 20, başlık en çok 60 karakter (açıklamada daha uzun parçalar aranmaz). */
const QUERY_MAX = 60;

@Controller('search')
@UseGuards(AuthGuard)
export class SearchController {
  constructor(
    private readonly feed: FeedService,
    private readonly challenges: ChallengeService,
  ) {}

  /** Kişiler kullanıcı adına, challenge'lar başlığına ya da açıklamasına göre; private challenge'lar aranmaz. */
  @Get()
  async search(@UserId() userId: string, @Query('q') q: unknown) {
    const query = typeof q === 'string' ? q.trim().slice(0, QUERY_MAX) : '';
    if (!query) return { users: [], challenges: [] };
    const [users, challenges] = await Promise.all([this.feed.search(userId, query), this.challenges.search(query)]);
    return { users, challenges };
  }
}
