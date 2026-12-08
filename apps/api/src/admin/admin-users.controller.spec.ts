import { Test } from '@nestjs/testing';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';
import { UserRole } from '../generated/prisma/enums';
import { UserStatus } from '../generated/prisma/client';

describe('AdminUsersController', () => {
  it('listPage delegates the query to the service', async () => {
    const page = { items: [], total: 0, page: 2, limit: 10, totalPages: 1 };
    const adminUsers = { listUsersPage: jest.fn().mockResolvedValue(page) };
    const module = await Test.createTestingModule({
      controllers: [AdminUsersController],
      providers: [{ provide: AdminUsersService, useValue: adminUsers }],
    }).compile();
    const controller = module.get(AdminUsersController);
    const query = { q: 'ann', role: UserRole.CUSTOMER, page: 2 };
    await expect(controller.listPage(query)).resolves.toBe(page);
    expect(adminUsers.listUsersPage).toHaveBeenCalledWith(query);
  });

  it('listAdmins delegates the query to the service (TTW-318)', async () => {
    const page = { items: [], total: 0, page: 1, limit: 10, totalPages: 1 };
    const adminUsers = { listAdminsPage: jest.fn().mockResolvedValue(page) };
    const module = await Test.createTestingModule({
      controllers: [AdminUsersController],
      providers: [{ provide: AdminUsersService, useValue: adminUsers }],
    }).compile();
    const controller = module.get(AdminUsersController);
    const query = { q: 'ada', status: UserStatus.ACTIVE, page: 2 };
    await expect(controller.listAdmins(query)).resolves.toBe(page);
    expect(adminUsers.listAdminsPage).toHaveBeenCalledWith(query);
  });

  it('keeps the whole controller behind the ADMIN role (TTW-318)', () => {
    expect(Reflect.getMetadata('roles', AdminUsersController)).toEqual([
      UserRole.ADMIN,
    ]);
  });

  it('search forwards q, take and role to the service', async () => {
    const adminUsers = { searchUsers: jest.fn().mockResolvedValue([]) };
    const module = await Test.createTestingModule({
      controllers: [AdminUsersController],
      providers: [{ provide: AdminUsersService, useValue: adminUsers }],
    }).compile();
    const controller = module.get(AdminUsersController);
    await controller.search({
      q: 'ann',
      take: '20',
      role: UserRole.ADMIN,
      excludeRole: UserRole.CUSTOMER,
    });
    expect(adminUsers.searchUsers).toHaveBeenCalledWith(
      'ann',
      20,
      UserRole.ADMIN,
      UserRole.CUSTOMER,
    );
  });

  it('search keeps the default take of 50 and no role filter', async () => {
    const adminUsers = { searchUsers: jest.fn().mockResolvedValue([]) };
    const module = await Test.createTestingModule({
      controllers: [AdminUsersController],
      providers: [{ provide: AdminUsersService, useValue: adminUsers }],
    }).compile();
    const controller = module.get(AdminUsersController);
    await controller.search({});
    expect(adminUsers.searchUsers).toHaveBeenCalledWith(
      undefined,
      50,
      undefined,
      undefined,
    );
  });

  it('resetMfa delegates to the service', async () => {
    const adminUsers = {
      resetUserMfa: jest.fn().mockResolvedValue({ reset: true }),
    };
    const module = await Test.createTestingModule({
      controllers: [AdminUsersController],
      providers: [{ provide: AdminUsersService, useValue: adminUsers }],
    }).compile();
    const controller = module.get(AdminUsersController);
    const result = await controller.resetMfa('target', {
      id: 'actor',
      role: UserRole.ADMIN,
    } as never);
    expect(result).toEqual({ reset: true });
    expect(adminUsers.resetUserMfa).toHaveBeenCalledWith(
      'actor',
      UserRole.ADMIN,
      'target',
    );
  });

  it('deleteAdmin delegates to the service with the signed-in admin as actor (TTW-320)', async () => {
    const adminUsers = {
      deleteAdmin: jest.fn().mockResolvedValue({ deleted: true }),
    };
    const module = await Test.createTestingModule({
      controllers: [AdminUsersController],
      providers: [{ provide: AdminUsersService, useValue: adminUsers }],
    }).compile();
    const controller = module.get(AdminUsersController);
    const result = await controller.deleteAdmin(
      'target',
      { reason: 'Left the company.' },
      { id: 'actor', role: UserRole.ADMIN } as never,
    );
    expect(result).toEqual({ deleted: true });
    expect(adminUsers.deleteAdmin).toHaveBeenCalledWith(
      'actor',
      UserRole.ADMIN,
      'target',
      'Left the company.',
    );
  });
});
