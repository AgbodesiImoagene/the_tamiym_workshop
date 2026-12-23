/** TTW-292: the product page of a saved design shows every side that holds artwork. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProductDetailPage from '@/app/dashboard/products/[id]/page';
import {
  getDesign,
  getProductWorkshop,
  uploadPrintFile,
  type Design,
  type WorkshopContext,
} from '@/lib/designs';
import { getDashboardProductDetail, getDashboardProducts } from '@/lib/products';
import type { DashboardProductDetail } from '@/lib/products';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useParams: () => ({ id: 'p1' }),
  useSearchParams: () => ({ get: (key: string) => (key === 'designId' ? 'd1' : null) }),
}));

jest.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));

/** Sides that cannot load, and sides that wait to be released. */
const mockFailing = new Set<string>();
const mockHeld = new Map<string, () => void>();
const mockHold = new Set<string>();
let mockFonts: Promise<void> = Promise.resolve();
const mockDrawn: string[] = [];
/** Sides whose product picture does not load: the canvas is ready all the same. */
const mockNoProduct = new Set<string>();
/** Sides whose canvas cannot give a print file. */
const mockNoPrintFile = new Set<string>();
/** The sizes asked of the canvas for a print file, and whether the biggest one is too heavy. */
const mockPrintSides: Array<number | undefined> = [];
let mockHeavyAbove = Infinity;
const mockLoadFonts = jest.fn<Promise<boolean>, [unknown[]]>();

jest.mock('@/lib/workshop-fonts', () => ({
  isWorkshopFont: (family: unknown) => family === 'Oswald',
  loadFontsForObjects: (objects: unknown[]) => mockLoadFonts(objects),
}));

jest.mock('next/dynamic', () => () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  function FakeCanvas(props: {
    viewKey: string;
    fabricJson: { objects: Array<{ text?: string }> };
    onReadyChange: (ready: boolean) => void;
    onLoadFailed: () => void;
    onTemplateFailed?: () => void;
    controlRef: { current: unknown };
  }) {
    const { viewKey, fabricJson, onReadyChange, onLoadFailed, controlRef } = props;
    const { onTemplateFailed } = props;
    const text = fabricJson.objects.map((o) => o.text).join();
    useEffect(() => {
      const ready = () => {
        controlRef.current = {
          fontsReady: () => mockFonts,
          toDataURL: () => {
            mockDrawn.push(viewKey);
            return `data:image/webp;base64,${viewKey}-${text}`;
          },
          toPrintFileDataURL: (side?: number) => {
            mockPrintSides.push(side);
            if (mockNoPrintFile.has(viewKey)) return null;
            if ((side ?? 4000) > mockHeavyAbove) {
              // About 27 MB of PNG: more than a print file may weigh.
              return `data:image/png;base64,${'A'.repeat(36_000_000)}`;
            }
            return `data:image/png;base64,${btoa(`print-${viewKey}`)}`;
          },
        };
        if (mockNoProduct.has(viewKey)) onTemplateFailed?.();
        onReadyChange(true);
      };
      if (mockFailing.has(viewKey)) onLoadFailed();
      else if (mockHold.has(viewKey)) mockHeld.set(viewKey, ready);
      else ready();
      // One drawing per canvas.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return <div data-testid={`drawing-${viewKey}`} />;
  }
  return FakeCanvas;
});

jest.mock('@/lib/auth', () => ({
  authApi: {
    getMe: jest.fn().mockResolvedValue({ id: 'user-1', email: 'buyer@example.com' }),
  },
}));
jest.mock('@/lib/products', () => ({
  getDashboardProductDetail: jest.fn(),
  getDashboardProducts: jest.fn(),
}));
jest.mock('@/lib/designs', () => ({
  getDesign: jest.fn(),
  getProductWorkshop: jest.fn(),
  uploadPrintFile: jest.fn(),
}));
jest.mock('@/lib/checkout', () => ({ quoteOrder: jest.fn() }));
jest.mock('@/lib/profile', () => ({ getUserAddresses: jest.fn() }));

const designMock = jest.mocked(getDesign);
const workshopMock = jest.mocked(getProductWorkshop);

const detail: DashboardProductDetail = {
  id: 'p1',
  name: 'Classic Tee',
  slug: 'classic-tee',
  description: null,
  category: { id: 'c1', name: 'T-Shirts', slug: 't-shirts' },
  prices: [{ amount: 5000, currency: 'NGN' }],
  productImageRoles: [],
  resolvedBasePrice: 5000,
  resolvedCurrency: 'NGN',
  images: [{ id: 'photo', url: '/photo.png', altText: 'Tee photo' }],
  // The photos of a product show with its variants.
  variants: [
    {
      id: 'v-s',
      name: 'S',
      sku: 'SKU-S',
      isAvailable: true,
      inStock: true,
      availableQuantity: null,
      resolvedPrice: 5000,
      resolvedCompareAt: null,
      resolvedCurrency: 'NGN',
      optionValues: [
        {
          option: { code: 'size', name: 'Size' },
          optionValue: { valueCode: 'S', displayName: 'S' },
        },
      ],
    },
  ],
};

const view = (key: string, displayName: string, sortOrder: number) => ({
  id: `view-${key}`,
  key,
  displayName,
  sortOrder,
  isDesignable: true,
  isDefault: sortOrder === 0,
  printArea: null,
  templateLayers: [],
  effects: [],
});

const workshop: WorkshopContext = {
  product: { id: 'p1', name: 'Classic Tee', slug: 'classic-tee', options: [] },
  // Not in order: the sort order decides.
  views: [view('back', 'Back', 1), view('front', 'Front', 0)],
};

function makeDesign(
  sides: Record<string, string> = { front: 'A', back: 'B' },
  overrides: Partial<Design> = {}
): Design {
  return {
    id: 'd1',
    productId: 'p1',
    name: 'Logo',
    designData: {
      version: 1,
      productId: 'p1',
      views: Object.fromEntries(
        Object.entries(sides).map(([key, text]) => [
          key,
          {
            productViewId: `view-${key}`,
            fabricJson: { objects: text ? [{ type: 'i-text', text }] : [] },
            isUsed: !!text,
            layerCount: text ? 1 : 0,
          },
        ])
      ),
    },
    thumbnailUrl: '/designs/d1/thumbnail',
    moderationStatus: 'PENDING',
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
    product: { id: 'p1', name: 'Classic Tee', slug: 'classic-tee' },
    ...overrides,
  };
}

let client: QueryClient;
async function renderPage() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ProductDetailPage />
    </QueryClientProvider>
  );
  await screen.findByRole('heading', { name: 'Classic Tee', level: 1 });
  await screen.findByText('Logo');
}

const face = (side: string) => screen.queryByRole('img', { name: `Your design: Logo, ${side}` });
const stored = () => screen.queryByRole('img', { name: 'Your design: Logo' });
const faceButtons = () =>
  screen
    .queryAllByRole('button', { name: /^Show your design:/ })
    .map((button) => button.getAttribute('aria-label'));

beforeEach(() => {
  jest.clearAllMocks();
  mockFailing.clear();
  mockHold.clear();
  mockHeld.clear();
  mockDrawn.length = 0;
  mockFonts = Promise.resolve();
  mockNoProduct.clear();
  mockNoPrintFile.clear();
  mockPrintSides.length = 0;
  mockHeavyAbove = Infinity;
  jest.mocked(uploadPrintFile).mockResolvedValue({ viewKey: 'front', width: 1, height: 1 });
  mockLoadFonts.mockResolvedValue(true);
  jest.mocked(getDashboardProductDetail).mockResolvedValue(detail);
  jest.mocked(getDashboardProducts).mockResolvedValue([]);
  designMock.mockResolvedValue(makeDesign());
  workshopMock.mockResolvedValue(workshop);
});

describe('the sides of a design in the product gallery (TTW-292)', () => {
  it('shows each designed side first, in order, with the first one in the large box', async () => {
    await renderPage();

    await waitFor(() => expect(face('Front')).toBeInTheDocument());
    expect(face('Front')).toHaveAttribute('src', 'data:image/webp;base64,front-A');
    expect(faceButtons()).toEqual(['Show your design: Front', 'Show your design: Back']);
    expect(stored()).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show image 1' })).toBeInTheDocument();
    expect(workshopMock).toHaveBeenCalledWith('p1');

    fireEvent.click(screen.getByRole('button', { name: 'Show your design: Back' }));
    expect(face('Back')).toHaveAttribute('src', 'data:image/webp;base64,back-B');
  });

  it('removes the hidden drawings once the pictures are taken', async () => {
    await renderPage();
    await waitFor(() => expect(face('Front')).toBeInTheDocument());

    expect(screen.queryByTestId('drawing-front')).not.toBeInTheDocument();
    expect(screen.queryByTestId('drawing-back')).not.toBeInTheDocument();
  });

  it('draws only the sides that hold artwork', async () => {
    designMock.mockResolvedValue(makeDesign({ front: '', back: 'B' }));
    await renderPage();

    await waitFor(() => expect(face('Back')).toBeInTheDocument());
    expect(faceButtons()).toEqual(['Show your design: Back']);
    expect(mockDrawn).toEqual(['back']);
  });

  it('shows the stored picture while a side is still being drawn', async () => {
    mockHold.add('back');
    await renderPage();
    await waitFor(() => expect(mockHeld.has('back')).toBe(true));

    expect(stored()).toBeInTheDocument();
    expect(face('Front')).not.toBeInTheDocument();

    await act(async () => mockHeld.get('back')!());
    await waitFor(() => expect(face('Front')).toBeInTheDocument());
  });

  it('waits for the fonts before it takes a picture', async () => {
    let arrive: () => void = () => {};
    mockFonts = new Promise<void>((resolve) => (arrive = resolve));
    await renderPage();
    await waitFor(() => expect(screen.getByTestId('drawing-front')).toBeInTheDocument());
    expect(mockDrawn).toEqual([]);

    await act(async () => arrive());

    await waitFor(() => expect(face('Front')).toBeInTheDocument());
  });

  it.each([
    ['a side cannot be loaded', () => mockFailing.add('back')],
    ['the workshop cannot be read', () => workshopMock.mockRejectedValue(new Error('x'))],
  ])('keeps the stored picture when %s', async (_case, fail) => {
    fail();
    await renderPage();
    await act(async () => {});
    await act(async () => {});

    expect(stored()).toBeInTheDocument();
    expect(face('Front')).not.toBeInTheDocument();
    expect(faceButtons()).toEqual([]);
  });

  it('shows the sides of a design that has no stored picture', async () => {
    designMock.mockResolvedValue(makeDesign(undefined, { thumbnailUrl: null }));
    await renderPage();

    await waitFor(() => expect(face('Front')).toBeInTheDocument());
  });

  it('draws a newer design again', async () => {
    await renderPage();
    await waitFor(() => expect(face('Front')).toBeInTheDocument());

    designMock.mockResolvedValue(
      makeDesign({ front: 'NEW' }, { updatedAt: '2026-11-02T00:00:00Z' })
    );
    await act(() => client.invalidateQueries({ queryKey: ['dashboard-design'] }));

    await waitFor(() =>
      expect(face('Front')).toHaveAttribute('src', 'data:image/webp;base64,front-NEW')
    );
  });

  it.each([
    ['was rejected', { moderationStatus: 'REJECTED' as const }],
    ['is for another product', { productId: 'p9' }],
  ])('draws nothing for a design that %s', async (_case, overrides) => {
    designMock.mockResolvedValue(makeDesign(undefined, overrides));
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ProductDetailPage />
      </QueryClientProvider>
    );
    await screen.findByRole('alert');

    expect(screen.getByRole('img', { name: 'Tee photo' })).toBeInTheDocument();
    expect(workshopMock).not.toHaveBeenCalled();
  });

  /** The design with its texts written in one of the fonts of the workshop. */
  function inAWorkshopFont() {
    const design = makeDesign();
    for (const side of Object.values(design.designData.views)) {
      for (const object of side.fabricJson.objects) {
        (object as { fontFamily?: string }).fontFamily = 'Oswald';
      }
    }
    return design;
  }

  const settle = async () => {
    await act(async () => {});
    await act(async () => {});
  };

  it.each([
    ['the product picture of a side does not load', () => mockNoProduct.add('back')],
    [
      'a font of the design cannot be downloaded',
      () => {
        designMock.mockResolvedValue(inAWorkshopFont());
        mockLoadFonts.mockResolvedValue(false);
      },
    ],
    [
      'a side with artwork is no longer offered by the product',
      () => workshopMock.mockResolvedValue({ ...workshop, views: [view('front', 'Front', 0)] }),
    ],
  ])('keeps the stored picture when %s', async (_case, fail) => {
    fail();
    await renderPage();
    await settle();

    expect(stored()).toBeInTheDocument();
    expect(face('Front')).not.toBeInTheDocument();
    expect(faceButtons()).toEqual([]);
  });

  it('waits for a slow font, however long, with the stored picture meanwhile', async () => {
    let arrive: (loaded: boolean) => void = () => {};
    designMock.mockResolvedValue(inAWorkshopFont());
    mockLoadFonts.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    // Before the page: a time limit would be armed as soon as a side is ready.
    jest.useFakeTimers();
    await renderPage();
    await waitFor(() => expect(mockLoadFonts).toHaveBeenCalled());
    await act(async () => {
      await jest.advanceTimersByTimeAsync(60_000);
    });
    jest.useRealTimers();
    expect(mockDrawn).toEqual([]);
    expect(stored()).toBeInTheDocument();

    mockLoadFonts.mockResolvedValue(true);
    await act(async () => arrive(true));

    await waitFor(() => expect(face('Front')).toBeInTheDocument());
  });

  it('does not fail on a saved side that lists no object', async () => {
    const design = makeDesign({ front: 'A' });
    design.designData.views.back = {
      productViewId: 'view-back',
      fabricJson: {} as never,
      isUsed: false,
      layerCount: 0,
    };
    designMock.mockResolvedValue(design);
    await renderPage();

    await waitFor(() => expect(face('Front')).toBeInTheDocument());
  });
});

describe('the print file of each side (TTW-384)', () => {
  const uploadMock = jest.mocked(uploadPrintFile);

  it('sends one PNG per side that holds artwork, after the sides are drawn', async () => {
    await renderPage();

    await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(2));
    const sent = Object.fromEntries(
      uploadMock.mock.calls.map(([id, key, blob]) => [key, [id, blob]])
    );
    expect(Object.keys(sent).sort()).toEqual(['back', 'front']);
    const [id, blob] = sent.front as [string, Blob];
    expect(id).toBe('d1');
    expect(blob.type).toBe('image/png');
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob);
    });
    expect(text).toBe('print-front');
  });

  it('sends nothing for a side whose canvas gave no print file, and keeps the gallery', async () => {
    mockNoPrintFile.add('back');
    await renderPage();

    await waitFor(() => expect(face('Front')).toBeInTheDocument());
    await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(1));
    expect(uploadMock).toHaveBeenCalledWith(
      'd1',
      'front',
      expect.any(Blob),
      '2026-11-01T00:00:00Z'
    );
    expect(faceButtons()).toEqual(['Show your design: Front', 'Show your design: Back']);
  });

  it('does not stop the page when a send fails', async () => {
    uploadMock.mockRejectedValue({ message: 'down', statusCode: 500 });
    await renderPage();

    await waitFor(() => expect(face('Front')).toBeInTheDocument());
    await waitFor(() => expect(uploadMock).toHaveBeenCalled());
    expect(screen.getByRole('heading', { name: 'Classic Tee', level: 1 })).toBeInTheDocument();
  });

  it('does not send a side twice for the same saved version', async () => {
    await renderPage();
    await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole('button', { name: 'Show your design: Back' }));
    await act(async () => {});
    expect(uploadMock).toHaveBeenCalledTimes(2);
  });

  it('sends the saved version of the design with each file, so the API can refuse an older one', async () => {
    await renderPage();

    await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(2));
    for (const call of uploadMock.mock.calls) {
      expect(call[3]).toBe('2026-11-01T00:00:00Z');
    }
  });

  it('asks for a smaller picture when the first one is too heavy to send', async () => {
    mockHeavyAbove = 2000;
    await renderPage();

    await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(2));
    // The biggest size first, then the next one down, for each side.
    expect(mockPrintSides.slice(0, 3)).toEqual([4000, 3000, 2000]);
    const [, , blob] = uploadMock.mock.calls[0];
    expect((blob as Blob).size).toBeLessThan(1000);
  });

  it('sends nothing for a side whose picture stays too heavy at every size', async () => {
    mockHeavyAbove = 0;
    await renderPage();

    await waitFor(() => expect(face('Front')).toBeInTheDocument());
    await act(async () => {});
    expect(uploadMock).not.toHaveBeenCalled();
  });

  describe('buying while the files are sent', () => {
    const chooseOne = () =>
      fireEvent.change(screen.getByLabelText('Quantity for S'), { target: { value: '1' } });
    const addToCart = () => screen.getByRole('button', { name: 'Add to cart' });

    it('keeps Add to cart and Proceed To Checkout disabled until every file is sent, then enables them', async () => {
      const finish: Array<() => void> = [];
      uploadMock.mockImplementation(
        () =>
          new Promise((resolve) => {
            finish.push(() => resolve({ viewKey: 'front', width: 1, height: 1 }));
          })
      );
      await renderPage();
      await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(2));
      chooseOne();

      expect(addToCart()).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Proceed To Checkout' })).toBeDisabled();
      expect(screen.getByText(/preparing your print files/i)).toBeInTheDocument();

      // One file answered is not enough: the other is still on its way.
      await act(async () => finish[0]());
      expect(addToCart()).toBeDisabled();

      await act(async () => finish[1]());
      await waitFor(() => expect(addToCart()).toBeEnabled());
      expect(screen.queryByText(/preparing your print files/i)).not.toBeInTheDocument();
    });

    it('does not keep the customer from buying when a file cannot be sent', async () => {
      uploadMock.mockRejectedValue({ message: 'down', statusCode: 500 });
      await renderPage();
      await waitFor(() => expect(uploadMock).toHaveBeenCalled());
      chooseOne();

      await waitFor(() => expect(addToCart()).toBeEnabled());
    });
  });
});
