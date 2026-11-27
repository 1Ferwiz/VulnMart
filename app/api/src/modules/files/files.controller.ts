import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsString, MaxLength, ValidateIf } from 'class-validator';
import { PaginationDto } from '../../common/pagination';
import { sessionCookie } from '../auth/auth-http';
import { Roles } from '../auth/decorators/roles.decorator';
import { AuthOriginGuard } from '../auth/guards/auth-origin.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import type { AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import { SessionService } from '../auth/services/session.service';
import { catalogActor } from '../catalog/catalog-access';
import { MaintenanceGuard } from '../settings/maintenance.guard';
import { attachment, rasterTypes, uploadLimit } from './file-validation';
import type { UploadedBytes } from './file-validation';
import { FilesService } from './files.service';
import { ImportExportService, xmlLimit } from './import-export.service';
import { RemoteFetchService } from './remote-fetch.service';

class UploadDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  isPublic?: boolean;
}

class FetchDto {
  @IsString()
  @MaxLength(2048)
  url!: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean()
  isPublic?: boolean;
}

function fileActor(request: AuthenticatedRequest) {
  return { id: request.auth!.user.id, sessionId: request.auth!.sessionId };
}

@Controller('v1/files')
export class FilesController {
  constructor(
    private readonly files: FilesService,
    private readonly transfer: ImportExportService,
    private readonly remote: RemoteFetchService,
    private readonly sessions: SessionService,
  ) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  @UseGuards(SessionAuthGuard, AuthOriginGuard, MaintenanceGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: uploadLimit + 1, fields: 1, fieldSize: 16, files: 1 },
    }),
  )
  upload(
    @Req() request: AuthenticatedRequest,
    @Body() dto: UploadDto,
    @UploadedFile() file?: UploadedBytes,
  ) {
    if (!file) throw new BadRequestException('Provide one file field');
    return this.files.save(fileActor(request), file, dto.isPublic ?? false);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  @UseGuards(SessionAuthGuard, MaintenanceGuard)
  list(@Req() request: AuthenticatedRequest, @Query() page: PaginationDto) {
    return this.files.list(fileActor(request), page);
  }

  @Post('import')
  @Roles([Role.SELLER])
  @UseGuards(SessionAuthGuard, RolesGuard, AuthOriginGuard, MaintenanceGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: xmlLimit + 1, fields: 0, files: 1 },
    }),
  )
  importProducts(
    @Req() request: AuthenticatedRequest,
    @UploadedFile() file?: UploadedBytes,
  ) {
    if (!file?.buffer.length)
      throw new BadRequestException('Provide one XML file field');
    return this.transfer.importProducts(catalogActor(request), file.buffer);
  }

  @Get('export')
  @Header('Cache-Control', 'no-store')
  @Roles([Role.SELLER])
  @UseGuards(SessionAuthGuard, RolesGuard, MaintenanceGuard)
  @Header('X-Content-Type-Options', 'nosniff')
  async exportProducts(@Req() request: AuthenticatedRequest) {
    const csv = await this.transfer.exportProducts(fileActor(request).id);
    return new StreamableFile(Buffer.from(csv), {
      type: 'text/csv; charset=utf-8',
      disposition: attachment('products.csv'),
    });
  }

  @Post('fetch')
  @Header('Cache-Control', 'no-store')
  @UseGuards(SessionAuthGuard, AuthOriginGuard, MaintenanceGuard)
  async fetch(@Req() request: AuthenticatedRequest, @Body() dto: FetchDto) {
    const file = await this.remote.download(dto.url);
    return this.files.save(fileActor(request), file, dto.isPublic ?? false);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @UseGuards(MaintenanceGuard)
  @Header('X-Content-Type-Options', 'nosniff')
  async download(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const token: unknown = request.cookies?.[sessionCookie];
    const session =
      typeof token === 'string'
        ? await this.sessions.validateSession(token)
        : null;
    const file = await this.files.download(
      id,
      session
        ? { id: session.user.id, sessionId: session.sessionId }
        : undefined,
    );
    return new StreamableFile(file.bytes, {
      type: file.mimeType,
      disposition: rasterTypes.includes(file.mimeType)
        ? 'inline'
        : attachment(file.originalName),
    });
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(SessionAuthGuard, AuthOriginGuard, MaintenanceGuard)
  remove(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.files.remove(fileActor(request), id);
  }
}
