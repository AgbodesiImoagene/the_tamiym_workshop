import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../generated/prisma/enums';
import { ListAppealsQueryDto } from '../moderation/dto/list-appeals-query.dto';
import { ModerationAppealsAdminService } from '../moderation/moderation-appeals-admin.service';
import { ResolveAppealDto } from '../moderation/dto/resolve-appeal.dto';
import { ModerationDecisionService } from '../moderation/moderation-decision.service';

@ApiTags('Admin')
@Controller('admin/moderation/appeals')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@RequirePermission('moderation.manage')
@ApiResponse({
  status: 403,
  description: 'Forbidden: the admin role does not hold moderation.manage',
})
export class AdminModerationAppealsController {
  constructor(
    private readonly decisions: ModerationDecisionService,
    private readonly reads: ModerationAppealsAdminService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List moderation appeals (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description:
      'One page of appeals, oldest first, with owner and moderated item ({ items, total, page, limit, totalPages })',
  })
  list(@Query() query: ListAppealsQueryDto) {
    return this.reads.list(query);
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Get appeal detail: owner, moderated item, decision history and internal evidence',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Appeal ID' })
  @ApiResponse({ status: 200, description: 'Appeal detail' })
  @ApiResponse({ status: 404, description: 'Not found' })
  get(@Param('id') id: string) {
    return this.reads.get(id);
  }

  @Post(':id/resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Resolve a PENDING appeal (UPHELD or OVERTURNED)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Appeal ID' })
  @ApiResponse({ status: 200, description: 'Appeal resolved' })
  @ApiResponse({
    status: 403,
    description: 'Reviewer independence violation',
  })
  resolve(
    @CurrentUser() actor: RequestUser,
    @Param('id') id: string,
    @Body() dto: ResolveAppealDto,
  ) {
    return this.decisions.resolveAppeal(actor.id, id, dto);
  }
}
