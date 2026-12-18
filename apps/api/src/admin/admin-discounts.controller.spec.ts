import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DiscountsService } from '../discounts/discounts.service';
import { AdminDiscountsController } from './admin-discounts.controller';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';

describe('AdminDiscountsController.update (TTW-333)', () => {
  async function setup() {
    const discounts = {
      update: jest.fn().mockResolvedValue({}),
      create: jest.fn().mockResolvedValue({}),
    };
    const module = await Test.createTestingModule({
      controllers: [AdminDiscountsController],
      providers: [{ provide: DiscountsService, useValue: discounts }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();
    return { controller: module.get(AdminDiscountsController), discounts };
  }

  it('keeps null (clear) for startAt, endAt, maxRedemptions and minOrderAmount', async () => {
    const { controller, discounts } = await setup();
    await controller.update('d1', {
      startAt: null,
      endAt: null,
      maxRedemptions: null,
      minOrderAmount: null,
      code: null,
    } as never);
    const sent = discounts.update.mock.calls[0][1] as Record<string, unknown>;
    expect(sent.startAt).toBeNull();
    expect(sent.endAt).toBeNull();
    expect(sent.maxRedemptions).toBeNull();
    expect(sent.minOrderAmount).toBeNull();
    expect(sent.code).toBeNull();
  });

  it('keeps omitted fields as undefined (unchanged)', async () => {
    const { controller, discounts } = await setup();
    await controller.update('d1', { status: 'INACTIVE' } as never);
    const sent = discounts.update.mock.calls[0][1] as Record<string, unknown>;
    expect(sent.startAt).toBeUndefined();
    expect(sent.endAt).toBeUndefined();
    expect(sent.maxRedemptions).toBeUndefined();
  });

  it('rejects an empty-string date instead of ignoring it', async () => {
    const { controller } = await setup();
    await expect(
      controller.update('d1', { endAt: '' } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an invalid date', async () => {
    const { controller } = await setup();
    await expect(
      controller.update('d1', { startAt: 'not-a-date' } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('turns a blank code into null on update (clear), not an empty string', async () => {
    const { controller, discounts } = await setup();
    await controller.update('d1', { code: '   ' } as never);
    expect(discounts.update.mock.calls[0][1].code).toBeNull();
  });

  it('trims a code on update', async () => {
    const { controller, discounts } = await setup();
    await controller.update('d1', { code: ' SAVE10 ' } as never);
    expect(discounts.update.mock.calls[0][1].code).toBe('SAVE10');
  });

  it('does not store a blank code on create', async () => {
    const { controller, discounts } = await setup();
    await controller.create({
      type: 'PERCENTAGE',
      scope: 'ORDER',
      code: '  ',
    } as never);
    expect(discounts.create.mock.calls[0][0].code).toBeUndefined();
  });
});

describe('AdminDiscountsController.findPage (TTW-346)', () => {
  it('passes the query to the service and returns its page', async () => {
    const page = { items: [], total: 0, page: 2, limit: 10, totalPages: 1 };
    const discounts = { findPage: jest.fn().mockResolvedValue(page) };
    const module = await Test.createTestingModule({
      controllers: [AdminDiscountsController],
      providers: [{ provide: DiscountsService, useValue: discounts }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();
    const controller = module.get(AdminDiscountsController);
    await expect(controller.findPage({ page: 2, limit: 10 })).resolves.toBe(
      page,
    );
    expect(discounts.findPage).toHaveBeenCalledWith({ page: 2, limit: 10 });
  });

  it('is declared before the :id route so "page" is not read as an id', () => {
    const names = Object.getOwnPropertyNames(
      AdminDiscountsController.prototype,
    );
    expect(names.indexOf('findPage')).toBeGreaterThan(-1);
    expect(names.indexOf('findPage')).toBeLessThan(names.indexOf('findOne'));
  });
});
