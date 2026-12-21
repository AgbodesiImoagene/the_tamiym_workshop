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
import { OrdersService } from './orders.service';
import {
  CustomerOrderListItemDto,
  CustomerOrderSummaryDto,
} from './dto/customer-order-list-item.dto';
import { ApiPaginatedResponse, PageQueryDto } from '../common/pagination';
import { PaymentsService } from './payments.service';
import { PricingService } from '../pricing/pricing.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { InitiatePaymentDto } from './dto/initiate-payment.dto';
import { InitiatePaymentResponseDto } from './dto/initiate-payment-response.dto';
import { CustomerOrderDetailDto } from './dto/customer-order-detail.dto';
import { QuoteRequestDto } from '../pricing/dto/quote-request.dto';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { QuoteResponseDto } from '../pricing/dto/quote-response.dto';

@ApiTags('Orders')
@Controller('orders')
@UseGuards(JwtAuthGuard)
export class OrdersController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly paymentsService: PaymentsService,
    private readonly pricingService: PricingService,
  ) {}

  /**
   * Get a price quote for a standard order (no campaign). Does not create an order.
   */
  @Post('quote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get order quote (standard)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiBody({ type: QuoteRequestDto })
  @ApiResponse({
    status: 200,
    type: QuoteResponseDto,
    description:
      'Quote with line items, shipping, VAT, and total. `shippingOptions` lists every delivery option of the zone (one per service level: fee, delivery days, which one is selected); `shippingFee` and the totals are those of the selected option. Send `serviceLevel` to choose one (TTW-153).',
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid input or address. SHIPPING_ADDRESS_NOT_COVERED — the delivery address matches no shipping zone, or its zone has no active rate (TTW-086); nothing is created, correct the address and retry. ADDRESS_STATE_NOT_DELIVERABLE — the saved address is in a state or LGA we no longer deliver to (TTW-217); orders already created are not affected. ADDRESS_LGA_REQUIRED — the saved address is in a Nigerian state that has LGAs but names none (TTW-221); the customer chooses an LGA and retries. A line with a `designId` is refused when the design does not exist, is for another product than the variant, or was rejected by moderation — DESIGN_REJECTED (TTW-239), which also covers a design that was rejected and that no person has approved since, its copies included (TTW-286); other PENDING, FLAGGED and APPROVED designs are quoted. PRODUCT_NOT_AVAILABLE — a line is for a product that is not active, draft or archived (TTW-275); nothing is created, the customer removes that line. VARIANT_NOT_FOUND / VARIANT_NOT_AVAILABLE — a line names a variant that no longer exists or is switched off (TTW-299); the body carries its `variantId`, nothing is created, the customer removes that line. VARIANT_NOT_PRICED — a line has no price yet (TTW-361); same body and same remedy.',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description:
      'The address, or a design named on a line, belongs to another customer (TTW-239)',
  })
  @ApiResponse({
    status: 409,
    description:
      'SHIPPING_SERVICE_LEVEL_NOT_OFFERED — the `serviceLevel` the customer chose is not offered for this address (no active rate of that service level in the zone, or an admin switched it off, TTW-153); nothing is created, review the quote again and choose among its `shippingOptions`.',
  })
  @ApiResponse({
    status: 503,
    description:
      'Pricing unavailable: site settings are not configured (TTW-084)',
  })
  async quote(@CurrentUser() user: RequestUser, @Body() dto: QuoteRequestDto) {
    return this.pricingService.quoteStandard(user.id, dto);
  }

  /**
   * Create an order (PENDING_PAYMENT)
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create an order' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiBody({ type: CreateOrderDto })
  @ApiResponse({ status: 201, description: 'Order created' })
  @ApiResponse({
    status: 400,
    description:
      'Invalid input or insufficient stock. SHIPPING_ADDRESS_NOT_COVERED — the delivery address matches no shipping zone, or its zone has no active rate (TTW-086); nothing is created, correct the address and retry. ADDRESS_STATE_NOT_DELIVERABLE — the saved address is in a state or LGA we no longer deliver to (TTW-217); orders already created are not affected. ADDRESS_LGA_REQUIRED — the saved address is in a Nigerian state that has LGAs but names none (TTW-221); the customer chooses an LGA and retries. DESIGN_REJECTED — a design on one of the lines was rejected by moderation (TTW-058), or was rejected and no person has approved it since, its copies included (TTW-286); nothing is created, the customer removes that line. Other designs that are pending, flagged or approved can be ordered. PRODUCT_NOT_AVAILABLE — a line is for a product that is not active, draft or archived (TTW-275); nothing is created, the customer removes that line. VARIANT_NOT_FOUND / VARIANT_NOT_AVAILABLE — a line names a variant that no longer exists or is switched off (TTW-299); the body carries its `variantId`, nothing is created, the customer removes that line. VARIANT_NOT_PRICED — a line has no price yet (TTW-361); same body and same remedy.',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden — EMAIL_NOT_VERIFIED when the account must verify before ordering',
  })
  @ApiResponse({
    status: 409,
    description:
      'IDEMPOTENCY_KEY_REUSED — the idempotency key already belongs to a campaign order. IDEMPOTENCY_KEY_PAYLOAD_MISMATCH — the key was already used with different content (lines, saved delivery address, order note, delivery option); use a new key. A key already used for the same standard request returns that order (201), including under concurrent requests. SHIPPING_SERVICE_LEVEL_NOT_OFFERED — the `serviceLevel` the customer chose is not offered for this address (no active rate of that service level in the zone, or an admin switched it off, TTW-153); nothing is created, review the quote again and choose among its `shippingOptions`.',
  })
  @ApiResponse({
    status: 503,
    description:
      'Pricing unavailable: site settings are not configured (TTW-084)',
  })
  async create(
    @CurrentUser() user: RequestUser,
    @Body() createOrderDto: CreateOrderDto,
  ) {
    return this.ordersService.create(user.id, createOrderDto);
  }

  /**
   * List current user's orders
   */
  @Get()
  @ApiOperation({ summary: 'List my orders' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiPaginatedResponse(CustomerOrderListItemDto, 'One page of my orders')
  @ApiResponse({ status: 400, description: 'Invalid page or limit' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async findAll(
    @CurrentUser() user: RequestUser,
    @Query() query: PageQueryDto,
  ) {
    return this.ordersService.findAll(user.id, query);
  }

  /**
   * Home page figures over all of my orders (declared before `:id`).
   */
  @Get('summary')
  @ApiOperation({ summary: 'Summary of my orders (counts and latest placed)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, type: CustomerOrderSummaryDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async summary(@CurrentUser() user: RequestUser) {
    return this.ordersService.summaryForCustomer(user.id);
  }

  /**
   * Get an order by ID (own only). Unauthorized and missing → same 404.
   */
  @Get(':id')
  @ApiOperation({
    summary: 'Get my order detail (customer-safe projection)',
    description:
      'Returns the TTW-033 customer order detail DTO. Other-user and missing ids both yield 404. Does not expose provider raw events, idempotency keys, internal notes, or the mutable address relation.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({
    status: 200,
    description: 'Customer-safe order detail',
    type: CustomerOrderDetailDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  async findOne(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.ordersService.findOne(user.id, id);
  }

  /**
   * Cancel my unpaid order (TTW-107). Releases the reservation and closes the open payment attempt.
   */
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel my unpaid order',
    description:
      'Only an order still awaiting payment can be cancelled (TTW-041 `CANCEL_ALLOWED_UNPAID`). Its reserved stock is returned and any open payment attempt is closed in the same step. A payment that still arrives afterwards is recorded and refunded by an admin (TTW-088). Other-user and missing ids both yield 404.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiResponse({
    status: 200,
    description: 'The cancelled order (customer-safe projection)',
    type: CustomerOrderDetailDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'The order cannot be cancelled. `code` is the TTW-041 refusal, e.g. CANCEL_NOT_ALLOWED_USE_REFUND for a paid order or CANCEL_NOT_ALLOWED_TERMINAL for one already cancelled.',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  @ApiResponse({
    status: 409,
    description:
      'The order was paid or cancelled while the request ran; nothing was changed',
  })
  async cancel(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.ordersService.cancelMyOrder(user.id, id);
  }

  /**
   * Initiate Paystack payment for an order
   */
  @Post(':id/initiate-payment')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Initiate payment for order' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Order ID' })
  @ApiBody({ type: InitiatePaymentDto })
  @ApiResponse({
    status: 200,
    description:
      'Authorization URL and reference. Retries of an active attempt return the same session.',
    type: InitiatePaymentResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid order or payment config. code ORDER_NOT_PENDING_PAYMENT when the order is no longer awaiting payment; code PAYMENT_WINDOW_EXPIRED when its payment window has passed (server clock).',
  })
  @ApiResponse({
    status: 409,
    description:
      'Active attempt is reserved but not yet ready; retry to attach to the same attempt',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  async initiatePayment(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: InitiatePaymentDto,
  ) {
    return this.paymentsService.initiatePayment(
      id,
      user.id,
      dto.customerEmail ?? undefined,
    );
  }
}
