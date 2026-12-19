import { ApiPropertyOptional } from '@nestjs/swagger';
import { PageQueryDto } from '../../common/pagination';
import { IsIn, IsOptional, IsString } from 'class-validator';

export const ADMIN_INVITATION_STATUSES = ['PENDING', 'EXPIRED'] as const;
export type AdminInvitationStatus = (typeof ADMIN_INVITATION_STATUSES)[number];

/** TTW-318: query of `GET /admin/admin-invitations/page`. */
export class ListAdminInvitationsPageQueryDto extends PageQueryDto {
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
}
