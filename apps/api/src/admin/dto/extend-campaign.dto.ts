import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601 } from 'class-validator';

export class ExtendCampaignDto {
  @ApiProperty({
    description:
      'New end date (ISO 8601). It must be in the future and later than the current end date.',
    example: '2027-03-31T23:59:59.000Z',
  })
  @IsISO8601({ strict: true })
  endDate!: string;
}
