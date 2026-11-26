import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Patch,
  PayloadTooLargeException,
  Put,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import { sessionCookie, sessionCookieOptions } from './auth-http';
import { DeleteAccountDto, UpdateProfileDto } from './dto/profile.dto';
import { AuthOriginGuard } from './guards/auth-origin.guard';
import { SessionAuthGuard } from './guards/session-auth.guard';
import type { AuthenticatedRequest } from './guards/session-auth.guard';
import { AvatarService, avatarUploadLimit } from './services/avatar.service';
import { ProfileService } from './services/profile.service';

@Controller('v1/auth/me')
@UseGuards(AuthOriginGuard, SessionAuthGuard)
export class AccountController {
  constructor(
    private readonly profile: ProfileService,
    private readonly avatars: AvatarService,
  ) {}

  @Patch()
  @UseGuards(ThrottlerGuard)
  async update(
    @Req() request: AuthenticatedRequest,
    @Body() dto: UpdateProfileDto,
  ) {
    return { user: await this.profile.update(request.auth!.user.id, dto) };
  }

  @Delete()
  @UseGuards(ThrottlerGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Req() request: AuthenticatedRequest,
    @Body() dto: DeleteAccountDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.profile.delete(request.auth!.user.id, dto.currentPassword);
    response.clearCookie(sessionCookie, sessionCookieOptions);
  }

  @Put('avatar')
  @UseGuards(ThrottlerGuard)
  @UseInterceptors(
    FileInterceptor('avatar', {
      limits: { fileSize: avatarUploadLimit + 1, files: 1, fields: 0 },
    }),
  )
  async replaceAvatar(
    @Req() request: AuthenticatedRequest,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    if (!file?.buffer.length)
      throw new BadRequestException('An avatar file is required');
    if (file.buffer.length > avatarUploadLimit) {
      throw new PayloadTooLargeException('Avatar exceeds the 2 MiB limit');
    }
    return this.avatars.replace(request.auth!.user.id, file.buffer);
  }

  @Get('avatar')
  @Header('X-Content-Type-Options', 'nosniff')
  async readAvatar(
    @Req() request: AuthenticatedRequest,
  ): Promise<StreamableFile> {
    return new StreamableFile(await this.avatars.read(request.auth!.user.id), {
      type: 'image/webp',
    });
  }
}
