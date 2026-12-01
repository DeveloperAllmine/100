import { All, Controller, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { bearer } from './auth.guard.js';
import { AuthService } from './auth.service.js';

/** Multi Auth'un standart /auth/* uçları; mobil uygulama App SDK ile (token modu) buraya konuşur. */
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @All('*path')
  async handle(@Req() req: Request, @Res() res: Response) {
    const header = (name: string) => req.get(name) ?? null;
    const result = await this.auth.api.handle({
      method: req.method,
      path: req.path.slice('/auth'.length),
      body: req.body ?? {},
      // Yalnızca mobil istemci var; çerez modu (web) eklenince X-Auth-Mode başlığına bakılmalı.
      tokenMode: true,
      tokens: { accessToken: bearer(req), deviceToken: header('x-device-token') },
      // Cloudflare arkasında gerçek adres bu başlıkta gelir.
      ip: header('cf-connecting-ip') ?? req.ip ?? null,
      userAgent: header('user-agent'),
    });
    res.status(result.status).json(result.body);
  }
}
