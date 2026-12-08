/** TTW-320: the words of the confirmation shown before an admin account is deleted. */
export function deleteAdminConfirmation(email: string | undefined) {
  return {
    title: `Delete the admin account of ${email ?? 'this person'}?`,
    description:
      'Their account is deleted and cannot be restored. They are signed out everywhere and can no longer sign in. They can be invited again later. The last admin cannot be deleted.',
    confirmLabel: 'Delete admin account',
  };
}
