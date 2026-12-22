import { Test, TestingModule } from '@nestjs/testing';
import { AdminNotifyService } from './admin-notify.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationOutboxDeliveryService } from '../mail/notification-outbox-delivery.service';
import { ADMIN_NOTIF_ORDER_PLACED } from './admin-notification-events';
import { OUTBOX_EVENT_ADMIN_OPERATIONAL } from '../mail/mail-outbox-templates';

describe('AdminNotifyService', () => {
  let service: AdminNotifyService;
  let prisma: { adminNotificationRoute: { findMany: jest.Mock } };
  let notificationOutbox: { create: jest.Mock };
  let enqueueDelivery: jest.Mock;

  beforeEach(async () => {
    notificationOutbox = {
      create: jest.fn().mockResolvedValue({ id: 'ob-1' }),
    };
    enqueueDelivery = jest.fn().mockResolvedValue(undefined);
    prisma = {
      adminNotificationRoute: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'route-1',
            eventKey: ADMIN_NOTIF_ORDER_PLACED,
            enabled: true,
            notifyEmail: true,
            emailRecipients: ['ops@test.com'],
            notifySms: false,
            smsRecipients: [],
            notifySlack: false,
            slackWebhookUrl: null,
            subjectTemplate: null,
            emailBodyTemplate: null,
            smsBodyTemplate: null,
          },
        ]),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminNotifyService,
        {
          provide: PrismaService,
          useValue: {
            ...prisma,
            notificationOutbox,
          },
        },
        {
          provide: NotificationOutboxDeliveryService,
          useValue: { enqueueDelivery },
        },
      ],
    }).compile();

    service = module.get(AdminNotifyService);
  });

  it('creates email outbox rows and enqueues delivery', async () => {
    await service.emit(ADMIN_NOTIF_ORDER_PLACED, {
      orderId: 'ord-1',
      userId: 'u1',
      totalAmount: 100,
      currency: 'NGN',
      campaignId: '',
    });

    expect(notificationOutbox.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventName: OUTBOX_EVENT_ADMIN_OPERATIONAL,
        channel: 'EMAIL',
        recipient: 'ops@test.com',
        payload: expect.objectContaining({
          subject: expect.any(String),
          html: expect.any(String),
          eventKey: ADMIN_NOTIF_ORDER_PLACED,
        }),
        status: 'PENDING',
      }),
    });
    expect(enqueueDelivery).toHaveBeenCalledWith('ob-1');
  });

  it('no-ops when no enabled routes', async () => {
    prisma.adminNotificationRoute.findMany.mockResolvedValue([]);
    await service.emit(ADMIN_NOTIF_ORDER_PLACED, { orderId: 'x' });
    expect(notificationOutbox.create).not.toHaveBeenCalled();
  });

  it('emitToEmails sends the built-in text to the given addresses only, without any route', async () => {
    await service.emitToEmails(
      ADMIN_NOTIF_ORDER_PLACED,
      {
        orderId: 'ord-1',
        userId: 'u1',
        totalAmount: 100,
        currency: 'NGN',
        campaignId: '',
      },
      ['a@example.com', ' ', 'b@example.com'],
    );
    expect(prisma.adminNotificationRoute.findMany).not.toHaveBeenCalled();
    expect(notificationOutbox.create).toHaveBeenCalledTimes(2);
    expect(
      notificationOutbox.create.mock.calls.map((c) => c[0].data.recipient),
    ).toEqual(['a@example.com', 'b@example.com']);
    expect(
      notificationOutbox.create.mock.calls[0][0].data.payload,
    ).toMatchObject({
      eventKey: ADMIN_NOTIF_ORDER_PLACED,
      subject: expect.any(String),
      html: expect.any(String),
    });
    expect(enqueueDelivery).toHaveBeenCalledTimes(2);
  });

  it('emitToEmails does nothing without an address or without built-in text', async () => {
    await service.emitToEmails(ADMIN_NOTIF_ORDER_PLACED, {}, []);
    await service.emitToEmails('unknown.event', {}, ['a@example.com']);
    expect(notificationOutbox.create).not.toHaveBeenCalled();
  });
});
