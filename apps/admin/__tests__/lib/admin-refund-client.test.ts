/**
 * TTW-329: the body behind "Initiate refund". `POST /admin/orders/:id/refund` requires a
 * `reasonCode` (CreateRefundDto, TTW-041); without it the API answers 400 and no refund starts.
 */
import { apiClient } from '@/lib/api';
import { createAdminRefund } from '@/lib/dashboard';

jest.mock('@/lib/api', () => ({
  apiClient: { post: jest.fn() },
}));

const api = apiClient as unknown as { post: jest.Mock };

beforeEach(() => jest.clearAllMocks());

describe('createAdminRefund', () => {
  it('sends the reason code with the amount, the note and the idempotency key', async () => {
    api.post.mockResolvedValue({});
    await createAdminRefund('order-1', {
      amount: 2500,
      reasonCode: 'DEFECT_OR_NOT_AS_DESCRIBED',
      reason: 'Torn seam',
      idempotencyKey: 'key-1',
    });
    expect(api.post).toHaveBeenCalledWith('/admin/orders/order-1/refund', {
      amount: 2500,
      reasonCode: 'DEFECT_OR_NOT_AS_DESCRIBED',
      reason: 'Torn seam',
      idempotencyKey: 'key-1',
    });
  });
});
