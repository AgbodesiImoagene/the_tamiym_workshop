'use client';

import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  TableCell,
  TableRow,
} from '@tamiym/ui';
import { useState, type ReactNode } from 'react';

interface TeamToolbarProps {
  idPrefix: string;
  /** Accessible name of the search box and its button, for example "Search admins". */
  searchLabel: string;
  /** The search applied now (from the URL). The draft restarts from it when it changes. */
  appliedQuery: string;
  onSearch: (query: string) => void;
  statusLabel: string;
  status: string;
  statusOptions: ReadonlyArray<{ value: string; label: string }>;
  onStatusChange: (status: string) => void;
  /**
   * TTW-319: a button on the right of the toolbar ("Invite an admin"). It is a sibling of the
   * search form, not a child: a dialog it opens is rendered in a portal, and its events would
   * otherwise bubble up to the search form.
   */
  action?: ReactNode;
}

/** TTW-318: search (applied with Enter or the button, as before) and one status filter. */
export function TeamToolbar({
  idPrefix,
  searchLabel,
  appliedQuery,
  onSearch,
  statusLabel,
  status,
  statusOptions,
  onStatusChange,
  action,
}: TeamToolbarProps) {
  // The draft follows the applied search when it changes from outside (Clear, Back button). The
  // form is never remounted, so the search box keeps focus after Enter.
  const [draft, setDraft] = useState(appliedQuery);
  const [seenQuery, setSeenQuery] = useState(appliedQuery);
  if (seenQuery !== appliedQuery) {
    setSeenQuery(appliedQuery);
    setDraft(appliedQuery);
  }
  return (
    <div
      role="group"
      aria-label="Table tools"
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
    >
      <form
        role="search"
        className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          onSearch(draft.trim());
        }}
      >
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-search`}>{searchLabel}</Label>
          <Input
            id={`${idPrefix}-search`}
            value={draft}
            maxLength={100}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="email or name"
            className="rounded-xl"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-status`}>{statusLabel}</Label>
          <Select value={status} onValueChange={onStatusChange}>
            <SelectTrigger id={`${idPrefix}-status`} className="w-full rounded-xl">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {statusOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" variant="outline" className="rounded-xl" aria-label={searchLabel}>
          Search
        </Button>
      </form>
      {action ? <div className="sm:ml-auto">{action}</div> : null}
    </div>
  );
}

interface TableStateProps {
  columns: number;
  rows?: number;
}

/** Skeleton rows shown while a page loads. */
export function TableSkeletonRows({ columns, rows = 5 }: TableStateProps) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <TableRow key={r} aria-hidden="true" className="border-b border-black/6 last:border-0">
          {Array.from({ length: columns }, (_, c) => (
            <TableCell key={c} className="px-4 py-4">
              <Skeleton className="h-4 w-full max-w-[10rem]" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}
