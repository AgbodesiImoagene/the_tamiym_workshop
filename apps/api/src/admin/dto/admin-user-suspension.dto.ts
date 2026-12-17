import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CampaignStatus,
  OrderStatus,
  PayoutStatus,
  SuspensionOrderPolicy,
} from '../../generated/prisma/enums';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

class ReasonDto {
  @ApiProperty({ minLength: 10, maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;
}

export class SuspendUserDto extends ReasonDto {
  @ApiProperty({
    enum: SuspensionOrderPolicy,
    enumName: 'SuspensionOrderPolicy',
    description:
      'What happens to already paid, unshipped orders: DELIVER keeps them going, FREEZE stops preparation and shipping.',
  })
  @IsEnum(SuspensionOrderPolicy)
  orderPolicy!: SuspensionOrderPolicy;
}

export class ReleaseFrozenDto {
  @ApiPropertyOptional({
    type: [String],
    description: 'Paused campaigns to restart. Needs `campaigns.review`.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  campaignIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Frozen orders to release',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  orderIds?: string[];
}

export class ReinstateUserDto extends ReleaseFrozenDto {
  @ApiProperty({ minLength: 10, maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;
}

export class SuspensionSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  reason!: string;

  @ApiProperty({
    enum: SuspensionOrderPolicy,
    enumName: 'SuspensionOrderPolicy',
  })
  orderPolicy!: SuspensionOrderPolicy;

  @ApiProperty({ type: String, format: 'date-time' })
  suspendedAt!: Date;
}

export class SuspensionCampaignDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ enum: CampaignStatus, enumName: 'CampaignStatus' })
  status!: CampaignStatus;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  endDate!: Date | null;
}

export class FrozenCampaignDto extends SuspensionCampaignDto {
  @ApiProperty({ description: 'False once the end date has passed' })
  resumable!: boolean;
}

export const PAYOUT_SENDING_STATES = [
  'NOT_SENT',
  'AWAITING_APPROVAL',
  'SENT',
] as const;

export class SuspensionPayoutDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  campaignTitle!: string;

  @ApiProperty({ description: 'Decimal amount in NGN' })
  amount!: string;

  @ApiProperty({ enum: PayoutStatus, enumName: 'PayoutStatus' })
  status!: PayoutStatus;

  @ApiProperty({
    enum: PAYOUT_SENDING_STATES,
    description: 'SENT: already with Paystack, cannot be recalled',
  })
  state!: (typeof PAYOUT_SENDING_STATES)[number];
}

export class SuspensionOrderDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ['PURCHASE', 'CAMPAIGN'] })
  relation!: 'PURCHASE' | 'CAMPAIGN';

  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' })
  status!: OrderStatus;

  @ApiProperty({ description: 'Decimal amount in NGN' })
  totalAmount!: string;
}

export class FrozenRecordsDto {
  @ApiProperty({ type: [FrozenCampaignDto] })
  campaigns!: FrozenCampaignDto[];

  @ApiProperty({ type: [SuspensionPayoutDto] })
  payouts!: SuspensionPayoutDto[];

  @ApiProperty({ type: [SuspensionOrderDto] })
  orders!: SuspensionOrderDto[];
}

export class SuspensionOverviewDto {
  @ApiProperty({ type: SuspensionSummaryDto, nullable: true })
  suspension!: SuspensionSummaryDto | null;

  @ApiProperty({
    type: [SuspensionCampaignDto],
    description: 'Campaigns in review, active or paused',
  })
  campaigns!: SuspensionCampaignDto[];

  @ApiProperty({ type: [SuspensionPayoutDto] })
  payouts!: SuspensionPayoutDto[];

  @ApiProperty({
    type: [SuspensionOrderDto],
    description: 'Paid orders with no parcel on its way yet',
  })
  orders!: SuspensionOrderDto[];

  @ApiProperty()
  unpaidOrderCount!: number;

  @ApiProperty({ type: FrozenRecordsDto })
  frozen!: FrozenRecordsDto;

  @ApiProperty({
    type: [String],
    description:
      'Why an organiser cannot be turned back into a customer (empty when nothing is open)',
  })
  demotionBlockers!: string[];
}

export class ReleaseFailureDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  message!: string;
}

export class ReleaseResultDto {
  @ApiProperty({ type: SuspensionOverviewDto })
  overview!: SuspensionOverviewDto;

  @ApiProperty({ type: [String], description: 'Restarted campaign ids' })
  resumed!: string[];

  @ApiProperty({ type: [ReleaseFailureDto] })
  failed!: ReleaseFailureDto[];
}
