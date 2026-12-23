import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { OrdersController } from './orders.controller';
import { WebhooksController } from './webhooks.controller';
import { OrdersService } from './orders.service';
import { OrderExpiryService } from './order-expiry.service';
import { RefundStuckAlertService } from './refund-stuck-alert.service';
import { PaymentsService } from './payments.service';
import { PaystackWebhookService } from './paystack-webhook.service';
import { RefundsService } from './refunds.service';
import { OrderPrintFilesService } from './order-print-files.service';
import { S3Service } from '../storage/s3.service';
import { AdminRefundsListService } from './admin-refunds-list.service';
import { PaystackTransactionClient } from './paystack-transaction.client';
import { PaystackRefundClient } from './paystack-refund.client';
import { PrismaModule } from '../prisma/prisma.module';
import { PricingModule } from '../pricing/pricing.module';
import { PayoutsModule } from '../payouts/payouts.module';
import { MailModule } from '../mail/mail.module';
import { AdminNotificationsModule } from '../admin-notifications/admin-notifications.module';
import { InventoryModule } from '../inventory/inventory.module';
import { AuthModule } from '../auth/auth.module';
import { ShipmentsModule } from '../shipments/shipments.module';

@Module({
  imports: [
    PrismaModule,
    ConfigModule,
    PricingModule,
    PayoutsModule,
    MailModule,
    AdminNotificationsModule,
    InventoryModule,
    AuthModule,
    ShipmentsModule,
  ],
  controllers: [OrdersController, WebhooksController],
  providers: [
    OrdersService,
    OrderExpiryService,
    RefundStuckAlertService,
    PaymentsService,
    PaystackTransactionClient,
    PaystackRefundClient,
    PaystackWebhookService,
    RefundsService,
    AdminRefundsListService,
    OrderPrintFilesService,
    S3Service,
  ],
  exports: [
    OrdersService,
    PaymentsService,
    RefundsService,
    AdminRefundsListService,
    OrderPrintFilesService,
  ],
})
export class OrdersModule {}
