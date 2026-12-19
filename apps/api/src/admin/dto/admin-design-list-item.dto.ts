import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ModerationStatus } from '../../generated/prisma/enums';

/** One row of `GET /admin/designs`. */
export class AdminDesignListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ModerationStatus, enumName: 'ModerationStatus' })
  moderationStatus!: ModerationStatus;
  @ApiPropertyOptional({ nullable: true, type: String })
  moderationNotes?: string | null;
  @ApiPropertyOptional({ nullable: true, type: String })
  thumbnailUrl?: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Owner: id, email, firstName, lastName',
  })
  user!: Record<string, unknown>;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Product: id, name, slug',
  })
  product!: Record<string, unknown>;
}
