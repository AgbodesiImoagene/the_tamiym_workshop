import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination';
import { ModerationAppealStatus } from '../../generated/prisma/enums';

/** TTW-392: query of `GET /admin/moderation/appeals`. */
export class ListAppealsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    enum: ModerationAppealStatus,
    enumName: 'ModerationAppealStatus',
  })
  @IsOptional()
  @IsEnum(ModerationAppealStatus)
  status?: ModerationAppealStatus;
}
