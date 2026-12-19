import { join } from 'node:path';
import { buildMailTemplateRenderer } from './mail-template.factory';
import { MailTransportService } from './mail-transport.service';
import { MailService } from './mail.service';

describe('MailService', () => {
  it('rejects invalid addresses and sends templated mail', async () => {
    const mailer = {
      sendMail: jest.fn().mockResolvedValue(undefined),
    } as unknown as MailTransportService;
    const service = new MailService(mailer);

    await expect(
      service.sendTemplatedEmail({
        to: 'not-an-email',
        subject: 'x',
        template: 'verification',
        context: {},
      }),
    ).rejects.toThrow(/Invalid email/);

    await service.sendVerificationEmail({
      to: 'user@example.com',
      verifyUrl: 'https://example.com/v',
    });
    expect(mailer.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        template: 'verification',
      }),
    );
  });

  it('sends the sign-up code with the code in the template context (TTW-254)', async () => {
    const mailer = {
      sendMail: jest.fn().mockResolvedValue(undefined),
    } as unknown as MailTransportService;
    const service = new MailService(mailer);

    await service.sendSignupCodeEmail({
      to: 'user@example.com',
      code: '123456',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });

    expect(mailer.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        template: 'signup-code',
        context: { code: '123456' },
      }),
    );
  });

  describe('admin invitation emails (TTW-315)', () => {
    function build() {
      const mailer = {
        sendMail: jest.fn().mockResolvedValue(undefined),
      } as unknown as MailTransportService;
      return { mailer, service: new MailService(mailer) };
    }

    it('sends the invitation with the link, inviter and first name in the template context', async () => {
      const { mailer, service } = build();
      await service.sendAdminInvitationEmail({
        to: 'new@example.com',
        inviteUrl: 'https://admin.example.com/auth/accept-invite#token=abc',
        inviterName: 'Ada Boss',
        firstName: 'Nia',
        invitationId: 'inv-1',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      });
      expect(mailer.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'new@example.com',
          template: 'admin-invitation',
          context: {
            inviteUrl: 'https://admin.example.com/auth/accept-invite#token=abc',
            inviterName: 'Ada Boss',
            firstName: 'Nia',
          },
        }),
      );
    });

    it('sends the accepted notice to the inviter', async () => {
      const { mailer, service } = build();
      await service.sendAdminInvitationAcceptedEmail({
        to: 'boss@example.com',
        inviterFirstName: 'Ada',
        inviteeName: 'Nia Okoro',
        inviteeEmail: 'new@example.com',
      });
      expect(mailer.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'boss@example.com',
          template: 'admin-invitation-accepted',
          context: {
            inviterFirstName: 'Ada',
            inviteeName: 'Nia Okoro',
            inviteeEmail: 'new@example.com',
          },
        }),
      );
    });

    it('has real templates that render the link and the names', () => {
      // The renderer is stubbed under NODE_ENV=test; this check needs the real one.
      const env = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      try {
        const real = buildMailTemplateRenderer(join(__dirname, 'templates'));
        const invitation = real.render('admin-invitation', {
          inviteUrl: 'https://admin.example.com/auth/accept-invite#token=abc',
          inviterName: 'Ada Boss',
          firstName: 'Nia',
        });
        expect(invitation).toContain('Ada Boss');
        expect(invitation).toContain('Nia');
        // Handlebars escapes `=` as `&#x3D;` inside the markup; a mail client decodes it.
        expect(invitation.replaceAll('&#x3D;', '=')).toContain(
          'https://admin.example.com/auth/accept-invite#token=abc',
        );
        expect(invitation).toContain('3 days');
        const notice = real.render('admin-invitation-accepted', {
          inviterFirstName: 'Ada',
          inviteeName: 'Nia Okoro',
          inviteeEmail: 'new@example.com',
        });
        expect(notice).toContain('Nia Okoro');
        expect(notice).toContain('new@example.com');
      } finally {
        process.env.NODE_ENV = env;
      }
    });
  });

  describe('admin email change (TTW-351)', () => {
    it('sends the confirmation link to the new address and the notice to the old one', async () => {
      const mailer = {
        sendMail: jest.fn().mockResolvedValue(undefined),
      } as unknown as MailTransportService;
      const service = new MailService(mailer);
      await service.sendAdminEmailChangeEmail({
        to: 'new@example.com',
        firstName: 'Ada',
        confirmUrl:
          'https://admin.example.com/auth/confirm-email-change#token=abc',
        requestId: 'req-1',
        expiresAt: new Date().toISOString(),
      });
      expect(mailer.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'new@example.com',
          template: 'admin-email-change',
        }),
      );
      await service.sendAdminEmailChangeNotice({
        to: 'old@example.com',
        firstName: 'Ada',
        kind: 'REQUESTED',
        newEmailMasked: 'n***@example.com',
      });
      expect(mailer.sendMail).toHaveBeenLastCalledWith(
        expect.objectContaining({
          to: 'old@example.com',
          template: 'admin-email-change-notice',
          context: expect.objectContaining({ requested: true, changed: false }),
        }),
      );
    });

    it('has real templates: the link, the 1-hour limit and the masked address', () => {
      const env = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      try {
        const real = buildMailTemplateRenderer(join(__dirname, 'templates'));
        const link = real.render('admin-email-change', {
          firstName: 'Ada',
          confirmUrl:
            'https://admin.example.com/auth/confirm-email-change#token=abc',
        });
        expect(link.replaceAll('&#x3D;', '=')).toContain(
          'https://admin.example.com/auth/confirm-email-change#token=abc',
        );
        expect(link).toContain('1 hour');
        const requested = real.render('admin-email-change-notice', {
          firstName: 'Ada',
          newEmailMasked: 'n***@example.com',
          requested: true,
          changed: false,
        });
        expect(requested).toContain('n***@example.com');
        expect(requested).toContain('was requested');
        const changed = real.render('admin-email-change-notice', {
          firstName: 'Ada',
          newEmailMasked: 'n***@example.com',
          requested: false,
          changed: true,
        });
        expect(changed).toContain('was changed');
        expect(changed).not.toContain('was requested');
      } finally {
        process.env.NODE_ENV = env;
      }
    });
  });

  describe('Google-linked password-removed notice (TTW-179)', () => {
    it('sends the notice template to the account address', async () => {
      const mailer = {
        sendMail: jest.fn().mockResolvedValue(undefined),
      } as unknown as MailTransportService;
      const service = new MailService(mailer);

      await service.sendGoogleLinkedPasswordRemovedEmail({
        to: 'owner@example.com',
        settingsUrl: 'https://shop.example.com/dashboard/settings',
      });

      expect(mailer.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'owner@example.com',
          subject: 'Your account is now linked to Google',
          template: 'google-linked-password-removed',
          context: {
            settingsUrl: 'https://shop.example.com/dashboard/settings',
          },
        }),
      );
    });

    it('renders English text about Google, the removed password, addresses and phone', () => {
      const previousEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      try {
        const renderer = buildMailTemplateRenderer(
          join(__dirname, 'templates'),
        );
        const html = renderer.render('google-linked-password-removed', {
          settingsUrl: 'https://shop.example.com/dashboard/settings',
        });
        const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

        expect(text).toContain('linked to Google');
        expect(text).toMatch(/password .*removed/i);
        expect(text).toMatch(/addresses/i);
        expect(text).toMatch(/phone number/i);
        expect(html).toContain(
          'href="https://shop.example.com/dashboard/settings"',
        );
        expect(html).not.toMatch(/token=|reset-password/i);
      } finally {
        process.env.NODE_ENV = previousEnv;
      }
    });
  });

  describe('Google-linked account-suspended notice (TTW-179)', () => {
    it('sends the suspended notice template to the account address', async () => {
      const mailer = {
        sendMail: jest.fn().mockResolvedValue(undefined),
      } as unknown as MailTransportService;
      const service = new MailService(mailer);

      await service.sendGoogleLinkedAccountSuspendedEmail({
        to: 'owner@example.com',
      });

      expect(mailer.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'owner@example.com',
          subject: 'Your account is linked to Google and currently blocked',
          template: 'google-linked-account-suspended',
          context: {},
        }),
      );
    });

    it('renders English text: linked to Google, password removed, blocked, contact support', () => {
      const previousEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      try {
        const renderer = buildMailTemplateRenderer(
          join(__dirname, 'templates'),
        );
        const html = renderer.render('google-linked-account-suspended', {});
        const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

        expect(text).toContain('linked to Google');
        expect(text).toMatch(/password .*removed/i);
        expect(text).toMatch(/blocked/i);
        expect(text).toMatch(/contact our support team/i);
        expect(html).not.toMatch(/token=|reset-password/i);
      } finally {
        process.env.NODE_ENV = previousEnv;
      }
    });
  });
});
