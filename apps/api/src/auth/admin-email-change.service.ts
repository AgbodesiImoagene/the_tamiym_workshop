import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import * as bcrypt from 'bcrypt';
import { Prisma } from '../generated/prisma/client';
import {
  AuditAction,
  TokenType,
  UserRole,
  UserStatus,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  ADMIN_EMAIL_CHANGE_COOLDOWN_MS,
  ADMIN_EMAIL_CHANGE_TTL_MS,
  AUTH_LINK_JOB_OPTIONS,
  JOB_ADMIN_EMAIL_CHANGE_EMAIL,
  JOB_ADMIN_EMAIL_CHANGE_NOTICE_EMAIL,
  MAIL_QUEUE_NAME,
} from '../constants';
import { hashAuthToken, mintAuthToken } from './auth-token.crypto';
import { AdminMfaService } from './admin-mfa.service';
import { AuthSessionService } from './auth-session.service';
import { resolveAdminAppUrl } from './admin-app-url';
import type { RequestUser } from './strategies/jwt.strategy';

/** Code of the one error every unusable confirmation link answers with. */
export const INVALID_EMAIL_CHANGE_LINK_CODE = 'INVALID_EMAIL_CHANGE_LINK';

const REQUESTED_MESSAGE =
  'If this address can be used, we sent a confirmation link to it. Your sign-in address stays the same until you use that link.';

function invalidLinkError(): BadRequestException {
  return new BadRequestException({
    statusCode: 400,
    code: INVALID_EMAIL_CHANGE_LINK_CODE,
    message: 'This link is invalid or has expired',
  });
}

function cooldownError(): HttpException {
  return new HttpException(
    {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      message:
        'A confirmation link was sent a moment ago. Wait a minute before asking again.',
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

/** `ada.obi@example.com` -> `a***@example.com`: enough to recognise, not to reuse. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '***';
  return `${email[0]}***${email.slice(at)}`;
}

/**
 * TTW-351: an admin changes their own sign-in email.
 *
 * Two steps, so a typo or a stolen session cannot redirect the account: a request (needs the
 * current password and a fresh TOTP code) stores a pending change and mails a single-use link to
 * the NEW address; `User.email` changes only when that link is used. The old address is told at
 * both steps. Money-style rules apply: the link is consumed by a conditional delete and the new
 * address is claimed by the `User.email` unique constraint, never by a pre-read.
 */
@Injectable()
export class AdminEmailChangeService {
  private readonly logger = new Logger(AdminEmailChangeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly mfa: AdminMfaService,
    private readonly sessions: AuthSessionService,
    @InjectQueue(MAIL_QUEUE_NAME) private readonly mailQueue: Queue,
  ) {}

  async request(
    actor: RequestUser,
    input: { newEmail: string; currentPassword: string; totp: string },
  ): Promise<{ message: string; expiresAt: Date }> {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.id },
      select: {
        id: true,
        email: true,
        firstName: true,
        passwordHash: true,
        role: true,
        status: true,
      },
    });
    if (
      !user ||
      user.role !== UserRole.ADMIN ||
      user.status !== UserStatus.ACTIVE
    ) {
      throw new ForbiddenException('Only an active admin can do this');
    }

    const passwordOk =
      !!user.passwordHash &&
      (await bcrypt.compare(input.currentPassword, user.passwordHash));
    if (!passwordOk) {
      throw new BadRequestException('Current password is incorrect');
    }
    if (!(await this.mfa.verifyCurrentTotp(user.id, input.totp))) {
      throw new BadRequestException('The authenticator code is incorrect');
    }

    const newEmail = input.newEmail.trim().toLowerCase();
    if (newEmail === user.email.toLowerCase()) {
      throw new BadRequestException(
        'This is already your sign-in email address',
      );
    }

    const now = new Date();
    const existing = await this.prisma.emailChangeRequest.findUnique({
      where: { userId: user.id },
      select: { createdAt: true },
    });
    if (
      existing &&
      now.getTime() - existing.createdAt.getTime() <
        ADMIN_EMAIL_CHANGE_COOLDOWN_MS
    ) {
      throw cooldownError();
    }

    // An address that already has an account is handled exactly like a free one: the same row,
    // the same notice to the old address, the same answer, the same cooldown, the same pending
    // line. The only difference is that no link is mailed to it, so the row can never be used.
    // The answer must not tell whether someone is registered; the unique constraint on
    // `User.email` still decides at confirmation time.
    const taken =
      (await this.prisma.user.findUnique({
        where: { email: newEmail },
        select: { id: true },
      })) !== null;

    const token = mintAuthToken();
    const expiresAt = new Date(now.getTime() + ADMIN_EMAIL_CHANGE_TTL_MS);
    let created;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        // A new request replaces the old one: the old link is gone before the new one exists.
        await tx.emailChangeRequest.deleteMany({ where: { userId: user.id } });
        const row = await tx.emailChangeRequest.create({
          data: {
            userId: user.id,
            newEmail,
            tokenHash: hashAuthToken(token),
            expiresAt,
            createdAt: now,
          },
        });
        await this.audit.log(
          {
            eventName: 'admin.email.change_requested',
            action: AuditAction.CREATE,
            entityType: 'EmailChangeRequest',
            entityId: row.id,
            actorUserId: user.id,
            actorRole: UserRole.ADMIN,
            // Never the token, its digest, the link or a full address.
            metadata: {
              outcome: taken ? 'ADDRESS_UNAVAILABLE' : 'REQUESTED',
            },
            note: 'Admin asked to change sign-in email',
          },
          tx,
        );
        return row;
      });
    } catch (error) {
      // Two simultaneous requests of the same admin: the unique index on `userId` lets one win.
      if (isUniqueViolation(error)) throw cooldownError();
      throw error;
    }

    if (!taken) {
      const confirmUrl = `${resolveAdminAppUrl(this.config)}/auth/confirm-email-change#token=${token}`;
      try {
        await this.mailQueue.add(
          JOB_ADMIN_EMAIL_CHANGE_EMAIL,
          {
            to: newEmail,
            firstName: user.firstName,
            confirmUrl,
            requestId: created.id,
            expiresAt: expiresAt.toISOString(),
          },
          AUTH_LINK_JOB_OPTIONS,
        );
      } catch (error) {
        // No mail will ever carry this link: do not leave a pending row behind.
        await this.prisma.emailChangeRequest.deleteMany({
          where: { id: created.id },
        });
        throw error;
      }
    }
    await this.notifyOldAddress(
      user.email,
      user.firstName,
      'REQUESTED',
      newEmail,
    );
    return { message: REQUESTED_MESSAGE, expiresAt };
  }

  /** The change waiting for the admin's click, if any. Never the token. */
  async pending(
    actor: RequestUser,
  ): Promise<{ newEmail: string; expiresAt: Date } | null> {
    const row = await this.prisma.emailChangeRequest.findFirst({
      where: { userId: actor.id, expiresAt: { gt: new Date() } },
      select: { newEmail: true, expiresAt: true },
    });
    return row;
  }

  async cancel(actor: RequestUser): Promise<{ cancelled: boolean }> {
    const result = await this.prisma.$transaction(async (tx) => {
      const deleted = await tx.emailChangeRequest.deleteMany({
        where: { userId: actor.id },
      });
      if (deleted.count > 0) {
        await this.audit.log(
          {
            eventName: 'admin.email.change_cancelled',
            action: AuditAction.DELETE,
            entityType: 'User',
            entityId: actor.id,
            actorUserId: actor.id,
            actorRole: UserRole.ADMIN,
            note: 'Admin cancelled a sign-in email change',
          },
          tx,
        );
      }
      return deleted;
    });
    return { cancelled: result.count > 0 };
  }

  async confirm(token: string): Promise<{ message: string }> {
    const record = await this.prisma.emailChangeRequest.findUnique({
      where: { tokenHash: hashAuthToken(token) },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            role: true,
            status: true,
          },
        },
      },
    });
    if (
      !record ||
      record.expiresAt <= new Date() ||
      record.user.role !== UserRole.ADMIN ||
      record.user.status !== UserStatus.ACTIVE
    ) {
      throw invalidLinkError();
    }

    const oldEmail = record.user.email;
    try {
      await this.prisma.$transaction(async (tx) => {
        // Consume first, and only while the row is unexpired: a concurrent click that already
        // deleted it wins, and this one writes nothing.
        const consumed = await tx.emailChangeRequest.deleteMany({
          where: { id: record.id, expiresAt: { gt: new Date() } },
        });
        if (consumed.count !== 1) throw invalidLinkError();
        // The unique index on `User.email` decides who gets a contested address.
        await tx.user.update({
          where: { id: record.userId },
          data: { email: record.newEmail, emailVerifiedAt: new Date() },
        });
        await this.sessions.revokeAllForUser(record.userId, tx);
        await tx.authToken.deleteMany({
          where: { userId: record.userId, tokenType: TokenType.REFRESH },
        });
        await this.audit.log(
          {
            eventName: 'admin.email.changed',
            action: AuditAction.UPDATE,
            entityType: 'User',
            entityId: record.userId,
            actorUserId: record.userId,
            actorRole: UserRole.ADMIN,
            // Never a full address.
            metadata: {
              oldEmail: maskEmail(oldEmail),
              newEmail: maskEmail(record.newEmail),
            },
            note: 'Admin changed their sign-in email — all sessions revoked',
          },
          tx,
        );
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw invalidLinkError();
      throw error;
    }

    await this.notifyOldAddress(
      oldEmail,
      record.user.firstName,
      'CHANGED',
      record.newEmail,
    );
    return { message: 'Your sign-in email address was changed' };
  }

  private async notifyOldAddress(
    to: string,
    firstName: string,
    kind: 'REQUESTED' | 'CHANGED',
    newEmail: string,
  ): Promise<void> {
    try {
      await this.mailQueue.add(JOB_ADMIN_EMAIL_CHANGE_NOTICE_EMAIL, {
        to,
        firstName,
        kind,
        newEmailMasked: maskEmail(newEmail),
      });
    } catch {
      // No address in the message: it is personal data.
      this.logger.warn('Could not queue the admin email-change notice');
    }
  }
}
