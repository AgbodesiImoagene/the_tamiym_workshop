import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  AUDIT_JOURNAL_FAMILIES,
  changedFields,
  familyOfEvent,
  isJournalEvent,
} from '../audit/audit-journal';
import { maskSecretText, redactJson } from '../audit/audit-redaction';
import { AuditLogPageDto, AuditLogQueryDto } from './dto/audit-log.dto';

const DEFAULT_LIMIT = 25;
/** Longest JSON kept in one field of one entry; beyond it the field is replaced. */
const MAX_JSON_CHARS = 20_000;
/** Longest note returned. */
const MAX_NOTE_CHARS = 500;
/** What a cut field is replaced with; the admin app shows it as is. */
export const TOO_LARGE = '[Too large to show]';

/**
 * TTW-334: reads the audit log for the admin activity journal. Read-only. Only events of the
 * allowed families are ever returned; secrets are masked again; IP and device are never returned.
 */
@Injectable()
export class AdminAuditLogsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AuditLogQueryDto): Promise<AuditLogPageDto> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    if (from && to && from >= to) {
      throw new BadRequestException('"from" must be before "to"');
    }
    if (query.eventName && !isJournalEvent(query.eventName)) {
      throw new BadRequestException(
        'This event is not shown in the activity journal',
      );
    }
    if (
      query.eventName &&
      query.family &&
      familyOfEvent(query.eventName) !== query.family
    ) {
      throw new BadRequestException(
        'This event does not belong to the chosen family',
      );
    }

    const families = query.family
      ? [query.family]
      : [...AUDIT_JOURNAL_FAMILIES];
    const and: Prisma.AuditLogWhereInput[] = [
      { OR: families.map((f) => ({ eventName: { startsWith: `${f}.` } })) },
    ];
    if (query.eventName) and.push({ eventName: query.eventName });
    if (query.entityType) and.push({ entityType: query.entityType });
    if (query.entityId) and.push({ entityId: query.entityId });
    if (query.targetType) and.push({ targetType: query.targetType });
    if (query.targetId) and.push({ targetId: query.targetId });
    if (query.actorUserId) and.push({ actorUserId: query.actorUserId });
    if (from) and.push({ occurredAt: { gte: from } });
    if (to) and.push({ occurredAt: { lt: to } });
    if (query.cursor) {
      const { at, id } = decodeCursor(query.cursor);
      and.push({
        OR: [{ occurredAt: { lt: at } }, { occurredAt: at, id: { lt: id } }],
      });
    }

    const rows = await this.prisma.auditLog.findMany({
      where: { AND: and },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        occurredAt: true,
        eventName: true,
        action: true,
        outcome: true,
        source: true,
        entityType: true,
        entityId: true,
        targetType: true,
        targetId: true,
        before: true,
        after: true,
        metadata: true,
        note: true,
        requestId: true,
        actor: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
          },
        },
      },
    });

    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map((row) => {
        const maskedBefore = redactJson(row.before);
        const maskedAfter = redactJson(row.after);
        const before = capJson(maskedBefore);
        const after = capJson(maskedAfter);
        const metadata = capJson(redactJson(row.metadata));
        const name = [row.actor?.firstName, row.actor?.lastName]
          .filter(Boolean)
          .join(' ')
          .trim();
        return {
          id: row.id,
          occurredAt: row.occurredAt.toISOString(),
          eventName: row.eventName,
          family: familyOfEvent(row.eventName),
          action: row.action,
          outcome: row.outcome,
          source: row.source,
          actor: row.actor
            ? {
                id: row.actor.id,
                displayName: name || row.actor.email,
                role: row.actor.role,
              }
            : null,
          entityType: row.entityType,
          entityId: row.entityId,
          targetType: row.targetType,
          targetId: row.targetId,
          before: before.value,
          after: after.value,
          metadata: metadata.value,
          changedFields: changedFields(maskedBefore, maskedAfter),
          note: row.note
            ? maskSecretText(row.note).slice(0, MAX_NOTE_CHARS)
            : null,
          requestId: row.requestId,
          truncated: before.cut || after.cut || metadata.cut,
        };
      }),
      nextCursor:
        rows.length > limit && last
          ? encodeCursor(last.occurredAt, last.id)
          : null,
    };
  }
}

function capJson(value: unknown): { value: unknown; cut: boolean } {
  if (value === null || value === undefined) return { value: null, cut: false };
  return JSON.stringify(value).length > MAX_JSON_CHARS
    ? { value: TOO_LARGE, cut: true }
    : { value, cut: false };
}

function encodeCursor(at: Date, id: string): string {
  return Buffer.from(`${at.toISOString()}|${id}`).toString('base64url');
}

function decodeCursor(cursor: string): { at: Date; id: string } {
  const text = Buffer.from(cursor, 'base64url').toString('utf8');
  const separator = text.indexOf('|');
  const at = new Date(text.slice(0, separator));
  const id = text.slice(separator + 1);
  if (separator < 1 || Number.isNaN(at.getTime()) || !id) {
    throw new BadRequestException('Invalid cursor');
  }
  return { at, id };
}
