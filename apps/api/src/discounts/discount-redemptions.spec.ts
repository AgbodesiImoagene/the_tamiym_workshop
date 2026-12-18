import {
  consumeDiscountRedemptions,
  releaseDiscountRedemptions,
} from './discount-redemptions';

describe('discount redemptions (TTW-096)', () => {
  describe('consumeDiscountRedemptions', () => {
    it('counts a use of each distinct discount, in id order', async () => {
      const tx = { $executeRaw: jest.fn().mockResolvedValue(1) };
      await consumeDiscountRedemptions(tx as never, ['b', 'a', 'b']);
      expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
      expect(tx.$executeRaw.mock.calls[0][1]).toBe('a');
      expect(tx.$executeRaw.mock.calls[1][1]).toBe('b');
    });

    it('refuses with DISCOUNT_EXHAUSTED when the conditional update changes no row', async () => {
      const tx = { $executeRaw: jest.fn().mockResolvedValue(0) };
      await expect(
        consumeDiscountRedemptions(tx as never, ['a']),
      ).rejects.toMatchObject({ response: { code: 'DISCOUNT_EXHAUSTED' } });
    });
  });

  describe('releaseDiscountRedemptions', () => {
    function txWith(claimed: number) {
      return {
        orderDiscount: {
          findMany: jest
            .fn()
            .mockResolvedValue([{ id: 'od-1', discountId: 'd-1' }]),
          updateMany: jest.fn().mockResolvedValue({ count: claimed }),
        },
        discount: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      };
    }

    it('gives one use back for each OrderDiscount it claims', async () => {
      const tx = txWith(1);
      await releaseDiscountRedemptions(tx as never, 'order-1');
      expect(tx.discount.updateMany).toHaveBeenCalledWith({
        where: { id: 'd-1', redeemedCount: { gt: 0 } },
        data: { redeemedCount: { decrement: 1 } },
      });
    });

    it('gives nothing back when another release already claimed it', async () => {
      const tx = txWith(0);
      await releaseDiscountRedemptions(tx as never, 'order-1');
      expect(tx.discount.updateMany).not.toHaveBeenCalled();
    });
  });
});
