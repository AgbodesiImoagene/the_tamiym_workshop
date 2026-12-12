import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Query,
  applyDecorators,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { UserRole } from '../generated/prisma/enums';
import { CreateShippingZoneDto } from './dto/create-shipping-zone.dto';
import { ListShippingZonesQueryDto } from './dto/list-shipping-zones-query.dto';
import { UpdateShippingZoneDto } from './dto/update-shipping-zone.dto';
import { CreateShippingZoneAreaDto } from './dto/create-shipping-zone-area.dto';
import { CreateShippingRateDto } from './dto/create-shipping-rate.dto';
import { UpdateShippingRateDto } from './dto/update-shipping-rate.dto';
import { CreateShippingRuleDto } from './dto/create-shipping-rule.dto';
import { UpdateShippingRuleDto } from './dto/update-shipping-rule.dto';
import { ShippingAdminService } from '../shipping/shipping-admin.service';

/** TTW-097: a change that leaves a state without delivery needs this flag. */
const CoverageGuarded = () =>
  applyDecorators(
    ApiQuery({
      name: 'acknowledgeCoverageLoss',
      required: false,
      type: Boolean,
      description:
        'Set to true to confirm a change that leaves states without delivery. Without it the API answers 409 SHIPPING_COVERAGE_WOULD_BE_LOST and changes nothing.',
    }),
    ApiResponse({
      status: 409,
      description:
        'SHIPPING_COVERAGE_WOULD_BE_LOST: the change would leave the listed states without delivery',
    }),
  );

/**
 * TTW-242: a change to zones, areas or rules that alters the price of some
 * LGAs needs this flag. Not used on the rate routes, which never change it.
 */
const PriceChangeGuarded = () =>
  applyDecorators(
    CoverageGuarded(),
    ApiQuery({
      name: 'acknowledgePriceChange',
      required: false,
      type: Boolean,
      description:
        'Set to true to confirm a change that alters the price of some LGAs (a new LGA exception, or an LGA falling back to its state zone). Without it the API answers 409 SHIPPING_EXCEPTION_NEEDS_CONFIRMATION or SHIPPING_PLACES_WOULD_CHANGE_ZONE with the list, and changes nothing.',
    }),
    ApiResponse({
      status: 409,
      description:
        'SHIPPING_COVERAGE_WOULD_BE_LOST: the change would leave the listed states without delivery. SHIPPING_PLACE_ALREADY_IN_ZONE: another active zone already holds the place (names the zone). SHIPPING_EXCEPTION_NEEDS_CONFIRMATION or SHIPPING_PLACES_WOULD_CHANGE_ZONE: the price of some LGAs changes, send acknowledgePriceChange=true to confirm. SHIPPING_ZONE_NAME_TAKEN: the zone name is already used.',
    }),
  );

const acknowledged = (coverage?: string, price?: string) => ({
  acknowledgeCoverageLoss: coverage === 'true',
  acknowledgePriceChange: price === 'true',
});

@ApiTags('Admin')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminShippingController {
  constructor(private readonly shippingAdmin: ShippingAdminService) {}

  @Get('geo/states')
  @ApiOperation({ summary: 'List geo states (e.g. Nigeria)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, description: 'List of states' })
  async listStates() {
    return this.shippingAdmin.listStates();
  }

  @Get('geo/states/:code/lgas')
  @ApiOperation({ summary: 'List LGAs for a state' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'code', description: 'State code (e.g. LA)' })
  @ApiResponse({ status: 200, description: 'List of LGAs' })
  @ApiResponse({ status: 404, description: 'State not found' })
  async listLgas(@Param('code') code: string) {
    return this.shippingAdmin.listLgas(code);
  }

  @Get('shipping-zones')
  @ApiOperation({ summary: 'List shipping zones' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description:
      'List of zones with legacy areas, generic rules, and rates (each rate carries `offeredAtCheckout`, TTW-153)',
  })
  async listZones() {
    return this.shippingAdmin.listZones();
  }

  @Get('shipping-zones/page')
  @ApiOperation({ summary: 'List shipping zones, one page at a time' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description:
      'One page of zones, ordered by name: `{ items, total, page, limit, totalPages }`. Items have the same shape as `GET /admin/shipping-zones`.',
  })
  @ApiResponse({ status: 400, description: 'Invalid page or limit' })
  async listZonesPage(@Query() query: ListShippingZonesQueryDto) {
    return this.shippingAdmin.listZonesPage(query);
  }

  @Post('shipping-zones')
  @RequirePermission('shipping.manage')
  @ApiResponse({
    status: 403,
    description: 'The admin does not hold shipping.manage',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create shipping zone' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 201, description: 'Zone created' })
  @ApiResponse({
    status: 409,
    description:
      'SHIPPING_ZONE_NAME_TAKEN: a zone has this name (capitals ignored)',
  })
  async createZone(@Body() dto: CreateShippingZoneDto) {
    return this.shippingAdmin.createZone(dto);
  }

  @Get('shipping-zones/:id')
  @ApiOperation({ summary: 'Get shipping zone by ID' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Zone ID' })
  @ApiResponse({
    status: 200,
    description:
      'Zone with legacy areas, generic rules, and rates. Each rate carries `offeredAtCheckout` (TTW-153): true for the rate customers are offered for its service level, which is the active rate with the lowest priority of that level; never set on a deactivated zone). The zone list and the zone update carry the same field.',
  })
  @ApiResponse({ status: 404, description: 'Zone not found' })
  async getZone(@Param('id') id: string) {
    return this.shippingAdmin.getZone(id);
  }

  @Patch('shipping-zones/:id')
  @RequirePermission('shipping.manage')
  @ApiResponse({
    status: 403,
    description: 'The admin does not hold shipping.manage',
  })
  @PriceChangeGuarded()
  @ApiOperation({ summary: 'Update shipping zone' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Zone ID' })
  @ApiResponse({ status: 200, description: 'Zone updated' })
  @ApiResponse({ status: 404, description: 'Zone not found' })
  async updateZone(
    @Param('id') id: string,
    @Body() dto: UpdateShippingZoneDto,
    @Query('acknowledgeCoverageLoss') acknowledge?: string,
    @Query('acknowledgePriceChange') acknowledgePrice?: string,
  ) {
    return this.shippingAdmin.updateZone(
      id,
      dto,
      acknowledged(acknowledge, acknowledgePrice),
    );
  }

  @Delete('shipping-zones/:id')
  @RequirePermission('shipping.manage')
  @ApiResponse({
    status: 403,
    description: 'The admin does not hold shipping.manage',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @PriceChangeGuarded()
  @ApiOperation({ summary: 'Delete shipping zone' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Zone ID' })
  @ApiResponse({ status: 204, description: 'Zone deleted' })
  @ApiResponse({ status: 404, description: 'Zone not found' })
  async deleteZone(
    @Param('id') id: string,
    @Query('acknowledgeCoverageLoss') acknowledge?: string,
    @Query('acknowledgePriceChange') acknowledgePrice?: string,
  ) {
    await this.shippingAdmin.deleteZone(
      id,
      acknowledged(acknowledge, acknowledgePrice),
    );
  }

  @Delete('shipping-zones/:zoneId/areas/:areaId')
  @RequirePermission('shipping.manage')
  @ApiResponse({
    status: 403,
    description: 'The admin does not hold shipping.manage',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @PriceChangeGuarded()
  @ApiOperation({ summary: 'Remove an area (state or LGA) from a zone' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'zoneId', description: 'Zone ID' })
  @ApiParam({ name: 'areaId', description: 'Area ID' })
  @ApiResponse({ status: 204, description: 'Area removed with its rule' })
  @ApiResponse({ status: 404, description: 'Area not found in this zone' })
  async deleteArea(
    @Param('zoneId') zoneId: string,
    @Param('areaId') areaId: string,
    @Query('acknowledgeCoverageLoss') acknowledge?: string,
    @Query('acknowledgePriceChange') acknowledgePrice?: string,
  ) {
    await this.shippingAdmin.deleteArea(
      zoneId,
      areaId,
      acknowledged(acknowledge, acknowledgePrice),
    );
  }

  @Get('shipping-zones/:zoneId/areas')
  @ApiOperation({ summary: 'List areas for a zone' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'zoneId', description: 'Zone ID' })
  @ApiResponse({ status: 200, description: 'List of legacy Nigeria areas' })
  async listAreas(@Param('zoneId') zoneId: string) {
    return this.shippingAdmin.listAreas(zoneId);
  }

  @Post('shipping-zones/:zoneId/areas')
  @RequirePermission('shipping.manage')
  @ApiResponse({
    status: 403,
    description: 'The admin does not hold shipping.manage',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add area to zone' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'zoneId', description: 'Zone ID' })
  @ApiResponse({ status: 201, description: 'Area created' })
  @ApiResponse({ status: 400, description: 'Invalid state/LGA' })
  @ApiQuery({ name: 'acknowledgePriceChange', required: false, type: Boolean })
  @ApiResponse({
    status: 409,
    description:
      'SHIPPING_PLACE_ALREADY_IN_ZONE (names the zone that holds the place) or SHIPPING_EXCEPTION_NEEDS_CONFIRMATION (an LGA in another zone than its state: send acknowledgePriceChange=true to confirm)',
  })
  async createArea(
    @Param('zoneId') zoneId: string,
    @Body() dto: CreateShippingZoneAreaDto,
    @Query('acknowledgePriceChange') acknowledgePrice?: string,
  ) {
    return this.shippingAdmin.createArea(zoneId, dto, {
      acknowledgePriceChange: acknowledgePrice === 'true',
    });
  }

  @Get('shipping-zones/:zoneId/rules')
  @ApiOperation({ summary: 'List generic shipping rules for a zone' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'zoneId', description: 'Zone ID' })
  @ApiResponse({ status: 200, description: 'List of shipping rules' })
  async listRules(@Param('zoneId') zoneId: string) {
    return this.shippingAdmin.listRules(zoneId);
  }

  @Post('shipping-zones/:zoneId/rules')
  @RequirePermission('shipping.manage')
  @ApiResponse({
    status: 403,
    description: 'The admin does not hold shipping.manage',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add generic shipping rule to zone' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'zoneId', description: 'Zone ID' })
  @ApiResponse({ status: 201, description: 'Rule created' })
  @ApiResponse({ status: 400, description: 'Invalid rule input' })
  @ApiQuery({ name: 'acknowledgePriceChange', required: false, type: Boolean })
  @ApiResponse({
    status: 409,
    description:
      'SHIPPING_PLACE_ALREADY_IN_ZONE (names the zone that holds the place) or SHIPPING_EXCEPTION_NEEDS_CONFIRMATION (send acknowledgePriceChange=true to confirm)',
  })
  async createRule(
    @Param('zoneId') zoneId: string,
    @Body() dto: CreateShippingRuleDto,
    @Query('acknowledgePriceChange') acknowledgePrice?: string,
  ) {
    return this.shippingAdmin.createRule(zoneId, dto, {
      acknowledgePriceChange: acknowledgePrice === 'true',
    });
  }

  @Patch('shipping-rules/:id')
  @RequirePermission('shipping.manage')
  @ApiResponse({
    status: 403,
    description: 'The admin does not hold shipping.manage',
  })
  @PriceChangeGuarded()
  @ApiOperation({ summary: 'Update generic shipping rule' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Shipping rule ID' })
  @ApiResponse({ status: 200, description: 'Rule updated' })
  @ApiResponse({ status: 404, description: 'Rule not found' })
  async updateRule(
    @Param('id') id: string,
    @Body() dto: UpdateShippingRuleDto,
    @Query('acknowledgeCoverageLoss') acknowledge?: string,
    @Query('acknowledgePriceChange') acknowledgePrice?: string,
  ) {
    return this.shippingAdmin.updateRule(
      id,
      dto,
      acknowledged(acknowledge, acknowledgePrice),
    );
  }

  @Delete('shipping-rules/:id')
  @RequirePermission('shipping.manage')
  @ApiResponse({
    status: 403,
    description: 'The admin does not hold shipping.manage',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @PriceChangeGuarded()
  @ApiOperation({ summary: 'Delete generic shipping rule' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Shipping rule ID' })
  @ApiResponse({ status: 204, description: 'Rule deleted' })
  @ApiResponse({ status: 404, description: 'Rule not found' })
  async deleteRule(
    @Param('id') id: string,
    @Query('acknowledgeCoverageLoss') acknowledge?: string,
    @Query('acknowledgePriceChange') acknowledgePrice?: string,
  ) {
    await this.shippingAdmin.deleteRule(
      id,
      acknowledged(acknowledge, acknowledgePrice),
    );
  }

  @Get('shipping-zones/:zoneId/rates')
  @ApiOperation({ summary: 'List rates for a zone' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'zoneId', description: 'Zone ID' })
  @ApiResponse({ status: 200, description: 'List of rates' })
  async listRates(@Param('zoneId') zoneId: string) {
    return this.shippingAdmin.listRates(zoneId);
  }

  @Post('shipping-zones/:zoneId/rates')
  @RequirePermission('shipping.manage')
  @ApiResponse({
    status: 403,
    description: 'The admin does not hold shipping.manage',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add rate to zone' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'zoneId', description: 'Zone ID' })
  @ApiResponse({ status: 201, description: 'Rate created' })
  async createRate(
    @Param('zoneId') zoneId: string,
    @Body() dto: CreateShippingRateDto,
  ) {
    return this.shippingAdmin.createRate(zoneId, dto);
  }

  @Patch('shipping-rates/:id')
  @RequirePermission('shipping.manage')
  @ApiResponse({
    status: 403,
    description: 'The admin does not hold shipping.manage',
  })
  @CoverageGuarded()
  @ApiOperation({ summary: 'Update shipping rate' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Shipping rate ID' })
  @ApiResponse({ status: 200, description: 'Rate updated' })
  @ApiResponse({ status: 404, description: 'Rate not found' })
  async updateRate(
    @Param('id') id: string,
    @Body() dto: UpdateShippingRateDto,
    @Query('acknowledgeCoverageLoss') acknowledge?: string,
  ) {
    return this.shippingAdmin.updateRate(id, dto, acknowledged(acknowledge));
  }

  @Delete('shipping-rates/:id')
  @RequirePermission('shipping.manage')
  @ApiResponse({
    status: 403,
    description: 'The admin does not hold shipping.manage',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @CoverageGuarded()
  @ApiOperation({ summary: 'Delete shipping rate' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Shipping rate ID' })
  @ApiResponse({ status: 204, description: 'Rate deleted' })
  @ApiResponse({ status: 404, description: 'Rate not found' })
  async deleteRate(
    @Param('id') id: string,
    @Query('acknowledgeCoverageLoss') acknowledge?: string,
  ) {
    await this.shippingAdmin.deleteRate(id, acknowledged(acknowledge));
  }
}
