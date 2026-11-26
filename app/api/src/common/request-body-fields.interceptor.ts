import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';

function checkBodyKeys(value: unknown) {
  if (value === null || typeof value !== 'object') return;
  for (const key of Object.keys(value)) {
    if (key === 'prototype' || Object.hasOwn(Object.prototype, key)) {
      throw new BadRequestException(`property ${key} should not exist`);
    }
  }
}

@Injectable()
export class RequestBodyFieldsInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<Request>();
    const body: unknown = request.body;
    if (
      ['POST', 'PUT', 'PATCH'].includes(request.method) &&
      body !== null &&
      typeof body === 'object'
    ) {
      // Validate keys that Nest's transformation would silently discard.
      checkBodyKeys(body);
      if ('value' in body) checkBodyKeys(body.value);
    }
    return next.handle();
  }
}
