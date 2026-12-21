import {
  Controller,
  Delete,
  Get,
  Patch,
  Post,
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
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { UserRole } from '../generated/prisma/enums';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { AdminUsersService } from './admin-users.service';
import { UpdateAdminUserRoleDto } from './dto/update-admin-user-role.dto';
import { DeleteAdminUserQueryDto } from './dto/delete-admin-user.dto';
import { ListAdminUsersQueryDto } from './dto/list-admin-users-query.dto';
import { ListAdminUsersPageQueryDto } from './dto/list-admin-users-page-query.dto';
import { ListAdminsPageQueryDto } from './dto/list-admins-page-query.dto';
import { AdminUserDetailsDto } from './dto/admin-user-details.dto';

@ApiTags('Admin')
@Controller('admin/users')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminUsersController {
  constructor(private readonly adminUsers: AdminUsersService) {}

  @Get()
  @RequirePermission('users.view')
  @ApiOperation({ summary: 'Search users (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, description: 'Matching users' })
  @ApiResponse({ status: 400, description: 'Invalid role filter' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async search(@Query() query: ListAdminUsersQueryDto) {
    const { q, take, role, excludeRole } = query;
    const n = take !== undefined && take !== '' ? Number(take) : 50;
    return this.adminUsers.searchUsers(
      q,
      Number.isFinite(n) ? n : 50,
      role,
      excludeRole,
    );
  }

  @Get('page')
  @RequirePermission('users.view')
  @ApiOperation({
    summary: 'List customers and organisers, one page at a time (admin)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description:
      'One page, newest first: `{ items, total, page, limit, totalPages }`. Never contains ADMIN or deleted accounts. Items have the same shape as `GET /admin/users`.',
  })
  @ApiResponse({ status: 400, description: 'Invalid filter, page or limit' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async listPage(@Query() query: ListAdminUsersPageQueryDto) {
    return this.adminUsers.listUsersPage(query);
  }

  @Get('admins')
  @RequirePermission('admins.view')
  @ApiOperation({
    summary: 'List admin accounts, one page at a time (admin)',
    description:
      'The Admin team page. Only ADMIN accounts that are not deleted, newest first (ties broken by id). Searchable by email or name; filterable by ACTIVE or SUSPENDED.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description:
      'One page: `{ items, total, page, limit, totalPages }`. Items have the fields of `GET /admin/users` plus `lastLoginAt` (null when the admin has never signed in) and `mfaEnabled` (true once two-factor authentication is set up). No secret is ever returned.',
    schema: {
      type: 'object',
      required: ['items', 'total', 'page', 'limit', 'totalPages'],
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            required: [
              'id',
              'email',
              'firstName',
              'lastName',
              'role',
              'status',
              'createdAt',
              'emailVerifiedAt',
              'lastLoginAt',
              'mfaEnabled',
              'adminRole',
            ],
            properties: {
              adminRole: {
                type: 'object',
                nullable: true,
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                },
              },
              id: { type: 'string' },
              email: { type: 'string' },
              firstName: { type: 'string' },
              lastName: { type: 'string' },
              role: { type: 'string', enum: ['ADMIN'] },
              status: { type: 'string', enum: ['ACTIVE', 'SUSPENDED'] },
              createdAt: { type: 'string', format: 'date-time' },
              emailVerifiedAt: {
                type: 'string',
                format: 'date-time',
                nullable: true,
              },
              lastLoginAt: {
                type: 'string',
                format: 'date-time',
                nullable: true,
              },
              mfaEnabled: { type: 'boolean' },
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
  async listAdmins(@Query() query: ListAdminsPageQueryDto) {
    return this.adminUsers.listAdminsPage(query);
  }

  // Declared after `page` and `admins`, so `:id` never captures them.
  @Get(':id')
  @RequirePermission('users.view')
  @ApiOperation({
    summary: 'One customer or organiser account (admin)',
    description:
      'TTW-339: profile, record counts, latest organizer application and postal addresses. Never returns a password hash, token, storage key or bank data.',
  })
  @ApiParam({ name: 'id', description: 'User id' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, type: AdminUserDetailsDto })
  @ApiResponse({
    status: 404,
    description: 'Unknown id, deleted account or admin account',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async details(@Param('id') id: string): Promise<AdminUserDetailsDto> {
    return this.adminUsers.getUserDetails(id);
  }

  @Patch(':id/role')
  @RequirePermission('users.manage')
  @ApiOperation({ summary: 'Change a user role (admin)' })
  @ApiParam({ name: 'id', description: 'User id' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, description: 'Updated user' })
  @ApiResponse({
    status: 400,
    description:
      'Bad request: missing or invalid reason, the ADMIN role (refused: admins are added by invitation, POST /admin/admin-invitations), the ORGANIZER role while fundraising is switched off, or an admin account (refused: delete it with DELETE /admin/users/admins/{id})',
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async updateRole(
    @Param('id') id: string,
    @Body() dto: UpdateAdminUserRoleDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.adminUsers.setUserRole(
      user.id,
      user.role,
      id,
      dto.role,
      dto.reason,
    );
  }

  @Delete('admins/:id')
  @RequirePermission('admins.manage')
  @ApiOperation({
    summary: 'Delete an admin account (admin)',
    description:
      'TTW-320: removing an admin deletes their account. The row stays as an anonymised tombstone (audit rows keep working), the email address is freed so the person can be invited again, every session is revoked and every credential removed. Never deletes a customer or an organiser.',
  })
  @ApiParam({ name: 'id', description: 'Id of the ADMIN account to delete' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description: 'Account deleted',
    schema: {
      type: 'object',
      required: ['deleted'],
      properties: { deleted: { type: 'boolean', example: true } },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid reason (shorter than 10 characters); your own account; not an admin account; or the last admin who can sign in',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description:
      'Missing `admins.manage`, or the admin holds permissions you do not',
  })
  @ApiResponse({
    status: 404,
    description: 'Account not found or already deleted',
  })
  @ApiResponse({
    status: 409,
    description:
      'The account also holds customer data (orders, campaigns, payouts or designs), or deleting it would leave nobody able to manage roles',
  })
  async deleteAdmin(
    @Param('id') id: string,
    @Query() query: DeleteAdminUserQueryDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.adminUsers.deleteAdmin(user.id, user.role, id, query.reason);
  }

  @Post(':id/mfa/reset')
  @RequirePermission('admins.reset_mfa')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Reset ADMIN MFA (clears TOTP + recovery codes and revokes sessions)',
  })
  @ApiParam({ name: 'id', description: 'Target ADMIN user id' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description: 'MFA reset',
    schema: {
      type: 'object',
      properties: { reset: { type: 'boolean', example: true } },
    },
  })
  @ApiResponse({ status: 404, description: 'User not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async resetMfa(@Param('id') id: string, @CurrentUser() user: RequestUser) {
    return this.adminUsers.resetUserMfa(user.id, user.role, id);
  }
}
