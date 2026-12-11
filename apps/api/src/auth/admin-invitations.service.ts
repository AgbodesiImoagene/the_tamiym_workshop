import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import * as bcrypt from 'bcrypt';
import { Prisma } from '../generated/prisma/client';
import { AuditAction, UserRole, UserStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  ADMIN_INVITATION_MAX_PENDING,
  ADMIN_INVITATION_RESEND_COOLDOWN_MS,
  ADMIN_INVITATION_TTL_MS,
  AUTH_LINK_JOB_OPTIONS,
  JOB_ADMIN_INVITATION_ACCEPTED_EMAIL,
  JOB_ADMIN_INVITATION_EMAIL,
  MAIL_QUEUE_NAME,
} from '../constants';
import { hashAuthToken, mintAuthToken } from './auth-token.crypto';
import {
  canGrantRole,
  isInviterStillEligible,
} from './admin-invitation.policy';
import { AdminPermissionsService } from './admin-permissions.service';
import { lockAdminRoleChanges } from '../admin/admin-roles.service';
import { resolveAdminAppUrl } from './admin-app-url';
import type { RequestUser } from './strategies/jwt.strategy';

/** Code of the one error every unusable invitation link answers with (not `INVALID_RESET_TOKEN`). */
export const INVALID_ADMIN_INVITATION_CODE = 'INVALID_ADMIN_INVITATION';

function invalidInvitationError(): BadRequestException {
  return new BadRequestException({
    statusCode: 400,
    code: INVALID_ADMIN_INVITATION_CODE,
    message: 'This invitation link is invalid or has expired',
  });
}

/**
 * Key of the Postgres advisory lock that serialises the creation of invitations. It makes the
 * "pending cap", the resend cooldown and the replace-by-email step exact under concurrency:
 * two simultaneous invitations queue up instead of both reading the same count.
 */
const ADMIN_INVITATION_CREATE_LOCK_KEY = 3150001;

/** Internal: the invitation cannot be honoured (address taken, or inviter no longer an active admin). */
class InvitationUnusable extends Error {}

export interface CreateAdminInvitationInput {
  email: string;
  firstName: string;
  lastName: string;
  reason: string;
  /** TTW-317: the admin role the invitee receives on acceptance. */
  adminRoleId: string;
}

/** What the admin app may see of an invitation. Never the token, never its digest. */
export interface AdminInvitationPageItem extends AdminInvitationView {
  /** PENDING while the link still works, EXPIRED once its 3 days have run out. */
  status: 'PENDING' | 'EXPIRED';
}

export interface AdminInvitationView {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  reason: string;
  expiresAt: Date;
  createdAt: Date;
  invitedBy: { id: string; firstName: string; lastName: string } | null;
  adminRole: { id: string; name: string } | null;
}

interface InvitationRow {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  reason: string;
  expiresAt: Date;
  createdAt: Date;
  invitedBy?: { id: string; firstName: string; lastName: string } | null;
  adminRole?: { id: string; name: string } | null;
}

function toView(row: InvitationRow): AdminInvitationView {
  return {
    id: row.id,
    email: row.email,
    firstName: row.firstName,
    lastName: row.lastName,
    reason: row.reason,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    adminRole: row.adminRole
      ? { id: row.adminRole.id, name: row.adminRole.name }
      : null,
    invitedBy: row.invitedBy
      ? {
          id: row.invitedBy.id,
          firstName: row.invitedBy.firstName,
          lastName: row.invitedBy.lastName,
        }
      : null,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function emailDomain(email: string): string {
  return email.slice(email.lastIndexOf('@') + 1);
}

/**
 * TTW-315: invite a NEW email address to become an ADMIN.
 *
 * No `User` exists before acceptance, so a pending invitee is never an admin, never counts in the
 * admins list or the last-admin guard, and can never sign in. The invitee proves they own the
 * mailbox by using the emailed single-use link, chooses a password, then signs in to the admin
 * console, where TOTP enrolment starts as for every admin. See docs/admin-invitation-policy.md.
 */
@Injectable()
export class AdminInvitationsService {
  private readonly logger = new Logger(AdminInvitationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly permissions: AdminPermissionsService,
    @InjectQueue(MAIL_QUEUE_NAME) private readonly mailQueue: Queue,
  ) {}

  /**
   * TTW-317: the permission check that replaced the interim `canInviteAdmins`. The routes carry
   * `@RequirePermission('admins.invite')` too; this is the second line of defence. Returns what
   * the actor holds, for the anti-escalation check.
   */
  private async assertCanInvite(
    actor: Pick<RequestUser, 'id' | 'role'>,
  ): Promise<Set<string>> {
    const held = await this.permissions.forUser(actor.id);
    if (actor.role !== UserRole.ADMIN || !held.has('admins.invite')) {
      throw new ForbiddenException('You may not manage admin invitations');
    }
    return held;
  }

  /**
   * TTW-317: a pending invitation carrying a role above the actor may be neither revoked nor
   * replaced by them, as for an existing admin.
   */
  private async assertMayReplace(
    db: Prisma.TransactionClient,
    held: ReadonlySet<string>,
    adminRoleId: string | null,
  ): Promise<void> {
    if (!adminRoleId) return;
    const role = await db.adminRole.findUnique({
      where: { id: adminRoleId },
      select: { permissions: { select: { permission: true } } },
    });
    const codes = role?.permissions.map((p) => p.permission) ?? [];
    if (!canGrantRole(held, codes)) {
      throw new ForbiddenException(
        'This invitation carries a role with permissions you do not hold',
      );
    }
  }

  /**
   * Invite `input.email`, or replace the pending invitation for it ("resend"): the older link
   * dies at once because its row is deleted in the same transaction that creates the new one.
   *
   * @throws ConflictException (409) when the address already has an account (a deleted one no longer owns its address)
   * @throws HttpException (429) inside the resend cooldown, or when the pending cap is reached
   */
  async create(
    actor: RequestUser,
    input: CreateAdminInvitationInput,
  ): Promise<AdminInvitationView> {
    const held = await this.assertCanInvite(actor);
    const email = input.email.trim().toLowerCase();

    // No status filter: a SUSPENDED account still owns its address (User.email is unique), and an
    // invitation must never modify an existing account. A DELETED account (TTW-320) was renamed
    // to a tombstone email, so its real address is free and no longer matches here.
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) throw this.emailTaken();

    const token = mintAuthToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ADMIN_INVITATION_TTL_MS);

    let invitation: InvitationRow;
    try {
      invitation = await this.prisma.$transaction(async (tx) => {
        // Role lock first (same order everywhere), then the invitation lock.
        await lockAdminRoleChanges(tx);
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADMIN_INVITATION_CREATE_LOCK_KEY})`;

        // TTW-317: the role must exist and the inviter must hold every permission it carries.
        // Read under the role lock, so the role cannot be edited between the check and the insert.
        const role = await tx.adminRole.findUnique({
          where: { id: input.adminRoleId },
          select: { id: true, permissions: { select: { permission: true } } },
        });
        if (!role) throw new BadRequestException('Unknown admin role');
        if (
          !canGrantRole(
            held,
            role.permissions.map((p) => p.permission),
          )
        ) {
          throw new ForbiddenException(
            'You cannot invite someone with a role that has permissions you do not hold',
          );
        }

        // Re-check under the lock: an accept (which does not take it) may have created this
        // account since the first check, and an address with an account is never invited.
        const accountNow = await tx.user.findUnique({
          where: { email },
          select: { id: true },
        });
        if (accountNow) throw this.emailTaken();

        const current = await tx.adminInvitation.findUnique({
          where: { email },
        });
        if (current) {
          await this.assertMayReplace(tx, held, current.adminRoleId);
          if (
            now.getTime() - current.createdAt.getTime() <
            ADMIN_INVITATION_RESEND_COOLDOWN_MS
          ) {
            throw new HttpException(
              {
                statusCode: HttpStatus.TOO_MANY_REQUESTS,
                message:
                  'An invitation was sent to this address a moment ago. Wait a minute before sending it again.',
              },
              HttpStatus.TOO_MANY_REQUESTS,
            );
          }
        }
        // A pending row is replaced in place (one pending address stays one pending address).
        // A missing or EXPIRED row becomes a new pending invitation, so the cap applies (TTW-318).
        if (!current || current.expiresAt.getTime() <= now.getTime()) {
          const pending = await tx.adminInvitation.count({
            where: { expiresAt: { gt: now } },
          });
          if (pending >= ADMIN_INVITATION_MAX_PENDING) {
            throw new HttpException(
              {
                statusCode: HttpStatus.TOO_MANY_REQUESTS,
                message:
                  'Too many invitations are pending. Revoke one, or wait for one to expire.',
              },
              HttpStatus.TOO_MANY_REQUESTS,
            );
          }
        }
        // Replace: the old row (and so the old link) is gone before the new one exists.
        if (current) {
          await tx.adminInvitation.deleteMany({ where: { email } });
        }

        const created = await tx.adminInvitation.create({
          data: {
            email,
            firstName: input.firstName.trim(),
            lastName: input.lastName.trim(),
            reason: input.reason.trim(),
            tokenHash: hashAuthToken(token),
            expiresAt,
            invitedById: actor.id,
            adminRoleId: role.id,
            createdAt: now,
          },
          include: { adminRole: { select: { id: true, name: true } } },
        });
        await this.audit.log(
          {
            eventName: 'admin.invitation.created',
            action: AuditAction.CREATE,
            entityType: 'AdminInvitation',
            entityId: created.id,
            actorUserId: actor.id,
            actorRole: actor.role,
            // Never the token, its digest, the link or the full address.
            metadata: {
              invitationId: created.id,
              emailDomain: emailDomain(email),
              reason: created.reason,
              adminRoleId: role.id,
            },
            note: 'Admin invitation sent',
          },
          tx,
        );
        return created;
      });
    } catch (error) {
      // A customer registered this address between the check above and the insert.
      if (isUniqueViolation(error)) throw this.emailTaken();
      throw error;
    }

    const inviteUrl = `${resolveAdminAppUrl(this.config)}/auth/accept-invite#token=${token}`;
    try {
      await this.mailQueue.add(
        JOB_ADMIN_INVITATION_EMAIL,
        {
          to: email,
          inviteUrl,
          inviterName: `${actor.firstName} ${actor.lastName}`.trim(),
          firstName: invitation.firstName,
          invitationId: invitation.id,
          expiresAt: invitation.expiresAt.toISOString(),
        },
        AUTH_LINK_JOB_OPTIONS,
      );
    } catch (error) {
      // No mail will ever carry this link: do not leave a pending row that blocks a retry.
      await this.prisma.adminInvitation.deleteMany({
        where: { id: invitation.id },
      });
      throw error;
    }

    return toView({ ...invitation, invitedBy: this.inviterView(actor) });
  }

  /** Pending (unexpired) invitations, newest first. */
  async list(actor: RequestUser): Promise<AdminInvitationView[]> {
    await this.assertCanInvite(actor);
    const rows = await this.prisma.adminInvitation.findMany({
      where: { expiresAt: { gt: new Date() } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        reason: true,
        expiresAt: true,
        createdAt: true,
        invitedBy: { select: { id: true, firstName: true, lastName: true } },
        adminRole: { select: { id: true, name: true } },
      },
    });
    return rows.map(toView);
  }

  /**
   * TTW-318: one page of invitations, pending and expired, for the Admin team page. Same view as
   * `list`, plus a `status`. Expired rows stay visible until the daily cleanup removes them, so an
   * admin can see them and invite the address again. Never a token or its digest.
   */
  async listPage(
    actor: RequestUser,
    query: {
      q?: string;
      status?: 'PENDING' | 'EXPIRED';
      page?: number;
      limit?: number;
    },
  ) {
    await this.assertCanInvite(actor);
    const limit = Math.min(
      Math.max(Math.trunc(query.limit ?? 10) || 10, 1),
      50,
    );
    const page = Math.max(Math.trunc(query.page ?? 1) || 1, 1);
    const trimmed = query.q?.trim();
    const now = new Date();
    const where = {
      ...(query.status === 'PENDING'
        ? { expiresAt: { gt: now } }
        : query.status === 'EXPIRED'
          ? { expiresAt: { lte: now } }
          : {}),
      ...(trimmed
        ? {
            OR: [
              { email: { contains: trimmed, mode: 'insensitive' as const } },
              {
                firstName: { contains: trimmed, mode: 'insensitive' as const },
              },
              {
                lastName: { contains: trimmed, mode: 'insensitive' as const },
              },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.adminInvitation.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          reason: true,
          expiresAt: true,
          createdAt: true,
          invitedBy: { select: { id: true, firstName: true, lastName: true } },
          adminRole: { select: { id: true, name: true } },
        },
      }),
      this.prisma.adminInvitation.count({ where }),
    ]);
    const items: AdminInvitationPageItem[] = rows.map((row) => ({
      ...toView(row),
      status: row.expiresAt.getTime() > now.getTime() ? 'PENDING' : 'EXPIRED',
    }));
    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(Math.ceil(total / limit), 1),
    };
  }

  /**
   * Revoke (delete) a pending invitation. Its link stops working at once.
   * @throws NotFoundException when it is already gone (used, revoked or replaced)
   */
  async revoke(actor: RequestUser, id: string): Promise<void> {
    const held = await this.assertCanInvite(actor);
    await this.prisma.$transaction(async (tx) => {
      await lockAdminRoleChanges(tx);
      const row = await tx.adminInvitation.findUnique({ where: { id } });
      if (row) await this.assertMayReplace(tx, held, row.adminRoleId);
      const removed = await tx.adminInvitation.deleteMany({ where: { id } });
      if (!row || removed.count === 0) {
        throw new NotFoundException('Invitation not found');
      }
      await this.audit.log(
        {
          eventName: 'admin.invitation.revoked',
          action: AuditAction.DELETE,
          entityType: 'AdminInvitation',
          entityId: id,
          actorUserId: actor.id,
          actorRole: actor.role,
          metadata: {
            invitationId: id,
            emailDomain: emailDomain(row.email),
          },
          note: 'Admin invitation revoked',
        },
        tx,
      );
    });
  }

  /**
   * Accept an invitation: consume the link and create the ADMIN account.
   *
   * Every unusable link (unknown, expired, used, revoked, replaced, or address taken in the
   * meantime) answers the same 400 with the same code, so the caller learns nothing about
   * accounts or invitations. The password is hashed before the transaction opens so no database
   * connection is held during bcrypt; the transaction consumes the invitation with a conditional
   * delete, so of two simultaneous requests exactly one creates the account.
   */
  async accept(token: string, password: string): Promise<{ message: string }> {
    const tokenHash = hashAuthToken(token);
    const invitation = await this.prisma.adminInvitation.findUnique({
      where: { tokenHash },
    });
    if (!invitation || invitation.expiresAt.getTime() <= Date.now()) {
      throw invalidInvitationError();
    }

    const passwordHash = await bcrypt.hash(password, 10);

    let user: { id: string; email: string };
    try {
      user = await this.prisma.$transaction(async (tx) => {
        // TTW-317: serialise with role edits and deletions. Taken before touching the invitation
        // row, in the same order as `create`, so an accept and a resend cannot deadlock.
        await lockAdminRoleChanges(tx);
        const consumed = await tx.adminInvitation.deleteMany({
          where: {
            id: invitation.id,
            tokenHash,
            expiresAt: { gt: new Date() },
          },
        });
        if (consumed.count === 0) throw invalidInvitationError();

        const inviter = invitation.invitedById
          ? await tx.user.findUnique({
              where: { id: invitation.invitedById },
              select: { role: true, status: true },
            })
          : null;
        if (!isInviterStillEligible(inviter)) throw new InvitationUnusable();

        // TTW-317: every admin has a role. An invitation without one (sent before roles
        // existed) is refused like any dead link: nobody becomes an admin without a role.
        if (!invitation.adminRoleId || !invitation.invitedById) {
          throw new InvitationUnusable();
        }
        // Then check the inviter may still grant it.
        {
          const inviterHeld = await this.permissions.forUser(
            invitation.invitedById,
            tx,
          );
          const role = await tx.adminRole.findUnique({
            where: { id: invitation.adminRoleId },
            select: { permissions: { select: { permission: true } } },
          });
          if (
            !role ||
            !inviterHeld.has('admins.invite') ||
            !canGrantRole(
              inviterHeld,
              role.permissions.map((p) => p.permission),
            )
          ) {
            throw new InvitationUnusable();
          }
        }

        let created: { id: string; email: string };
        try {
          created = await tx.user.create({
            data: {
              email: invitation.email,
              passwordHash,
              firstName: invitation.firstName,
              lastName: invitation.lastName,
              role: UserRole.ADMIN,
              adminRoleId: invitation.adminRoleId,
              status: UserStatus.ACTIVE,
              // Only the holder of the mailbox has the link.
              emailVerifiedAt: new Date(),
            },
            select: { id: true, email: true },
          });
        } catch (error) {
          if (isUniqueViolation(error)) throw new InvitationUnusable();
          throw error;
        }
        await this.audit.log(
          {
            eventName: 'admin.invitation.accepted',
            action: AuditAction.CREATE,
            entityType: 'AdminInvitation',
            entityId: invitation.id,
            actorUserId: created.id,
            actorRole: UserRole.ADMIN,
            targetType: 'User',
            targetId: created.id,
            metadata: {
              invitationId: invitation.id,
              invitedById: invitation.invitedById,
            },
            note: 'Admin invitation accepted: ADMIN account created',
          },
          tx,
        );
        return created;
      });
    } catch (error) {
      if (error instanceof InvitationUnusable) {
        // The transaction rolled back, so the invitation survived: remove it, and answer exactly
        // as for any other dead link (never a 409 that says "this address has an account", never
        // a hint that the inviter lost their admin rights).
        await this.prisma.adminInvitation.deleteMany({
          where: { id: invitation.id, tokenHash },
        });
        throw invalidInvitationError();
      }
      throw error;
    }

    await this.notifyInviter(invitation, user.email);
    return {
      message:
        'Your admin account is ready. Sign in to finish setting up two-factor authentication.',
    };
  }

  /** Best effort, after the commit: a mail problem must not undo or hide the acceptance. */
  private async notifyInviter(
    invitation: {
      invitedById: string | null;
      firstName: string;
      lastName: string;
    },
    inviteeEmail: string,
  ): Promise<void> {
    if (!invitation.invitedById) return;
    try {
      const inviter = await this.prisma.user.findUnique({
        where: { id: invitation.invitedById },
        select: { email: true, firstName: true },
      });
      if (!inviter) return;
      await this.mailQueue.add(JOB_ADMIN_INVITATION_ACCEPTED_EMAIL, {
        to: inviter.email,
        inviterFirstName: inviter.firstName,
        inviteeName: `${invitation.firstName} ${invitation.lastName}`.trim(),
        inviteeEmail,
      });
    } catch {
      // No address, no error message: they can carry personal data.
      this.logger.warn('Could not queue the admin-invitation accepted notice');
    }
  }

  private inviterView(actor: RequestUser) {
    return {
      id: actor.id,
      firstName: actor.firstName,
      lastName: actor.lastName,
    };
  }

  private emailTaken(): ConflictException {
    return new ConflictException(
      'This email address already belongs to an account. Invite a different address.',
    );
  }
}
