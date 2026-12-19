import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination';
import { ModerationStatus } from '../../generated/prisma/enums';

/** TTW-355: query of the paginated designs and media moderation lists. */
export class ListModerationQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ModerationStatus, enumName: 'ModerationStatus' })
  @IsOptional()
  @IsIn(Object.values(ModerationStatus))
  status?: ModerationStatus;
}
