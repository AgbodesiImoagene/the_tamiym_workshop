import {
  Body,
  Controller,
  Delete,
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
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { AdminUserThrottlerGuard } from '../auth/guards/admin-user-throttler.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { AdminInvitationsService } from '../auth/admin-invitations.service';
import { UserRole } from '../generated/prisma/enums';
import {
  ADMIN_INVITATION_THROTTLE_LIMIT,
  ADMIN_INVITATION_THROTTLE_TTL_MS,
} from '../constants';
import { CreateAdminInvitationDto } from './dto/create-admin-invitation.dto';
import { ListAdminInvitationsPageQueryDto } from './dto/list-admin-invitations-page-query.dto';

const INVITATION_SCHEMA = {
  type: 'object',
  required: [
    'id',
    'email',
    'firstName',
    'lastName',
    'reason',
    'expiresAt',
    'createdAt',
    'invitedBy',
    'adminRole',
  ] as string[],
  properties: {
    id: { type: 'string' },
    email: { type: 'string', example: 'new.admin@example.com' },
    firstName: { type: 'string' },
    lastName: { type: 'string' },
    reason: { type: 'string' },
    expiresAt: { type: 'string', format: 'date-time' },
    createdAt: {
      type: 'string',
      format: 'date-time',
      description: 'When the latest invitation to this address was sent.',
    },
    adminRole: {
      type: 'object',
      nullable: true,
      description: 'Role the invitee receives on acceptance',
      properties: { id: { type: 'string' }, name: { type: 'string' } },
    },
    invitedBy: {
      type: 'object',
      nullable: true,
      properties: {
        id: { type: 'string' },
        firstName: { type: 'string' },
        lastName: { type: 'string' },
      },
    },
  },
} as const;

/**
 * TTW-315: invite a new admin by email. The invitee has no account until they accept (the
 * public `POST /auth/admin/accept-invitation`). Who may call these routes is decided in one
 * place, the permission `admins.invite` (TTW-317). See docs/admin-invitation-policy.md.
 */
@ApiTags('Admin')
@Controller('admin/admin-invitations')
@UseGuards(JwtAuthGuard, RolesGuard, AdminUserThrottlerGuard)
@Roles(UserRole.ADMIN)
@RequirePermission('admins.invite')
export class AdminInvitationsController {
  constructor(private readonly invitations: AdminInvitationsService) {}

  @Post()
  @Throttle({
    default: {
      limit: ADMIN_INVITATION_THROTTLE_LIMIT,
      ttl: ADMIN_INVITATION_THROTTLE_TTL_MS,
    },
  })
  @ApiOperation({
    summary: 'Invite a new admin by email',
    description:
      'Emails a single-use link (valid 3 days) to an address that has no account. Inviting an address that already has a pending invitation replaces it: the older link stops working at once (resend). Limits: 10 invitations per hour per admin, one invitation per address per minute, 20 pending in total. The token is never returned.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiBody({ type: CreateAdminInvitationDto })
  @ApiResponse({
    status: 201,
    description: 'Invitation created and the email queued',
    schema: INVITATION_SCHEMA,
  })
  @ApiResponse({ status: 400, description: 'Invalid body' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({
    status: 409,
    description:
      'The address already belongs to an account (any status). Invite a different address.',
  })
  @ApiResponse({
    status: 429,
    description:
      'Hourly limit, resend cooldown or pending-invitation cap reached',
  })
  create(
    @CurrentUser() actor: RequestUser,
    @Body() dto: CreateAdminInvitationDto,
  ) {
    return this.invitations.create(actor, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List pending admin invitations',
    description: 'Unexpired invitations only, newest first. No tokens.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description: 'Pending invitations',
    schema: { type: 'array', items: INVITATION_SCHEMA },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  list(@CurrentUser() actor: RequestUser) {
    return this.invitations.list(actor);
  }

  @Get('page')
  @ApiOperation({
    summary: 'List admin invitations, one page at a time',
    description:
      'The Invitations tab of the Admin team page: pending and expired invitations, newest first (ties broken by id). Searchable by email or name; `status=PENDING` or `EXPIRED` narrows it. An expired invitation can be re-sent with `POST /admin/admin-invitations` for the same address. No tokens.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description:
      'One page: `{ items, total, page, limit, totalPages }`. Items are the invitation view plus `status` (PENDING or EXPIRED).',
    schema: {
      type: 'object',
      required: ['items', 'total', 'page', 'limit', 'totalPages'],
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            required: [...INVITATION_SCHEMA.required, 'status'],
            properties: {
              ...INVITATION_SCHEMA.properties,
              status: { type: 'string', enum: ['PENDING', 'EXPIRED'] },
            },
          },
        },
        total: { type: 'integer' },
        page: { type: 'integer' },
        limit: { type: 'integer' },
        totalPages: { type: 'integer' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Invalid status, page or limit' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  listPage(
    @CurrentUser() actor: RequestUser,
    @Query() query: ListAdminInvitationsPageQueryDto,
  ) {
    return this.invitations.listPage(actor, query);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Revoke a pending admin invitation',
    description: 'Deletes the invitation. Its link stops working at once.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Invitation id' })
  @ApiResponse({ status: 204, description: 'Revoked' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({
    status: 404,
    description: 'Not found: already accepted, revoked, replaced or expired',
  })
  async revoke(
    @CurrentUser() actor: RequestUser,
    @Param('id') id: string,
  ): Promise<void> {
    await this.invitations.revoke(actor, id);
  }
}
