import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '../../generated/prisma/enums';
import {
  OrganizerApplicationStatus,
  UserStatus,
} from '../../generated/prisma/client';

/** TTW-339: numbers of records an account owns. */
export class AdminUserCountsDto {
  @ApiProperty()
  orders!: number;

  @ApiProperty({ description: 'Campaigns the account organises' })
  campaigns!: number;

  @ApiProperty()
  designs!: number;

  @ApiProperty({ description: 'Payouts the account receives' })
  payouts!: number;
}

/** TTW-339: the latest organizer application. Never carries the admin-only notes. */
export class AdminUserOrganizerApplicationDto {
  @ApiProperty({
    enum: OrganizerApplicationStatus,
    enumName: 'OrganizerApplicationStatus',
  })
  status!: OrganizerApplicationStatus;

  @ApiProperty()
  organisationName!: string;

  @ApiProperty()
  intendedUse!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  reviewedAt!: Date | null;

  @ApiProperty({ type: String, nullable: true })
  customerVisibleReason!: string | null;
}

export class AdminUserAddressDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ type: String, nullable: true })
  recipientName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  phone!: string | null;

  @ApiProperty()
  addressLine1!: string;

  @ApiProperty({ type: String, nullable: true })
  addressLine2!: string | null;

  @ApiProperty()
  city!: string;

  @ApiProperty()
  state!: string;

  @ApiProperty({ type: String, nullable: true })
  postalCode!: string | null;

  @ApiProperty()
  country!: string;

  @ApiProperty({ type: String, nullable: true })
  landmark!: string | null;

  @ApiProperty()
  isDefault!: boolean;
}

/** TTW-339: `GET /admin/users/:id`, a customer or organiser account. */
export class AdminUserDetailsDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  firstName!: string;

  @ApiProperty()
  lastName!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  emailVerifiedAt!: Date | null;

  @ApiProperty({ type: String, nullable: true })
  phone!: string | null;

  @ApiProperty({ enum: UserRole, enumName: 'UserRole' })
  role!: UserRole;

  @ApiProperty({ enum: UserStatus, enumName: 'UserStatus' })
  status!: UserStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastLoginAt!: Date | null;

  @ApiProperty({ type: AdminUserCountsDto })
  counts!: AdminUserCountsDto;

  @ApiProperty({ type: AdminUserOrganizerApplicationDto, nullable: true })
  organizerApplication!: AdminUserOrganizerApplicationDto | null;

  @ApiProperty({
    type: [AdminUserAddressDto],
    description: 'Default address first, then newest',
  })
  addresses!: AdminUserAddressDto[];
}
