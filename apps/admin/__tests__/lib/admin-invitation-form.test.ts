/** TTW-316: client-side checks of the "Invite an admin" form (the API stays the authority). */
import {
  INVITATION_REASON_MAX,
  INVITATION_REASON_MIN,
  validateInvitationForm,
} from '@/lib/admin-invitation-form';

const valid = {
  email: ' New.Admin@Example.com ',
  firstName: ' New ',
  lastName: ' Admin ',
  reason: '  Joins the support team  ',
  adminRoleId: 'role-1',
};

describe('validateInvitationForm', () => {
  it('trims every field and returns the payload when valid', () => {
    expect(validateInvitationForm(valid)).toEqual({
      ok: true,
      value: {
        email: 'New.Admin@Example.com',
        firstName: 'New',
        lastName: 'Admin',
        reason: 'Joins the support team',
        adminRoleId: 'role-1',
      },
    });
  });

  it('refuses an empty or malformed email', () => {
    expect(validateInvitationForm({ ...valid, email: '  ' }).ok).toBe(false);
    expect(validateInvitationForm({ ...valid, email: 'not-an-email' }).ok).toBe(false);
  });

  it('refuses an empty first or last name', () => {
    expect(validateInvitationForm({ ...valid, firstName: ' ' }).ok).toBe(false);
    expect(validateInvitationForm({ ...valid, lastName: '' }).ok).toBe(false);
  });

  it('enforces the reason bounds on the trimmed text', () => {
    expect(
      validateInvitationForm({ ...valid, reason: 'x'.repeat(INVITATION_REASON_MIN - 1) }).ok
    ).toBe(false);
    expect(
      validateInvitationForm({ ...valid, reason: ` ${'x'.repeat(INVITATION_REASON_MIN)} ` }).ok
    ).toBe(true);
    expect(validateInvitationForm({ ...valid, reason: 'x'.repeat(INVITATION_REASON_MAX) }).ok).toBe(
      true
    );
    expect(
      validateInvitationForm({ ...valid, reason: 'x'.repeat(INVITATION_REASON_MAX + 1) }).ok
    ).toBe(false);
  });
});

describe('validateInvitationForm: which field is wrong', () => {
  const valid = {
    email: 'new.admin@example.com',
    firstName: 'New',
    lastName: 'Admin',
    reason: 'Joins the support team',
    adminRoleId: 'role-1',
  };

  it('names the first invalid field so the page can mark it', () => {
    expect(validateInvitationForm({ ...valid, email: 'nope' })).toMatchObject({
      ok: false,
      field: 'email',
    });
    expect(validateInvitationForm({ ...valid, firstName: ' ' })).toMatchObject({
      ok: false,
      field: 'firstName',
    });
    expect(validateInvitationForm({ ...valid, lastName: '' })).toMatchObject({
      ok: false,
      field: 'lastName',
    });
    expect(validateInvitationForm({ ...valid, reason: 'short' })).toMatchObject({
      ok: false,
      field: 'reason',
    });
    expect(validateInvitationForm({ ...valid, adminRoleId: '' })).toMatchObject({
      ok: false,
      field: 'adminRoleId',
    });
  });
});
