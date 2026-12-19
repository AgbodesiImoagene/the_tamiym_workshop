import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class AdminCampaignOrganizerDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'organiser@example.com' }) email!: string;
  @ApiProperty({ nullable: true, type: String }) firstName!: string | null;
  @ApiProperty({ nullable: true, type: String }) lastName!: string | null;
}

class AdminCampaignOfferProductDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'Classic Tee' }) name!: string;
  @ApiProperty({ example: 'classic-tee' }) slug!: string;
  @ApiProperty({ example: 'ACTIVE' }) status!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Thumbnail of the product (THUMB derivative of its THUMBNAIL image), or null when it has none.',
  })
  thumbnailUrl!: string | null;
}

class AdminCampaignOfferDesignDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) thumbnailUrl!: string | null;
  @ApiProperty({ example: 'APPROVED' }) moderationStatus!: string;
  @ApiProperty({ nullable: true, type: String }) moderationNotes!:
    | string
    | null;
}

class AdminCampaignOfferPriceDto {
  @ApiProperty({ example: 'NGN' }) currency!: string;
  @ApiProperty({
    type: String,
    description: 'Decimal amount as a string, without trailing zeros',
    example: '7500',
  })
  amount!: string;
}

class AdminCampaignOfferDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: AdminCampaignOfferProductDto })
  product!: AdminCampaignOfferProductDto;
  @ApiProperty({ nullable: true, type: AdminCampaignOfferDesignDto })
  design!: AdminCampaignOfferDesignDto | null;
  @ApiProperty({ type: [AdminCampaignOfferPriceDto] })
  prices!: AdminCampaignOfferPriceDto[];
}

class AdminCampaignReadinessIssueDto {
  @ApiProperty({ example: 'NO_OFFERS' }) code!: string;
  @ApiProperty({ example: 'Add at least one product offer.' }) message!: string;
}

class AdminCampaignReadinessDto {
  @ApiProperty() ready!: boolean;
  @ApiProperty({
    enum: ['submit', 'activate', 'resume'],
    example: 'activate',
    description:
      'Which checks ran: to submit, to activate or to resume the campaign.',
  })
  phase!: string;
  @ApiProperty({ type: [AdminCampaignReadinessIssueDto] })
  blockers!: AdminCampaignReadinessIssueDto[];
  @ApiProperty({ type: [AdminCampaignReadinessIssueDto] })
  warnings!: AdminCampaignReadinessIssueDto[];
  @ApiProperty() draftRevision!: number;
  @ApiProperty({ nullable: true, type: Number }) approvedRevision!:
    | number
    | null;
}

/** Full campaign detail an admin reviews before activating, resuming, extending or rejecting. */
export class AdminCampaignDetailResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ example: 'REVIEW' }) status!: string;
  @ApiProperty({ example: 'NGN' }) currency!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) description?:
    | string
    | null;
  @ApiPropertyOptional({ nullable: true, type: String }) story?: string | null;
  @ApiPropertyOptional({ nullable: true, type: Number }) goalAmount?:
    | number
    | null;
  @ApiPropertyOptional({ nullable: true, type: Number }) currentAmount?:
    | number
    | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  startDate?: string | null;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'date-time' })
  endDate?: string | null;
  @ApiPropertyOptional({ nullable: true, type: String }) rejectionReason?:
    | string
    | null;
  @ApiPropertyOptional({ nullable: true, type: String }) moderationStatus?:
    | string
    | null;
  @ApiPropertyOptional({ nullable: true, type: String }) moderationNotes?:
    | string
    | null;
  @ApiPropertyOptional({ nullable: true, type: String }) payoutModeOverride?:
    | string
    | null;
  @ApiProperty({ nullable: true, type: Number }) approvedRevision!:
    | number
    | null;
  @ApiProperty() draftRevision!: number;
  @ApiProperty() readinessPolicyVersion!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
  @ApiProperty({ type: AdminCampaignOrganizerDto })
  organizer!: AdminCampaignOrganizerDto;
  @ApiProperty({ type: [AdminCampaignOfferDto] })
  products!: AdminCampaignOfferDto[];
  @ApiProperty({ type: AdminCampaignReadinessDto })
  readiness!: AdminCampaignReadinessDto;
}
