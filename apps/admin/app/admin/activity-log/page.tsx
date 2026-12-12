'use client';

import { ActivityDetailDrawer } from '@/components/activity-log/activity-detail-drawer';
import { AdminShell, formatAdminDate } from '@/components/admin-shell';
import { useMyAdminPermissions } from '@/lib/admin-permissions';
import {
  ACTIVITY_FAMILIES,
  changeRows,
  dateRangeToIso,
  describeActor,
  describeObject,
  eventLabel,
  getActivityPage,
  type ActivityEntry,
  type ActivityFilters,
} from '@/lib/activity-log';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@tamiym/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';

const ALL = 'ALL';

/** TTW-334: the admin activity journal. Read-only; the entries are written by each change. */
export default function AdminActivityLogPage() {
  const permissions = useMyAdminPermissions();
  const allowed = !permissions.isLoading && !permissions.isError && permissions.can('audit.view');

  const [family, setFamily] = useState(ALL);
  const [fromDay, setFromDay] = useState('');
  const [toDay, setToDay] = useState('');
  const [applied, setApplied] = useState<ActivityFilters>({});
  const [narrow, setNarrow] = useState<ActivityFilters>({});
  const [narrowLabel, setNarrowLabel] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const filters: ActivityFilters = { ...applied, ...narrow };
  const query = useInfiniteQuery({
    queryKey: ['admin-activity', filters],
    queryFn: ({ pageParam }) => getActivityPage(filters, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: allowed,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const open = items.find((item) => item.id === openId) ?? null;

  function apply(event: React.FormEvent) {
    event.preventDefault();
    if (fromDay && toDay && fromDay > toDay) {
      setFormError('The start date must be on or before the end date.');
      return;
    }
    setFormError(null);
    setOpenId(null);
    setApplied({
      ...(family !== ALL ? { family } : {}),
      ...dateRangeToIso(fromDay, toDay),
    });
  }

  function reset() {
    setOpenId(null);
    setFamily(ALL);
    setFromDay('');
    setToDay('');
    setFormError(null);
    setApplied({});
    setNarrow({});
    setNarrowLabel(null);
  }

  function onlyThisPerson(entry: ActivityEntry) {
    if (!entry.actor) return;
    setNarrow({ actorUserId: entry.actor.id });
    setNarrowLabel(`Changes by ${entry.actor.displayName}`);
    setOpenId(null);
  }

  function onlyThisObject(entry: ActivityEntry) {
    setNarrow({ entityType: entry.entityType, entityId: entry.entityId });
    const object = describeObject(entry.entityType, entry.entityId);
    setNarrowLabel(`History of ${object.type.toLowerCase()} ${object.shortId}`);
    setOpenId(null);
  }

  return (
    <AdminShell
      activeNav="activity-log"
      title="Activity journal"
      description="Who changed what, and when: prices, discounts, stock, shipping, roles and more. Read only."
    >
      {permissions.isLoading ? <p className="text-sm text-black/55">Loading...</p> : null}
      {permissions.isError ? (
        <p className="text-sm text-red-700" role="alert">
          We could not check your access. Reload the page to try again.
        </p>
      ) : null}
      {!permissions.isLoading && !permissions.isError && !allowed ? (
        <Card
          className="rounded-[1.75rem] border-black/8 shadow-none"
          data-testid="activity-no-access"
        >
          <CardContent className="space-y-2 p-8">
            <h2 className="text-xl font-semibold text-tamiym-blue">You don&apos;t have access</h2>
            <p className="text-sm text-black/65">
              Reading the activity journal needs the &quot;Read the admin activity journal&quot;
              permission. Ask an admin who can edit roles.
            </p>
          </CardContent>
        </Card>
      ) : null}

      {allowed ? (
        <Card className="rounded-[1.75rem] border-border shadow-none" data-testid="activity-list">
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            <CardDescription>
              Newest first. Open a line to see the values before and after. Passwords, tokens and
              bank numbers are always hidden.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form
              className="grid gap-4 md:grid-cols-[minmax(0,1fr)_170px_170px_auto]"
              onSubmit={apply}
            >
              <div className="space-y-2">
                <Label htmlFor="activity-area">Area</Label>
                <Select value={family} onValueChange={setFamily}>
                  <SelectTrigger id="activity-area" className="h-11 w-full rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All areas</SelectItem>
                    {ACTIVITY_FAMILIES.map((f) => (
                      <SelectItem key={f.value} value={f.value}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="activity-from">From</Label>
                <Input
                  id="activity-from"
                  type="date"
                  className="h-11 rounded-xl"
                  value={fromDay}
                  onChange={(e) => setFromDay(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="activity-to">To</Label>
                <Input
                  id="activity-to"
                  type="date"
                  className="h-11 rounded-xl"
                  value={toDay}
                  onChange={(e) => setToDay(e.target.value)}
                />
              </div>
              <div className="flex items-end gap-2">
                <Button type="submit" className="h-11 rounded-xl">
                  Apply
                </Button>
                <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={reset}>
                  Reset
                </Button>
              </div>
            </form>
            {formError ? (
              <p role="alert" className="text-sm text-red-700">
                {formError}
              </p>
            ) : null}
            {narrowLabel ? (
              <p className="flex items-center gap-2 text-sm" data-testid="activity-narrow">
                <span className="rounded-full bg-black/5 px-3 py-1">{narrowLabel}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setNarrow({});
                    setNarrowLabel(null);
                  }}
                >
                  Clear
                </Button>
              </p>
            ) : null}

            {query.isPending ? (
              <div className="space-y-2" role="status" aria-label="Loading the journal">
                {Array.from({ length: 5 }, (_, i) => (
                  <Skeleton key={i} className="h-12 w-full rounded-xl" />
                ))}
              </div>
            ) : query.isError && !query.data ? (
              <div role="alert" className="space-y-3 text-sm text-red-700">
                <p>{(query.error as Error).message || 'We could not load the journal.'}</p>
                <Button type="button" variant="outline" onClick={() => void query.refetch()}>
                  Try again
                </Button>
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                title="No activity found"
                description="Nothing matches these filters. Try another area or a wider period."
              />
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>Who</TableHead>
                      <TableHead>What</TableHead>
                      <TableHead>Change</TableHead>
                      <TableHead>
                        <span className="sr-only">Details</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((item) => {
                      const object = describeObject(item.entityType, item.entityId);
                      const rows = changeRows(item);
                      return (
                        <TableRow
                          key={item.id}
                          data-testid="activity-row"
                          data-state={openId === item.id ? 'selected' : undefined}
                        >
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                            {formatAdminDate(item.occurredAt)}
                          </TableCell>
                          <TableCell>{describeActor(item)}</TableCell>
                          <TableCell>
                            <p className="font-medium text-foreground">
                              {eventLabel(item.eventName)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {object.type} {object.shortId}
                            </p>
                          </TableCell>
                          <TableCell className="text-xs">
                            {rows.length === 0 ? (
                              <span className="text-muted-foreground">No values</span>
                            ) : (
                              <>
                                {rows.slice(0, 2).map((row) => (
                                  <p key={row.field} className="break-words">
                                    <span className="font-medium">{row.field}:</span> {row.before} →{' '}
                                    {row.after}
                                  </p>
                                ))}
                                {rows.length > 2 ? (
                                  <p className="text-muted-foreground">
                                    and {rows.length - 2} more
                                  </p>
                                ) : null}
                              </>
                            )}
                          </TableCell>
                          <TableCell>
                            <Button
                              variant="secondary"
                              size="sm"
                              data-detail-trigger={item.id}
                              aria-label={`Open ${eventLabel(item.eventName)} by ${describeActor(item)}`}
                              onClick={() => setOpenId(item.id)}
                            >
                              Open
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                {query.isError ? (
                  <p role="alert" className="text-center text-sm text-red-700">
                    We could not load more. Try again.
                  </p>
                ) : null}
                {query.hasNextPage ? (
                  <div className="flex justify-center">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={query.isFetchingNextPage}
                      onClick={() => void query.fetchNextPage()}
                    >
                      {query.isFetchingNextPage ? 'Loading...' : 'Load more'}
                    </Button>
                  </div>
                ) : (
                  <p className="text-center text-xs text-muted-foreground">End of the journal.</p>
                )}
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      <ActivityDetailDrawer
        entry={open}
        onClose={() => setOpenId(null)}
        onOnlyThisPerson={onlyThisPerson}
        onOnlyThisObject={onlyThisObject}
      />
    </AdminShell>
  );
}
