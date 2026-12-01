import { Injectable } from '@nestjs/common';
import { type AuthApi, createAuthApi } from './multi-auth/index.js';

@Injectable()
export class AuthService {
  private instance?: AuthApi;

  /** İlk kullanımda kurulur; AUTH_SECRET_KEY yoksa burada açık bir hatayla durur. */
  get api(): AuthApi {
    this.instance ??= createAuthApi({
      baseUrl: process.env.AUTH_API_URL ?? 'https://auth.freewillstudio.co',
      secretKey: process.env.AUTH_SECRET_KEY ?? '',
    });
    return this.instance;
  }
}
