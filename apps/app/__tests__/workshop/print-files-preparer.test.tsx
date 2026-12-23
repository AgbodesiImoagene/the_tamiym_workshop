/**
 * TTW-387: before an order, the files of a design that were never made (or are out of date) are
 * drawn and sent, wherever the customer came from.
 */
import { act, render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PrintFilesPreparer } from '@/components/workshop/print-files-preparer';
import {
  getDesign,
  getPrintFileStatus,
  getProductWorkshop,
  uploadPrintFile,
  type Design,
  type WorkshopContext,
} from '@/lib/designs';

jest.mock('@/lib/workshop-fonts', () => ({
  isWorkshopFont: () => false,
  loadFontsForObjects: jest.fn().mockResolvedValue(true),
}));

jest.mock('next/dynamic', () => () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  function FakeCanvas(props: {
    viewKey: string;
    onReadyChange: (ready: boolean) => void;
    controlRef: { current: unknown };
  }) {
    const { viewKey, onReadyChange, controlRef } = props;
    useEffect(() => {
      controlRef.current = {
        fontsReady: () => Promise.resolve(),
        toDataURL: () => `data:image/webp;base64,${viewKey}`,
        toPrintFileDataURL: () => `data:image/png;base64,${btoa(`print-${viewKey}`)}`,
      };
      onReadyChange(true);
      // One drawing per canvas.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return <div data-testid={`drawing-${viewKey}`} />;
  }
  return FakeCanvas;
});

jest.mock('@/lib/designs', () => ({
  getDesign: jest.fn(),
  getPrintFileStatus: jest.fn(),
  getProductWorkshop: jest.fn(),
  uploadPrintFile: jest.fn(),
}));

const view = (key: string, sortOrder: number) => ({
  id: `view-${key}`,
  key,
  displayName: key,
  sortOrder,
  isDesignable: true,
  isDefault: sortOrder === 0,
  printArea: null,
  templateLayers: [],
  effects: [],
});

const workshop: WorkshopContext = {
  product: { id: 'p1', name: 'Tee', slug: 'tee', options: [] },
  views: [view('front', 0), view('back', 1)],
};

const design = {
  id: 'd1',
  productId: 'p1',
  name: 'Logo',
  designData: {
    version: 1,
    productId: 'p1',
    views: Object.fromEntries(
      ['front', 'back'].map((key) => [
        key,
        { fabricJson: { objects: [{ type: 'i-text', text: key }] } },
      ])
    ),
  },
  updatedAt: '2026-11-01T00:00:00Z',
} as unknown as Design;

let client: QueryClient;
const onBusyChange = jest.fn();

function renderPreparer() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PrintFilesPreparer designId="d1" onBusyChange={onBusyChange} />
    </QueryClientProvider>
  );
}

const busyStates = () => onBusyChange.mock.calls.map(([, busy]) => busy);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getDesign).mockResolvedValue(design);
  jest.mocked(getProductWorkshop).mockResolvedValue(workshop);
  jest.mocked(uploadPrintFile).mockResolvedValue({ viewKey: 'front', width: 1, height: 1 });
});

afterEach(() => client?.clear());

describe('PrintFilesPreparer (TTW-387)', () => {
  it('draws and sends only the faces whose file is missing or out of date', async () => {
    jest.mocked(getPrintFileStatus).mockResolvedValue({
      faces: [
        { viewKey: 'front', current: true },
        { viewKey: 'back', current: false },
      ],
    });

    renderPreparer();

    await waitFor(() => expect(uploadPrintFile).toHaveBeenCalledTimes(1));
    expect(uploadPrintFile).toHaveBeenCalledWith(
      'd1',
      'back',
      expect.any(Blob),
      '2026-11-01T00:00:00Z'
    );
  });

  it('draws and sends nothing when every file is current', async () => {
    jest.mocked(getPrintFileStatus).mockResolvedValue({
      faces: [
        { viewKey: 'front', current: true },
        { viewKey: 'back', current: true },
      ],
    });

    renderPreparer();

    await waitFor(() => expect(busyStates().at(-1)).toBe(false));
    await act(async () => {});
    expect(uploadPrintFile).not.toHaveBeenCalled();
    expect(getProductWorkshop).not.toHaveBeenCalled();
  });

  it('reports busy while it works and idle once every file is answered', async () => {
    jest.mocked(getPrintFileStatus).mockResolvedValue({
      faces: [
        { viewKey: 'front', current: false },
        { viewKey: 'back', current: false },
      ],
    });

    renderPreparer();

    await waitFor(() => expect(uploadPrintFile).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(busyStates().at(-1)).toBe(false));
    expect(busyStates()).toContain(true);
    expect(onBusyChange).toHaveBeenCalledWith('d1', true);
  });

  it('is idle, and sends nothing, when the status cannot be read', async () => {
    jest.mocked(getPrintFileStatus).mockRejectedValue({ message: 'down', statusCode: 500 });

    renderPreparer();

    await waitFor(() => expect(busyStates().at(-1)).toBe(false));
    expect(uploadPrintFile).not.toHaveBeenCalled();
  });

  it('is idle when the design cannot be read', async () => {
    jest.mocked(getDesign).mockRejectedValue({ message: 'gone', statusCode: 404 });

    renderPreparer();

    await waitFor(() => expect(busyStates().at(-1)).toBe(false));
    expect(getPrintFileStatus).not.toHaveBeenCalled();
  });
});
