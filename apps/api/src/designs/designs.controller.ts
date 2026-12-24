import {
  Controller,
  Get,
  Header,
  Post,
  Put,
  StreamableFile,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiParam,
  ApiBody,
  ApiConsumes,
} from '@nestjs/swagger';
import { DesignsService } from './designs.service';
import {
  CustomerDesignListItemDto,
  CustomerDesignOptionDto,
} from './dto/customer-design-list-item.dto';
import { ApiPaginatedResponse, PageQueryDto } from '../common/pagination';
import { CreateDesignDto } from './dto/create-design.dto';
import { CreateDesignShareDto } from './dto/create-design-share.dto';
import { UpdateDesignDto } from './dto/update-design.dto';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/jwt/optional-jwt.guard';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { PRINT_FILE_MAX_BYTES } from './design-print-file';

@ApiTags('Designs')
@Controller('designs')
@UseGuards(JwtAuthGuard)
export class DesignsController {
  constructor(private readonly designsService: DesignsService) {}

  /**
   * Create a new design
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a design' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiBody({ type: CreateDesignDto })
  @ApiResponse({ status: 201, description: 'Design created' })
  @ApiResponse({
    status: 400,
    description:
      'Invalid input, product not found, or design content refused (TTW-100). Content errors carry a stable `code`: DESIGN_TOO_LARGE, DESIGN_STRUCTURE_INVALID, DESIGN_FIELD_NOT_ALLOWED, DESIGN_FIELD_VALUE_INVALID, DESIGN_OBJECT_TYPE_NOT_ALLOWED, DESIGN_IMAGE_EXTERNAL, DESIGN_IMAGE_ASSET_MISSING, DESIGN_ASSET_NOT_FOUND, DESIGN_ASSET_NOT_READY, DESIGN_ASSET_NOT_APPROVED.',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async create(
    @CurrentUser() user: RequestUser,
    @Body() createDesignDto: CreateDesignDto,
  ) {
    return this.designsService.create(user.id, createDesignDto);
  }

  /**
   * List current user's designs
   */
  @Get()
  @ApiOperation({ summary: 'List my designs' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiPaginatedResponse(CustomerDesignListItemDto, 'One page of my designs')
  @ApiResponse({ status: 400, description: 'Invalid page or limit' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async findAll(
    @CurrentUser() user: RequestUser,
    @Query() query: PageQueryDto,
  ) {
    return this.designsService.findAll(user.id, query);
  }

  /**
   * Every design of mine (capped), for pickers. Declared before `:id`.
   */
  @Get('options')
  @ApiOperation({ summary: 'My designs for a picker (id, name, status)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, type: [CustomerDesignOptionDto] })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async options(@CurrentUser() user: RequestUser) {
    return this.designsService.optionsFor(user.id);
  }

  /**
   * Get a design by ID (own only)
   */
  @Get(':id')
  @ApiOperation({ summary: 'Get design by ID' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Design ID' })
  @ApiResponse({
    status: 200,
    description:
      'Design, with `moderation`: for a rejected or flagged design (or one whose appeal was resolved), the decision id to appeal, the customer-safe reason, the appeal deadline and the latest appeal; null otherwise',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Design not found' })
  async findOne(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.designsService.findOneWithModeration(user.id, id);
  }

  /**
   * Update a design (own only)
   */
  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update a design' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Design ID' })
  @ApiBody({ type: UpdateDesignDto })
  @ApiResponse({ status: 200, description: 'Design updated' })
  @ApiResponse({
    status: 400,
    description:
      'Invalid input or design content refused (TTW-100). Content errors carry a stable `code`, the same as on create.',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Design not found' })
  async update(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() updateDesignDto: UpdateDesignDto,
  ) {
    return this.designsService.update(user.id, id, updateDesignDto);
  }

  /**
   * Delete a design (own only)
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a design' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Design ID' })
  @ApiResponse({ status: 204, description: 'Design deleted' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Design not found' })
  async remove(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    await this.designsService.remove(user.id, id);
  }

  /**
   * Upload a thumbnail for a design (PNG/JPEG/WebP, ≤ 2 MB). The picture is stored privately
   * and moderated; Design.thumbnailUrl becomes the stable API path of `GET :id/thumbnail`.
   */
  @Post(':id/thumbnail')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('thumbnail', { limits: { fileSize: 2 * 1024 * 1024 } }),
  )
  @ApiOperation({ summary: 'Upload design thumbnail' })
  @ApiConsumes('multipart/form-data')
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Design ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: { thumbnail: { type: 'string', format: 'binary' } },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Thumbnail uploaded',
    schema: {
      type: 'object',
      properties: {
        thumbnailUrl: {
          type: 'string',
          example: '/designs/design-id/thumbnail',
          description: 'API path (relative to the API base) of the thumbnail',
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Invalid file or missing' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Design not found' })
  async uploadThumbnail(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) throw new BadRequestException('thumbnail file is required');
    return this.designsService.uploadThumbnail(user.id, id, {
      buffer: file.buffer,
      mimetype: file.mimetype,
    });
  }

  /**
   * Faces of a design that hold artwork and whether each print file is up to date (TTW-387).
   */
  @Get(':id/print-files')
  @ApiOperation({
    summary: 'Which faces of a design need a print file',
    description:
      'One entry per face that holds artwork. `current` is true when the stored print file was drawn from exactly the saved face and print area.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Design ID' })
  @ApiResponse({
    status: 200,
    description: 'Faces with artwork and the state of their print file',
    schema: {
      type: 'object',
      properties: {
        faces: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              viewKey: { type: 'string', example: 'front' },
              current: { type: 'boolean' },
            },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Not the owner of the design' })
  @ApiResponse({ status: 404, description: 'Design not found' })
  async printFileStatus(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
  ) {
    return this.designsService.printFileStatus(user.id, id);
  }

  /**
   * Upload the print file of one face (TTW-384): the design only, cropped to the print area,
   * on a transparent PNG (≤ 25 MB). Stored privately; a new upload replaces the face's file.
   * Orders freeze the file by its hash, so replacing it never changes an order already placed.
   */
  // TTW-388: a face is sent once per save; this stops a loop of heavy uploads.
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Put(':id/print-files/:viewKey')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: PRINT_FILE_MAX_BYTES } }),
  )
  @ApiOperation({ summary: 'Upload the print file of one face of a design' })
  @ApiConsumes('multipart/form-data')
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Design ID' })
  @ApiParam({ name: 'viewKey', description: 'Key of the product face' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'designUpdatedAt'],
      properties: {
        file: { type: 'string', format: 'binary' },
        designUpdatedAt: {
          type: 'string',
          format: 'date-time',
          description:
            'The `updatedAt` of the design the picture was drawn from. A newer save answers 409.',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Print file stored',
    schema: {
      type: 'object',
      properties: {
        viewKey: { type: 'string', example: 'front' },
        width: { type: 'integer', example: 1200 },
        height: { type: 'integer', example: 1000 },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      'Not a PNG, too large, unknown face, missing designUpdatedAt, or refused by the screening',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Not the owner of the design' })
  @ApiResponse({ status: 404, description: 'Design not found' })
  @ApiResponse({
    status: 409,
    description: 'The design was saved again since the file was drawn',
  })
  @ApiResponse({
    status: 429,
    description: 'Too many uploads, try again shortly',
  })
  async uploadPrintFile(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Param('viewKey') viewKey: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('designUpdatedAt') designUpdatedAt: string | undefined,
  ) {
    if (!file) throw new BadRequestException('file is required');
    return this.designsService.uploadPrintFile(
      user.id,
      id,
      viewKey,
      { buffer: file.buffer, mimetype: file.mimetype },
      typeof designUpdatedAt === 'string' ? designUpdatedAt : '',
    );
  }

  /**
   * Bytes of a design thumbnail (TTW-237). Stable path: `Design.thumbnailUrl` holds it.
   * The owner and admins always read it; anyone else, with or without a session, only while
   * the design is APPROVED. Every denial is the same 404.
   */
  @Get(':id/thumbnail')
  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @Header('Referrer-Policy', 'no-referrer')
  @ApiOperation({ summary: 'Read a design thumbnail (image bytes)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Design ID' })
  @ApiResponse({
    status: 200,
    description: 'The thumbnail (WebP).',
    content: { 'image/webp': { schema: { type: 'string', format: 'binary' } } },
  })
  @ApiResponse({
    status: 404,
    description:
      'Unknown design, no thumbnail, or a design that is not APPROVED for a reader who is neither its owner nor an admin',
  })
  async thumbnail(
    @CurrentUser() user: RequestUser | null,
    @Param('id') id: string,
  ) {
    const { stream, contentType, contentLength } =
      await this.designsService.openThumbnail(user, id);
    return new StreamableFile(stream, {
      type: contentType,
      disposition: 'inline',
      length: contentLength,
    });
  }

  /**
   * Duplicate a design (own only). Clones rows and resets moderation to PENDING.
   */
  @Post(':id/duplicate')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Duplicate a design' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Design ID' })
  @ApiResponse({ status: 201, description: 'Duplicated design' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Design not found' })
  async duplicate(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.designsService.duplicate(user.id, id);
  }

  /**
   * Create a digested share link for a design (own only). Returns the bearer once.
   */
  @Post(':id/share')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create an expiring digested share link for a design',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Design ID' })
  @ApiResponse({
    status: 201,
    description: 'Share link created (plaintext token returned once)',
  })
  @ApiResponse({
    status: 400,
    description: 'Disallowed TTL or moderation state',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Design not found' })
  async share(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() body: CreateDesignShareDto,
  ) {
    return this.designsService.createShareLink(user.id, id, body.ttlDays);
  }

  @Get(':id/share-links')
  @ApiOperation({
    summary: 'List share links for a design (no plaintext tokens)',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'Design ID' })
  listShareLinks(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.designsService.listShareLinks(user.id, id);
  }

  @Post(':id/share-links/:linkId/revoke')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke a design share link (idempotent)' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  revokeShareLink(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Param('linkId') linkId: string,
  ) {
    return this.designsService.revokeShareLink(user.id, id, linkId);
  }
}
