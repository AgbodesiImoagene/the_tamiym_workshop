import { BadRequestException, Injectable } from '@nestjs/common';
import { join } from 'node:path';
import { MailTransportService } from './mail-transport.service';

// Simple RFC-5321 check: at least one character @ at least one character . at least 2 chars
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface SendSignupCodeEmailPayload {
  to: string;
  code: string;
  /** ISO time after which the code no longer works. */
  expiresAt: string;
}

export interface SendVerificationEmailPayload {
  to: string;
  verifyUrl: string;
}

export interface SendPasswordResetEmailPayload {
  to: string;
  resetUrl: string;
}

export interface SendAdminInvitationEmailPayload {
  to: string;
  /** Link to the admin app's acceptance page; the token is in the URL fragment. */
  inviteUrl: string;
  inviterName: string;
  firstName: string;
  /** Used by the mail processor to skip a revoked or replaced invitation; not rendered. */
  invitationId: string;
  /** ISO time after which the link no longer works. */
  expiresAt: string;
}

export interface SendAdminInvitationAcceptedEmailPayload {
  to: string;
  inviterFirstName: string;
  inviteeName: string;
  inviteeEmail: string;
}

/** TTW-351: the link that confirms a new sign-in address. Sent to the NEW address. */
export interface SendAdminEmailChangeEmailPayload {
  to: string;
  firstName: string;
  /** Link to the admin app's confirmation page; the token is in the URL fragment. */
  confirmUrl: string;
  /** Used by the mail processor to skip a replaced or cancelled request; not rendered. */
  requestId: string;
  /** ISO time after which the link no longer works. */
  expiresAt: string;
}

/** TTW-351: notice to the OLD address. `kind` says whether a change was asked for or done. No link. */
export interface SendAdminEmailChangeNoticePayload {
  to: string;
  firstName: string;
  kind: 'REQUESTED' | 'CHANGED';
  /** The new address with its local part masked, e.g. `a***@example.com`. */
  newEmailMasked: string;
}

export interface SendGoogleLinkedPasswordRemovedEmailPayload {
  to: string;
  settingsUrl: string;
}

export interface SendGoogleLinkedAccountSuspendedEmailPayload {
  to: string;
}

export interface SendTemplatedEmailParams {
  to: string;
  subject: string;
  template: string;
  context: Record<string, unknown>;
}

@Injectable()
export class MailService {
  private readonly logoPath = join(
    __dirname,
    'assets',
    'logo-lockup-light.png',
  );

  constructor(private readonly mailer: MailTransportService) {}

  private logoAttachments() {
    return [
      {
        filename: 'logo.png',
        path: this.logoPath,
        cid: 'logo',
      },
    ];
  }

  async sendTemplatedEmail(params: SendTemplatedEmailParams): Promise<void> {
    const { to, subject, template, context } = params;
    if (!EMAIL_RE.test(to)) {
      throw new BadRequestException(`Invalid email address: ${to}`);
    }
    await this.mailer.sendMail({
      to,
      subject,
      template,
      context,
      attachments: this.logoAttachments(),
    });
  }

  async sendVerificationEmail(
    payload: SendVerificationEmailPayload,
  ): Promise<void> {
    const { to, verifyUrl } = payload;
    await this.sendTemplatedEmail({
      to,
      subject: 'Verify your email',
      template: 'verification',
      context: { verifyUrl },
    });
  }

  async sendSignupCodeEmail(
    payload: SendSignupCodeEmailPayload,
  ): Promise<void> {
    const { to, code } = payload;
    await this.sendTemplatedEmail({
      to,
      subject: 'Your Tamiym Workshop confirmation code',
      template: 'signup-code',
      context: { code },
    });
  }

  async sendPasswordResetEmail(
    payload: SendPasswordResetEmailPayload,
  ): Promise<void> {
    const { to, resetUrl } = payload;
    await this.sendTemplatedEmail({
      to,
      subject: 'Reset your password',
      template: 'password-reset',
      context: { resetUrl },
    });
  }

  async sendAdminInvitationEmail(
    payload: SendAdminInvitationEmailPayload,
  ): Promise<void> {
    const { to, inviteUrl, inviterName, firstName } = payload;
    await this.sendTemplatedEmail({
      to,
      subject: 'You have been invited to the Tamiym Workshop admin console',
      template: 'admin-invitation',
      context: { inviteUrl, inviterName, firstName },
    });
  }

  async sendAdminInvitationAcceptedEmail(
    payload: SendAdminInvitationAcceptedEmailPayload,
  ): Promise<void> {
    const { to, inviterFirstName, inviteeName, inviteeEmail } = payload;
    await this.sendTemplatedEmail({
      to,
      subject: 'Your admin invitation was accepted',
      template: 'admin-invitation-accepted',
      context: { inviterFirstName, inviteeName, inviteeEmail },
    });
  }

  async sendAdminEmailChangeEmail(
    payload: SendAdminEmailChangeEmailPayload,
  ): Promise<void> {
    const { to, firstName, confirmUrl } = payload;
    await this.sendTemplatedEmail({
      to,
      subject: 'Confirm your new admin email address',
      template: 'admin-email-change',
      context: { firstName, confirmUrl },
    });
  }

  async sendAdminEmailChangeNotice(
    payload: SendAdminEmailChangeNoticePayload,
  ): Promise<void> {
    const { to, firstName, kind, newEmailMasked } = payload;
    await this.sendTemplatedEmail({
      to,
      subject:
        kind === 'CHANGED'
          ? 'Your admin email address was changed'
          : 'A change of your admin email address was requested',
      template: 'admin-email-change-notice',
      context: {
        firstName,
        newEmailMasked,
        changed: kind === 'CHANGED',
        requested: kind === 'REQUESTED',
      },
    });
  }

  async sendGoogleLinkedPasswordRemovedEmail(
    payload: SendGoogleLinkedPasswordRemovedEmailPayload,
  ): Promise<void> {
    const { to, settingsUrl } = payload;
    await this.sendTemplatedEmail({
      to,
      subject: 'Your account is now linked to Google',
      template: 'google-linked-password-removed',
      context: { settingsUrl },
    });
  }

  async sendGoogleLinkedAccountSuspendedEmail(
    payload: SendGoogleLinkedAccountSuspendedEmailPayload,
  ): Promise<void> {
    await this.sendTemplatedEmail({
      to: payload.to,
      subject: 'Your account is linked to Google and currently blocked',
      template: 'google-linked-account-suspended',
      context: {},
    });
  }
}
