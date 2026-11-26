
import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';

import { ResetMailService } from '../../infrastructure/mail/reset-mail.service';
import { AccountController } from './account.controller';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthOriginGuard } from './guards/auth-origin.guard';
import { SessionAuthGuard } from './guards/session-auth.guard';
import { PasswordResetController } from './password-reset.controller';
import { AvatarService } from './services/avatar.service';
import { PasswordResetService } from './services/password-reset.service';
import { PasswordService } from './services/password.service';
import { ProfileService } from './services/profile.service';
import { SessionService } from './services/session.service';

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 20 }])],
  controllers: [AuthController, AccountController, PasswordResetController],
  providers: [
    AuthOriginGuard,
    AuthService,
    AvatarService,
    PasswordResetService,
    PasswordService,
    ProfileService,
    ResetMailService,
    SessionService,
    SessionAuthGuard,
  ],
  exports: [
    PasswordService,
    SessionService,
    SessionAuthGuard,
  ],
})
export class AuthModule {}
