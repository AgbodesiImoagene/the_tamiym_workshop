import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiForbiddenResponse,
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
import { DiscountsService } from '../discounts/discounts.service';
import { CreateDiscountDto } from './dto/create-discount.dto';
import { ListDiscountsQueryDto } from './dto/list-discounts-query.dto';
import { UpdateDiscountDto } from './dto/update-discount.dto';

@ApiTags('Admin')
@Controller('admin/discounts')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminDiscountsController {
  constructor(private readonly discountsService: DiscountsService) {}

  @Post()
  @RequirePermission('pricing.manage')
  @ApiOperation({
    summary:
      'Create discount (enforces one active per subject, fixed/percentage mutual exclusion)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 201, description: 'Discount created' })
  @ApiResponse({
    status: 400,
    description:
      'Validation failed (e.g. currency required for FIXED, or conflict)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing the pricing.manage permission',
  })
  async create(@Body() dto: CreateDiscountDto) {
    const startAt = dto.startAt ? new Date(dto.startAt) : undefined;
    const endAt = dto.endAt ? new Date(dto.endAt) : undefined;
    if (startAt && !isFinite(startAt.getTime())) {
      throw new BadRequestException('startAt is not a valid date');
    }
    if (endAt && !isFinite(endAt.getTime())) {
      throw new BadRequestException('endAt is not a valid date');
    }
    return this.discountsService.create({
      code: dto.code?.trim() || undefined,
      type: dto.type as 'PERCENTAGE' | 'FIXED' | 'BULK',
      scope: dto.scope as 'ORDER' | 'PRODUCT' | 'VARIANT' | 'CAMPAIGN',
      status: (dto.status as 'ACTIVE' | 'INACTIVE') ?? 'ACTIVE',
      valuePercent: dto.valuePercent,
      valueAmount: dto.valueAmount,
      currency: dto.currency ?? null,
      minOrderAmount: dto.minOrderAmount,
      startAt: startAt ?? null,
      endAt: endAt ?? null,
      maxRedemptions: dto.maxRedemptions ?? null,
      campaignIds: dto.campaignIds ?? [],
      productIds: dto.productIds ?? [],
      variantIds: dto.variantIds ?? [],
    });
  }

  @Get()
  @ApiOperation({ summary: 'List all discounts (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, description: 'List of discounts' })
  async findAll() {
    return this.discountsService.findAll();
  }

  // Declared before `:id` so "page" is not read as a discount id.
  @Get('page')
  @ApiOperation({ summary: 'List discounts (admin), one page at a time' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description:
      'One page of discounts, newest first: `{ items, total, page, limit, totalPages }`. Items have the same shape as `GET /admin/discounts`.',
  })
  @ApiResponse({ status: 400, description: 'Invalid page or limit' })
  async findPage(@Query() query: ListDiscountsQueryDto) {
    return this.discountsService.findPage(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get discount by id' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Discount ID' })
  @ApiResponse({ status: 200, description: 'Discount' })
  @ApiResponse({ status: 404, description: 'Discount not found' })
  async findOne(@Param('id') id: string) {
    return this.discountsService.findOne(id);
  }

  @Patch(':id')
  @RequirePermission('pricing.manage')
  @ApiForbiddenResponse({
    description: 'Missing the pricing.manage permission',
  })
  @ApiOperation({ summary: 'Update discount (re-validates active rules)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Discount ID' })
  @ApiResponse({ status: 200, description: 'Discount updated' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 404, description: 'Discount not found' })
  async update(@Param('id') id: string, @Body() dto: UpdateDiscountDto) {
    // null clears, undefined leaves unchanged (TTW-333).
    const startAt = this.parseDateOrNull(dto.startAt, 'startAt');
    const endAt = this.parseDateOrNull(dto.endAt, 'endAt');
    return this.discountsService.update(id, {
      // null or blank removes the code; a blank string is never stored.
      code: dto.code === undefined ? undefined : dto.code?.trim() || null,
      status: dto.status as 'ACTIVE' | 'INACTIVE' | undefined,
      valuePercent: dto.valuePercent,
      valueAmount: dto.valueAmount,
      currency: dto.currency ?? undefined,
      minOrderAmount: dto.minOrderAmount,
      startAt,
      endAt,
      maxRedemptions: dto.maxRedemptions,
      campaignIds: dto.campaignIds,
      productIds: dto.productIds,
      variantIds: dto.variantIds,
    });
  }

  private parseDateOrNull(
    value: string | null | undefined,
    field: string,
  ): Date | null | undefined {
    if (value === undefined || value === null) return value;
    const date = new Date(value);
    if (!value || !isFinite(date.getTime())) {
      throw new BadRequestException(`${field} is not a valid date`);
    }
    return date;
  }
}
