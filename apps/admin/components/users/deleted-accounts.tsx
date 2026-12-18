'use client';

import { formatAdminDate } from '@/components/admin-shell';
import {
  erasureNote,
  getDeletedAccounts,
  restoreAccount,
  type DeletedAccount,
} from '@/lib/account-deletion';
import { UserRole } from '@tamiym/types';
import {
  Button,
  ConfirmDialog,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@tamiym/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

/** TTW-342: accounts deleted by an admin that are not erased yet, with Restore. */
export function DeletedAccounts({ query }: { query: string }) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState<DeletedAccount | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const deleted = useQuery({
    queryKey: ['admin-users', 'deleted', page, query],
    queryFn: () => getDeletedAccounts({ page, q: query || undefined }),
    placeholderData: keepPreviousData,
  });
  const totalPages = deleted.data?.totalPages ?? 1;
  if (deleted.data && page > deleted.data.totalPages) setPage(deleted.data.totalPages);

  const restore = useMutation({
    mutationFn: (account: DeletedAccount) => restoreAccount(account.id),
    onMutate: () => setMessage(null),
    onSuccess: (_result, account) => setMessage(`${account.email} is restored.`),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
  });
  const items = deleted.data?.items ?? [];

  return (
    <div className="space-y-4">
      {message ? (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      ) : null}
      {restore.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {restore.error.message || 'We could not restore this account.'}
        </p>
      ) : null}

      {deleted.isError ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">
            We could not load deleted accounts right now.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-lg"
            onClick={() => void deleted.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : deleted.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No deleted account matches.</p>
      ) : (
        <>
          <div className="rounded-xl border border-border">
            <Table className="min-w-[640px]">
              <TableHeader className="text-xs uppercase tracking-wide">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-4 py-3 font-semibold">User</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">Role</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">Deleted</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">Erasure date</TableHead>
                  <TableHead className="px-4 py-3 text-right font-semibold">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((account) => (
                  <TableRow key={account.id} className="border-b border-border last:border-0">
                    <TableCell className="px-4 py-3 align-top">
                      <div className="font-medium text-tamiym-blue">{account.email}</div>
                      <div className="text-muted-foreground">
                        {account.firstName} {account.lastName}
                      </div>
                    </TableCell>
                    <TableCell className="px-4 py-3 align-top">
                      {account.role === UserRole.ORGANIZER ? 'Organizer' : 'Customer'}
                    </TableCell>
                    <TableCell className="px-4 py-3 align-top">
                      {formatAdminDate(account.deletedAt)}
                    </TableCell>
                    <TableCell className="px-4 py-3 align-top">
                      {formatAdminDate(account.purgeAfter)}
                      {erasureNote(account.blockedReason) ? (
                        <div className="text-xs text-destructive">
                          {erasureNote(account.blockedReason)}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right align-top">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="rounded-lg"
                        aria-label={`Restore ${account.email}`}
                        disabled={!account.restorable || restore.isPending}
                        onClick={() => setChosen(account)}
                      >
                        Restore
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <nav
            aria-label="Deleted accounts pagination"
            className="flex items-center justify-between gap-3 pt-2"
          >
            <Button
              variant="outline"
              onClick={() => setPage((current) => Math.max(current - 1, 1))}
              disabled={page <= 1 || deleted.isFetching}
            >
              Previous
            </Button>
            <p className="text-xs text-muted-foreground" aria-live="polite">
              Page {page} of {totalPages} · {deleted.data?.total ?? 0} account(s)
            </p>
            <Button
              variant="outline"
              onClick={() => setPage((current) => Math.min(current + 1, totalPages))}
              disabled={page >= totalPages || deleted.isFetching}
            >
              Next
            </Button>
          </nav>
        </>
      )}

      <ConfirmDialog
        open={chosen !== null}
        onOpenChange={(open) => {
          if (!open) setChosen(null);
        }}
        title={`Restore ${chosen?.email ?? 'this account'}?`}
        description="The account gets back the status it had. The person has to sign in again."
        confirmLabel="Restore account"
        onConfirm={() => {
          if (chosen) restore.mutate(chosen);
        }}
      />
    </div>
  );
}
