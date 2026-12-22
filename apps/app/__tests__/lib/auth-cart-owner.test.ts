/**
 * TTW-363: the cart follows the signed-in account. Signing in or confirming the session
 * selects the account's cart; signing out leaves no cart reachable.
 */
import { authApi } from '@/lib/auth';
import { apiClient } from '@/lib/api';
import { addCartItem, clearCartOwner, getCart, type CartItem } from '@/lib/cart-store';

jest.mock('@/lib/api', () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
  API_BASE_URL: 'http://localhost:3001/v1',
  setCsrfToken: jest.fn(),
  clearCsrfToken: jest.fn(),
}));

const post = apiClient.post as jest.Mock;
const get = apiClient.get as jest.Mock;

const item: CartItem = {
  productId: 'prod-1',
  productName: 'Classic Tee',
  variantId: 'var-1',
  variantName: 'Small / Red',
  optionSummary: 'Size: Small',
  quantity: 1,
  unitPrice: 5000,
  currency: 'NGN',
  imageUrl: null,
};
const userA = { id: 'user-a', email: 'a@example.com', role: 'CUSTOMER' };
const userB = { id: 'user-b', email: 'b@example.com', role: 'CUSTOMER' };

beforeEach(() => {
  window.localStorage.clear();
  clearCartOwner();
  jest.clearAllMocks();
});

describe('cart and session', () => {
  it('shows a second account an empty cart after the first one signed out', async () => {
    post.mockResolvedValueOnce({ user: userA });
    await authApi.login({ email: 'a@example.com', password: 'x' });
    addCartItem(item);
    post.mockResolvedValueOnce(undefined);
    await authApi.logout();

    post.mockResolvedValueOnce({ user: userB });
    await authApi.login({ email: 'b@example.com', password: 'x' });

    expect(getCart()).toBeNull();
  });

  it('gives the first account its cart back on the next sign-in', async () => {
    post.mockResolvedValueOnce({ user: userA });
    await authApi.login({ email: 'a@example.com', password: 'x' });
    addCartItem(item);
    post.mockResolvedValueOnce(undefined);
    await authApi.logout();

    post.mockResolvedValueOnce({ user: userA });
    await authApi.login({ email: 'a@example.com', password: 'x' });

    expect(getCart()?.lines).toHaveLength(1);
  });

  it('still empties the cart view when the logout request fails', async () => {
    post.mockResolvedValueOnce({ user: userA });
    await authApi.login({ email: 'a@example.com', password: 'x' });
    addCartItem(item);
    post.mockRejectedValueOnce(new Error('network'));
    await expect(authApi.logout()).rejects.toThrow('network');

    expect(getCart()).toBeNull();
  });

  it('selects the cart of the user the session belongs to on /auth/me (new tab, Google)', async () => {
    post.mockResolvedValueOnce({ user: userA });
    await authApi.login({ email: 'a@example.com', password: 'x' });
    addCartItem(item);

    get.mockResolvedValueOnce(userB);
    await authApi.getMe();

    expect(getCart()).toBeNull();
  });

  it('selects the account on register and on sign-up confirmation', async () => {
    post.mockResolvedValueOnce({ user: userA });
    await authApi.login({ email: 'a@example.com', password: 'x' });
    addCartItem(item);

    post.mockResolvedValueOnce({ user: userB });
    await authApi.register({ email: 'b@example.com', password: 'x' });
    expect(getCart()).toBeNull();

    post.mockResolvedValueOnce({ user: userA });
    await authApi.signupVerify('token', '123456');
    expect(getCart()?.lines).toHaveLength(1);
  });
});
