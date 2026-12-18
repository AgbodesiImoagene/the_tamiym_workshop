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
import { AccountDeletionService } from '../account-deletion/account-deletion.service';
import {
  DeletedUsersPageDto,
  DeleteUserDto,
  DeleteUserResultDto,
  ListDeletedUsersQueryDto,
  RestoreUserResultDto,
} from './dto/admin-user-deletion.dto';

/** TTW-342. Declared before `AdminUsersController`, so its `:id` route never takes `deleted`. */
@ApiTags('Admin')
@Controller('admin/users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminUserDeletionController {
  constructor(private readonly deletions: AccountDeletionService) {}

  @Get('deleted')
  @RequirePermission('users.delete')
  @ApiOperation({
    summary: 'Deleted accounts that are not erased yet (admin)',
    description: 'The closest to erasure first.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, type: DeletedUsersPageDto })
  @ApiResponse({ status: 400, description: 'Invalid page or limit' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  list(@Query() query: ListDeletedUsersQueryDto): Promise<DeletedUsersPageDto> {
    return this.deletions.listDeleted(query);
  }

  @Post(':id/delete')
  @RequirePermission('users.delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete a customer or organiser account (admin)',
    description:
      'TTW-342: blocks sign-in and revokes every session. The data is kept and the account can be restored for 90 days; a scheduled task then anonymises it and erases the files no order or sold campaign needs.',
  })
  @ApiParam({ name: 'id', description: 'User id' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, type: DeleteUserResultDto })
  @ApiResponse({
    status: 400,
    description: 'Invalid reason, or your own account',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({
    status: 404,
    description: 'Unknown id, erased account or admin account',
  })
  @ApiResponse({
    status: 409,
    description:
      'Already deleted, an erasure request is in progress, or open orders, campaigns, payouts or money owed',
  })
  remove(
    @Param('id') id: string,
    @Body() dto: DeleteUserDto,
    @CurrentUser() user: RequestUser,
  ): Promise<DeleteUserResultDto> {
    return this.deletions.remove(user, id, dto.reason);
  }

  @Post(':id/restore')
  @RequirePermission('users.delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Restore a deleted account (admin)',
    description:
      'TTW-342: gives back the status the account had. Sessions stay revoked: the person signs in again.',
  })
  @ApiParam({ name: 'id', description: 'User id' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, type: RestoreUserResultDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'No deleted account with this id' })
  @ApiResponse({
    status: 409,
    description: 'The 90 days are over, or the account is already erased',
  })
  restore(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): Promise<RestoreUserResultDto> {
    return this.deletions.restore(user, id);
  }
}
