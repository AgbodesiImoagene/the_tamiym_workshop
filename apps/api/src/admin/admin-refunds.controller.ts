import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiParam,
} from '@nestjs/swagger';
import { AdminRefundsListService } from '../orders/admin-refunds-list.service';
import { ListAdminRefundsQueryDto } from './dto/list-admin-refunds-query.dto';
import { AdminRefundListItemDto } from './dto/admin-refund-list-item.dto';
import { AdminRefundDetailDto } from './dto/admin-refund-detail.dto';
import { ApiPaginatedResponse } from '../common/pagination';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { UserRole } from '../generated/prisma/enums';

/** TTW-367: follow the refunds of every order. Read-only. */
@ApiTags('Admin')
@Controller('admin/refunds')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminRefundsController {
  constructor(private readonly refunds: AdminRefundsListService) {}

  @Get()
  @RequirePermission('orders.view')
  @ApiOperation({
    summary: 'List the refunds of all orders (admin)',
    description:
      'Newest first. Every status is listed, not only the settled ones; status=open returns the refunds still in flight. Read-only: a refund is started from the order (POST /admin/orders/:id/refund).',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiPaginatedResponse(
    AdminRefundListItemDto,
    'One page of refunds, newest first',
  )
  @ApiResponse({ status: 400, description: 'Invalid page, limit or filter' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async findAll(@Query() query: ListAdminRefundsQueryDto) {
    return this.refunds.list(query);
  }

  @Get(':id')
  @RequirePermission('orders.view')
  @ApiOperation({
    summary:
      'Get one refund with its order, payment and the other refunds (admin)',
    description:
      'Read-only. The reason is split into reasonCode and note. providerRef is null until Paystack has answered. Never returns idempotency keys, transaction references or provider payloads.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Refund ID' })
  @ApiResponse({
    status: 200,
    description: 'The refund',
    type: AdminRefundDetailDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Refund not found' })
  async findOne(@Param('id') id: string) {
    return this.refunds.findOne(id);
  }
}
