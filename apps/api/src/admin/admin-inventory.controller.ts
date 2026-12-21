import { Controller, Patch, Param, Body, UseGuards } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiParam,
} from '@nestjs/swagger';
import { InventoryService } from '../inventory/inventory.service';
import { UpdateInventoryDto } from '../inventory/dto/update-inventory.dto';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { UserRole } from '../generated/prisma/enums';

@ApiTags('Admin')
@Controller('admin/inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminInventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Patch('variant/:variantId')
  @RequirePermission('inventory.manage')
  @ApiOperation({ summary: 'Update variant inventory (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'variantId', description: 'Variant ID' })
  @ApiResponse({ status: 200, description: 'Inventory updated' })
  @ApiResponse({
    status: 400,
    description:
      'EXPECTED_STOCK_REQUIRED (stockOnHand sent without expectedStockOnHand), STOCK_BELOW_RESERVED (stock below the quantity reserved by open orders), or a field that is not accepted (for example `reserved`). PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing the inventory.manage permission',
  })
  @ApiResponse({ status: 404, description: 'Variant not found' })
  @ApiResponse({
    status: 409,
    description:
      'STOCK_CHANGED: the stock on hand is no longer expectedStockOnHand (a sale or another admin changed it). Body: { code, message, current }. Nothing is written.',
  })
  async updateVariant(
    @Param('variantId') variantId: string,
    @Body() dto: UpdateInventoryDto,
  ) {
    return this.inventoryService.updateVariantInventory(variantId, dto);
  }
}
