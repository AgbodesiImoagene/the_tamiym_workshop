import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsOptionalQueryBoolean } from '../../common/boolean-fields.decorator';
import { PageQueryDto } from '../../common/pagination';
import { CampaignStatus } from '../../generated/prisma/enums';

export const ADMIN_CAMPAIGN_QUEUES = ['review', 'blocked', 'live'] as const;
export type AdminCampaignQueue = (typeof ADMIN_CAMPAIGN_QUEUES)[number];

/** TTW-355: query of `GET /admin/campaigns`. */
export class ListAdminCampaignsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: CampaignStatus, enumName: 'CampaignStatus' })
  @IsOptional()
  @IsIn(Object.values(CampaignStatus))
  status?: CampaignStatus;

  @ApiPropertyOptional({
    enum: ADMIN_CAMPAIGN_QUEUES,
    description:
      'Moderation queue: review (status REVIEW), blocked (a design not approved, or the campaign flagged or rejected), live (ACTIVE)',
  })
  @IsOptional()
  @IsIn(ADMIN_CAMPAIGN_QUEUES)
  queue?: AdminCampaignQueue;

  @ApiPropertyOptional({
    description:
      'Only campaigns that need an admin: REVIEW, PAUSED or DISABLED',
  })
  @IsOptionalQueryBoolean()
  attention?: boolean;

  @ApiPropertyOptional({
    description: 'Title, slug, organiser email or name substring',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

/** TTW-355: query of `GET /admin/campaigns/options`. */
export class ListAdminCampaignOptionsQueryDto {
  @ApiPropertyOptional({ enum: CampaignStatus, enumName: 'CampaignStatus' })
  @IsOptional()
  @IsIn(Object.values(CampaignStatus))
  status?: CampaignStatus;
}
