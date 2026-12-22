import { ApiProperty } from '@nestjs/swagger';
import {
  OrderStatus,
  PaymentStatus,
  RefundStatus,
} from '../../generated/prisma/enums';
import {
  AdminRefundListCustomerDto,
  AdminRefundListItemDto,
} from './admin-refund-list-item.dto';

class AdminRefundDetailOrderDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' })
  status!: OrderStatus;
  @ApiProperty({ enum: PaymentStatus, enumName: 'PaymentStatus' })
  paymentStatus!: PaymentStatus;
  @ApiProperty({ description: 'Decimal amount' }) totalAmount!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

class AdminRefundDetailPaymentDto {
  @ApiProperty() id!: string;
  @ApiProperty({ nullable: true, type: String }) providerRef!: string | null;
  @ApiProperty({ enum: PaymentStatus, enumName: 'PaymentStatus' })
  status!: PaymentStatus;
  @ApiProperty({ description: 'Decimal amount' }) amount!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

class AdminRefundDetailOtherDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: RefundStatus, enumName: 'RefundStatus' })
  status!: RefundStatus;
  @ApiProperty({ description: 'Decimal amount' }) amount!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

/** `GET /admin/refunds/:id` (TTW-368): the list row plus the order, the payment and the siblings. */
export class AdminRefundDetailDto extends AdminRefundListItemDto {
  @ApiProperty({
    description:
      'True once Paystack holds the refund (a provider reference exists)',
  })
  sentToProvider!: boolean;
  @ApiProperty({ type: AdminRefundListCustomerDto })
  declare customer: AdminRefundListCustomerDto;
  @ApiProperty({ type: AdminRefundDetailOrderDto })
  order!: AdminRefundDetailOrderDto;
  @ApiProperty({
    type: AdminRefundDetailPaymentDto,
    nullable: true,
    description: 'The captured payment this refund targets, if recorded',
  })
  payment!: AdminRefundDetailPaymentDto | null;
  @ApiProperty({
    type: [AdminRefundDetailOtherDto],
    description: 'Up to 20 other refunds of the same order, newest first',
  })
  otherRefunds!: AdminRefundDetailOtherDto[];
}
