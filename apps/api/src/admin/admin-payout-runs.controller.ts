import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiParam,
  ApiQuery,
  ApiForbiddenResponse,
} from '@nestjs/swagger';
import { PayoutRunsService } from '../payouts/payout-runs.service';
import { CreatePayoutRunDto } from './dto/create-payout-run.dto';
import { ListPayoutRunsQueryDto } from './dto/list-payout-runs-query.dto';
import { AdminPayoutRunListItemDto } from './dto/admin-payout-run-list-item.dto';
import { ApiPaginatedResponse } from '../common/pagination';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { UserRole } from '../generated/prisma/enums';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { FundraisingEnabledGuard } from '../common/fundraising-enabled.guard';

@ApiTags('Admin')
@Controller('admin/payout-runs')
@UseGuards(FundraisingEnabledGuard, JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminPayoutRunsController {
  constructor(private readonly payoutRunsService: PayoutRunsService) {}

  @Get('preview')
  @RequirePermission('payouts.view')
  @ApiForbiddenResponse({ description: 'Missing the payouts.view permission' })
  @ApiOperation({
    summary: 'Preview eligible campaigns and totals for a payout run',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiQuery({
    name: 'cutoffAt',
    required: false,
    description: 'ISO date for settlement cutoff',
  })
  @ApiResponse({
    status: 200,
    description: 'Preview with line items and total',
  })
  async preview(@Query('cutoffAt') cutoffAt?: string) {
    let asOf: Date | undefined;
    if (cutoffAt) {
      asOf = new Date(cutoffAt);
      if (isNaN(asOf.getTime())) {
        throw new BadRequestException(
          'cutoffAt must be a valid ISO 8601 date string',
        );
      }
    }
    return this.payoutRunsService.previewPayoutRun(asOf);
  }

  @Post()
  @RequirePermission('payouts.prepare')
  @ApiForbiddenResponse({
    description: 'Missing the payouts.prepare permission',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a payout run (DRAFT) from eligible balances',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 201, description: 'Payout run created' })
  @ApiResponse({ status: 400, description: 'No eligible campaigns' })
  async create(
    @Body() dto: CreatePayoutRunDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.payoutRunsService.createPayoutRun(
      new Date(dto.scheduledFor),
      new Date(dto.cutoffAt),
      dto.mode,
      user.id,
    );
  }

  @Get()
  @RequirePermission('payouts.view')
  @ApiForbiddenResponse({ description: 'Missing the payouts.view permission' })
  @ApiOperation({ summary: 'List payout runs, one page at a time' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiPaginatedResponse(AdminPayoutRunListItemDto, 'One page of payout runs')
  @ApiResponse({ status: 400, description: 'Invalid page, limit or filter' })
  async list(@Query() query: ListPayoutRunsQueryDto) {
    return this.payoutRunsService.listPayoutRuns(query);
  }

  @Get(':id')
  @RequirePermission('payouts.view')
  @ApiForbiddenResponse({ description: 'Missing the payouts.view permission' })
  @ApiOperation({ summary: 'One payout run with its payouts' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, description: 'The payout run' })
  @ApiResponse({ status: 404, description: 'Run not found' })
  async findOne(@Param('id') id: string) {
    return this.payoutRunsService.getPayoutRun(id);
  }

  @Post(':id/approve')
  @RequirePermission('payouts.approve')
  @ApiForbiddenResponse({
    description: 'Missing the payouts.approve permission',
  })
  @ApiOperation({ summary: 'Approve a payout run (DRAFT -> APPROVED)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, description: 'Run approved' })
  @ApiResponse({ status: 404, description: 'Run not found' })
  async approve(@Param('id') id: string, @CurrentUser() user: RequestUser) {
    return this.payoutRunsService.approvePayoutRun(id, user.id);
  }

  @Post(':id/execute')
  @RequirePermission('payouts.approve')
  @ApiForbiddenResponse({
    description: 'Missing the payouts.approve permission',
  })
  @ApiOperation({
    summary: 'Execute an approved payout run (call Paystack for each payout)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, description: 'Execution started or completed' })
  @ApiResponse({ status: 404, description: 'Run not found' })
  async execute(@Param('id') id: string) {
    return this.payoutRunsService.executePayoutRun(id);
  }

  @Post('payouts/:payoutId/retry')
  @RequirePermission('payouts.approve')
  @ApiForbiddenResponse({
    description: 'Missing the payouts.approve permission',
  })
  @ApiOperation({
    summary:
      'Retry a failed payout in a run (creates a new payout row; TTW-011)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'payoutId' })
  @ApiResponse({
    status: 200,
    description: 'New payout created and executed; returns the new payout id',
  })
  @ApiResponse({
    status: 400,
    description: 'Payout not failed or not in a run',
  })
  @ApiResponse({ status: 404, description: 'Payout not found' })
  async retryPayout(@Param('payoutId') payoutId: string) {
    return this.payoutRunsService.retryPayout(payoutId);
  }
}
