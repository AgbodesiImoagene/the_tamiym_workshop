import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { OWNER_REASON_MAX_CHARS } from '../../moderation/moderation.constants';
import { ModerationActionDto } from './moderation-action.dto';

/**
 * TTW-394: design decision. Adds the reason the owner reads in the rejection e-mail, apart from
 * the internal `notes`.
 */
export class DesignModerationActionDto extends ModerationActionDto {
  @ApiProperty({
    description:
      'Reason shown to the owner of the design in the rejection e-mail. Required when status is ' +
      'REJECTED, refused otherwise. Never put internal remarks here: they go in `notes`. ' +
      'Refused (400) when it contains scores or category labels. Line breaks become spaces.',
    type: String,
    required: false,
    maxLength: OWNER_REASON_MAX_CHARS,
    example: 'The logo on the front belongs to another brand.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @ValidateIf(
    (o: DesignModerationActionDto) =>
      o.status === 'REJECTED' || o.reasonForOwner !== undefined,
  )
  @IsNotEmpty()
  @IsString()
  @MaxLength(OWNER_REASON_MAX_CHARS)
  reasonForOwner?: string;
}
