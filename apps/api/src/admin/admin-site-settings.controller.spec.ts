import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuditService } from '../audit/audit.service';
import { AdminPermissionsService } from '../auth/admin-permissions.service';
import { PrismaService } from '../prisma/prisma.service';
import { isPayoutAutoExecuteEnabled } from '../payouts/payout-eligibility';
import { assertAutoExecuteModeAllowed } from '../payouts/payout-eligibility.helpers';
import { AdminSiteSettingsController } from './admin-site-settings.controller';

describe('AdminSiteSettingsController AUTO_EXECUTE gate', () => {
  it('rejects AUTO_EXECUTE when env gate is off via shared helper', () => {
    expect(() =>
      assertAutoExecuteModeAllowed(
        'AUTO_EXECUTE',
        isPayoutAutoExecuteEnabled(undefined),
      ),
    ).toThrow(BadRequestException);
  });

  it('update path invokes assert for AUTO_EXECUTE', async () => {
    const prev = process.env.PAYOUT_AUTO_EXECUTE_ENABLED;
    delete process.env.PAYOUT_AUTO_EXECUTE_ENABLED;
    const prisma = {
      siteSettings: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn(),
      },
    };
    const module = await Test.createTestingModule({
      controllers: [AdminSiteSettingsController],
      providers: [
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: { log: jest.fn() } },
        {
          provide: AdminPermissionsService,
          // These cases are about VAT and AUTO_EXECUTE, not about who may change payout fields.
          useValue: {
            forUser: jest.fn().mockResolvedValue(new Set(['payouts.approve'])),
          },
        },
      ],
    }).compile();
    const controller = module.get(AdminSiteSettingsController);
    try {
      await expect(
        controller.update(
          { payoutMode: 'AUTO_EXECUTE' } as never,
          { id: 'admin', role: 'ADMIN' } as never,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    } finally {
      if (prev === undefined) delete process.env.PAYOUT_AUTO_EXECUTE_ENABLED;
      else process.env.PAYOUT_AUTO_EXECUTE_ENABLED = prev;
    }
  });
});

describe('AdminSiteSettingsController AUTO_EXECUTE when the env gate is on (TTW-211)', () => {
  it('accepts AUTO_EXECUTE and stores it', async () => {
    const prev = process.env.PAYOUT_AUTO_EXECUTE_ENABLED;
    process.env.PAYOUT_AUTO_EXECUTE_ENABLED = 'true';
    const prisma = {
      siteSettings: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'default', vatRate: 0.075 }),
        upsert: jest.fn().mockImplementation(({ update }) =>
          Promise.resolve({
            id: 'default',
            vatRate: 0.075,
            minimumPayoutAmount: null,
            ...update,
          }),
        ),
      },
    };
    const module = await Test.createTestingModule({
      controllers: [AdminSiteSettingsController],
      providers: [
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: { log: jest.fn() } },
        {
          provide: AdminPermissionsService,
          // These cases are about VAT and AUTO_EXECUTE, not about who may change payout fields.
          useValue: {
            forUser: jest.fn().mockResolvedValue(new Set(['payouts.approve'])),
          },
        },
      ],
    }).compile();
    const controller = module.get(AdminSiteSettingsController);
    try {
      const saved = await controller.update(
        { payoutMode: 'AUTO_EXECUTE' } as never,
        { id: 'admin', role: 'ADMIN' } as never,
      );
      expect(prisma.siteSettings.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ update: { payoutMode: 'AUTO_EXECUTE' } }),
      );
      expect(saved.payoutMode).toBe('AUTO_EXECUTE');
    } finally {
      if (prev === undefined) delete process.env.PAYOUT_AUTO_EXECUTE_ENABLED;
      else process.env.PAYOUT_AUTO_EXECUTE_ENABLED = prev;
    }
  });
});

describe('AdminSiteSettingsController VAT on first save (TTW-084)', () => {
  async function build(existing: unknown) {
    const prisma = {
      siteSettings: {
        findUnique: jest.fn().mockResolvedValue(existing),
        upsert: jest.fn().mockImplementation(({ create, update }) =>
          Promise.resolve({
            id: 'default',
            vatRate: 0.075,
            pricesIncludeVat: true,
            vatAppliesToShipping: true,
            currency: 'NGN',
            payoutMode: 'MANUAL',
            payoutCadenceDays: 7,
            payoutSettlementHoldDays: 7,
            minimumPayoutAmount: null,
            autoRetryFailedPayouts: true,
            ...(existing ? update : create),
          }),
        ),
      },
    };
    const module = await Test.createTestingModule({
      controllers: [AdminSiteSettingsController],
      providers: [
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: { log: jest.fn() } },
        {
          provide: AdminPermissionsService,
          // These cases are about VAT and AUTO_EXECUTE, not about who may change payout fields.
          useValue: {
            forUser: jest.fn().mockResolvedValue(new Set(['payouts.approve'])),
          },
        },
      ],
    }).compile();
    return { prisma, controller: module.get(AdminSiteSettingsController) };
  }

  const admin = { id: 'admin', role: 'ADMIN' } as never;

  it('reports no VAT rate, instead of 0, when the settings row is missing', async () => {
    const { controller } = await build(null);
    const settings = await controller.findOne();
    expect(settings.vatRate).toBeNull();
  });

  it('reports the saved VAT rate as a number', async () => {
    const { controller } = await build({
      id: 'default',
      vatRate: '0.0750',
      minimumPayoutAmount: null,
    });
    const settings = await controller.findOne();
    expect(settings.vatRate).toBe(0.075);
  });

  it('refuses to create the settings row without a VAT rate', async () => {
    const { prisma, controller } = await build(null);
    await expect(
      controller.update({ payoutCadenceDays: 14 } as never, admin),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.siteSettings.upsert).not.toHaveBeenCalled();
  });

  it('creates the settings row when the VAT rate is given', async () => {
    const { prisma, controller } = await build(null);
    await controller.update({ vatRate: 0.075 } as never, admin);
    expect(prisma.siteSettings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ vatRate: 0.075 }),
      }),
    );
  });

  it('updates other fields of an existing row without a VAT rate', async () => {
    const { prisma, controller } = await build({
      id: 'default',
      vatRate: 0.075,
      minimumPayoutAmount: null,
    });
    await controller.update({ payoutCadenceDays: 14 } as never, admin);
    expect(prisma.siteSettings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { payoutCadenceDays: 14 } }),
    );
  });

  it('reports the invoice seller details as not set when the row is missing', async () => {
    const { controller } = await build(null);
    expect(await controller.findOne()).toMatchObject({
      invoiceSellerLegalName: null,
      invoiceSellerAddress: null,
      invoiceSellerTaxNumber: null,
    });
  });

  it('stores trimmed invoice seller details and turns a blank into not set (TTW-108)', async () => {
    const { prisma, controller } = await build({
      id: 'default',
      vatRate: 0.075,
      minimumPayoutAmount: null,
    });
    await controller.update(
      {
        invoiceSellerLegalName: '  Test Seller Ltd ',
        invoiceSellerAddress: '   ',
        invoiceSellerTaxNumber: 'TIN-1',
      } as never,
      admin,
    );
    expect(prisma.siteSettings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: {
          invoiceSellerLegalName: 'Test Seller Ltd',
          invoiceSellerAddress: null,
          invoiceSellerTaxNumber: 'TIN-1',
        },
      }),
    );
  });

  it('creates the row with the invoice seller details when they are given with the VAT rate', async () => {
    const { prisma, controller } = await build(null);
    await controller.update(
      { vatRate: 0.075, invoiceSellerLegalName: 'Test Seller Ltd' } as never,
      admin,
    );
    expect(prisma.siteSettings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          invoiceSellerLegalName: 'Test Seller Ltd',
          invoiceSellerAddress: null,
        }),
      }),
    );
  });
});

describe('AdminSiteSettingsController payout fields without payouts.approve (TTW-326, TTW-322 Q7)', () => {
  async function build(existing: unknown, held: string[]) {
    const prisma = {
      siteSettings: {
        findUnique: jest.fn().mockResolvedValue(existing),
        upsert: jest.fn().mockImplementation(({ create, update }) =>
          Promise.resolve({
            id: 'default',
            vatRate: 0.075,
            minimumPayoutAmount: null,
            ...(existing ? update : create),
          }),
        ),
      },
    };
    const module = await Test.createTestingModule({
      controllers: [AdminSiteSettingsController],
      providers: [
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: { log: jest.fn() } },
        {
          provide: AdminPermissionsService,
          useValue: { forUser: jest.fn().mockResolvedValue(new Set(held)) },
        },
      ],
    }).compile();
    return { prisma, controller: module.get(AdminSiteSettingsController) };
  }

  const admin = { id: 'admin', role: 'ADMIN' } as never;
  const stored = {
    id: 'default',
    vatRate: '0.0750',
    payoutMode: 'MANUAL',
    payoutCadenceDays: 7,
    payoutSettlementHoldDays: 7,
    minimumPayoutAmount: '500.00',
  };

  it.each([
    { payoutMode: 'AUTO_APPROVAL_REQUIRED' },
    { payoutCadenceDays: 8 },
    { payoutSettlementHoldDays: 8 },
    { minimumPayoutAmount: 501 },
    { minimumPayoutAmount: null },
  ])('refuses %j and writes nothing', async (change) => {
    const { controller, prisma } = await build(stored, ['settings.manage']);
    await expect(
      controller.update(change as never, admin),
    ).rejects.toMatchObject({ status: 403 });
    expect(prisma.siteSettings.upsert).not.toHaveBeenCalled();
  });

  it('accepts the stored payout values and never writes them', async () => {
    const { controller, prisma } = await build(stored, ['settings.manage']);
    await controller.update(
      {
        vatRate: 0.1,
        payoutMode: 'MANUAL',
        payoutCadenceDays: 7,
        payoutSettlementHoldDays: 7,
        minimumPayoutAmount: 500,
      } as never,
      admin,
    );
    expect(prisma.siteSettings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { vatRate: 0.1 } }),
    );
  });

  it('compares with the defaults when there is no row yet', async () => {
    const { controller, prisma } = await build(null, ['settings.manage']);
    await expect(
      controller.update(
        { vatRate: 0.075, payoutCadenceDays: 14 } as never,
        admin,
      ),
    ).rejects.toMatchObject({ status: 403 });
    await controller.update(
      { vatRate: 0.075, payoutCadenceDays: 7 } as never,
      admin,
    );
    expect(prisma.siteSettings.upsert).toHaveBeenCalledTimes(1);
  });

  it('lets payouts.approve change a payout field', async () => {
    const { controller, prisma } = await build(stored, [
      'settings.manage',
      'payouts.approve',
    ]);
    await controller.update({ payoutCadenceDays: 14 } as never, admin);
    expect(prisma.siteSettings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { payoutCadenceDays: 14 } }),
    );
  });
});
