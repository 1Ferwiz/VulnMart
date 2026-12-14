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
import { ApiTags } from '@nestjs/swagger';
import {
  ApiContract,
  ApiFileBody,
  binaryContent,
  responseSchemas,
} from '../../openapi/response-schemas';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import { sessionCookie, sessionCookieOptions } from './auth-http';
import { DeleteAccountDto, UpdateProfileDto } from './dto/profile.dto';
import { AuthOriginGuard } from './guards/auth-origin.guard';
import { SessionAuthGuard } from './guards/session-auth.guard';
import type { AuthenticatedRequest } from './guards/session-auth.guard';
import { AvatarService, avatarUploadLimit } from './services/avatar.service';
import { ProfileService } from './services/profile.service';

// [VULN:R4] (T07) The cross-site request-origin guard is no longer applied at the
// controller level. It is re-added per-method to delete and avatar below, but the
// profile update (PATCH /me) is left without it, so a state-changing request forged by
// an attacker-controlled page is accepted on the victim's session (CSRF). Combined
// with R6 (relaxed cookie flags) this forms the documented R2→R4 chain. Phase 3
// restores AuthOriginGuard on the update route.
@ApiTags('Accounts')
@Controller('v1/auth/me')
@UseGuards(SessionAuthGuard)
export class AccountController {
  constructor(
    private readonly profile: ProfileService,
    private readonly avatars: AvatarService,
  ) {}

  @ApiContract({
    summary: 'Update the current profile',
    schema: responseSchemas.profile,
    auth: 'session',
    description: 'Changing the email requires the current password.',
    errors: [400, 401, 409, 429],
  })
  @Patch()
  @UseGuards(AuthOriginGuard, ThrottlerGuard)
  async update(
    @Req() request: AuthenticatedRequest,
    @Body() dto: UpdateProfileDto,
  ) {
    return { user: await this.profile.update(request.auth!.user.id, dto) };
  }

  @ApiContract({
    summary: 'Delete the current account',
    status: 204,
    auth: 'session',
    origin: true,
    errors: [400, 401, 403, 409, 429],
    response: { headers: { 'Set-Cookie': { schema: { type: 'string' } } } },
  })
  @Delete()
  @UseGuards(AuthOriginGuard, ThrottlerGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Req() request: AuthenticatedRequest,
    @Body() dto: DeleteAccountDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.profile.delete(request.auth!.user.id, dto.currentPassword);
    response.clearCookie(sessionCookie, sessionCookieOptions);
  }

  @ApiContract({
    summary: 'Replace the current avatar',
    schema: responseSchemas.avatar,
    auth: 'session',
    origin: true,
    description: 'Upload one JPEG, PNG, or WebP no larger than 2 MiB.',
    errors: [400, 401, 403, 413, 415, 429],
  })
  @ApiFileBody('avatar')
  @Put('avatar')
  @UseGuards(AuthOriginGuard, ThrottlerGuard)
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

  @ApiContract({
    summary: 'Download the current avatar',
    auth: 'session',
    response: { content: binaryContent('image/webp') },
    errors: [401, 404],
  })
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
