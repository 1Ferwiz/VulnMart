import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';

import type { Response } from 'express';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { ApiTags } from '@nestjs/swagger';
import { ApiContract, responseSchemas } from '../../openapi/response-schemas';

import { AuthService, RegisteredUser } from './auth.service';

import { AuthOriginGuard } from './guards/auth-origin.guard';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import {
  SessionService,
  SESSION_DURATION_MS,
} from './services/session.service';

import {
  safeReturnPath,
  sessionCookie,
  sessionCookieOptions,
} from './auth-http';
import { SessionAuthGuard } from './guards/session-auth.guard';
import type { AuthenticatedRequest } from './guards/session-auth.guard';

@ApiTags('Accounts')
@Controller('v1/auth')
@UseGuards(AuthOriginGuard)
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
  ) {}

  @ApiContract({
    summary: 'Register a customer account',
    schema: responseSchemas.registration,
    status: 201,
    origin: true,
    errors: [400, 403, 409, 429],
  })
  @Post('register')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(HttpStatus.CREATED)
  async register(@Body() dto: RegisterDto): Promise<RegisteredUser> {
    return this.authService.register(dto);
  }

  @ApiContract({
    summary: 'Sign in',
    schema: responseSchemas.login,
    origin: true,
    errors: [400, 401, 403, 429],
    response: { headers: { 'Set-Cookie': { schema: { type: 'string' } } } },
  })
  @Post('login')
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { user, passwordHash } =
      await this.authService.validateCredentials(dto);
    const session = await this.sessionService.createSession(
      user.id,
      passwordHash,
    );

    response.cookie(sessionCookie, session.token, {
      ...sessionCookieOptions,
      maxAge: SESSION_DURATION_MS,
    });

    // [VULN:E11] (T12) The post-login returnTo is echoed back without the
    // safeReturnPath() normalization, so an absolute URL such as
    // https://evil.example/... survives and the client redirects off-site
    // (open redirect / phishing hand-off). Phase 3 re-wraps this in safeReturnPath.
    return {
      user,
      expiresAt: session.expiresAt,
      ...(typeof dto.returnTo === 'string'
        ? { returnTo: safeReturnPath(dto.returnTo) }
        : {}),
    };
  }

  @ApiContract({
    summary: 'Get the current session account',
    schema: responseSchemas.currentAccount,
    auth: 'session',
    description:
      'The integrated lab may return additional account fields. Clients should depend only on the documented profile fields.',
    errors: [401],
  })
  @Get('me')
  @UseGuards(SessionAuthGuard)
  getMe(@Req() request: AuthenticatedRequest) {
    return {
      user: request.auth!.user,
    };
  }

  @ApiContract({
    summary: 'Clear the browser session cookie',
    status: 204,
    auth: 'session',
    origin: true,
    errors: [401, 403],
    response: { headers: { 'Set-Cookie': { schema: { type: 'string' } } } },
  })
  @Post('logout')
  @UseGuards(SessionAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    // [VULN:R6] (T04) Logout clears the browser cookie but does NOT revoke the
    // server-side session. A captured/compromised session ID therefore stays valid
    // after the user "logs out". Phase 3 restores the revokeSession call below.
    await this.sessionService.revokeSession(
      request.cookies[sessionCookie] as string,
    );

    response.clearCookie(sessionCookie, sessionCookieOptions);
  }

  @ApiContract({
    summary: 'Revoke all sessions for the current account',
    status: 204,
    auth: 'session',
    origin: true,
    errors: [401, 403],
    response: { headers: { 'Set-Cookie': { schema: { type: 'string' } } } },
  })
  @Post('logout-all')
  @UseGuards(SessionAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async logoutAll(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const userId = request.auth!.user.id;

    await this.sessionService.revokeAllSessions(userId);

    response.clearCookie(sessionCookie, sessionCookieOptions);
  }

  @ApiContract({
    summary: 'Change the password for the current account',
    status: 204,
    auth: 'session',
    origin: true,
    errors: [400, 401, 403, 429],
    response: { headers: { 'Set-Cookie': { schema: { type: 'string' } } } },
  })
  @Post('change-password')
  @UseGuards(SessionAuthGuard, ThrottlerGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @Req() request: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const userId = request.auth!.user.id;

    await this.authService.changePassword(userId, dto);

    response.clearCookie(sessionCookie, sessionCookieOptions);
  }
}
