import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AUDIT_JOURNAL_FAMILIES } from '../../audit/audit-journal';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** TTW-334: query of `GET /admin/audit-logs`. */
export class AuditLogQueryDto {
  @ApiPropertyOptional({
    description: 'Type of the changed object, e.g. ProductPrice',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  entityType?: string;

  @ApiPropertyOptional({ description: 'Id of the changed object' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  entityId?: string;

  @ApiPropertyOptional({
    description: 'Type of the parent object, e.g. Product',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  targetType?: string;

  @ApiPropertyOptional({ description: 'Id of the parent object' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  targetId?: string;

  @ApiPropertyOptional({ description: 'Who made the change' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  actorUserId?: string;

  @ApiPropertyOptional({ enum: AUDIT_JOURNAL_FAMILIES })
  @IsOptional()
  @IsIn(AUDIT_JOURNAL_FAMILIES as readonly string[])
  family?: string;

  @ApiPropertyOptional({
    description:
      'One exact event name. Must belong to a readable family, otherwise 400.',
    example: 'catalog.variant_price.update',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  eventName?: string;

  @ApiPropertyOptional({
    description: 'From this instant (ISO 8601), inclusive',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    description: 'Until this instant (ISO 8601), exclusive',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;

  @ApiPropertyOptional({ description: '`nextCursor` of the previous page' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cursor?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class AuditLogActorDto {
  @ApiProperty() id!: string;
  @ApiProperty({
    description: 'First and last name, or the e-mail when there is no name',
  })
  displayName!: string;
  @ApiProperty({ enum: ['CUSTOMER', 'ORGANIZER', 'ADMIN'] }) role!: string;
}

export class AuditLogItemDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) occurredAt!: string;
  @ApiProperty({ example: 'catalog.variant_price.update' }) eventName!: string;
  @ApiProperty({ example: 'catalog' }) family!: string;
  @ApiProperty({ example: 'UPDATE' }) action!: string;
  @ApiProperty({ example: 'SUCCESS' }) outcome!: string;
  @ApiProperty({ example: 'ADMIN_API' }) source!: string;
  @ApiProperty({
    type: AuditLogActorDto,
    nullable: true,
    description:
      'null when the account no longer exists or the change was made by the system',
  })
  actor!: AuditLogActorDto | null;
  @ApiProperty() entityType!: string;
  @ApiProperty() entityId!: string;
  @ApiPropertyOptional({ nullable: true }) targetType!: string | null;
  @ApiPropertyOptional({ nullable: true }) targetId!: string | null;
  @ApiPropertyOptional({
    nullable: true,
    description: 'Values before the change (secrets masked)',
  })
  before!: unknown;
  @ApiPropertyOptional({
    nullable: true,
    description: 'Values after the change (secrets masked)',
  })
  after!: unknown;
  @ApiPropertyOptional({ nullable: true }) metadata!: unknown;
  @ApiProperty({
    type: [String],
    description: 'Top-level fields that differ between before and after',
  })
  changedFields!: string[];
  @ApiPropertyOptional({ nullable: true }) note!: string | null;
  @ApiPropertyOptional({ nullable: true }) requestId!: string | null;
  @ApiProperty({
    description:
      'True when before, after or metadata was too large and was cut',
  })
  truncated!: boolean;
}

export class AuditLogPageDto {
  @ApiProperty({ type: [AuditLogItemDto] }) items!: AuditLogItemDto[];
  @ApiProperty({ nullable: true, type: String }) nextCursor!: string | null;
}
