import { Test, TestingModule } from '@nestjs/testing';
import { AdminModerationAppealsController } from './admin-moderation-appeals.controller';
import { ModerationDecisionService } from '../moderation/moderation-decision.service';
import { ModerationAppealsAdminService } from '../moderation/moderation-appeals-admin.service';
import { ResolveAppealDto } from '../moderation/dto/resolve-appeal.dto';
import {
  ModerationAppealStatus,
  ModerationStatus,
} from '../generated/prisma/enums';
import type { RequestUser } from '../auth/strategies/jwt.strategy';
import { JwtAuthGuard } from '../auth/guards/jwt/jwt.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';

describe('AdminModerationAppealsController', () => {
  let controller: AdminModerationAppealsController;
  const decisions = { resolveAppeal: jest.fn() };
  const reads = { list: jest.fn(), get: jest.fn() };

  const admin = { id: 'admin-1' } as RequestUser;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AdminModerationAppealsController],
      providers: [
        { provide: ModerationDecisionService, useValue: decisions },
        { provide: ModerationAppealsAdminService, useValue: reads },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = module.get(AdminModerationAppealsController);
  });

  it('lists appeals with optional status filter', () => {
    const query = { status: ModerationAppealStatus.PENDING, page: 2 };
    reads.list.mockReturnValue({ items: [{ id: 'a1' }] });
    expect(controller.list(query)).toEqual({ items: [{ id: 'a1' }] });
    expect(reads.list).toHaveBeenCalledWith(query);
  });

  it('gets appeal detail', async () => {
    reads.get.mockResolvedValue({ id: 'a1' });
    await expect(controller.get('a1')).resolves.toEqual({ id: 'a1' });
  });

  it('resolves an appeal', async () => {
    const dto: ResolveAppealDto = {
      resolution: 'OVERTURNED',
      status: ModerationStatus.APPROVED,
      notes: 'internal only',
      customerExplanation: 'Your content was approved after appeal review.',
    };
    decisions.resolveAppeal.mockResolvedValue({ appeal: { id: 'a1' } });
    await expect(controller.resolve(admin, 'a1', dto)).resolves.toEqual({
      appeal: { id: 'a1' },
    });
    expect(decisions.resolveAppeal).toHaveBeenCalledWith('admin-1', 'a1', dto);
  });
});
