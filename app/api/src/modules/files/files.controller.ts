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
import { ApiBody, ApiTags } from '@nestjs/swagger';
import {
  ApiContract,
  ApiFileBody,
  binaryContent,
  csvResponse,
  responseSchemas,
} from '../../openapi/response-schemas';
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

@ApiTags('Files')
@Controller('v1/files')
export class FilesController {
  constructor(
    private readonly files: FilesService,
    private readonly transfer: ImportExportService,
    private readonly remote: RemoteFetchService,
    private readonly sessions: SessionService,
  ) {}

  @ApiContract({
    summary: 'Upload a file',
    schema: responseSchemas.file,
    status: 201,
    auth: 'session',
    origin: true,
    maintenance: true,
    description: 'Maximum 5 MiB. Only validated raster images can be public.',
    errors: [400, 401, 403, 413, 415, 503],
  })
  @ApiFileBody('file', true)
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

  @ApiContract({
    summary: 'List files owned by the current account',
    schema: responseSchemas.files,
    auth: 'session',
    maintenance: true,
    errors: [400, 401, 503],
  })
  @Get()
  @Header('Cache-Control', 'no-store')
  @UseGuards(SessionAuthGuard, MaintenanceGuard)
  list(@Req() request: AuthenticatedRequest, @Query() page: PaginationDto) {
    return this.files.list(fileActor(request), page);
  }

  @ApiContract({
    summary: 'Import products from XML',
    schema: responseSchemas.imported,
    status: 201,
    roles: [Role.SELLER],
    maintenance: true,
    origin: true,
    description:
      'One UTF-8 XML file, at most 1 MiB and 100 products. The batch commits atomically.',
    errors: [400, 401, 403, 404, 413, 503],
  })
  @ApiFileBody('file')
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

  @ApiContract({
    summary: 'Download owned products as CSV',
    roles: [Role.SELLER],
    maintenance: true,
    response: csvResponse,
    errors: [401, 403, 503],
  })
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

  @ApiContract({
    summary: 'Fetch a file from an approved source',
    schema: responseSchemas.file,
    status: 201,
    auth: 'session',
    origin: true,
    maintenance: true,
    description:
      'Source must be allowlisted. Response size is limited to 5 MiB.',
    errors: [400, 401, 403, 413, 415, 502, 503, 504],
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['url'],
      properties: {
        url: { type: 'string', format: 'uri', maxLength: 2048 },
        isPublic: { type: 'boolean', default: false },
      },
      additionalProperties: false,
    },
  })
  @Post('fetch')
  @Header('Cache-Control', 'no-store')
  @UseGuards(SessionAuthGuard, AuthOriginGuard, MaintenanceGuard)
  async fetch(@Req() request: AuthenticatedRequest, @Body() dto: FetchDto) {
    const file = await this.remote.download(dto.url);
    return this.files.save(fileActor(request), file, dto.isPublic ?? false);
  }

  @ApiContract({
    summary: 'Download a file by ID',
    auth: 'optional',
    uuidParam: 'id',
    maintenance: true,
    description:
      'Private files are available to their active owners. Eligible public images can be downloaded anonymously.',
    response: {
      content: binaryContent(
        'image/webp',
        'application/pdf',
        'text/plain',
        'text/csv',
      ),
      headers: { 'Content-Disposition': { schema: { type: 'string' } } },
    },
    errors: [400, 404, 503],
  })
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @UseGuards(MaintenanceGuard)
  @Header('X-Content-Type-Options', 'nosniff')
  async download(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    // [VULN:E32] (T08) Optional direct-path override passed to the storage read.
    //@Query('path') rawPath?: string,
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
      //rawPath,
    );
    // [VULN:R5] (T08) SVG and HTML are served inline with their stored content type, so
    // an uploaded public SVG/HTML renders (and its script runs) in the browser instead of
    // downloading as an attachment. Phase 3 serves only validated rasters inline.
    const renderInline = rasterTypes.includes(file.mimeType) 
      //|| file.mimeType === 'image/svg+xml' ||
      // file.mimeType.startsWith('text/html');
    return new StreamableFile(file.bytes, {
      type: file.mimeType,
      disposition: renderInline ? 'inline' : attachment(file.originalName),
    });
  }

  @ApiContract({
    summary: 'Delete a file owned by the current account',
    status: 204,
    auth: 'session',
    origin: true,
    maintenance: true,
    uuidParam: 'id',
    errors: [400, 401, 403, 404, 503],
  })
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
