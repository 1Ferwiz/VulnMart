import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { ApiContract, responseSchemas } from '../../openapi/response-schemas';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { AdminUsersService } from './admin-users.service';
import { ListUsersDto } from './dto/users.dto';

// RFC 9745 structured date, 2026-11-27 00:00:00 UTC.
const deprecation = '@1795737600';
const successor = '</api/v1/admin/users>; rel="successor-version"';

@Controller('v0/admin/users')
@ApiTags('Legacy administration')
@Roles([Role.ADMIN])
@UseGuards(SessionAuthGuard, RolesGuard)
export class LegacyAdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @Header('Deprecation', deprecation)
  @Header('Link', successor)
  @ApiContract({
    summary: 'List users with the deprecated v0 API',
    description: 'Use GET /api/v1/admin/users for new clients.',
    schema: responseSchemas.users,
    roles: [Role.ADMIN],
    deprecated: true,
    errors: [400, 401, 403],
    response: {
      headers: {
        'Cache-Control': { schema: { type: 'string', example: 'no-store' } },
        Deprecation: { schema: { type: 'string', example: deprecation } },
        Link: { schema: { type: 'string', example: successor } },
      },
    },
  })
  list(@Query() query: ListUsersDto) {
    return this.users.list(query);
  }
}
