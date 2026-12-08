/**
 * TTW-320: removing an admin deletes their account, and the confirmation has to say so. The
 * journey itself is covered by Playwright (admin-team-drawer.comprehensive.spec.ts).
 */
import { deleteAdminConfirmation } from '@/lib/admin-delete-copy';

describe('deleteAdminConfirmation', () => {
  it('names the account that will be deleted', () => {
    expect(deleteAdminConfirmation('ada@x.com').title).toBe(
      'Delete the admin account of ada@x.com?'
    );
    expect(deleteAdminConfirmation(undefined).title).toBe(
      'Delete the admin account of this person?'
    );
  });

  it('says it is a deletion that cannot be undone, and what follows', () => {
    const { description, confirmLabel } = deleteAdminConfirmation('ada@x.com');
    expect(description).toContain('Their account is deleted and cannot be restored.');
    expect(description).toContain('signed out everywhere');
    expect(description).toContain('invited again');
    expect(description).not.toMatch(/customer account/i);
    expect(confirmLabel).toBe('Delete admin account');
  });
});
