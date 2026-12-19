import {
  Controller,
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
  ApiBody,
} from '@nestjs/swagger';
import { OrdersService } from '../orders/orders.service';
import { RefundsService } from '../orders/refunds.service';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { CreateRefundDto } from './dto/create-refund.dto';
import { ListAdminOrdersQueryDto } from './dto/list-admin-orders-query.dto';
import { AdminOrderListItemDto } from './dto/admin-order-list-item.dto';
import { ApiPaginatedResponse } from '../common/pagination';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../generated/prisma/enums';

@ApiTags('Admin')
@Controller('admin/orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminOrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly refundsService: RefundsService,
  ) {}

  @Get()
  @RequirePermission('orders.view')
  @ApiOperation({ summary: 'List all orders (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiPaginatedResponse(
    AdminOrderListItemDto,
    'One page of orders, newest first',
  )
  @ApiResponse({ status: 400, description: 'Invalid page, limit or filter' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async findAll(@Query() query: ListAdminOrdersQueryDto) {
    return this.ordersService.findAllForAdmin(query);
  }

  @Get(':id')
  @RequirePermission('orders.view')
  @ApiOperation({ summary: 'Get order by ID (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({
    status: 200,
    description:
      'Order. The shipping snapshot saved when the order was placed is in shipRecipientName, shipPhone, shipLine1, shipLine2, shipCity, shipState, shipPostalCode, shipCountry, shipLandmark and shipInstructions (plain text, may be null). Prefer it over shippingAddress, which is the live address row and can change later. Each item carries `printFiles` (TTW-101): the design as it was when the order was placed (designName, capturedAt, and per side the print area and the layers with position, size and turn), or null when none was recorded. It never follows later edits of the design. Each image layer has `previewPath` (on-screen rendition, admin session) and `originalLinkPath` (GET it to receive a fresh short-lived signed link to the original), plus `file` (mime type, bytes, pixel size, status; null if the file is gone). Admin only: customer order responses never include it. Each item also carries `productPreview` (TTW-305): `photoUrl` (photo of the ordered variant, else a photo shared by all variants, else null) and `views`, one per side of the product, each with `productViewId` and `templateLayers` (from the back: id, blendMode, opacity, imageUrl and tintHex of the ordered colour or null). Match a side of `printFiles` by `productViewId`. Read live from the product, not frozen; empty when the product has no photo or template. `refundOptions` (TTW-329): `allowedReasonCodes` the refund policy accepts for this order, `blockedMessage` saying why there is none (else null), and `requiredAmount`, the full amount of a payment captured after cancellation (else null). The refund route checks every request again.',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  async findOne(@Param('id') id: string) {
    return this.ordersService.findOneForAdmin(id);
  }

  @Patch(':id')
  @RequirePermission('orders.manage')
  @ApiOperation({ summary: 'Update order status (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({ status: 200, description: 'Order updated' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  async updateStatus(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateOrderStatus(id, dto.status, user.id);
  }

  @Post(':id/refund')
  @RequirePermission('orders.refund')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Initiate a provider refund (admin). Settles only after Paystack confirmation.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiBody({ type: CreateRefundDto })
  @ApiResponse({
    status: 200,
    description:
      'Refund reserved/initiated; financial effects apply on refund.processed',
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid amount, missing/illegal reasonCode, or order not refundable (stable TTW-041 code)',
  })
  @ApiResponse({
    status: 409,
    description:
      'Paystack did not confirm the refund; it is never sent a second time (check the Paystack dashboard)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  async refund(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: CreateRefundDto,
  ) {
    return this.refundsService.initiateRefund(
      id,
      dto.amount,
      dto.reasonCode,
      dto.reason,
      user.id,
      dto.idempotencyKey,
    );
  }
}
