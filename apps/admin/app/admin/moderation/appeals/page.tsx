'use client';

import { useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useClampPage, useLocalPage } from '@/lib/use-page';
import { AdminShell } from '@/components/admin-shell';
import { ModerationAccessGate } from '@/components/moderation-access-gate';
import { ModerationQueueNav } from '@/components/moderation-queue-nav';
import {
  APPEAL_STATUS_BADGE,
  APPEAL_STATUS_FILTERS,
  OUTCOME_LABELS,
  SUBJECT_TYPE_LABELS,
  getAdminAppeals,
  ownerName,
  type AdminAppealRow,
  type AppealStatus,
} from '@/lib/moderation-appeals';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Pagination,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@tamiym/ui';

function formatDate(iso: string) {
  return new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium' }).format(new Date(iso));
}

function AppealRow({ appeal }: { appeal: AdminAppealRow }) {
  const badge = APPEAL_STATUS_BADGE[appeal.status];
  const href = `/admin/moderation/appeals/${appeal.id}`;
  const itemName = appeal.subject.label ?? `${SUBJECT_TYPE_LABELS[appeal.subject.type]} (removed)`;

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-card px-5 py-4 shadow-xs">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={href}
            className="truncate text-sm font-semibold text-foreground hover:underline"
          >
            {itemName}
          </Link>
          <Badge variant="neutral">{SUBJECT_TYPE_LABELS[appeal.subject.type]}</Badge>
          <Badge variant={badge.variant}>{badge.label}</Badge>
        </div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {ownerName(appeal.owner)}
          {' · '}
          {OUTCOME_LABELS[appeal.decision.outcome]} decision appealed
          {' · '}
          {formatDate(appeal.createdAt)}
        </p>
        <p className="mt-1 line-clamp-2 text-xs text-foreground/80">{appeal.statement}</p>
      </div>
      <Link href={href}>
        <Button variant="secondary" size="sm">
          Review appeal
        </Button>
      </Link>
    </div>
  );
}

function AdminModerationAppealsPageContent() {
  const [status, setStatus] = useState<AppealStatus | undefined>('PENDING');
  const { page, setPage, resetPage } = useLocalPage();
  const query = useQuery({
    queryKey: ['admin-appeals', status, page],
    queryFn: () => getAdminAppeals({ page, status }),
    placeholderData: keepPreviousData,
  });
  useClampPage(page, setPage, query.data?.totalPages, query.isPlaceholderData);

  // The tab on screen shows how many rows it holds; while the previous tab's rows are still
  // shown, that number would be wrong, so none is shown.
  const activeTotal = query.isPlaceholderData ? null : (query.data?.total ?? null);
  const appeals = query.data?.items;

  return (
    <AdminShell
      activeNav="moderation"
      title="Moderation appeals"
      description="Owners can appeal a rejected or flagged decision. Review the item, then uphold or overturn the decision."
    >
      <ModerationQueueNav />

      <Tabs
        value={status ?? ''}
        onValueChange={(value) => {
          setStatus(value === '' ? undefined : (value as AppealStatus));
          resetPage();
        }}
        className="mb-6"
      >
        <TabsList className="h-auto flex-wrap gap-1 bg-transparent p-0">
          {APPEAL_STATUS_FILTERS.map((filter) => {
            const count =
              filter.value === 'PENDING' && filter.value === status ? activeTotal : null;
            return (
              <TabsTrigger
                key={String(filter.value)}
                value={filter.value ?? ''}
                className="h-auto rounded-xl px-4 py-2 text-sm font-medium data-active:bg-primary data-active:text-primary-foreground data-active:shadow-xs"
              >
                {filter.label}
                {count !== null && count > 0 && (
                  <span className="ml-1.5 rounded-full px-1.5 py-0.5 text-xs font-semibold">
                    {count}
                  </span>
                )}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      {query.isLoading ? (
        <Card>
          <CardContent className="space-y-3 py-6">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-2xl" />
            ))}
          </CardContent>
        </Card>
      ) : query.isError ? (
        <Card>
          <CardContent className="space-y-3 py-12 text-center">
            <p role="alert" className="text-sm text-destructive">
              Failed to load appeals. Check your connection.
            </p>
            <Button variant="secondary" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : appeals && appeals.length > 0 ? (
        <div>
          <div className="space-y-3">
            {appeals.map((appeal) => (
              <AppealRow key={appeal.id} appeal={appeal} />
            ))}
          </div>
          {query.data ? (
            <div className="mt-3 overflow-hidden rounded-2xl border border-border">
              <Pagination
                label="Appeals"
                page={query.data.page}
                totalPages={query.data.totalPages}
                total={query.data.total}
                limit={query.data.limit}
                noun="appeal"
                busy={query.isFetching}
                onPageChange={setPage}
              />
            </div>
          ) : null}
        </div>
      ) : (
        <EmptyState
          title={`No ${status ? status.toLowerCase() : ''} appeals`.replace('  ', ' ')}
          description={
            status === 'PENDING'
              ? 'No appeal is waiting for a review.'
              : 'No appeal matches this filter.'
          }
        />
      )}
    </AdminShell>
  );
}

/** TTW-392: the queue and its requests exist only for an admin holding `moderation.manage`. */
export default function AdminModerationAppealsPage() {
  return (
    <ModerationAccessGate>
      <AdminModerationAppealsPageContent />
    </ModerationAccessGate>
  );
}
