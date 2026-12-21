import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiParam,
  ApiBody,
  ApiForbiddenResponse,
} from '@nestjs/swagger';
import { CampaignsService } from '../fundraising/campaigns.service';
import { AdminCampaignDetailResponseDto } from '../fundraising/dto/admin-campaign-detail-response.dto';
import { UpdateCampaignStatusDto } from './dto/update-campaign-status.dto';
import { UpdateCampaignPayoutPolicyDto } from './dto/update-campaign-payout-policy.dto';
import { RejectCampaignDto } from './dto/reject-campaign.dto';
import {
  ListAdminCampaignOptionsQueryDto,
  ListAdminCampaignsQueryDto,
} from './dto/list-admin-campaigns-query.dto';
import { AdminCampaignListItemDto } from './dto/admin-campaign-list-item.dto';
import { ApiPaginatedResponse } from '../common/pagination';
import { ExtendCampaignDto } from './dto/extend-campaign.dto';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../generated/prisma/enums';
import { FundraisingEnabledGuard } from '../common/fundraising-enabled.guard';

@ApiTags('Admin')
@Controller('admin/campaigns')
@UseGuards(FundraisingEnabledGuard, JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminCampaignsController {
  constructor(private readonly campaignsService: CampaignsService) {}

  /**
   * List campaigns, optionally filtered by status.
   * Use status=REVIEW to pull the human moderation review queue.
   */
  @Get()
  @ApiOperation({ summary: 'List campaigns, one page at a time (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiPaginatedResponse(
    AdminCampaignListItemDto,
    'One page of campaigns, newest first',
  )
  @ApiResponse({ status: 400, description: 'Invalid page, limit or filter' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async findAll(@Query() query: ListAdminCampaignsQueryDto) {
    return this.campaignsService.findAllForAdmin(query);
  }

  @Get('queue-counts')
  @ApiOperation({ summary: 'Sizes of the review, blocked and live queues' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, description: 'Queue sizes' })
  async queueCounts() {
    return this.campaignsService.adminQueueCounts();
  }

  @Get('options')
  @ApiOperation({
    summary: 'Campaign id, title and status for dropdowns (not paged, capped)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, description: 'Campaign options' })
  async options(@Query() query: ListAdminCampaignOptionsQueryDto) {
    return this.campaignsService.adminOptions(query.status);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get full campaign detail for admin review' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiResponse({
    status: 200,
    description:
      'Campaign detail with organizer, offers (product image, design, selling prices) and readiness',
    type: AdminCampaignDetailResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  async findOne(@Param('id') id: string) {
    return this.campaignsService.adminFindOne(id);
  }

  /**
   * Activate a campaign from REVIEW → ACTIVE.
   * Server readiness matrix must return zero activate blockers; designs APPROVED, products ACTIVE, etc.
   */
  @Post(':id/activate')
  @RequirePermission('campaigns.review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Activate campaign after review (REVIEW → ACTIVE)',
    description:
      'Requires TTW-034 activate readiness (approved designs, active products, sellable variants, future end date, valid priced offers). Stamps approvedRevision from draftRevision. Future startDate yields ACTIVE scheduled (not yet public until start).',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiResponse({ status: 200, description: 'Campaign activated' })
  @ApiResponse({
    status: 400,
    description:
      'Not in REVIEW status, or readiness blockers (stable CAMPAIGN_READINESS_* codes)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  async activate(@Param('id') id: string, @CurrentUser() user: RequestUser) {
    return this.campaignsService.activateForAdmin(id, user.id, user.role);
  }

  /**
   * Resume a paused campaign (PAUSED → ACTIVE) when approved revision still matches.
   */
  @Post(':id/resume')
  @RequirePermission('campaigns.review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Resume paused campaign (PAUSED → ACTIVE)',
    description:
      'Requires approvedRevision === draftRevision and zero activate-equivalent readiness blockers. Notifies the organiser.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiResponse({ status: 200, description: 'Campaign resumed' })
  @ApiResponse({
    status: 400,
    description:
      'Not PAUSED, revision mismatch, or readiness blockers (stable CAMPAIGN_READINESS_* codes)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  async resume(@Param('id') id: string, @CurrentUser() user: RequestUser) {
    return this.campaignsService.resumeForAdmin(id, user.id, user.role);
  }

  /**
   * Extend a campaign: a later end date, reopening an ENDED campaign (ENDED → ACTIVE).
   */
  @Post(':id/extend')
  @RequirePermission('campaigns.review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Extend a campaign with a later end date',
    description:
      'ACTIVE or ENDED campaigns only. The new end date must be in the future and later than the current one. An ENDED campaign goes back to ACTIVE when it passes the same readiness checks as a resume.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiBody({ type: ExtendCampaignDto })
  @ApiResponse({ status: 200, description: 'Campaign extended' })
  @ApiResponse({
    status: 400,
    description:
      'Not ACTIVE or ENDED, invalid or not-later end date, revision mismatch, or readiness blockers (stable CAMPAIGN_READINESS_* codes)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  async extend(
    @Param('id') id: string,
    @Body() dto: ExtendCampaignDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.campaignsService.extendForAdmin(
      id,
      dto.endDate,
      user.id,
      user.role,
    );
  }

  /**
   * Reject a campaign from REVIEW → DRAFT with a reason visible to the organiser.
   * The organiser may then edit and resubmit for review.
   */
  @Post(':id/reject')
  @RequirePermission('campaigns.review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reject campaign after review (REVIEW → DRAFT)',
    description:
      'Returns the campaign to DRAFT with a rejection reason shown to the organiser.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiBody({ type: RejectCampaignDto })
  @ApiResponse({
    status: 200,
    description: 'Campaign rejected and returned to DRAFT',
  })
  @ApiResponse({ status: 400, description: 'Not in REVIEW status' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  async reject(
    @Param('id') id: string,
    @Body() dto: RejectCampaignDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.campaignsService.rejectForAdmin(
      id,
      dto.rejectionReason,
      dto.notes,
      user.id,
      user.role,
    );
  }

  /**
   * General status update (DISABLED / PAUSED / ENDED transitions only).
   * Use /activate and /reject for the REVIEW → ACTIVE/DRAFT flow.
   */
  @Patch(':id/status')
  @RequirePermission('campaigns.review')
  @ApiOperation({
    summary: 'Update campaign status (admin)',
    description:
      'For DISABLED, PAUSED, or ENDED transitions only. Use /activate and /reject for the review flow.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiResponse({ status: 200, description: 'Campaign status updated' })
  @ApiResponse({ status: 400, description: 'Invalid status transition' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateCampaignStatusDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.campaignsService.updateStatusForAdmin(
      id,
      dto.status,
      user.id,
      user.role,
    );
  }

  @Patch(':id/payout-policy')
  @RequirePermission('payouts.approve')
  @ApiForbiddenResponse({
    description: 'Missing the payouts.approve permission',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Set or clear campaign payout mode override (admin only)',
    description:
      'Organizers cannot change payout mode. Send payoutModeOverride: null to use site default only.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiResponse({ status: 200, description: 'Campaign payout policy updated' })
  @ApiResponse({
    status: 400,
    description:
      'Invalid payoutModeOverride value (must be MANUAL, AUTO_APPROVAL_REQUIRED, AUTO_EXECUTE, or null)',
  })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  async updatePayoutPolicy(
    @CurrentUser() actor: RequestUser,
    @Param('id') id: string,
    @Body() dto: UpdateCampaignPayoutPolicyDto,
  ) {
    return this.campaignsService.updatePayoutPolicyForAdmin(
      id,
      dto.payoutModeOverride,
      actor.id,
    );
  }
}
