import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Job } from 'bullmq';
import { MailProcessor } from './mail.processor';
import { MailService } from '../mail.service';
import { ObservabilityService } from '../../observability/observability.service';
import { NotificationOutboxDeliveryService } from '../notification-outbox-delivery.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AUTH_LINK_JOB_NAMES,
  JOB_ADMIN_INVITATION_ACCEPTED_EMAIL,
  JOB_ADMIN_INVITATION_EMAIL,
  JOB_ADMIN_EMAIL_CHANGE_EMAIL,
  JOB_ADMIN_EMAIL_CHANGE_NOTICE_EMAIL,
  JOB_GOOGLE_LINKED_ACCOUNT_SUSPENDED_EMAIL,
  JOB_GOOGLE_LINKED_PASSWORD_REMOVED_EMAIL,
  JOB_NOTIFICATION_OUTBOX,
  JOB_PASSWORD_RESET_EMAIL,
  JOB_SIGNUP_CODE_EMAIL,
  JOB_VERIFICATION_EMAIL,
} from '../../constants';

describe('MailProcessor', () => {
  let processor: MailProcessor;
  let mailService: jest.Mocked<
    Pick<
      MailService,
      | 'sendVerificationEmail'
      | 'sendSignupCodeEmail'
      | 'sendPasswordResetEmail'
      | 'sendGoogleLinkedPasswordRemovedEmail'
      | 'sendGoogleLinkedAccountSuspendedEmail'
      | 'sendAdminInvitationEmail'
      | 'sendAdminInvitationAcceptedEmail'
      | 'sendAdminEmailChangeEmail'
      | 'sendAdminEmailChangeNotice'
    >
  >;
  let prisma: {
    adminInvitation: { findFirst: jest.Mock };
    emailChangeRequest: { findFirst: jest.Mock };
  };
  let delivery: jest.Mocked<
    Pick<NotificationOutboxDeliveryService, 'deliverOutbox'>
  >;
  let observability: jest.Mocked<Pick<ObservabilityService, 'recordQueueJob'>>;

  beforeEach(async () => {
    mailService = {
      sendVerificationEmail: jest.fn().mockResolvedValue(undefined),
      sendSignupCodeEmail: jest.fn().mockResolvedValue(undefined),
      sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined),
      sendGoogleLinkedPasswordRemovedEmail: jest
        .fn()
        .mockResolvedValue(undefined),
      sendGoogleLinkedAccountSuspendedEmail: jest
        .fn()
        .mockResolvedValue(undefined),
      sendAdminInvitationEmail: jest.fn().mockResolvedValue(undefined),
      sendAdminInvitationAcceptedEmail: jest.fn().mockResolvedValue(undefined),
      sendAdminEmailChangeEmail: jest.fn().mockResolvedValue(undefined),
      sendAdminEmailChangeNotice: jest.fn().mockResolvedValue(undefined),
    };
    prisma = {
      adminInvitation: { findFirst: jest.fn() },
      emailChangeRequest: { findFirst: jest.fn() },
    };
    delivery = {
      deliverOutbox: jest.fn().mockResolvedValue(undefined),
    };
    observability = {
      recordQueueJob: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MailProcessor,
        { provide: MailService, useValue: mailService },
        { provide: ObservabilityService, useValue: observability },
        { provide: NotificationOutboxDeliveryService, useValue: delivery },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    processor = module.get(MailProcessor);
  });

  function makeJob(
    name: string,
    data: object,
    extra: { attemptsMade?: number; opts?: object } = {},
  ): Job {
    return {
      name,
      data,
      id: 'job-1',
      attemptsMade: extra.attemptsMade ?? 0,
      opts: extra.opts ?? { attempts: 8 },
    } as unknown as Job;
  }

  describe('sign-up code email (TTW-254)', () => {
    it('sends a live code and logs neither the address nor the code', async () => {
      const log = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      const data = {
        to: 'a@b.com',
        code: '123456',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      };

      await processor.process(makeJob(JOB_SIGNUP_CODE_EMAIL, data));

      expect(mailService.sendSignupCodeEmail).toHaveBeenCalledWith(data);
      const logged = JSON.stringify(log.mock.calls);
      expect(logged).not.toContain('a@b.com');
      expect(logged).not.toContain('123456');
      log.mockRestore();
    });

    it('skips a code that has expired, so a late retry never sends a dead code', async () => {
      const log = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);

      await processor.process(
        makeJob(JOB_SIGNUP_CODE_EMAIL, {
          to: 'a@b.com',
          code: '123456',
          expiresAt: new Date(Date.now() - 1_000).toISOString(),
        }),
      );

      expect(mailService.sendSignupCodeEmail).not.toHaveBeenCalled();
      expect(JSON.stringify(log.mock.calls)).not.toContain('123456');
      log.mockRestore();
    });
  });

  describe('admin invitation email (TTW-315)', () => {
    const LINK =
      'https://admin.example.com/auth/accept-invite#token=SECRETTOKEN';
    const data = () => ({
      to: 'new@example.com',
      inviteUrl: LINK,
      inviterName: 'Ada Boss',
      firstName: 'Nia',
      invitationId: 'inv-1',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    it('is registered as an auth-link job, so its give-up is logged and its link leaves Redis', () => {
      expect(AUTH_LINK_JOB_NAMES.has(JOB_ADMIN_INVITATION_EMAIL)).toBe(true);
    });

    it('sends the mail while the invitation is still pending, and logs neither address nor link', async () => {
      prisma.adminInvitation.findFirst.mockResolvedValue({ id: 'inv-1' });
      const log = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);

      await processor.process(makeJob(JOB_ADMIN_INVITATION_EMAIL, data()));

      expect(prisma.adminInvitation.findFirst).toHaveBeenCalledWith({
        where: { id: 'inv-1', expiresAt: { gt: expect.any(Date) } },
        select: { id: true },
      });
      expect(mailService.sendAdminInvitationEmail).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(log.mock.calls);
      expect(logged).not.toContain('new@example.com');
      expect(logged).not.toContain('SECRETTOKEN');
      log.mockRestore();
    });

    it('skips the mail when the invitation was revoked or replaced (row gone)', async () => {
      prisma.adminInvitation.findFirst.mockResolvedValue(null);
      await processor.process(makeJob(JOB_ADMIN_INVITATION_EMAIL, data()));
      expect(mailService.sendAdminInvitationEmail).not.toHaveBeenCalled();
    });

    it('skips the mail when the invitation has expired, without even reading the database', async () => {
      await processor.process(
        makeJob(JOB_ADMIN_INVITATION_EMAIL, {
          ...data(),
          expiresAt: new Date(Date.now() - 1_000).toISOString(),
        }),
      );
      expect(prisma.adminInvitation.findFirst).not.toHaveBeenCalled();
      expect(mailService.sendAdminInvitationEmail).not.toHaveBeenCalled();
    });

    it('logs a warning without address, link or token at its final failure, then rethrows', async () => {
      prisma.adminInvitation.findFirst.mockResolvedValue({ id: 'inv-1' });
      mailService.sendAdminInvitationEmail.mockRejectedValue(
        Object.assign(new Error(`bad address new@example.com ${LINK}`), {
          code: 'EENVELOPE',
        }),
      );
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      await expect(
        processor.process(
          makeJob(JOB_ADMIN_INVITATION_EMAIL, data(), {
            attemptsMade: 7,
            opts: { attempts: 8 },
          }),
        ),
      ).rejects.toThrow();
      expect(warn).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(warn.mock.calls);
      expect(logged).toContain('Gave up on admin-invitation-email');
      expect(logged).not.toContain('new@example.com');
      expect(logged).not.toContain('SECRETTOKEN');
      warn.mockRestore();
    });
  });

  describe('admin invitation accepted notice (TTW-315)', () => {
    it('is not an auth-link job: it carries no link', () => {
      expect(AUTH_LINK_JOB_NAMES.has(JOB_ADMIN_INVITATION_ACCEPTED_EMAIL)).toBe(
        false,
      );
    });

    it('sends the notice and logs no address', async () => {
      const log = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      const data = {
        to: 'boss@example.com',
        inviterFirstName: 'Ada',
        inviteeName: 'Nia Okoro',
        inviteeEmail: 'new@example.com',
      };
      await processor.process(
        makeJob(JOB_ADMIN_INVITATION_ACCEPTED_EMAIL, data),
      );
      expect(mailService.sendAdminInvitationAcceptedEmail).toHaveBeenCalledWith(
        data,
      );
      const logged = JSON.stringify(log.mock.calls);
      expect(logged).not.toContain('boss@example.com');
      expect(logged).not.toContain('new@example.com');
      log.mockRestore();
    });
  });

  it('sends verification email without logging the address (TTW-184)', async () => {
    const log = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    await processor.process(
      makeJob(JOB_VERIFICATION_EMAIL, {
        to: 'a@b.com',
        verifyUrl: 'http://x/verify',
      }),
    );
    expect(mailService.sendVerificationEmail).toHaveBeenCalledWith({
      to: 'a@b.com',
      verifyUrl: 'http://x/verify',
    });
    expect(observability.recordQueueJob).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'success' }),
    );
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain('a@b.com');
    log.mockRestore();
  });

  it('sends password reset email without logging the address (TTW-184)', async () => {
    const log = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    await processor.process(
      makeJob(JOB_PASSWORD_RESET_EMAIL, {
        to: 'a@b.com',
        resetUrl: 'http://x/reset',
      }),
    );
    expect(mailService.sendPasswordResetEmail).toHaveBeenCalled();
    expect(observability.recordQueueJob).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'success' }),
    );
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain('a@b.com');
    log.mockRestore();
  });

  describe('final failure of a token-bearing job (TTW-184)', () => {
    const ADDRESS = 'owner@example.com';
    const RAW_TOKEN = 'RAW-TOKEN-0123456789';
    const LINK = `http://x/reset-password?token=${RAW_TOKEN}`;
    let warn: jest.SpyInstance;

    function failingSend(): Error {
      // Messages can carry the address or the link: none of it may be logged.
      return Object.assign(
        new Error(`Invalid email address: ${ADDRESS} (${LINK})`),
        { code: 'EENVELOPE' },
      );
    }

    beforeEach(() => {
      warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      mailService.sendVerificationEmail.mockRejectedValue(failingSend());
      mailService.sendSignupCodeEmail.mockRejectedValue(failingSend());
      mailService.sendPasswordResetEmail.mockRejectedValue(failingSend());
      mailService.sendGoogleLinkedAccountSuspendedEmail.mockRejectedValue(
        failingSend(),
      );
    });

    afterEach(() => warn.mockRestore());

    it.each([
      [JOB_PASSWORD_RESET_EMAIL, { to: ADDRESS, resetUrl: LINK }],
      [JOB_VERIFICATION_EMAIL, { to: ADDRESS, verifyUrl: LINK }],
      [
        JOB_SIGNUP_CODE_EMAIL,
        { to: ADDRESS, code: '123456', expiresAt: '2099-01-01T00:00:00.000Z' },
      ],
    ])(
      'logs a warning for %s without the address, link, token or error message, then rethrows',
      async (name, data) => {
        await expect(
          processor.process(
            makeJob(name, data, {
              attemptsMade: 7,
              opts: { attempts: 8, removeOnFail: true },
            }),
          ),
        ).rejects.toThrow('Invalid email address');

        expect(warn).toHaveBeenCalledTimes(1);
        const logged = JSON.stringify(warn.mock.calls);
        expect(logged).toContain(name);
        expect(logged).toContain('job-1');
        expect(logged).toContain('8 attempts');
        expect(logged).toContain('EENVELOPE');
        expect(logged).not.toContain(ADDRESS);
        expect(logged).not.toContain(RAW_TOKEN);
        expect(logged).not.toContain('http://x');
        expect(logged).not.toContain('Invalid email address');
        expect(observability.recordQueueJob).toHaveBeenCalledWith(
          expect.objectContaining({ jobName: name, outcome: 'failure' }),
        );
      },
    );

    it('treats a job with no attempts option as on its final attempt', async () => {
      await expect(
        processor.process(
          makeJob(
            JOB_PASSWORD_RESET_EMAIL,
            { to: ADDRESS, resetUrl: LINK },
            { attemptsMade: 0, opts: {} },
          ),
        ),
      ).rejects.toThrow();

      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('does not log the final warning while retries remain', async () => {
      await expect(
        processor.process(
          makeJob(
            JOB_PASSWORD_RESET_EMAIL,
            { to: ADDRESS, resetUrl: LINK },
            { attemptsMade: 6, opts: { attempts: 8 } },
          ),
        ),
      ).rejects.toThrow();

      expect(warn).not.toHaveBeenCalled();
      expect(observability.recordQueueJob).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'failure' }),
      );
    });

    it('leaves other mail jobs to the queue defaults (no final warning)', async () => {
      await expect(
        processor.process(
          makeJob(
            JOB_GOOGLE_LINKED_ACCOUNT_SUSPENDED_EMAIL,
            { to: ADDRESS },
            { attemptsMade: 7, opts: { attempts: 8 } },
          ),
        ),
      ).rejects.toThrow();

      expect(warn).not.toHaveBeenCalled();
    });
  });

  it('sends the Google-linked password-removed notice without logging the address (TTW-179)', async () => {
    const log = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    await processor.process(
      makeJob(JOB_GOOGLE_LINKED_PASSWORD_REMOVED_EMAIL, {
        to: 'owner@example.com',
        settingsUrl: 'http://x/dashboard/settings',
      }),
    );

    expect(
      mailService.sendGoogleLinkedPasswordRemovedEmail,
    ).toHaveBeenCalledWith({
      to: 'owner@example.com',
      settingsUrl: 'http://x/dashboard/settings',
    });
    expect(observability.recordQueueJob).toHaveBeenCalledWith(
      expect.objectContaining({
        jobName: JOB_GOOGLE_LINKED_PASSWORD_REMOVED_EMAIL,
        outcome: 'success',
      }),
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain('owner@example.com');
    log.mockRestore();
  });

  it('sends the Google-linked account-suspended notice without logging the address (TTW-179)', async () => {
    const log = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    await processor.process(
      makeJob(JOB_GOOGLE_LINKED_ACCOUNT_SUSPENDED_EMAIL, {
        to: 'owner@example.com',
      }),
    );

    expect(
      mailService.sendGoogleLinkedAccountSuspendedEmail,
    ).toHaveBeenCalledWith({ to: 'owner@example.com' });
    expect(observability.recordQueueJob).toHaveBeenCalledWith(
      expect.objectContaining({
        jobName: JOB_GOOGLE_LINKED_ACCOUNT_SUSPENDED_EMAIL,
        outcome: 'success',
      }),
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain('owner@example.com');
    log.mockRestore();
  });

  it('delivers notification outbox', async () => {
    await processor.process(
      makeJob(JOB_NOTIFICATION_OUTBOX, { outboxId: 'ob_1' }),
    );
    expect(delivery.deliverOutbox).toHaveBeenCalledWith('ob_1');
    expect(observability.recordQueueJob).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'success' }),
    );
  });

  it('throws on unknown job name', async () => {
    await expect(processor.process(makeJob('unknown-job', {}))).rejects.toThrow(
      'Unknown mail job name: unknown-job',
    );
    expect(observability.recordQueueJob).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failure' }),
    );
  });
  describe('admin email change (TTW-351)', () => {
    const LINK =
      'https://admin.example.com/auth/confirm-email-change#token=SECRETTOKEN';
    const data = () => ({
      to: 'new@example.com',
      firstName: 'Ada',
      confirmUrl: LINK,
      requestId: 'req-1',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    it('is an auth-link job (its link leaves Redis on failure); the notice is not', () => {
      expect(AUTH_LINK_JOB_NAMES.has(JOB_ADMIN_EMAIL_CHANGE_EMAIL)).toBe(true);
      expect(AUTH_LINK_JOB_NAMES.has(JOB_ADMIN_EMAIL_CHANGE_NOTICE_EMAIL)).toBe(
        false,
      );
    });

    it('sends the link while the request is pending and logs neither address nor link', async () => {
      prisma.emailChangeRequest.findFirst.mockResolvedValue({ id: 'req-1' });
      const log = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      await processor.process(makeJob(JOB_ADMIN_EMAIL_CHANGE_EMAIL, data()));
      expect(prisma.emailChangeRequest.findFirst).toHaveBeenCalledWith({
        where: { id: 'req-1', expiresAt: { gt: expect.any(Date) } },
        select: { id: true },
      });
      expect(mailService.sendAdminEmailChangeEmail).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(log.mock.calls);
      expect(logged).not.toContain('new@example.com');
      expect(logged).not.toContain('SECRETTOKEN');
      log.mockRestore();
    });

    it('skips the link when the request was replaced, cancelled or used (row gone)', async () => {
      prisma.emailChangeRequest.findFirst.mockResolvedValue(null);
      await processor.process(makeJob(JOB_ADMIN_EMAIL_CHANGE_EMAIL, data()));
      expect(mailService.sendAdminEmailChangeEmail).not.toHaveBeenCalled();
    });

    it('skips the link when it has expired, without reading the database', async () => {
      await processor.process(
        makeJob(JOB_ADMIN_EMAIL_CHANGE_EMAIL, {
          ...data(),
          expiresAt: new Date(Date.now() - 1_000).toISOString(),
        }),
      );
      expect(prisma.emailChangeRequest.findFirst).not.toHaveBeenCalled();
      expect(mailService.sendAdminEmailChangeEmail).not.toHaveBeenCalled();
    });

    it('sends the notice to the old address and logs no address', async () => {
      const log = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      await processor.process(
        makeJob(JOB_ADMIN_EMAIL_CHANGE_NOTICE_EMAIL, {
          to: 'old@example.com',
          firstName: 'Ada',
          kind: 'CHANGED',
          newEmailMasked: 'n***@example.com',
        }),
      );
      expect(mailService.sendAdminEmailChangeNotice).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(log.mock.calls)).not.toContain('old@example.com');
      log.mockRestore();
    });
  });
});
