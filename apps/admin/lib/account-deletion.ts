import type { components } from '@tamiym/types';
import { apiClient } from './api';

/** TTW-342: deleting, listing and restoring customer and organiser accounts. */
export type DeletedAccountsPage = components['schemas']['DeletedUsersPageDto'];
export type DeletedAccount = components['schemas']['DeletedUserDto'];
export type DeleteAccountResult = components['schemas']['DeleteUserResultDto'];

export const DELETED_PAGE_SIZE = 10;

const route = (userId: string, action: string) =>
  `/admin/users/${encodeURIComponent(userId)}/${action}`;

export function deleteAccount(userId: string, reason: string) {
  return apiClient.post<DeleteAccountResult>(route(userId, 'delete'), { reason });
}

export function restoreAccount(userId: string) {
  return apiClient.post<components['schemas']['RestoreUserResultDto']>(
    route(userId, 'restore'),
    {}
  );
}

export function getDeletedAccounts(params: { page: number; q?: string }) {
  const sp = new URLSearchParams({ page: String(params.page), limit: String(DELETED_PAGE_SIZE) });
  if (params.q?.trim()) sp.set('q', params.q.trim());
  return apiClient.get<DeletedAccountsPage>(`/admin/users/deleted?${sp.toString()}`);
}

const NOTES: Record<string, string> = {
  OPEN_BUSINESS: 'Erasure waits: open business or money owed',
  LEGAL_HOLD: 'Erasure waits: legal hold',
  ERASURE_FAILED: 'Erasure failed, it will be retried',
};

export function erasureNote(code: string | null): string | null {
  return code ? (NOTES[code] ?? 'Erasure is delayed') : null;
}
