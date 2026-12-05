import { UserRole, UserStatus } from '../generated/prisma/enums';
import {
  canInviteAdmins,
  isInviterStillEligible,
} from './admin-invitation.policy';

describe('canInviteAdmins (TTW-315 interim seam)', () => {
  it('lets any ADMIN invite (interim rule, replaced by a permission check later)', () => {
    expect(canInviteAdmins({ role: UserRole.ADMIN })).toBe(true);
  });

  it.each([UserRole.CUSTOMER, UserRole.ORGANIZER])('refuses %s', (role) => {
    expect(canInviteAdmins({ role })).toBe(false);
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
