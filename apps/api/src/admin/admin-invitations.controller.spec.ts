import { Test } from '@nestjs/testing';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AdminInvitationsController } from './admin-invitations.controller';
import { AdminInvitationsService } from '../auth/admin-invitations.service';
import { AdminUserThrottlerGuard } from '../auth/guards/admin-user-throttler.guard';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { UserRole } from '../generated/prisma/enums';
import {
  ADMIN_INVITATION_THROTTLE_LIMIT,
  ADMIN_INVITATION_THROTTLE_TTL_MS,
} from '../constants';
import type { RequestUser } from '../auth/strategies/jwt.strategy';

// Metadata keys written by `@Roles` and `@Throttle` (neither package exports them).
const ROLES_KEY = 'roles';
const THROTTLER_LIMIT = 'THROTTLER:LIMIT';
const THROTTLER_TTL = 'THROTTLER:TTL';

describe('AdminInvitationsController (TTW-315)', () => {
  const actor = { id: 'admin-1', role: UserRole.ADMIN } as RequestUser;
  let service: { create: jest.Mock; list: jest.Mock; revoke: jest.Mock };
  let controller: AdminInvitationsController;

  beforeEach(async () => {
    service = {
      create: jest.fn(),
      list: jest.fn(),
      revoke: jest.fn().mockResolvedValue(undefined),
    };
    const module = await Test.createTestingModule({
      controllers: [AdminInvitationsController],
      providers: [{ provide: AdminInvitationsService, useValue: service }],
    })
      .overrideGuard(AdminUserThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = module.get(AdminInvitationsController);
  });

  it('is behind the JWT and roles guards and restricted to ADMIN', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      AdminInvitationsController,
    ) as unknown[];
    expect(guards).toEqual(
      expect.arrayContaining([
        JwtAuthGuard,
        RolesGuard,
        AdminUserThrottlerGuard,
      ]),
    );
    expect(Reflect.getMetadata(ROLES_KEY, AdminInvitationsController)).toEqual([
      UserRole.ADMIN,
    ]);
  });

  it('create delegates the actor and the body', async () => {
    const body = {
      email: 'a@b.com',
      firstName: 'A',
      lastName: 'B',
      reason: 'Joins support',
      adminRoleId: 'role-1',
    };
    service.create.mockResolvedValue({ id: 'inv-1' });
    await expect(controller.create(actor, body)).resolves.toEqual({
      id: 'inv-1',
    });
    expect(service.create).toHaveBeenCalledWith(actor, body);
  });

  it('create is throttled per hour with the named constants', () => {
    const handler = AdminInvitationsController.prototype.create;
    expect(Reflect.getMetadata(`${THROTTLER_LIMIT}default`, handler)).toBe(
      ADMIN_INVITATION_THROTTLE_LIMIT,
    );
    expect(Reflect.getMetadata(`${THROTTLER_TTL}default`, handler)).toBe(
      ADMIN_INVITATION_THROTTLE_TTL_MS,
    );
    expect(ADMIN_INVITATION_THROTTLE_LIMIT).toBe(10);
    expect(ADMIN_INVITATION_THROTTLE_TTL_MS).toBe(60 * 60 * 1000);
  });

  it('list delegates the actor', async () => {
    service.list.mockResolvedValue([]);
    await expect(controller.list(actor)).resolves.toEqual([]);
    expect(service.list).toHaveBeenCalledWith(actor);
  });

  it('revoke delegates the actor and the id and answers nothing', async () => {
    await expect(controller.revoke(actor, 'inv-1')).resolves.toBeUndefined();
    expect(service.revoke).toHaveBeenCalledWith(actor, 'inv-1');
  });
});
