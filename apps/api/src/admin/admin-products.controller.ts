import {
  Body,
  Controller,
  Delete,
  FileTypeValidator,
  Get,
  HttpCode,
  HttpStatus,
  MaxFileSizeValidator,
  Param,
  ParseEnumPipe,
  ParseFilePipe,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiForbiddenResponse,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { CurrencyCode, UserRole } from '../generated/prisma/enums';
import { MEDIA_MAX_BYTES } from '../media/media.constants';
import { SetSurchargeDto } from '../products/dto/set-surcharge.dto';
import {
  OptionValueUpchargeResponseDto,
  ProductSurchargesResponseDto,
  ViewSurchargeResponseDto,
} from '../products/dto/surcharge-response.dto';
import { ProductSurchargesService } from '../products/product-surcharges.service';
import { CreateOptionDto } from '../products/dto/create-option.dto';
import { CreateOptionValueDto } from '../products/dto/create-option-value.dto';
import { CreatePrintAreaDto } from '../products/dto/create-print-area.dto';
import { PRODUCT_FLAG_SCHEMA } from '../products/dto/product-flags';
import { CreateProductDto } from '../products/dto/create-product.dto';
import { CreateProductImageDto } from '../products/dto/create-product-image.dto';
import { CreateProductImageUploadDto } from '../products/dto/create-product-image-upload.dto';
import { CreateProductImageRoleDto } from '../products/dto/create-product-image-role.dto';
import { CreateProductPriceDto } from '../products/dto/create-product-price.dto';
import { CreateProductViewDto } from '../products/dto/create-product-view.dto';
import { CreateTemplateEffectDto } from '../products/dto/create-template-effect.dto';
import { CreateTemplateLayerDto } from '../products/dto/create-template-layer.dto';
import { CreateVariantPriceDto } from '../products/dto/create-variant-price.dto';
import { UpdateOptionDto } from '../products/dto/update-option.dto';
import { UpdateOptionValueDto } from '../products/dto/update-option-value.dto';
import { UpdatePrintAreaDto } from '../products/dto/update-print-area.dto';
import { UpdateProductDto } from '../products/dto/update-product.dto';
import { UpdateProductImageDto } from '../products/dto/update-product-image.dto';
import { UpdateProductImageRoleDto } from '../products/dto/update-product-image-role.dto';
import { UpdateProductPriceDto } from '../products/dto/update-product-price.dto';
import { UpdateProductViewDto } from '../products/dto/update-product-view.dto';
import { UpdateTemplateEffectDto } from '../products/dto/update-template-effect.dto';
import { UpdateTemplateLayerDto } from '../products/dto/update-template-layer.dto';
import { EnableVariantsDto } from '../products/dto/enable-variants.dto';
import { UpdateVariantDto } from '../products/dto/update-variant.dto';
import { UpdateVariantPriceDto } from '../products/dto/update-variant-price.dto';
import { ProductsService } from '../products/products.service';

type UploadedImageFile = {
  buffer: Buffer;
  mimetype: string;
  originalname?: string;
};

/** The product fields documented on admin responses (TTW-267); not the full row. */
const ADMIN_PRODUCT_SCHEMA = {
  type: 'object',
  additionalProperties: true,
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    slug: { type: 'string' },
    status: { type: 'string' },
    ...PRODUCT_FLAG_SCHEMA,
  },
} as const;

import { ListAdminProductsQueryDto } from './dto/list-admin-catalog-query.dto';
import { AdminProductListItemDto } from './dto/admin-product-list-item.dto';
import { ApiPaginatedResponse } from '../common/pagination';

@ApiTags('Admin')
@Controller('admin/products')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly surchargesService: ProductSurchargesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'List products, one page at a time (admin, any status)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiPaginatedResponse(AdminProductListItemDto, 'One page of products')
  @ApiResponse({ status: 400, description: 'Invalid page, limit or filter' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async findAll(@Query() query: ListAdminProductsQueryDto) {
    return this.productsService.adminFindAll(query);
  }

  @Get('options')
  @ApiOperation({
    summary:
      'Product id, name, slug and status for dropdowns (not paged, capped)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, description: 'Product options' })
  async options() {
    return this.productsService.adminOptions();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get full product detail (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Product ID' })
  @ApiResponse({
    status: 200,
    description: 'Product detail with views, layers, and images',
    schema: ADMIN_PRODUCT_SCHEMA,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Product not found' })
  async findOne(@Param('id') id: string) {
    return this.productsService.adminFindOne(id);
  }

  @Post()
  @RequirePermission('catalog.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create product (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 201,
    description: 'Product created',
    schema: ADMIN_PRODUCT_SCHEMA,
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid body. Or PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing the catalog.manage permission',
  })
  async create(@Body() dto: CreateProductDto) {
    return this.productsService.create(dto);
  }

  @Patch(':id')
  @RequirePermission('catalog.manage')
  @ApiOperation({ summary: 'Update product (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Product ID' })
  @ApiResponse({
    status: 200,
    description: 'Product updated',
    schema: ADMIN_PRODUCT_SCHEMA,
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid body. Or PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362)',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing the catalog.manage permission',
  })
  @ApiResponse({ status: 404, description: 'Product not found' })
  async update(@Param('id') id: string, @Body() dto: UpdateProductDto) {
    return this.productsService.update(id, dto);
  }

  @Delete(':id')
  @RequirePermission('catalog.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete product (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Product ID' })
  @ApiResponse({ status: 204, description: 'Product deleted' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing the catalog.manage permission',
  })
  @ApiResponse({ status: 404, description: 'Product not found' })
  async remove(@Param('id') id: string) {
    await this.productsService.remove(id);
  }

  @Get(':productId/variants')
  @ApiOperation({ summary: 'List variants for product (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'productId', description: 'Product ID' })
  @ApiResponse({ status: 200, description: 'Variants list' })
  async listVariants(@Param('productId') productId: string) {
    return this.productsService.listVariants(productId);
  }

  @Post(':productId/options')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiResponse({ status: HttpStatus.CREATED, description: 'Option created' })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'The product already has an option with this code, or already has a color option',
  })
  @ApiQuery({
    name: 'confirmPlanHash',
    required: false,
    description:
      'Hash returned in the 409 VARIANT_DATA_LOSS body. Send it to confirm the exact plan that was shown.',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'VARIANT_DATA_LOSS: the change would delete or disable variants holding data (prices, stock, tiers, discounts, images), or delete upcharges or template effects. Body: { code, planHash, totals, plan }. Nothing is written. Repeat the request with confirmPlanHash=planHash to confirm. Other 409s: duplicate option code, second color option.',
  })
  @ApiOperation({ summary: 'Create product option (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'productId', description: 'Product ID' })
  async createOption(
    @Param('productId') productId: string,
    @Body() dto: CreateOptionDto,
    @Query('confirmPlanHash') confirmPlanHash?: string,
  ) {
    return this.productsService.createOption(productId, dto, confirmPlanHash);
  }

  @Get(':productId/options')
  @ApiOperation({
    summary: 'List product options (admin)',
    description:
      'Returns the same payload as GET /admin/products/:id (admin detail), including options for any product status.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'productId', description: 'Product ID' })
  async listOptions(@Param('productId') productId: string) {
    return this.productsService.adminFindOne(productId);
  }

  @Patch(':productId/options/:optionId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Option updated' })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'The product already has an option with this code, or already has a color option',
  })
  @ApiQuery({
    name: 'confirmPlanHash',
    required: false,
    description:
      'Hash returned in the 409 VARIANT_DATA_LOSS body. Send it to confirm the exact plan that was shown.',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'VARIANT_DATA_LOSS: the change would delete or disable variants holding data (prices, stock, tiers, discounts, images), or delete upcharges or template effects. Body: { code, planHash, totals, plan }. Nothing is written. Repeat the request with confirmPlanHash=planHash to confirm. Other 409s: duplicate option code, second color option.',
  })
  @ApiOperation({ summary: 'Update product option (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'optionId', description: 'Option ID' })
  async updateOption(
    @Param('productId') productId: string,
    @Param('optionId') optionId: string,
    @Body() dto: UpdateOptionDto,
    @Query('confirmPlanHash') confirmPlanHash?: string,
  ) {
    return this.productsService.updateOption(
      productId,
      optionId,
      dto,
      confirmPlanHash,
    );
  }

  @Delete(':productId/options/:optionId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiQuery({
    name: 'confirmPlanHash',
    required: false,
    description:
      'Hash returned in the 409 VARIANT_DATA_LOSS body. Send it to confirm the exact plan that was shown.',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'VARIANT_DATA_LOSS: the change would delete or disable variants holding data (prices, stock, tiers, discounts, images), or delete upcharges or template effects. Body: { code, planHash, totals, plan }. Nothing is written. Repeat the request with confirmPlanHash=planHash to confirm. Other 409s: duplicate option code, second color option.',
  })
  @ApiOperation({ summary: 'Delete product option (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'optionId', description: 'Option ID' })
  async deleteOption(
    @Param('productId') productId: string,
    @Param('optionId') optionId: string,
    @Query('confirmPlanHash') confirmPlanHash?: string,
  ) {
    await this.productsService.deleteOption(
      productId,
      optionId,
      confirmPlanHash,
    );
  }

  @Post(':productId/options/:optionId/values')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Option value created',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid request, such as a bad `metadata.hex` on a color value',
  })
  @ApiQuery({
    name: 'confirmPlanHash',
    required: false,
    description:
      'Hash returned in the 409 VARIANT_DATA_LOSS body. Send it to confirm the exact plan that was shown.',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'VARIANT_DATA_LOSS: the change would delete or disable variants holding data (prices, stock, tiers, discounts, images), or delete upcharges or template effects. Body: { code, planHash, totals, plan }. Nothing is written. Repeat the request with confirmPlanHash=planHash to confirm. Other 409s: duplicate option code, second color option.',
  })
  @ApiOperation({ summary: 'Create option value (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'optionId', description: 'Option ID' })
  async createOptionValue(
    @Param('productId') productId: string,
    @Param('optionId') optionId: string,
    @Body() dto: CreateOptionValueDto,
    @Query('confirmPlanHash') confirmPlanHash?: string,
  ) {
    return this.productsService.createOptionValue(
      productId,
      optionId,
      dto,
      confirmPlanHash,
    );
  }

  @Patch(':productId/options/:optionId/values/:valueId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @ApiResponse({ status: HttpStatus.OK, description: 'Option value updated' })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'Invalid request, such as a bad `metadata.hex` on a color value',
  })
  @ApiQuery({
    name: 'confirmPlanHash',
    required: false,
    description:
      'Hash returned in the 409 VARIANT_DATA_LOSS body. Send it to confirm the exact plan that was shown.',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'VARIANT_DATA_LOSS: the change would delete or disable variants holding data (prices, stock, tiers, discounts, images), or delete upcharges or template effects. Body: { code, planHash, totals, plan }. Nothing is written. Repeat the request with confirmPlanHash=planHash to confirm. Other 409s: duplicate option code, second color option.',
  })
  @ApiOperation({ summary: 'Update option value (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'valueId', description: 'Option value ID' })
  async updateOptionValue(
    @Param('productId') productId: string,
    @Param('valueId') valueId: string,
    @Body() dto: UpdateOptionValueDto,
    @Query('confirmPlanHash') confirmPlanHash?: string,
  ) {
    return this.productsService.updateOptionValue(
      productId,
      valueId,
      dto,
      confirmPlanHash,
    );
  }

  @Delete(':productId/options/:optionId/values/:valueId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiQuery({
    name: 'confirmPlanHash',
    required: false,
    description:
      'Hash returned in the 409 VARIANT_DATA_LOSS body. Send it to confirm the exact plan that was shown.',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'VARIANT_DATA_LOSS: the change would delete or disable variants holding data (prices, stock, tiers, discounts, images), or delete upcharges or template effects. Body: { code, planHash, totals, plan }. Nothing is written. Repeat the request with confirmPlanHash=planHash to confirm. Other 409s: duplicate option code, second color option.',
  })
  @ApiOperation({ summary: 'Delete option value (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'valueId', description: 'Option value ID' })
  async deleteOptionValue(
    @Param('productId') productId: string,
    @Param('valueId') valueId: string,
    @Query('confirmPlanHash') confirmPlanHash?: string,
  ) {
    await this.productsService.deleteOptionValue(
      productId,
      valueId,
      confirmPlanHash,
    );
  }

  @Post(':productId/images')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create product image from URL (admin, async)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async createImage(
    @Param('productId') productId: string,
    @Body() dto: CreateProductImageDto,
  ) {
    return this.productsService.createProductImage(productId, dto);
  }

  @Post(':productId/images/upload')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Upload product image (admin, async)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        sortOrder: { type: 'number' },
        altText: { type: 'string' },
        variantId: { type: 'string' },
      },
    },
  })
  // The limit stops the upload while it is received; the validator below would only refuse it
  // after the whole file sat in memory (TTW-298).
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MEDIA_MAX_BYTES } }),
  )
  async uploadImage(
    @Param('productId') productId: string,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MEDIA_MAX_BYTES }),
          new FileTypeValidator({ fileType: /image\/(jpeg|png|webp)/ }),
        ],
      }),
    )
    file: UploadedImageFile,
    @Body() dto: CreateProductImageUploadDto,
  ) {
    return this.productsService.uploadProductImage(productId, file, dto);
  }

  @Patch(':productId/images/:imageId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @ApiOperation({ summary: 'Update product image (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async updateImage(
    @Param('imageId') imageId: string,
    @Body() dto: UpdateProductImageDto,
  ) {
    return this.productsService.updateProductImage(imageId, dto);
  }

  @Delete(':productId/images/:imageId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete product image (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async deleteImage(@Param('imageId') imageId: string) {
    await this.productsService.deleteProductImage(imageId);
  }

  @Post(':productId/images/:imageId/roles')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Assign image role (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async createImageRole(
    @Param('productId') productId: string,
    @Param('imageId') imageId: string,
    @Body() dto: CreateProductImageRoleDto,
  ) {
    return this.productsService.createProductImageRole(productId, imageId, dto);
  }

  @Patch(':productId/image-roles/:roleId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @ApiOperation({ summary: 'Update image role (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async updateImageRole(
    @Param('roleId') roleId: string,
    @Body() dto: UpdateProductImageRoleDto,
  ) {
    return this.productsService.updateProductImageRole(roleId, dto);
  }

  @Delete(':productId/image-roles/:roleId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete image role (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async deleteImageRole(@Param('roleId') roleId: string) {
    await this.productsService.deleteProductImageRole(roleId);
  }

  @Post(':productId/views')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create product view (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async createView(
    @Param('productId') productId: string,
    @Body() dto: CreateProductViewDto,
  ) {
    return this.productsService.createProductView(productId, dto);
  }

  @Patch(':productId/views/:viewId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @ApiOperation({ summary: 'Update product view (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async updateView(
    @Param('viewId') viewId: string,
    @Body() dto: UpdateProductViewDto,
  ) {
    return this.productsService.updateProductView(viewId, dto);
  }

  @Delete(':productId/views/:viewId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete product view (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async deleteView(@Param('viewId') viewId: string) {
    await this.productsService.deleteProductView(viewId);
  }

  @Post(':productId/views/:viewId/print-area')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Upsert print area (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async upsertPrintArea(
    @Param('productId') productId: string,
    @Param('viewId') viewId: string,
    @Body() dto: CreatePrintAreaDto,
  ) {
    return this.productsService.upsertPrintArea(productId, viewId, dto);
  }

  @Patch(':productId/views/:viewId/print-area')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @ApiOperation({ summary: 'Update print area (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async updatePrintArea(
    @Param('productId') productId: string,
    @Param('viewId') viewId: string,
    @Body() dto: UpdatePrintAreaDto,
  ) {
    return this.productsService.upsertPrintArea(productId, viewId, dto);
  }

  @Post(':productId/views/:viewId/layers')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create template layer (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async createLayer(
    @Param('productId') productId: string,
    @Param('viewId') viewId: string,
    @Body() dto: CreateTemplateLayerDto,
  ) {
    return this.productsService.createTemplateLayer(productId, viewId, dto);
  }

  @Patch(':productId/views/:viewId/layers/:layerId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @ApiOperation({ summary: 'Update template layer (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async updateLayer(
    @Param('layerId') layerId: string,
    @Body() dto: UpdateTemplateLayerDto,
  ) {
    return this.productsService.updateTemplateLayer(layerId, dto);
  }

  @Delete(':productId/views/:viewId/layers/:layerId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete template layer (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async deleteLayer(@Param('layerId') layerId: string) {
    await this.productsService.deleteTemplateLayer(layerId);
  }

  @Post(':productId/views/:viewId/effects')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create template effect (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async createEffect(
    @Param('productId') productId: string,
    @Param('viewId') viewId: string,
    @Body() dto: CreateTemplateEffectDto,
  ) {
    return this.productsService.createTemplateEffect(productId, viewId, dto);
  }

  @Patch(':productId/views/:viewId/effects/:effectId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @ApiOperation({ summary: 'Update template effect (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async updateEffect(
    @Param('effectId') effectId: string,
    @Body() dto: UpdateTemplateEffectDto,
  ) {
    return this.productsService.updateTemplateEffect(effectId, dto);
  }

  @Delete(':productId/views/:viewId/effects/:effectId')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete template effect (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  async deleteEffect(@Param('effectId') effectId: string) {
    await this.productsService.deleteTemplateEffect(effectId);
  }

  @Post(':productId/prices')
  @RequirePermission('pricing.manage')
  @ApiForbiddenResponse({
    description: 'Missing the pricing.manage permission',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Upsert product price (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 400,
    description:
      'PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362)',
  })
  async upsertProductPrice(
    @Param('productId') productId: string,
    @Body() dto: CreateProductPriceDto,
  ) {
    return this.productsService.upsertProductPrice(productId, dto);
  }

  @Patch(':productId/prices/:priceId')
  @RequirePermission('pricing.manage')
  @ApiForbiddenResponse({
    description: 'Missing the pricing.manage permission',
  })
  @ApiOperation({ summary: 'Update product price (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 400,
    description:
      'PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362)',
  })
  async updateProductPrice(
    @Param('priceId') priceId: string,
    @Body() dto: UpdateProductPriceDto,
  ) {
    return this.productsService.updateProductPrice(priceId, dto);
  }

  @Delete(':productId/prices/:priceId')
  @RequirePermission('pricing.manage')
  @ApiForbiddenResponse({
    description: 'Missing the pricing.manage permission',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete product price (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 400,
    description:
      'PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362)',
  })
  async deleteProductPrice(@Param('priceId') priceId: string) {
    await this.productsService.deleteProductPrice(priceId);
  }

  @Post(':productId/variants/:variantId/prices')
  @RequirePermission('pricing.manage')
  @ApiForbiddenResponse({
    description: 'Missing the pricing.manage permission',
  })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Upsert variant price (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 400,
    description:
      'PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362)',
  })
  async upsertVariantPrice(
    @Param('variantId') variantId: string,
    @Body() dto: CreateVariantPriceDto,
  ) {
    return this.productsService.upsertVariantPrice(variantId, dto);
  }

  @Patch(':productId/variants/:variantId/prices/:priceId')
  @RequirePermission('pricing.manage')
  @ApiForbiddenResponse({
    description: 'Missing the pricing.manage permission',
  })
  @ApiOperation({ summary: 'Update variant price (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 400,
    description:
      'PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362)',
  })
  async updateVariantPrice(
    @Param('priceId') priceId: string,
    @Body() dto: UpdateVariantPriceDto,
  ) {
    return this.productsService.updateVariantPrice(priceId, dto);
  }

  @Delete(':productId/variants/:variantId/prices/:priceId')
  @RequirePermission('pricing.manage')
  @ApiForbiddenResponse({
    description: 'Missing the pricing.manage permission',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete variant price (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 400,
    description:
      'PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362)',
  })
  async deleteVariantPrice(@Param('priceId') priceId: string) {
    await this.productsService.deleteVariantPrice(priceId);
  }

  @Post(':productId/variants/enable')
  @RequirePermission('catalog.manage')
  @ApiForbiddenResponse({
    description: 'Missing the catalog.manage permission',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Enable several variants at once (admin)',
    description:
      'For the variants a regeneration just created unavailable. Revalidates every id server-side. Without acknowledgeUnpriced, variants with no own price or no tracked stock are not enabled: 409 VARIANTS_NOT_READY, nothing written.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Variants enabled: { enabled, variantIds }',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      'VARIANTS_NOT_ELIGIBLE: an id is unknown, already available, retired, or has an order or stock history',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description:
      'VARIANTS_NOT_READY: some variants have no own price or no tracked stock. Body: { code, readyIds, notReady }',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'productId', description: 'Product ID' })
  @ApiResponse({
    status: 400,
    description:
      'PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362)',
  })
  async enableVariants(
    @Param('productId') productId: string,
    @Body() dto: EnableVariantsDto,
  ) {
    return this.productsService.enableVariants(productId, dto);
  }

  @Patch(':productId/variants/:variantId')
  @RequirePermission('catalog.manage')
  @ApiOperation({ summary: 'Update variant (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'variantId', description: 'Variant ID' })
  @ApiResponse({ status: 200, description: 'Variant updated' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing the catalog.manage permission',
  })
  @ApiResponse({ status: 404, description: 'Variant not found' })
  @ApiResponse({
    status: 400,
    description:
      'PRODUCT_NOT_PRICED: a product on sale needs a price for every available variant (TTW-362)',
  })
  async updateVariant(
    @Param('variantId') variantId: string,
    @Body() dto: UpdateVariantDto,
  ) {
    return this.productsService.updateVariant(variantId, dto);
  }

  @Delete(':productId/variants/:variantId')
  @RequirePermission('catalog.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete variant (admin)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'variantId', description: 'Variant ID' })
  @ApiResponse({ status: 204, description: 'Variant deleted' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing the catalog.manage permission',
  })
  @ApiResponse({ status: 404, description: 'Variant not found' })
  async removeVariant(@Param('variantId') variantId: string) {
    await this.productsService.removeVariant(variantId);
  }

  // ─── Size upcharges and print-side surcharges (TTW-094) ─────────────

  @Get(':productId/surcharges')
  @ApiOperation({
    summary: 'List size upcharges and print-side surcharges (admin)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'productId', description: 'Product ID' })
  @ApiResponse({
    status: 200,
    description: 'Every size upcharge and product-level view surcharge',
    type: ProductSurchargesResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Product not found' })
  async listSurcharges(
    @Param('productId') productId: string,
  ): Promise<ProductSurchargesResponseDto> {
    return this.surchargesService.listForProduct(productId);
  }

  @Put(':productId/options/:optionId/values/:valueId/upcharges/:currency')
  @RequirePermission('pricing.manage')
  @ApiOperation({
    summary: 'Set the size (option value) upcharge for a currency (admin)',
    description:
      'Creates or replaces the upcharge. Safe to repeat. Applies to new quotes and orders only: existing orders keep their price.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'productId', description: 'Product ID' })
  @ApiParam({ name: 'optionId', description: 'Option ID' })
  @ApiParam({ name: 'valueId', description: 'Option value ID' })
  @ApiParam({ name: 'currency', enum: CurrencyCode })
  @ApiBody({ type: SetSurchargeDto })
  @ApiResponse({
    status: 200,
    description: 'Upcharge saved',
    type: OptionValueUpchargeResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid amount or currency' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing the pricing.manage permission',
  })
  @ApiResponse({
    status: 404,
    description: 'Option value not found for this product',
  })
  async setOptionValueUpcharge(
    @Param('productId') productId: string,
    @Param('optionId') optionId: string,
    @Param('valueId') valueId: string,
    @Param('currency', new ParseEnumPipe(CurrencyCode)) currency: CurrencyCode,
    @Body() dto: SetSurchargeDto,
  ): Promise<OptionValueUpchargeResponseDto> {
    return this.surchargesService.setOptionValueUpcharge(
      productId,
      optionId,
      valueId,
      currency,
      dto.amount,
    );
  }

  @Delete(':productId/options/:optionId/values/:valueId/upcharges/:currency')
  @RequirePermission('pricing.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove the size (option value) upcharge for a currency (admin)',
    description: 'Succeeds when there is nothing to remove.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'productId', description: 'Product ID' })
  @ApiParam({ name: 'optionId', description: 'Option ID' })
  @ApiParam({ name: 'valueId', description: 'Option value ID' })
  @ApiParam({ name: 'currency', enum: CurrencyCode })
  @ApiResponse({ status: 204, description: 'Upcharge removed or absent' })
  @ApiResponse({ status: 400, description: 'Invalid currency' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing the pricing.manage permission',
  })
  @ApiResponse({
    status: 404,
    description: 'Option value not found for this product',
  })
  async deleteOptionValueUpcharge(
    @Param('productId') productId: string,
    @Param('optionId') optionId: string,
    @Param('valueId') valueId: string,
    @Param('currency', new ParseEnumPipe(CurrencyCode)) currency: CurrencyCode,
  ): Promise<void> {
    await this.surchargesService.deleteOptionValueUpcharge(
      productId,
      optionId,
      valueId,
      currency,
    );
  }

  @Put(':productId/views/:viewId/surcharges/:currency')
  @RequirePermission('pricing.manage')
  @ApiOperation({
    summary: 'Set the print-side surcharge of a view for a currency (admin)',
    description:
      'Creates or replaces the product-level surcharge (all variants). Safe to repeat. The first view of a design is free; the surcharge applies to the other views. Applies to new quotes and orders only.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'productId', description: 'Product ID' })
  @ApiParam({ name: 'viewId', description: 'Product view ID' })
  @ApiParam({ name: 'currency', enum: CurrencyCode })
  @ApiBody({ type: SetSurchargeDto })
  @ApiResponse({
    status: 200,
    description: 'Surcharge saved',
    type: ViewSurchargeResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid amount or currency' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing the pricing.manage permission',
  })
  @ApiResponse({ status: 404, description: 'View not found for this product' })
  async setViewSurcharge(
    @Param('productId') productId: string,
    @Param('viewId') viewId: string,
    @Param('currency', new ParseEnumPipe(CurrencyCode)) currency: CurrencyCode,
    @Body() dto: SetSurchargeDto,
  ): Promise<ViewSurchargeResponseDto> {
    return this.surchargesService.setViewSurcharge(
      productId,
      viewId,
      currency,
      dto.amount,
    );
  }

  @Delete(':productId/views/:viewId/surcharges/:currency')
  @RequirePermission('pricing.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove the print-side surcharge of a view for a currency (admin)',
    description:
      'Removes the product-level surcharge only. Succeeds when there is nothing to remove.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'productId', description: 'Product ID' })
  @ApiParam({ name: 'viewId', description: 'Product view ID' })
  @ApiParam({ name: 'currency', enum: CurrencyCode })
  @ApiResponse({ status: 204, description: 'Surcharge removed or absent' })
  @ApiResponse({ status: 400, description: 'Invalid currency' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 403,
    description: 'Missing the pricing.manage permission',
  })
  @ApiResponse({ status: 404, description: 'View not found for this product' })
  async deleteViewSurcharge(
    @Param('productId') productId: string,
    @Param('viewId') viewId: string,
    @Param('currency', new ParseEnumPipe(CurrencyCode)) currency: CurrencyCode,
  ): Promise<void> {
    await this.surchargesService.deleteViewSurcharge(
      productId,
      viewId,
      currency,
    );
  }
}
