import { ApiProperty } from '@nestjs/swagger';

/** One campaign of `GET /campaigns` (the organiser's own). */
export class CustomerCampaignListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

/** `GET /campaigns/summary`: the fundraiser header figures. */
export class CustomerCampaignSummaryDto {
  @ApiProperty() total!: number;
  @ApiProperty({ description: 'Sum of the amounts raised, in `currency`' })
  totalRaised!: number;
  @ApiProperty() currency!: string;
}
