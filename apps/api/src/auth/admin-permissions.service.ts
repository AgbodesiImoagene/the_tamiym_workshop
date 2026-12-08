import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { UserRole } from '../generated/prisma/enums';

/**
 * TTW-317: reads an admin's permissions from the database. Never cached across requests and never
 * stored in the JWT, so a role change takes effect on the next request.
 */
@Injectable()
export class AdminPermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Empty set for non-admins and for admins without a role (deny by default). */
  async forUser(
    userId: string,
    // Inside a transaction, pass its client: a second connection taken while holding a lock
    // can exhaust the pool.
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Set<string>> {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        adminRole: {
          select: { permissions: { select: { permission: true } } },
        },
      },
    });
    if (!user || user.role !== UserRole.ADMIN || !user.adminRole) {
      return new Set();
    }
    return new Set(user.adminRole.permissions.map((p) => p.permission));
  }
}
