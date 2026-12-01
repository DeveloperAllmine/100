import { type CanActivate, type ExecutionContext, Injectable, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';

export const bearer = (req: Request) => req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { userId?: string }>();
    const token = bearer(req);
    const user = token ? await this.auth.api.verifyAccessToken(token) : null;
    if (!user) throw new UnauthorizedException();
    req.userId = user.id;
    return true;
  }
}

/** AuthGuard'ın doğruladığı kullanıcının kimliği */
export const UserId = createParamDecorator((_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest().userId as string);
