
import { Module } from '@nestjs/common';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SessionAuthGuard } from './guards/session-auth.guard';
import { PasswordService } from './services/password.service';
import { SessionService } from './services/session.service';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordService,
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
