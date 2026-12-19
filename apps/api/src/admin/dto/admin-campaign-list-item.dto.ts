import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CampaignStatus, ModerationStatus } from '../../generated/prisma/enums';

/** One row of `GET /admin/campaigns` (the detail route returns the full campaign). */
export class AdminCampaignListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ enum: CampaignStatus, enumName: 'CampaignStatus' })
  status!: CampaignStatus;
  @ApiProperty({ enum: ModerationStatus, enumName: 'ModerationStatus' })
  moderationStatus!: ModerationStatus;
  @ApiPropertyOptional({ nullable: true, type: String })
  moderationNotes?: string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  rejectionReason?: string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  payoutModeOverride?: string | null;
  @ApiProperty() currency!: string;
  @ApiPropertyOptional({ nullable: true, description: 'Decimal amount' })
  goalAmount?: string | null;
  @ApiPropertyOptional({ nullable: true, description: 'Decimal amount' })
  currentAmount?: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Organiser: id, email, firstName, lastName',
  })
  organizer!: Record<string, unknown>;
  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description: 'Products with their design moderation status',
  })
  products!: unknown[];
}
