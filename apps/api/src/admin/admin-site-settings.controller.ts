import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Logger,
  Patch,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiCookieAuth,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { UserRole } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateSiteSettingsDto } from './dto/update-site-settings.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { AuditService } from '../audit/audit.service';
import { AdminPermissionsService } from '../auth/admin-permissions.service';
import { AuditAction } from '../generated/prisma/enums';
import { isPayoutAutoExecuteEnabled } from '../payouts/payout-eligibility';
import { assertAutoExecuteModeAllowed } from '../payouts/payout-eligibility.helpers';

const SITE_SETTINGS_ID = 'default';

/** TTW-322 Q7: these fields drive the payout scheduler, so changing one also needs `payouts.approve`. */
const PAYOUT_SETTING_FIELDS = [
  'payoutMode',
  'payoutCadenceDays',
  'payoutSettlementHoldDays',
  'minimumPayoutAmount',
] as const;
const PAYOUT_SETTING_DEFAULTS: Record<
  (typeof PAYOUT_SETTING_FIELDS)[number],
  string | number | null
> = {
  payoutMode: 'MANUAL',
  payoutCadenceDays: 7,
  payoutSettlementHoldDays: 7,
  minimumPayoutAmount: null,
};

@ApiTags('Admin')
@Controller('admin/site-settings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@RequirePermission('settings.manage')
@ApiResponse({
  status: 403,
  description: 'Forbidden: the admin role does not hold settings.manage',
})
export class AdminSiteSettingsController {
  private readonly logger = new Logger(AdminSiteSettingsController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly permissions: AdminPermissionsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get site settings' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description:
      'Site settings. When no settings exist yet, vatRate is null (never 0) so the admin must enter a rate before saving (TTW-084).',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async findOne() {
    const settings = await this.prisma.siteSettings.findUnique({
      where: { id: SITE_SETTINGS_ID },
    });
    if (!settings) {
      // TTW-084: no VAT rate has been set. Report null rather than 0 so the
      // admin form cannot silently save 0% back.
      return {
        id: SITE_SETTINGS_ID,
        vatRate: null,
        pricesIncludeVat: true,
        vatAppliesToShipping: true,
        currency: 'NGN',
        payoutMode: 'MANUAL',
        payoutCadenceDays: 7,
        payoutSettlementHoldDays: 7,
        minimumPayoutAmount: null,
        autoRetryFailedPayouts: true,
        invoiceSellerLegalName: null,
        invoiceSellerAddress: null,
        invoiceSellerTaxNumber: null,
        createdAt: null,
        updatedAt: null,
      };
    }
    return {
      ...settings,
      vatRate: Number(settings.vatRate),
      minimumPayoutAmount:
        settings.minimumPayoutAmount != null
          ? Number(settings.minimumPayoutAmount)
          : null,
    };
  }

  @Patch()
  @ApiOperation({ summary: 'Update site settings' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({ status: 200, description: 'Updated site settings' })
  @ApiResponse({
    status: 400,
    description:
      'Invalid input, AUTO_EXECUTE not allowed, or vatRate missing while site settings do not exist yet',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  async update(
    @Body() dto: UpdateSiteSettingsDto,
    @CurrentUser() user: RequestUser,
  ) {
    // TTW-322 Q7: without `payouts.approve` a payout field may be resent as it is stored (the form
    // sends every field) but never changed. Compared against the stored row (or the defaults when
    // there is none) and dropped from what is written, so the update never touches them.
    const current = await this.prisma.siteSettings.findUnique({
      where: { id: SITE_SETTINGS_ID },
    });
    const mayChangePayoutFields = (await this.permissions.forUser(user.id)).has(
      'payouts.approve',
    );
    if (!mayChangePayoutFields) {
      const stored: Record<string, string | number | null> = current
        ? {
            payoutMode: current.payoutMode,
            payoutCadenceDays: current.payoutCadenceDays,
            payoutSettlementHoldDays: current.payoutSettlementHoldDays,
            minimumPayoutAmount:
              current.minimumPayoutAmount != null
                ? Number(current.minimumPayoutAmount)
                : null,
          }
        : PAYOUT_SETTING_DEFAULTS;
      for (const field of PAYOUT_SETTING_FIELDS) {
        const sent = dto[field];
        if (sent === undefined) continue;
        const sentValue = typeof sent === 'string' ? sent : Number(sent);
        if (
          (sent as unknown) === null
            ? stored[field] !== null
            : sentValue !== stored[field]
        ) {
          this.logger.warn('permission_denied permission=payouts.approve');
          throw new ForbiddenException('You do not have permission to do this');
        }
        delete dto[field];
      }
    }

    const data: Record<string, unknown> = {};
    if (dto.vatRate !== undefined) data.vatRate = dto.vatRate;
    if (dto.pricesIncludeVat !== undefined)
      data.pricesIncludeVat = dto.pricesIncludeVat;
    if (dto.vatAppliesToShipping !== undefined)
      data.vatAppliesToShipping = dto.vatAppliesToShipping;
    if (dto.currency !== undefined) data.currency = dto.currency;
    if (dto.payoutMode !== undefined) {
      assertAutoExecuteModeAllowed(
        dto.payoutMode,
        isPayoutAutoExecuteEnabled(process.env.PAYOUT_AUTO_EXECUTE_ENABLED),
      );
      data.payoutMode = dto.payoutMode;
    }
    if (dto.payoutCadenceDays !== undefined)
      data.payoutCadenceDays = dto.payoutCadenceDays;
    if (dto.payoutSettlementHoldDays !== undefined)
      data.payoutSettlementHoldDays = dto.payoutSettlementHoldDays;
    if (dto.minimumPayoutAmount !== undefined)
      data.minimumPayoutAmount = dto.minimumPayoutAmount;
    if (dto.autoRetryFailedPayouts !== undefined)
      data.autoRetryFailedPayouts = dto.autoRetryFailedPayouts;
    // TTW-108: seller identity for VAT invoices. Blank means "not set".
    if (dto.invoiceSellerLegalName !== undefined)
      data.invoiceSellerLegalName = dto.invoiceSellerLegalName.trim() || null;
    if (dto.invoiceSellerAddress !== undefined)
      data.invoiceSellerAddress = dto.invoiceSellerAddress.trim() || null;
    if (dto.invoiceSellerTaxNumber !== undefined)
      data.invoiceSellerTaxNumber = dto.invoiceSellerTaxNumber.trim() || null;

    const before = current;
    // TTW-084: never create the row with a VAT rate nobody set. If the row
    // vanished between this read and the upsert, recreate it with the rate
    // that was just read.
    const createVatRate = dto.vatRate ?? before?.vatRate;
    if (createVatRate === undefined) {
      throw new BadRequestException(
        'vatRate is required when site settings do not exist yet',
      );
    }
    const updated = await this.prisma.siteSettings.upsert({
      where: { id: SITE_SETTINGS_ID },
      create: {
        id: SITE_SETTINGS_ID,
        vatRate: createVatRate,
        pricesIncludeVat: dto.pricesIncludeVat ?? true,
        vatAppliesToShipping: dto.vatAppliesToShipping ?? true,
        currency: (dto.currency ?? 'NGN') as 'NGN',
        payoutMode: dto.payoutMode ?? 'MANUAL',
        payoutCadenceDays: dto.payoutCadenceDays ?? 7,
        payoutSettlementHoldDays: dto.payoutSettlementHoldDays ?? 7,
        minimumPayoutAmount: dto.minimumPayoutAmount ?? null,
        autoRetryFailedPayouts: dto.autoRetryFailedPayouts ?? true,
        invoiceSellerLegalName: dto.invoiceSellerLegalName?.trim() || null,
        invoiceSellerAddress: dto.invoiceSellerAddress?.trim() || null,
        invoiceSellerTaxNumber: dto.invoiceSellerTaxNumber?.trim() || null,
      },
      update: data,
    });
    await this.audit.log({
      eventName: 'admin.site-settings.updated',
      action: AuditAction.UPDATE,
      entityType: 'SiteSettings',
      entityId: SITE_SETTINGS_ID,
      actorUserId: user.id,
      actorRole: user.role,
      before: before
        ? {
            ...before,
            vatRate: Number(before.vatRate),
            minimumPayoutAmount:
              before.minimumPayoutAmount != null
                ? Number(before.minimumPayoutAmount)
                : null,
          }
        : null,
      after: {
        ...updated,
        vatRate: Number(updated.vatRate),
        minimumPayoutAmount:
          updated.minimumPayoutAmount != null
            ? Number(updated.minimumPayoutAmount)
            : null,
      },
      note: 'Admin updated site settings',
    });
    return {
      ...updated,
      vatRate: Number(updated.vatRate),
      minimumPayoutAmount:
        updated.minimumPayoutAmount != null
          ? Number(updated.minimumPayoutAmount)
          : null,
    };
  }
}
