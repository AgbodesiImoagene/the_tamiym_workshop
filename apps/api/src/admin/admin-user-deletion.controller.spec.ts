import { AccountDeletionService } from '../account-deletion/account-deletion.service';
import { UserRole } from '../generated/prisma/enums';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { AdminUserDeletionController } from './admin-user-deletion.controller';

describe('AdminUserDeletionController', () => {
  it('passes the signed-in admin and the reason to the service', async () => {
    const deletions = {
      listDeleted: jest.fn(),
      remove: jest.fn(),
      restore: jest.fn(),
    };
    const controller = new AdminUserDeletionController(
      deletions as unknown as AccountDeletionService,
    );
    const user = { id: 'admin', role: UserRole.ADMIN } as RequestUser;

    await controller.list({ page: 2 });
    await controller.remove('u', { reason: 'A long enough reason.' }, user);
    await controller.restore('u', user);

    expect(deletions.listDeleted).toHaveBeenCalledWith({ page: 2 });
    expect(deletions.remove).toHaveBeenCalledWith(
      user,
      'u',
      'A long enough reason.',
    );
    expect(deletions.restore).toHaveBeenCalledWith(user, 'u');
  });
});
