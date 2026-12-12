'use client';

import { formatAdminDate } from '@/components/admin-shell';
import { DetailItem, DetailList, TeamDetailDrawer } from '@/components/team/team-detail-drawer';
import {
  changeRows,
  describeActor,
  describeObject,
  eventLabel,
  formatValue,
  type ActivityEntry,
} from '@/lib/activity-log';
import { Button } from '@tamiym/ui';

interface ActivityDetailDrawerProps {
  entry: ActivityEntry | null;
  onClose: () => void;
  onOnlyThisPerson: (entry: ActivityEntry) => void;
  onOnlyThisObject: (entry: ActivityEntry) => void;
}

/** TTW-334: everything known about one journal entry. IP address and device are not shown. */
export function ActivityDetailDrawer({
  entry,
  onClose,
  onOnlyThisPerson,
  onOnlyThisObject,
}: ActivityDetailDrawerProps) {
  const rows = entry ? changeRows(entry) : [];
  const object = entry ? describeObject(entry.entityType, entry.entityId) : null;
  const parent = entry?.targetType ? describeObject(entry.targetType, entry.targetId ?? '') : null;
  return (
    <TeamDetailDrawer
      open={entry !== null}
      onClose={onClose}
      title={entry ? eventLabel(entry.eventName) : 'Activity'}
      description={entry ? formatAdminDate(entry.occurredAt) : ''}
      returnFocusId={entry?.id ?? ''}
      actions={
        entry ? (
          <div className="flex flex-col gap-2">
            {entry.actor ? (
              <Button type="button" variant="outline" onClick={() => onOnlyThisPerson(entry)}>
                Show only this person
              </Button>
            ) : null}
            <Button type="button" variant="outline" onClick={() => onOnlyThisObject(entry)}>
              Show only this {object?.type.toLowerCase() ?? 'object'}
            </Button>
          </div>
        ) : null
      }
    >
      {entry && object ? (
        <>
          <DetailList>
            <DetailItem label="Who">
              {describeActor(entry)}
              {entry.actor ? <span className="text-black/50"> · {entry.actor.role}</span> : null}
            </DetailItem>
            <DetailItem label="What changed">
              {object.type} <span className="break-all text-black/50">{entry.entityId}</span>
            </DetailItem>
            {parent ? (
              <DetailItem label="Belongs to">
                {parent.type} <span className="break-all text-black/50">{entry.targetId}</span>
              </DetailItem>
            ) : null}
            {entry.outcome !== 'SUCCESS' ? (
              <DetailItem label="Result">{entry.outcome}</DetailItem>
            ) : null}
            {entry.note ? <DetailItem label="Note">{entry.note}</DetailItem> : null}
            <DetailItem label="Request">
              <span className="break-all">{entry.requestId ?? 'Not recorded'}</span>
            </DetailItem>
          </DetailList>

          <section aria-labelledby="activity-changes-title" data-testid="activity-changes">
            <h3
              id="activity-changes-title"
              className="text-xs font-semibold uppercase tracking-wide text-black/50"
            >
              Values
            </h3>
            {rows.length === 0 ? (
              <p className="mt-1 text-sm text-black/60">No values were recorded for this entry.</p>
            ) : (
              <table className="mt-2 w-full text-left text-sm">
                <thead>
                  <tr className="text-xs text-black/50">
                    <th className="pb-1 pr-2 font-medium">Field</th>
                    <th className="pb-1 pr-2 font-medium">Before</th>
                    <th className="pb-1 font-medium">After</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.field} className="border-t border-black/8 align-top">
                      <th scope="row" className="py-1.5 pr-2 font-medium break-words">
                        {row.field}
                      </th>
                      <td className="py-1.5 pr-2 break-words text-black/70">{row.before}</td>
                      <td className="py-1.5 break-words">{row.after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {entry.truncated ? (
              <p className="mt-2 text-xs text-black/55">
                Some values were too large to show and were cut.
              </p>
            ) : null}
            {entry.metadata ? (
              <p className="mt-3 break-words text-xs text-black/55">
                More context: {formatValue(entry.metadata)}
              </p>
            ) : null}
          </section>
        </>
      ) : null}
    </TeamDetailDrawer>
  );
}
