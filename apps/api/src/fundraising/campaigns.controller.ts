import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Delete,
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
  ApiQuery,
} from '@nestjs/swagger';
import { CampaignsService } from './campaigns.service';
import {
  CustomerCampaignListItemDto,
  CustomerCampaignSummaryDto,
} from './dto/customer-campaign-list-item.dto';
import { ApiPaginatedResponse, PageQueryDto } from '../common/pagination';
import { OrdersService } from '../orders/orders.service';
import { PricingService } from '../pricing/pricing.service';
import { CreateCampaignDto } from './dto/create-campaign.dto';
import { UpdateCampaignBasicsDto } from './dto/update-campaign-basics.dto';
import {
  AddCampaignOfferDto,
  UpdateCampaignOfferDto,
  RemoveCampaignOfferDto,
} from './dto/campaign-offer.dto';
import { AddCampaignProductDto } from './dto/add-campaign-product.dto';
import { CampaignOrdersPageResponseDto } from './dto/campaign-order-response.dto';
import { CampaignOrdersQueryDto } from './dto/campaign-orders-query.dto';
import { CreateOrderDto } from '../orders/dto/create-order.dto';
import { QuoteRequestDto } from '../pricing/dto/quote-request.dto';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../generated/prisma/enums';
import { QuoteResponseDto } from '../pricing/dto/quote-response.dto';
import { FundraisingEnabledGuard } from '../common/fundraising-enabled.guard';

@ApiTags('Fundraising')
@Controller('campaigns')
@UseGuards(FundraisingEnabledGuard, JwtAuthGuard)
export class CampaignsController {
  constructor(
    private readonly campaignsService: CampaignsService,
    private readonly ordersService: OrdersService,
    private readonly pricingService: PricingService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(RolesGuard)
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Create a campaign' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiBody({ type: CreateCampaignDto })
  @ApiResponse({ status: 201, description: 'Campaign created' })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Forbidden: ORGANIZER or ADMIN only',
  })
  @ApiResponse({ status: 409, description: 'Slug already exists' })
  async create(
    @CurrentUser() user: RequestUser,
    @Body() createCampaignDto: CreateCampaignDto,
  ) {
    return this.campaignsService.create(user.id, createCampaignDto);
  }

  @Get()
  @ApiOperation({ summary: 'List my campaigns' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiPaginatedResponse(CustomerCampaignListItemDto, 'One page of my campaigns')
  @ApiResponse({ status: 400, description: 'Invalid page or limit' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async findAll(
    @CurrentUser() user: RequestUser,
    @Query() query: PageQueryDto,
  ) {
    return this.campaignsService.findAll(user.id, query);
  }

  /**
   * Header figures over all of my campaigns (declared before `:id`).
   */
  @Get('summary')
  @ApiOperation({
    summary: 'Summary of my campaigns (count and amount raised)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, type: CustomerCampaignSummaryDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async summary(@CurrentUser() user: RequestUser) {
    return this.campaignsService.summaryForOrganizer(user.id);
  }

  @Get(':id/preview')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Owner DRAFT preview (TTW-031 shape, watermarked, non-purchasable)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiResponse({ status: 200, description: 'Draft preview payload' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  async preview(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.campaignsService.getOwnerDraftPreview(user.id, id);
  }

  @Get(':id/price-guidance')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @ApiOperation({
    summary: 'Minimum selling-price guidance (no cost leak)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiQuery({ name: 'productId', required: true })
  @ApiQuery({ name: 'designId', required: true })
  @ApiResponse({
    status: 200,
    description: 'Currency + minimumPrice + guidance',
  })
  @ApiResponse({ status: 400, description: 'Invalid product/design' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  async priceGuidance(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Query('productId') productId: string,
    @Query('designId') designId: string,
  ) {
    return this.campaignsService.getPriceGuidance(
      user.id,
      id,
      productId,
      designId,
    );
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get owned campaign detail (offers + price guidance + revision)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiResponse({ status: 200, description: 'Owner campaign detail' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  async findOne(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.campaignsService.findOne(user.id, id);
  }

  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RolesGuard)
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @ApiOperation({
    summary: 'Update owned DRAFT campaign basics (expectedRevision required)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiBody({ type: UpdateCampaignBasicsDto })
  @ApiResponse({ status: 200, description: 'Campaign updated' })
  @ApiResponse({ status: 400, description: 'Invalid input / not DRAFT' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  @ApiResponse({
    status: 409,
    description: 'Stale revision (CAMPAIGN_STALE_REVISION) or slug taken',
  })
  async update(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() updateCampaignDto: UpdateCampaignBasicsDto,
  ) {
    return this.campaignsService.update(user.id, id, updateCampaignDto);
  }

  @Post(':id/offers')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(RolesGuard)
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @ApiOperation({
    summary: 'Add campaign offer (product + owned design + price) atomically',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiBody({ type: AddCampaignOfferDto })
  @ApiResponse({
    status: 201,
    description: 'Offer added; returns owner detail',
  })
  @ApiResponse({
    status: 400,
    description: 'Validation / floor / ownership failure',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  @ApiResponse({
    status: 409,
    description: 'Stale revision or duplicate offer',
  })
  async addOffer(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: AddCampaignOfferDto,
  ) {
    return this.campaignsService.addOffer(id, user.id, dto);
  }

  @Patch(':id/offers/:offerId')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RolesGuard)
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Update campaign offer atomically' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiParam({ name: 'offerId', description: 'Campaign product (offer) ID' })
  @ApiBody({ type: UpdateCampaignOfferDto })
  @ApiResponse({
    status: 200,
    description: 'Offer updated; returns owner detail',
  })
  @ApiResponse({ status: 400, description: 'Validation failure' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  @ApiResponse({
    status: 409,
    description: 'Stale revision or duplicate offer',
  })
  async updateOffer(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Param('offerId') offerId: string,
    @Body() dto: UpdateCampaignOfferDto,
  ) {
    return this.campaignsService.updateOffer(id, offerId, user.id, dto);
  }

  @Delete(':id/offers/:offerId')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RolesGuard)
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Remove campaign offer atomically' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiParam({ name: 'offerId', description: 'Campaign product (offer) ID' })
  @ApiBody({ type: RemoveCampaignOfferDto })
  @ApiResponse({
    status: 200,
    description: 'Offer removed; returns owner detail',
  })
  @ApiResponse({ status: 400, description: 'Offer not found / not DRAFT' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  @ApiResponse({ status: 409, description: 'Stale revision' })
  async removeOffer(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Param('offerId') offerId: string,
    @Body() dto: RemoveCampaignOfferDto,
  ) {
    return this.campaignsService.removeOffer(id, offerId, user.id, dto);
  }

  /**
   * @deprecated Prefer POST /campaigns/:id/offers
   */
  @Post(':id/products')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(RolesGuard)
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @ApiOperation({
    summary: 'Add product to campaign (deprecated — use POST :id/offers)',
    deprecated: true,
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiBody({ type: AddCampaignProductDto })
  @ApiResponse({ status: 201, description: 'Product added' })
  @ApiResponse({ status: 400, description: 'Invalid input' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  async addProduct(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: AddCampaignProductDto,
  ) {
    return this.campaignsService.addProduct(id, user.id, dto);
  }

  /**
   * List orders for this campaign (organizer only). Redacted: no buyer PII; includes status, dates, line items, and organizer economics.
   */
  @Get(':id/orders')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ORGANIZER, UserRole.ADMIN)
  @ApiOperation({ summary: 'List campaign orders (organizer)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiResponse({
    status: 200,
    description:
      'One page of the campaign orders, newest first, with the total and the sales summary of the whole campaign. No buyer identity, contact or delivery area.',
    type: CampaignOrdersPageResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  async getCampaignOrders(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Query() query: CampaignOrdersQueryDto,
  ) {
    return this.ordersService.findOrdersByCampaignForOrganizer(
      id,
      user.id,
      query,
    );
  }

  /**
   * Get a price quote for a campaign order. All items are priced via campaign product prices. Does not create an order.
   */
  @Post(':id/orders/quote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get campaign order quote' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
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
      'Invalid input or address. SHIPPING_ADDRESS_NOT_COVERED — the delivery address matches no shipping zone, or its zone has no active rate (TTW-086); nothing is created, correct the address and retry. ADDRESS_STATE_NOT_DELIVERABLE — the saved address is in a state or LGA we no longer deliver to (TTW-217); orders already created are not affected. ADDRESS_LGA_REQUIRED — the saved address is in a Nigerian state that has LGAs but names none (TTW-221); the customer chooses an LGA and retries. PRODUCT_NOT_AVAILABLE — a line is for a product that is not active, draft or archived (TTW-275); nothing is created, the customer removes that line. VARIANT_NOT_FOUND / VARIANT_NOT_AVAILABLE — a line names a variant that no longer exists or is switched off (TTW-299); the body carries its `variantId`, nothing is created, the customer removes that line. DESIGN_REJECTED — a design on one of the lines was rejected by moderation and no person has approved it since (TTW-286); nothing is created, the customer removes that line.',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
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
  async quoteCampaignOrder(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: QuoteRequestDto,
  ) {
    return this.pricingService.quoteCampaign(user.id, id, dto);
  }

  /**
   * Create a campaign order (PENDING_PAYMENT). All items must belong to this campaign. Reserves inventory; supports idempotency.
   */
  @Post(':id/orders')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create campaign order' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiBody({ type: CreateOrderDto })
  @ApiResponse({ status: 201, description: 'Order created' })
  @ApiResponse({
    status: 400,
    description:
      'Invalid input or insufficient stock. SHIPPING_ADDRESS_NOT_COVERED — the delivery address matches no shipping zone, or its zone has no active rate (TTW-086); nothing is created, correct the address and retry. ADDRESS_STATE_NOT_DELIVERABLE — the saved address is in a state or LGA we no longer deliver to (TTW-217); orders already created are not affected. ADDRESS_LGA_REQUIRED — the saved address is in a Nigerian state that has LGAs but names none (TTW-221); the customer chooses an LGA and retries. PRODUCT_NOT_AVAILABLE — a line is for a product that is not active, draft or archived (TTW-275); nothing is created, the customer removes that line. VARIANT_NOT_FOUND / VARIANT_NOT_AVAILABLE — a line names a variant that no longer exists or is switched off (TTW-299); the body carries its `variantId`, nothing is created, the customer removes that line. DESIGN_REJECTED — a design on one of the lines was rejected by moderation and no person has approved it since (TTW-286); nothing is created, the customer removes that line.',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden — EMAIL_NOT_VERIFIED when the account must verify before ordering',
  })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  @ApiResponse({
    status: 409,
    description:
      'IDEMPOTENCY_KEY_REUSED — the idempotency key already belongs to a standard order or another campaign. IDEMPOTENCY_KEY_PAYLOAD_MISMATCH — the key was already used with different content (lines, saved delivery address, order note, delivery option); use a new key. A key already used for the same request on this campaign returns that order (201). SHIPPING_SERVICE_LEVEL_NOT_OFFERED — the `serviceLevel` the customer chose is not offered for this address (no active rate of that service level in the zone, or an admin switched it off, TTW-153); nothing is created, review the quote again and choose among its `shippingOptions`.',
  })
  @ApiResponse({
    status: 503,
    description:
      'Pricing unavailable: site settings are not configured (TTW-084)',
  })
  async createCampaignOrder(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() dto: CreateOrderDto,
  ) {
    return this.ordersService.createCampaignOrder(id, user.id, dto);
  }

  /**
   * Submit a campaign for admin review (DRAFT → REVIEW).
   * Triggers AI moderation on the campaign text. Auto-rejects obvious violations;
   * otherwise moves to REVIEW for human approval. Products/designs are locked after this call.
   */
  @Post(':id/submit-for-review')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Submit campaign for admin review (DRAFT → REVIEW)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Campaign ID' })
  @ApiResponse({
    status: 200,
    description: 'Campaign submitted for review or auto-rejected',
  })
  @ApiResponse({
    status: 400,
    description:
      'Not in DRAFT status, or readiness blockers (stable CAMPAIGN_READINESS_* codes)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  async submitForReview(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
  ) {
    return this.campaignsService.submitForReview(id, user.id);
  }
}
