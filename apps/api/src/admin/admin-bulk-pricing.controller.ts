import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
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
import { BulkPricingService } from '../bulk-pricing/bulk-pricing.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBulkPricingDto } from './dto/create-bulk-pricing.dto';
import { UpdateBulkPricingDto } from './dto/update-bulk-pricing.dto';
import { ListAdminBulkPricingQueryDto } from './dto/list-admin-catalog-query.dto';
import { AdminBulkPricingListItemDto } from './dto/admin-catalog-list-items.dto';
import { ApiPaginatedResponse, paginate } from '../common/pagination';

@ApiTags('Admin')
@Controller('admin/bulk-pricing')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminBulkPricingController {
  constructor(
    private readonly bulkPricingService: BulkPricingService,
    private readonly prisma: PrismaService,
  ) {}

  @Post()
  @RequirePermission('pricing.manage')
  @ApiForbiddenResponse({
    description: 'Missing the pricing.manage permission',
  })
  @ApiOperation({ summary: 'Create bulk pricing tier (validates no overlap)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 201, description: 'Tier created' })
  @ApiResponse({
    status: 400,
    description:
      'Overlap, invalid range, a quantity above the limit, or a variant that does not belong to the product',
  })
  async create(@Body() dto: CreateBulkPricingDto) {
    return this.bulkPricingService.create({
      productId: dto.productId,
      variantId: dto.variantId ?? null,
      currency: dto.currency,
      minQuantity: dto.minQuantity,
      maxQuantity: dto.maxQuantity ?? null,
      pricePerUnit: dto.pricePerUnit,
    });
  }

  @Get()
  @ApiOperation({
    summary:
      'List bulk pricing tiers, one page at a time (filter by productId)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiPaginatedResponse(AdminBulkPricingListItemDto, 'One page of tiers')
  @ApiResponse({ status: 400, description: 'Invalid page, limit or filter' })
  async findAll(@Query() query: ListAdminBulkPricingQueryDto) {
    const where = query.productId ? { productId: query.productId } : {};
    return paginate(query, {
      count: () => this.prisma.bulkPricing.count({ where }),
      findMany: ({ skip, take }) =>
        this.prisma.bulkPricing.findMany({
          where,
          // `id` last: tiers that tie on every other column never repeat or skip between pages.
          orderBy: [
            { productId: 'asc' },
            { variantId: 'asc' },
            { currency: 'asc' },
            { minQuantity: 'asc' },
            { id: 'asc' },
          ],
          skip,
          take,
          include: {
            product: { select: { id: true, name: true, slug: true } },
            variant: { select: { id: true, name: true, sku: true } },
          },
        }),
    });
  }

  @Patch(':id')
  @RequirePermission('pricing.manage')
  @ApiForbiddenResponse({
    description: 'Missing the pricing.manage permission',
  })
  @ApiOperation({
    summary: 'Update bulk pricing tier (re-validates no overlap)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Bulk pricing tier ID' })
  @ApiResponse({ status: 200, description: 'Tier updated' })
  @ApiResponse({
    status: 400,
    description: 'Overlap, invalid range, or a quantity above the limit',
  })
  @ApiResponse({ status: 404, description: 'Tier not found' })
  async update(@Param('id') id: string, @Body() dto: UpdateBulkPricingDto) {
    return this.bulkPricingService.update(id, {
      minQuantity: dto.minQuantity,
      maxQuantity: dto.maxQuantity,
      pricePerUnit: dto.pricePerUnit,
    });
  }

  @Delete(':id')
  @RequirePermission('pricing.manage')
  @ApiForbiddenResponse({
    description: 'Missing the pricing.manage permission',
  })
  @ApiOperation({ summary: 'Delete bulk pricing tier' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Bulk pricing tier ID' })
  @ApiResponse({ status: 200, description: 'Tier deleted' })
  @ApiResponse({ status: 404, description: 'Tier not found' })
  async remove(@Param('id') id: string) {
    await this.bulkPricingService.remove(id);
    return { deleted: true, id };
  }
}
