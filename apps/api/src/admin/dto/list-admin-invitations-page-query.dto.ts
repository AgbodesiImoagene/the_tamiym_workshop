import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export const ADMIN_INVITATION_STATUSES = ['PENDING', 'EXPIRED'] as const;
export type AdminInvitationStatus = (typeof ADMIN_INVITATION_STATUSES)[number];

/** TTW-318: query of `GET /admin/admin-invitations/page`. */
export class ListAdminInvitationsPageQueryDto {
  @ApiPropertyOptional({ description: 'Email or name substring' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({
    enum: ADMIN_INVITATION_STATUSES,
    description:
      'PENDING: the link still works. EXPIRED: the 3-day link has run out. Omit for both.',
  })
  @IsOptional()
  @IsIn(ADMIN_INVITATION_STATUSES)
  status?: AdminInvitationStatus;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
