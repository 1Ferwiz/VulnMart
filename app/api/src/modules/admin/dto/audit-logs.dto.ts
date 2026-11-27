import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsISO8601,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';

import { AdminAuditAction, AdminAuditEntity } from '../admin-audit.types';
import { PaginationDto } from '../../../common/pagination';

const dateFormat =
  /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/;

export class ListAuditLogsDto extends PaginationDto {
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsEnum(AdminAuditAction)
  action?: AdminAuditAction;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsUUID()
  actorId?: string;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsEnum(AdminAuditEntity)
  entityType?: AdminAuditEntity;

  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsString()
  @Length(1, 254)
  @Matches(/^[^\p{Cc}]+$/u)
  entityId?: string;

  @ApiPropertyOptional({
    pattern: dateFormat.source,
    description: 'Inclusive lower bound. Use an ISO date or timestamp.',
  })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(dateFormat)
  from?: string;

  @ApiPropertyOptional({
    pattern: dateFormat.source,
    description: 'Inclusive upper bound. Use an ISO date or timestamp.',
  })
  @ValidateIf((_dto, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(dateFormat)
  to?: string;
}
