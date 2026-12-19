import { apiClient } from './api';

export interface BankOption {
  code: string;
  name: string;
}

export interface PayoutProfile {
  id: string;
  label?: string | null;
  bankCode: string;
  bankName?: string | null;
  accountName: string;
  accountNumber: string;
  isDefault: boolean;
  createdAt?: string;
}

export interface CreatePayoutProfileInput {
  label?: string;
  bankCode: string;
  bankName?: string;
  accountName: string;
  accountNumber: string;
}

export async function getBanks() {
  return apiClient.get<BankOption[]>('/banks');
}

/**
 * Paystack can list the same bank code twice. A payout only needs the code, so keep the first
 * entry per code: it keeps React list keys unique and avoids two identical picks in the select.
 */
export function uniqueBanksByCode(banks: BankOption[]): BankOption[] {
  const seen = new Set<string>();
  return banks.filter((bank) => {
    if (seen.has(bank.code)) return false;
    seen.add(bank.code);
    return true;
  });
}

export async function getPayoutProfiles() {
  return apiClient.get<PayoutProfile[]>('/payout-profiles');
}

export async function createPayoutProfile(input: CreatePayoutProfileInput) {
  return apiClient.post<PayoutProfile>('/payout-profiles', input);
}
