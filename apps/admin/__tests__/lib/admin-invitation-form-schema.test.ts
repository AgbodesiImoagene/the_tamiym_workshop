/**
 * TTW-318: the invite dialog validates with Zod + React Hook Form. The schema must say exactly
 * what `validateInvitationForm` (TTW-316, kept) says: same trimming, same bounds, same messages.
 */
import {
  INVITATION_REASON_MAX,
  INVITATION_REASON_MIN,
  invitationFormSchema,
  validateInvitationForm,
  type InvitationFormInput,
} from '@/lib/admin-invitation-form';

const valid: InvitationFormInput = {
  email: ' New.Admin@Example.com ',
  firstName: ' New ',
  lastName: ' Admin ',
  reason: '  Joins the support team  ',
  adminRoleId: 'role-1',
};

function firstIssue(input: InvitationFormInput) {
  const result = invitationFormSchema.safeParse(input);
  if (result.success) return null;
  const issue = result.error.issues[0];
  return { field: issue.path[0], message: issue.message };
}

describe('invitationFormSchema', () => {
  it('trims every field and returns the same payload as validateInvitationForm', () => {
    const parsed = invitationFormSchema.parse(valid);
    expect(parsed).toEqual({
      email: 'New.Admin@Example.com',
      firstName: 'New',
      lastName: 'Admin',
      reason: 'Joins the support team',
      adminRoleId: 'role-1',
    });
    expect(validateInvitationForm(valid)).toEqual({ ok: true, value: parsed });
  });

  it.each<[string, Partial<InvitationFormInput>]>([
    ['an empty email', { email: ' ' }],
    ['a malformed email', { email: 'not-an-email' }],
    ['an empty first name', { firstName: ' ' }],
    ['an empty last name', { lastName: '' }],
    ['no role chosen', { adminRoleId: '' }],
    ['a reason one character too short', { reason: 'x'.repeat(INVITATION_REASON_MIN - 1) }],
    ['a reason one character too long', { reason: 'x'.repeat(INVITATION_REASON_MAX + 1) }],
  ])('refuses %s with the same field and message as validateInvitationForm', (_name, patch) => {
    const input = { ...valid, ...patch };
    const issue = firstIssue(input);
    const legacy = validateInvitationForm(input);
    expect(issue).not.toBeNull();
    expect(legacy.ok).toBe(false);
    if (!legacy.ok && issue) {
      expect(issue.field).toBe(legacy.field);
      expect(issue.message).toBe(legacy.message);
    }
  });

  it('accepts the reason at both bounds', () => {
    expect(
      invitationFormSchema.safeParse({ ...valid, reason: 'x'.repeat(INVITATION_REASON_MIN) })
        .success
    ).toBe(true);
    expect(
      invitationFormSchema.safeParse({ ...valid, reason: 'x'.repeat(INVITATION_REASON_MAX) })
        .success
    ).toBe(true);
  });
});
