import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from './permissions.guard';
import type { AdminPermissionsService } from '../../admin-permissions.service';
import { RequirePermission } from '../../decorators/require-permission.decorator';

class Fixture {
  @RequirePermission('admins.invite')
  guarded() {}
  open() {}
}

function ctx(handler: () => void, user?: { id: string }): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => Fixture,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('PermissionsGuard (TTW-317)', () => {
  const forUser = jest.fn();
  const guard = new PermissionsGuard(new Reflector(), {
    forUser,
  } as unknown as AdminPermissionsService);
  const proto = Fixture.prototype;

  beforeEach(() => forUser.mockReset());

  it('lets routes without a permission through, without a database read', async () => {
    await expect(guard.canActivate(ctx(proto.open, { id: 'u' }))).resolves.toBe(
      true,
    );
    expect(forUser).not.toHaveBeenCalled();
  });

  it('allows a holder', async () => {
    forUser.mockResolvedValue(new Set(['admins.invite']));
    await expect(
      guard.canActivate(ctx(proto.guarded, { id: 'u' })),
    ).resolves.toBe(true);
  });

  it('refuses an admin whose role lacks the permission', async () => {
    forUser.mockResolvedValue(new Set(['admins.manage']));
    await expect(
      guard.canActivate(ctx(proto.guarded, { id: 'u' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses an admin without a role (deny by default)', async () => {
    forUser.mockResolvedValue(new Set());
    await expect(
      guard.canActivate(ctx(proto.guarded, { id: 'u' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses a request with no user', async () => {
    await expect(guard.canActivate(ctx(proto.guarded))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(forUser).not.toHaveBeenCalled();
  });
});
