import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ModerationStatus } from '../../generated/prisma/enums';

export class ResolveAppealDto {
  @ApiProperty({ enum: ['UPHELD', 'OVERTURNED'] })
  @IsIn(['UPHELD', 'OVERTURNED'])
  resolution!: 'UPHELD' | 'OVERTURNED';

  @ApiPropertyOptional({
    enum: [
      ModerationStatus.APPROVED,
      ModerationStatus.REJECTED,
      ModerationStatus.FLAGGED,
    ],
    description: 'When OVERTURNED, optional new outcome (defaults to APPROVED)',
  })
  @IsOptional()
  @IsEnum(ModerationStatus)
  status?: ModerationStatus;

  @ApiProperty({
    description:
      'Reviewer reason, required (TTW-392). Internal: not returned to owners',
    maxLength: 4000,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  notes!: string;

  @ApiPropertyOptional({
    description: 'Optional customer-safe explanation override',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  customerExplanation?: string;
}
