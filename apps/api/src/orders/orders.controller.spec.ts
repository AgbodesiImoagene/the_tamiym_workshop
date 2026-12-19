import { Test, TestingModule } from '@nestjs/testing';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { PaymentsService } from './payments.service';
import { PricingService } from '../pricing/pricing.service';
import { OrderStatus } from '../generated/prisma/enums';

const mockOrder = {
  id: 'order-1',
  userId: 'user-1',
  status: OrderStatus.PENDING_PAYMENT,
  items: [],
};

describe('OrdersController', () => {
  let controller: OrdersController;
  let ordersService: jest.Mocked<OrdersService>;
  let paymentsService: jest.Mocked<PaymentsService>;

  beforeEach(async () => {
    const mockOrdersService = {
      create: jest.fn(),
      findAll: jest.fn(),
      findOne: jest.fn(),
      cancelMyOrder: jest.fn(),
    };
    const mockPaymentsService = {
      initiatePayment: jest.fn(),
    };
    const mockPricingService = {
      quoteStandard: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [OrdersController],
      providers: [
        { provide: OrdersService, useValue: mockOrdersService },
        { provide: PaymentsService, useValue: mockPaymentsService },
        { provide: PricingService, useValue: mockPricingService },
      ],
    }).compile();

    controller = module.get<OrdersController>(OrdersController);
    ordersService = module.get(OrdersService);
    paymentsService = module.get(PaymentsService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    it('should create an order', async () => {
      ordersService.create.mockResolvedValue(mockOrder as never);
      const user = { id: 'user-1' } as never;
      const dto = {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 1 }],
      };

      const result = await controller.create(user, dto as never);

      expect(ordersService.create).toHaveBeenCalledWith('user-1', dto);
      expect(result).toEqual(mockOrder);
    });
  });

  describe('findAll', () => {
    it('should return list of orders', async () => {
      const page = {
        items: [mockOrder],
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      };
      ordersService.findAll.mockResolvedValue(page as never);
      const user = { id: 'user-1' } as never;
      const query = { page: 1, limit: 10 };

      const result = await controller.findAll(user, query);

      expect(ordersService.findAll).toHaveBeenCalledWith('user-1', query);
      expect(result).toEqual(page);
    });
  });

  describe('findOne', () => {
    it('should return order by id', async () => {
      ordersService.findOne.mockResolvedValue(mockOrder as never);
      const user = { id: 'user-1' } as never;

      const result = await controller.findOne(user, 'order-1');

      expect(ordersService.findOne).toHaveBeenCalledWith('user-1', 'order-1');
      expect(result).toEqual(mockOrder);
    });
  });

  describe('cancel', () => {
    it('cancels the signed-in user’s order', async () => {
      const cancelled = { ...mockOrder, status: OrderStatus.CANCELLED };
      ordersService.cancelMyOrder.mockResolvedValue(cancelled as never);
      const user = { id: 'user-1' } as never;

      const result = await controller.cancel(user, 'order-1');

      expect(ordersService.cancelMyOrder).toHaveBeenCalledWith(
        'user-1',
        'order-1',
      );
      expect(result).toEqual(cancelled);
    });
  });

  describe('initiatePayment', () => {
    it('should call paymentsService.initiatePayment', async () => {
      paymentsService.initiatePayment.mockResolvedValue({
        authorizationUrl: 'https://checkout.paystack.com/xxx',
        reference: 'ref-1',
      } as never);
      const user = { id: 'user-1' } as never;

      const result = await controller.initiatePayment(
        user,
        'order-1',
        {} as never,
      );

      expect(paymentsService.initiatePayment).toHaveBeenCalledWith(
        'order-1',
        'user-1',
        undefined,
      );
      expect(result.authorizationUrl).toBe('https://checkout.paystack.com/xxx');
    });
  });
});
