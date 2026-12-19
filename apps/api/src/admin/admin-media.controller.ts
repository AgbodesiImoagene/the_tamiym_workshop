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
import { MediaService } from '../media/media.service';
import { ModerationActionDto } from '../designs/dto/moderation-action.dto';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../generated/prisma/enums';

import { ListModerationQueryDto } from './dto/admin-moderation-list.dto';
import { ApiPaginatedResponse } from '../common/pagination';
import { AdminMediaListItemDto } from './dto/admin-media-list-item.dto';

@ApiTags('Admin')
@Controller('admin/media')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@RequirePermission('moderation.manage')
@ApiResponse({
  status: 403,
  description: 'Forbidden: the admin role does not hold moderation.manage',
})
export class AdminMediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Get()
  @ApiOperation({ summary: 'List media assets by moderation status (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiPaginatedResponse(AdminMediaListItemDto, 'One page of media assets')
  @ApiResponse({ status: 400, description: 'Invalid page, limit or filter' })
  async findAll(@Query() query: ListModerationQueryDto) {
    return this.mediaService.adminFindAll(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get media asset detail (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Media asset ID' })
  @ApiResponse({ status: 200, description: 'Media asset detail' })
  @ApiResponse({ status: 404, description: 'Not found' })
  async findOne(@Param('id') id: string) {
    return this.mediaService.adminFindOne(id);
  }

  @Patch(':id/moderation')
  @ApiOperation({ summary: 'Update media asset moderation status (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Media asset ID' })
  @ApiResponse({ status: 200, description: 'Moderation status updated' })
  @ApiResponse({ status: 404, description: 'Not found' })
  async updateModeration(
    @CurrentUser() actor: RequestUser,
    @Param('id') id: string,
    @Body() dto: ModerationActionDto,
  ) {
    return this.mediaService.adminUpdateModeration(
      id,
      dto.status,
      dto.notes,
      actor.id,
    );
  }
}
