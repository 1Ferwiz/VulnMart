import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { allowedOrigins } from '../auth-http';

@Injectable()
export class AuthOriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const { method, headers } = http.getRequest<Request>();
    http.getResponse<Response>().setHeader('Cache-Control', 'no-store');

    if (
      method !== 'GET' &&
      method !== 'HEAD' &&
      !allowedOrigins.has(headers.origin ?? '')
    ) {
      throw new ForbiddenException('Request origin is not allowed');
    }
    return true;
  }
}
