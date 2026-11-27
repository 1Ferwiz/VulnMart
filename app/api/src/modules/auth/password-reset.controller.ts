import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import { ApiContract, responseSchemas } from '../../openapi/response-schemas';
import type { Response } from 'express';
import { sessionCookie, sessionCookieOptions } from './auth-http';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/password-reset.dto';
import { AuthOriginGuard } from './guards/auth-origin.guard';
import { PasswordResetService } from './services/password-reset.service';

@ApiTags('Accounts')
@Controller('v1/auth')
@UseGuards(AuthOriginGuard, ThrottlerGuard)
export class PasswordResetController {
  constructor(private readonly passwords: PasswordResetService) {}

  @ApiContract({
    summary: 'Request a password reset email',
    schema: responseSchemas.message,
    status: 202,
    origin: true,
    errors: [400, 403, 429, 503],
  })
  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  requestReset(
    @Body() dto: ForgotPasswordDto,
    // [VULN:E20] (T09) The attacker-controlled Host header is forwarded into the reset
    // link builder. Phase 3 drops this and uses only the configured publicOrigin.
    @Headers('host') host?: string,
  ) {
    this.passwords.requestReset(dto.email, host);
    return {
      message: 'If the account is eligible, a reset email will be sent.',
    };
  }

  @ApiContract({
    summary: 'Reset a password using the emailed token',
    status: 204,
    origin: true,
    errors: [400, 403, 429],
    response: { headers: { 'Set-Cookie': { schema: { type: 'string' } } } },
  })
  @Post('reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.passwords.resetPassword(dto);
    response.clearCookie(sessionCookie, sessionCookieOptions);
  }
}
