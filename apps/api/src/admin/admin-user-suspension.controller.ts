import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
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
import { AdminUserSuspensionService } from './admin-user-suspension.service';
import {
  ReinstateUserDto,
  ReleaseFrozenDto,
  ReleaseResultDto,
  SuspendUserDto,
  SuspensionOverviewDto,
} from './dto/admin-user-suspension.dto';

const NOT_FOUND = 'Unknown id, deleted account or admin account';

@ApiTags('Admin')
@Controller('admin/users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminUserSuspensionController {
  constructor(private readonly suspensions: AdminUserSuspensionService) {}

  @Get(':id/suspension')
  @RequirePermission('users.manage')
  @ApiOperation({
    summary: 'Open business and suspension state of an account (admin)',
    description:
      'TTW-111: what a suspension would freeze, and what an earlier one froze and has not been restarted.',
  })
  @ApiParam({ name: 'id', description: 'User id' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, type: SuspensionOverviewDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: NOT_FOUND })
  overview(@Param('id') id: string): Promise<SuspensionOverviewDto> {
    return this.suspensions.overview(id);
  }

  @Post(':id/suspend')
  @RequirePermission('users.manage')
  @ApiOperation({
    summary: 'Suspend a customer or organiser (admin)',
    description:
      'TTW-111: revokes every session, pauses active campaigns, cancels payout run lines that were not sent, blocks approval of manual adjustments and, with FREEZE, holds paid unshipped orders. A transfer already with Paystack is not recalled.',
  })
  @ApiParam({ name: 'id', description: 'User id' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 201, type: SuspensionOverviewDto })
  @ApiResponse({ status: 400, description: 'Invalid reason or order choice' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: NOT_FOUND })
  @ApiResponse({ status: 409, description: 'Already suspended' })
  suspend(
    @Param('id') id: string,
    @Body() dto: SuspendUserDto,
    @CurrentUser() user: RequestUser,
  ): Promise<SuspensionOverviewDto> {
    return this.suspensions.suspend(user, id, dto);
  }

  @Post(':id/reinstate')
  @RequirePermission('users.manage')
  @ApiOperation({
    summary: 'Lift a suspension (admin)',
    description:
      'TTW-111: the account can sign in again. Only the listed campaigns and orders restart; campaigns go through the usual resume checks and need `campaigns.review`.',
  })
  @ApiParam({ name: 'id', description: 'User id' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 201, type: ReleaseResultDto })
  @ApiResponse({ status: 400, description: 'Invalid reason or list' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: NOT_FOUND })
  @ApiResponse({ status: 409, description: 'Not suspended' })
  reinstate(
    @Param('id') id: string,
    @Body() dto: ReinstateUserDto,
    @CurrentUser() user: RequestUser,
  ): Promise<ReleaseResultDto> {
    return this.suspensions.reinstate(user, id, dto);
  }

  @Post(':id/release')
  @RequirePermission('users.manage')
  @ApiOperation({
    summary: 'Restart what an earlier suspension left frozen (admin)',
  })
  @ApiParam({ name: 'id', description: 'User id' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 201, type: ReleaseResultDto })
  @ApiResponse({ status: 400, description: 'Invalid list' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: NOT_FOUND })
  @ApiResponse({ status: 409, description: 'The account is still suspended' })
  release(
    @Param('id') id: string,
    @Body() dto: ReleaseFrozenDto,
    @CurrentUser() user: RequestUser,
  ): Promise<ReleaseResultDto> {
    return this.suspensions.release(user, id, dto);
  }
}
