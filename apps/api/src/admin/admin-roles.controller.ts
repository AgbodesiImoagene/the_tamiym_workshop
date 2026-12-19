import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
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
import { AdminRolesService } from './admin-roles.service';
import { ListAdminNamedQueryDto } from './dto/list-admin-catalog-query.dto';
import { ApiPaginatedResponse } from '../common/pagination';
import {
  AssignAdminRoleDto,
  CreateAdminRoleDto,
  UpdateAdminRoleDto,
  AdminRoleViewDto,
} from './dto/admin-role.dto';

/** TTW-317: admin roles and permissions. See docs/admin-roles-and-permissions-policy.md. */
@ApiTags('Admin')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@ApiBearerAuth('JWT-auth')
@ApiCookieAuth('access_token')
export class AdminRolesController {
  constructor(private readonly roles: AdminRolesService) {}

  @Get('me/permissions')
  @ApiOperation({
    summary: 'Permissions of the signed-in admin',
    description:
      'Read from the database on each call. Used by the admin app to hide what the admin cannot do; the API enforces it regardless.',
  })
  @ApiResponse({ status: 200, description: '`{ permissions: string[] }`' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  myPermissions(@CurrentUser() actor: RequestUser) {
    return this.roles.myPermissions(actor);
  }

  @Get('roles/permissions')
  @ApiOperation({ summary: 'List every permission code and its meaning' })
  @ApiResponse({ status: 200, description: '`[{ code, description }]`' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  permissionCatalogue() {
    return this.roles.catalogue();
  }

  @Get('roles')
  @ApiOperation({ summary: 'List admin roles, one page at a time' })
  @ApiPaginatedResponse(
    AdminRoleViewDto,
    'One page of roles, system roles first',
  )
  @ApiResponse({ status: 400, description: 'Invalid page, limit or filter' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  listPage(@Query() query: ListAdminNamedQueryDto) {
    return this.roles.listPage(query);
  }

  @Get('roles/options')
  @ApiOperation({
    summary: 'Every admin role with its permissions (not paged)',
    description:
      'The team screens need every role to decide who may give or change which role.',
  })
  @ApiResponse({ status: 200, description: 'Roles, system roles first' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  list() {
    return this.roles.list();
  }

  @Post('roles')
  @RequirePermission('roles.manage')
  @ApiOperation({
    summary: 'Create an admin role',
    description: 'You can only grant permissions you hold yourself.',
  })
  @ApiResponse({ status: 201, description: 'Created role' })
  @ApiResponse({
    status: 400,
    description: 'Invalid body or unknown permission',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing permission, or escalation',
  })
  @ApiResponse({ status: 409, description: 'Name already used' })
  create(@CurrentUser() actor: RequestUser, @Body() dto: CreateAdminRoleDto) {
    return this.roles.create(actor, dto);
  }

  @Patch('roles/:id')
  @RequirePermission('roles.manage')
  @ApiOperation({
    summary: 'Edit a custom admin role',
    description:
      'System roles are read-only. You must hold every permission the role currently carries. Refused when it would leave nobody holding `roles.manage`. Takes effect on the next request of every admin holding the role.',
  })
  @ApiParam({ name: 'id', description: 'Role id' })
  @ApiResponse({ status: 200, description: 'Updated role' })
  @ApiResponse({
    status: 400,
    description: 'Invalid body or unknown permission',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing permission, system role, or escalation',
  })
  @ApiResponse({ status: 404, description: 'Role not found' })
  @ApiResponse({ status: 409, description: 'Name used, or last role manager' })
  update(
    @CurrentUser() actor: RequestUser,
    @Param('id') id: string,
    @Body() dto: UpdateAdminRoleDto,
  ) {
    return this.roles.update(actor, id, dto);
  }

  @Delete('roles/:id')
  @RequirePermission('roles.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a custom admin role',
    description: 'Refused while an admin or a pending invitation uses it.',
  })
  @ApiParam({ name: 'id', description: 'Role id' })
  @ApiResponse({ status: 204, description: 'Deleted' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing permission or system role',
  })
  @ApiResponse({ status: 404, description: 'Role not found' })
  @ApiResponse({ status: 409, description: 'Role still in use' })
  async remove(
    @CurrentUser() actor: RequestUser,
    @Param('id') id: string,
  ): Promise<void> {
    await this.roles.remove(actor, id);
  }

  @Put('admins/:id/role')
  @RequirePermission('admins.manage')
  @ApiOperation({
    summary: "Change an admin's role",
    description:
      "You must hold every permission of the new role and of the admin's current role. Refused when it would leave nobody holding `roles.manage`.",
  })
  @ApiParam({ name: 'id', description: 'Admin user id' })
  @ApiResponse({
    status: 200,
    description: '`{ id, adminRole: { id, name } }`',
  })
  @ApiResponse({ status: 400, description: 'Unknown role' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing permission, or escalation',
  })
  @ApiResponse({ status: 404, description: 'Admin not found' })
  @ApiResponse({ status: 409, description: 'Last role manager' })
  assign(
    @CurrentUser() actor: RequestUser,
    @Param('id') id: string,
    @Body() dto: AssignAdminRoleDto,
  ) {
    return this.roles.assignRole(actor, id, dto.roleId);
  }
}
