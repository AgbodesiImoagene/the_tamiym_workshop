import { UserRole, UserStatus } from '../generated/prisma/enums';
import {
  canGrantRole,
  isInviterStillEligible,
} from './admin-invitation.policy';

describe('canGrantRole (TTW-317 anti-escalation)', () => {
  it('allows a role whose permissions the inviter all holds', () => {
    expect(
      canGrantRole(new Set(['admins.invite', 'admins.manage']), [
        'admins.invite',
      ]),
    ).toBe(true);
  });

  it('refuses a role with a permission the inviter lacks', () => {
    expect(
      canGrantRole(new Set(['admins.invite']), [
        'admins.invite',
        'roles.manage',
      ]),
    ).toBe(false);
  });
});

describe('isInviterStillEligible', () => {
  it('needs an ACTIVE ADMIN', () => {
    expect(
      isInviterStillEligible({
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
      }),
    ).toBe(true);
  });

  it.each([
    [UserRole.CUSTOMER, UserStatus.ACTIVE],
    [UserRole.ADMIN, UserStatus.SUSPENDED],
    [UserRole.ADMIN, UserStatus.DELETED],
  ])('refuses role %s with status %s', (role, status) => {
    expect(isInviterStillEligible({ role, status })).toBe(false);
  });

  it('refuses a missing inviter', () => {
    expect(isInviterStillEligible(null)).toBe(false);
  });
});
