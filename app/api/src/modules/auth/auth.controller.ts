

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

import { AuthService, RegisteredUser } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import {
  SessionService,
  SESSION_DURATION_MS,
} from './services/session.service';



import { SessionAuthGuard } from './guards/session-auth.guard';
import type { AuthenticatedRequest } from './guards/session-auth.guard';



@Controller('v1/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly sessionService: SessionService,
  ) { }

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body() dto: RegisterDto,
  ): Promise<RegisteredUser> {
    return this.authService.register(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const user = await this.authService.validateCredentials(dto);

    const session = await this.sessionService.createSession(user.id);

    response.cookie('vm_session', session.token, {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_DURATION_MS,
    });

    return {
      user,
      expiresAt: session.expiresAt,
    };
  }


  @Get('me')
  @UseGuards(SessionAuthGuard)
  getMe(@Req() request: AuthenticatedRequest) {
    return {
      user: request.auth!.user,
    };
  }



  @Post('logout')
  @UseGuards(SessionAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = request.cookies.vm_session as string;

    await this.sessionService.revokeSession(token);

    response.clearCookie('vm_session', {
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
    });
  }


  @Post('logout-all')
  @UseGuards(SessionAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async logoutAll(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const userId = request.auth!.user.id;

    await this.sessionService.revokeAllSessions(userId);

    response.clearCookie('vm_session', {
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
    });
  }


  @Post('change-password')
  @UseGuards(SessionAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @Req() request: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const userId = request.auth!.user.id;

    await this.authService.changePassword(userId, dto);

    response.clearCookie('vm_session', {
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
    });
  }


}
