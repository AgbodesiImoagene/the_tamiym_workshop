import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsOptionalQueryBoolean } from '../../common/boolean-fields.decorator';
import { PageQueryDto } from '../../common/pagination';
import { OrderStatus, PaymentStatus } from '../../generated/prisma/enums';

export const ADMIN_ORDER_PAYMENT_ATTENTION = 'attention';

/** TTW-354: query of `GET /admin/orders`. */
export class ListAdminOrdersQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: OrderStatus, enumName: 'OrderStatus' })
  @IsOptional()
  @IsIn(Object.values(OrderStatus))
  status?: OrderStatus;

  @ApiPropertyOptional({
    description:
      'A payment status, or "attention" for every payment that did not succeed',
    enum: [...Object.values(PaymentStatus), ADMIN_ORDER_PAYMENT_ATTENTION],
  })
  @IsOptional()
  @IsIn([...Object.values(PaymentStatus), ADMIN_ORDER_PAYMENT_ATTENTION])
  payment?: string;

  @ApiPropertyOptional({
    description:
      'Only orders that need an admin: payment not succeeded, awaiting payment or cancelled',
  })
  @IsOptionalQueryBoolean()
  intervention?: boolean;

  @ApiPropertyOptional({
    description: 'Order id, customer email or name substring',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
