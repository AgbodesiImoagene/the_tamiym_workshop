/**
 * TTW-232: reading the product list page by page.
 * The API returns at most 50 products per request, with the total.
 */
import { apiClient } from '@/lib/api';
import {
  getAllDashboardProducts,
  getDashboardProducts,
  getDashboardProductsPage,
  getProductLike,
  likeProduct,
  unlikeProduct,
} from '@/lib/products';

jest.mock('@/lib/api', () => ({
  apiClient: { get: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));

const getMock = jest.mocked(apiClient.get);

function products(count: number, from = 0) {
  return Array.from({ length: count }, (_, i) => ({ id: `p${from + i}` }));
}

beforeEach(() => jest.clearAllMocks());

function page(items: unknown[], pageNumber = 1, totalPages = 1) {
  return { items, total: items.length, page: pageNumber, limit: 50, totalPages };
}

describe('getDashboardProducts', () => {
  it('asks for the first 20 products when it is given nothing, and returns the items', async () => {
    getMock.mockResolvedValue(page(products(2)));
    const items = await getDashboardProducts();
    expect(getMock).toHaveBeenCalledWith('/products?limit=20');
    expect(items).toHaveLength(2);
  });

  it('sends the category and limit it is given', async () => {
    getMock.mockResolvedValue(page([]));
    await getDashboardProducts({ categorySlug: 'mugs', limit: 5 });
    expect(getMock).toHaveBeenCalledWith('/products?limit=5&categorySlug=mugs');
  });
});

describe('getDashboardProductsPage (TTW-356)', () => {
  it('sends the page, the limit and the filters, and returns the page as is', async () => {
    const answer = page(products(3), 2, 4);
    getMock.mockResolvedValue(answer);
    const result = await getDashboardProductsPage({
      categorySlug: 'apparel',
      nameContains: 'campus hoodie',
      limit: 12,
      page: 2,
    });
    expect(getMock).toHaveBeenCalledWith(
      '/products?page=2&limit=12&categorySlug=apparel&nameContains=campus+hoodie'
    );
    expect(result).toBe(answer);
  });

  it('omits an empty or blank search', async () => {
    getMock.mockResolvedValue(page([]));
    await getDashboardProductsPage({ nameContains: '   ' });
    expect(getMock).toHaveBeenCalledWith('/products');
  });
});

describe('getAllDashboardProducts', () => {
  it('stops after a single page', async () => {
    getMock.mockResolvedValueOnce(page(products(7)));
    const all = await getAllDashboardProducts();
    expect(all).toHaveLength(7);
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getMock).toHaveBeenCalledWith('/products?page=1&limit=50');
  });

  it('walks every page of 50 up to the last one', async () => {
    getMock
      .mockResolvedValueOnce(page(products(50, 0), 1, 3))
      .mockResolvedValueOnce(page(products(50, 50), 2, 3))
      .mockResolvedValueOnce(page(products(3, 100), 3, 3));
    const all = await getAllDashboardProducts();
    expect(all).toHaveLength(103);
    expect(getMock).toHaveBeenNthCalledWith(2, '/products?page=2&limit=50');
    expect(getMock).toHaveBeenNthCalledWith(3, '/products?page=3&limit=50');
  });

  it('stops at the page bound instead of looping forever', async () => {
    getMock.mockResolvedValue(page(products(50), 1, 100_000));
    const all = await getAllDashboardProducts();
    expect(getMock.mock.calls.length).toBeLessThanOrEqual(100);
    expect(all.length).toBe(getMock.mock.calls.length * 50);
  });

  it('lets a failing page fail the whole read', async () => {
    getMock
      .mockResolvedValueOnce(page(products(50), 1, 2))
      .mockRejectedValueOnce(new Error('boom'));
    await expect(getAllDashboardProducts()).rejects.toThrow('boom');
  });
});

describe('product likes (TTW-277)', () => {
  const state = { productId: 'p1', likedByMe: true, likeCount: 3 };

  it('reads whether the signed-in user likes the product', async () => {
    getMock.mockResolvedValue(state);
    await expect(getProductLike('p1')).resolves.toEqual(state);
    expect(getMock).toHaveBeenCalledWith('/products/p1/like');
  });

  it('likes with PUT and no body', async () => {
    jest.mocked(apiClient.put).mockResolvedValue(state);
    await expect(likeProduct('p1')).resolves.toEqual(state);
    expect(apiClient.put).toHaveBeenCalledWith('/products/p1/like');
  });

  it('removes the like with DELETE and no body', async () => {
    jest.mocked(apiClient.delete).mockResolvedValue({ ...state, likedByMe: false });
    await expect(unlikeProduct('p1')).resolves.toMatchObject({ likedByMe: false });
    expect(apiClient.delete).toHaveBeenCalledWith('/products/p1/like');
  });
});
