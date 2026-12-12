import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { UserRole } from '../generated/prisma/enums';
import { AdminAuditLogsService } from './admin-audit-logs.service';
import { AuditLogPageDto, AuditLogQueryDto } from './dto/audit-log.dto';

/** TTW-334: the admin activity journal (read side). Writing entries is done by each domain. */
@ApiTags('Admin')
@Controller('admin/audit-logs')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@ApiBearerAuth('JWT-auth')
@ApiCookieAuth('access_token')
export class AdminAuditLogsController {
  constructor(private readonly logs: AdminAuditLogsService) {}

  @Get()
  @RequirePermission('audit.view')
  @ApiOperation({
    summary: 'Read the admin activity journal',
    description:
      'Newest first, keyset pagination (`cursor`, `limit` 1 to 100, default 25). Only events of the readable families are returned (see `family`); sign-ins, privacy and technical events are not. Secrets are masked; IP address and device are never returned.',
  })
  @ApiResponse({ status: 200, type: AuditLogPageDto })
  @ApiResponse({
    status: 400,
    description:
      'Bad filter, date range, cursor, or an event that is not readable',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing the audit.view permission',
  })
  list(@Query() query: AuditLogQueryDto): Promise<AuditLogPageDto> {
    return this.logs.list(query);
  }
}
