import { ApiProperty } from '@nestjs/swagger';
import { ModerationStatus } from '../../generated/prisma/enums';

/** One row of `GET /admin/media`: the asset with its derivatives and first owner. */
export class AdminMediaListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() scanStatus!: string;
  @ApiProperty({ enum: ModerationStatus, enumName: 'ModerationStatus' })
  moderationStatus!: ModerationStatus;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}
