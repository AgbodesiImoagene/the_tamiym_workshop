import {
  Controller,
  Get,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiParam,
} from '@nestjs/swagger';
import { DesignsService } from '../designs/designs.service';
import { DesignModerationActionDto } from '../designs/dto/design-moderation-action.dto';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../generated/prisma/enums';

import { ListModerationQueryDto } from './dto/admin-moderation-list.dto';
import { ApiPaginatedResponse } from '../common/pagination';
import { AdminDesignListItemDto } from './dto/admin-design-list-item.dto';

@ApiTags('Admin')
@Controller('admin/designs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@RequirePermission('moderation.manage')
@ApiResponse({
  status: 403,
  description: 'Forbidden: the admin role does not hold moderation.manage',
})
export class AdminDesignsController {
  constructor(private readonly designsService: DesignsService) {}

  @Get()
  @ApiOperation({
    summary: 'List designs by moderation status, one page at a time (admin)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiPaginatedResponse(AdminDesignListItemDto, 'One page of designs')
  @ApiResponse({ status: 400, description: 'Invalid page, limit or filter' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async findAll(@Query() query: ListModerationQueryDto) {
    return this.designsService.findAllByModerationStatus(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get design detail (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Design ID' })
  @ApiResponse({ status: 200, description: 'Design detail' })
  @ApiResponse({ status: 404, description: 'Design not found' })
  async findOne(@Param('id') id: string) {
    return this.designsService.adminFindOne(id);
  }

  @Patch(':id/moderation')
  @ApiOperation({ summary: 'Update design moderation status (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Design ID' })
  @ApiResponse({ status: 200, description: 'Design moderation updated' })
  @ApiResponse({
    status: 400,
    description:
      'reasonForOwner missing on a rejection, sent with another status, or not safe to show the owner',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Design not found' })
  async updateModeration(
    @CurrentUser() actor: RequestUser,
    @Param('id') id: string,
    @Body() dto: DesignModerationActionDto,
  ) {
    return this.designsService.updateModeration(
      id,
      dto.status,
      dto.notes,
      actor.id,
      dto.reasonForOwner,
    );
  }
}
