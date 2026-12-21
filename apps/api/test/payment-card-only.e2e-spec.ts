import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../src/prisma/prisma.service';
import { PaymentsService } from '../src/orders/payments.service';
import {
  OrderStatus,
  PaymentStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';

const INITIALIZE_URL = 'https://api.paystack.co/transaction/initialize';

type SentCharge = {
  channels?: string[];
  currency?: string;
  reference: string;
};

/** TTW-259: the real Paystack client, with only the network call replaced. */
describe('Card-only payment initiation (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let payments: PaymentsService;
  let sent: SentCharge[];
  const originalFetch = global.fetch;

  beforeAll(async () => {
    // A developer's local .env may open other channels; this suite checks the default.
    process.env.PAYSTACK_CHANNELS = '';
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    payments = app.get(PaymentsService);
  });

  beforeEach(() => {
    sent = [];
    jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      if (input !== INITIALIZE_URL) return originalFetch(input, init);
      const body = JSON.parse(init?.body as string) as SentCharge;
      sent.push(body);
      await new Promise((resolve) => setTimeout(resolve, 80));
      return new Response(
        JSON.stringify({
          status: true,
          data: {
            authorization_url: `https://checkout.paystack.test/${body.reference}`,
            reference: body.reference,
            access_code: `ac_${body.reference.slice(-8)}`,
          },
        }),
        { status: 200 },
      );
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await closeE2eApp(app);
  });

  async function seedPendingOrder(suffix: string) {
    const customer = await prisma.user.create({
      data: {
        email: `cust-card-${suffix}@example.com`,
        passwordHash: await bcrypt.hash('TestPassword1!', 10),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        firstName: 'Cust',
        lastName: 'Card',
      },
    });
    const address = await prisma.address.create({
      data: {
        userId: customer.id,
        addressLine1: '1 Test Street',
        city: 'Lagos',
        state: 'Lagos',
        country: 'Nigeria',
      },
    });
    const order = await prisma.order.create({
      data: {
        userId: customer.id,
        shippingAddressId: address.id,
        status: OrderStatus.PENDING_PAYMENT,
        paymentStatus: PaymentStatus.PENDING,
        currency: 'NGN',
        subtotalAmount: 3000,
        totalAmount: 3000,
        shipLine1: '1 Test Street',
        shipCity: 'Lagos',
        shipState: 'Lagos',
        shipCountry: 'Nigeria',
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    return { customer, order };
  }

  it('asks Paystack once, card only and in NGN, under concurrent and repeated requests', async () => {
    const { customer, order } = await seedPendingOrder(`${Date.now()}`);
    const initiate = () =>
      payments.initiatePayment(order.id, customer.id, customer.email);

    await Promise.all(Array.from({ length: 10 }, initiate));
    await initiate();

    expect(sent).toHaveLength(1);
    expect(sent[0].channels).toEqual(['card']);
    expect(sent[0].currency).toBe('NGN');
  });
});
