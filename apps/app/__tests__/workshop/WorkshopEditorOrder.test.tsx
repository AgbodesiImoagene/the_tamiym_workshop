/**
 * TTW-290: "Order this design" saves what the canvas shows and takes its picture again before it
 * opens the product page.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TooltipProvider } from '@tamiym/ui';
import WorkshopEditor from '@/components/workshop/WorkshopEditor';
import {
  getDesign,
  updateDesign,
  uploadThumbnail,
  type Design,
  type WorkshopContext,
} from '@/lib/designs';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
}));

const mockFinishTextEditing = jest.fn();
/** What the canvas picture is, or null when it cannot be taken. */
let mockPicture: string | null = 'data:image/webp;base64,AAAA';
/** The side whose canvas was pictured, one entry per picture. */
const mockPictured: string[] = [];
/** A change made by the customer on the open canvas. */
let mockEdit: (text: string) => void = () => {};
/** A text being typed: the canvas reports it only when the editing ends. */
let mockTyping: string | null = null;
/** Sides that stay loading until released, and sides whose artwork fails to load. */
const mockHeld = new Set<string>();
const mockFailing = new Set<string>();
let mockRelease: () => void = () => {};
let mockFonts: Promise<void> = Promise.resolve();

// One canvas per side, ready as soon as it is shown unless the test holds or fails it.
jest.mock('next/dynamic', () => () => {
  const { useEffect: useMounted } = jest.requireActual<typeof import('react')>('react');
  function FakeCanvas(props: {
    viewKey: string;
    onLayersChange: (json: unknown) => void;
    onHistoryChange: (state: { canUndo: boolean; canRedo: boolean }) => void;
    onReadyChange: (ready: boolean) => void;
    onLoadFailed?: () => void;
    controlRef: { current: unknown };
  }) {
    const { viewKey, onLayersChange, onHistoryChange, onReadyChange, controlRef } = props;
    const { onLoadFailed } = props;
    mockEdit = (text) => {
      onLayersChange({ objects: [{ type: 'i-text', text }] });
      onHistoryChange({ canUndo: true, canRedo: false });
    };
    useMounted(() => {
      const ready = () => {
        controlRef.current = {
          finishTextEditing: () => {
            mockFinishTextEditing();
            const typed = mockTyping;
            mockTyping = null;
            if (typed !== null) mockEdit(typed);
          },
          fontsReady: () => mockFonts,
          toDataURL: () => {
            mockPictured.push(viewKey);
            return mockPicture;
          },
        };
        onReadyChange(true);
      };
      if (mockFailing.has(viewKey)) onLoadFailed?.();
      else if (mockHeld.has(viewKey)) mockRelease = ready;
      else ready();
      return () => {
        controlRef.current = null;
        onReadyChange(false);
      };
      // The canvas lives as long as its side.
    }, [viewKey]);
    return <div data-testid="canvas">{viewKey}</div>;
  }
  return FakeCanvas;
});

jest.mock('@/components/workshop/SharePanel', () => () => null);

jest.mock('@/lib/designs', () => ({
  createDesign: jest.fn(),
  getDesign: jest.fn(),
  updateDesign: jest.fn(),
  uploadThumbnail: jest.fn(),
  uploadDesignAsset: jest.fn(),
  designAssetFileUrl: (id: string) => `/files/${id}`,
}));

const updateMock = jest.mocked(updateDesign);
const uploadMock = jest.mocked(uploadThumbnail);

const view = (key: string, displayName: string, isDefault: boolean) => ({
  id: `view-${key}`,
  key,
  displayName,
  sortOrder: isDefault ? 0 : 1,
  isDesignable: true,
  isDefault,
  printArea: null,
  templateLayers: [],
  effects: [],
});

const context: WorkshopContext = {
  product: { id: 'prod-1', name: 'Classic Tee', slug: 'classic-tee', options: [] },
  views: [view('front', 'Front', true), view('back', 'Back', false)],
};

const side = (key: string, texts: string[]) => ({
  productViewId: `view-${key}`,
  fabricJson: { objects: texts.map((text) => ({ type: 'i-text', text })) },
  isUsed: texts.length > 0,
  layerCount: texts.length,
});

function design(
  overrides: Partial<Design> = {},
  texts: { front?: string[]; back?: string[] } = { front: ['old'] }
) {
  return {
    id: 'design-1',
    productId: 'prod-1',
    name: 'My Design',
    thumbnailUrl: '/designs/design-1/thumbnail',
    moderationStatus: 'PENDING',
    designData: {
      version: 1,
      productId: 'prod-1',
      views: {
        front: side('front', texts.front ?? []),
        back: side('back', texts.back ?? []),
      },
    },
    ...overrides,
  } as unknown as Design;
}

function renderEditor(existing: Design = design(), workshop: WorkshopContext = context) {
  updateMock.mockResolvedValue(existing);
  jest.mocked(getDesign).mockResolvedValue(existing);
  return render(
    <TooltipProvider>
      <WorkshopEditor workshopContext={workshop} existingDesign={existing} />
    </TooltipProvider>
  );
}

const orderLink = () => screen.getByRole('link', { name: 'Order this design' });
const clickOrder = () => fireEvent.click(orderLink());
const PRODUCT_PAGE = '/dashboard/products/prod-1?designId=design-1';
const sentTexts = (call: number, key = 'front') =>
  updateMock.mock.calls[call]![1].designData!.views[key]!.fabricJson.objects.map(
    (object) => (object as { text?: string }).text
  );

describe('WorkshopEditor, ordering the design (TTW-290)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPicture = 'data:image/webp;base64,AAAA';
    mockPictured.length = 0;
    mockTyping = null;
    mockHeld.clear();
    mockFailing.clear();
    mockFonts = Promise.resolve();
    uploadMock.mockResolvedValue({ thumbnailUrl: '/designs/design-1/thumbnail' });
    global.fetch = jest.fn().mockResolvedValue({ blob: async () => new Blob(['x']) });
  });
  afterEach(() => jest.useRealTimers());

  it('saves the last change and sends its picture before opening the product page', async () => {
    renderEditor();
    act(() => mockEdit('new'));

    clickOrder();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(PRODUCT_PAGE));
    expect(mockFinishTextEditing).toHaveBeenCalled();
    expect(sentTexts(0)).toEqual(['new']);
    expect(uploadMock).toHaveBeenCalledWith('design-1', expect.any(Blob));
    expect(updateMock.mock.invocationCallOrder[0]!).toBeLessThan(
      uploadMock.mock.invocationCallOrder[0]!
    );
    expect(uploadMock.mock.invocationCallOrder[0]!).toBeLessThan(
      mockPush.mock.invocationCallOrder[0]!
    );
  });

  it('does not also run the automatic save that was waiting', async () => {
    jest.useFakeTimers();
    renderEditor();
    act(() => mockEdit('new'));

    clickOrder();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });

    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it('says it is preparing and cannot be ordered twice meanwhile', async () => {
    let finish: (value: { thumbnailUrl: string }) => void = () => {};
    uploadMock.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderEditor();

    clickOrder();

    expect(await screen.findByText('Preparing your order…')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Order this design' })).not.toBeInTheDocument();
    await waitFor(() => expect(uploadMock).toHaveBeenCalled());
    expect(mockPush).not.toHaveBeenCalled();

    await act(async () => finish({ thumbnailUrl: '/designs/design-1/thumbnail' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
    expect(uploadMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the save is refused', () => updateMock.mockRejectedValueOnce({ message: 'No network' })],
    ['the picture is refused', () => uploadMock.mockRejectedValueOnce({ message: 'Storage' })],
    ['the picture cannot be taken', () => (mockPicture = null)],
  ])('stays in the workshop with a message when %s, and can try again', async (_case, fail) => {
    renderEditor();
    fail();

    clickOrder();

    expect((await screen.findByRole('alert')).textContent).toMatch(
      /could not prepare your design for ordering/i
    );
    expect(mockPush).not.toHaveBeenCalled();

    mockPicture = 'data:image/webp;base64,AAAA';
    clickOrder();
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(PRODUCT_PAGE));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('saves and pictures again a change made during the preparation', async () => {
    let finish: (value: { thumbnailUrl: string }) => void = () => {};
    uploadMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    renderEditor();
    act(() => mockEdit('first'));
    clickOrder();
    await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(1));

    act(() => mockEdit('second'));
    await act(async () => finish({ thumbnailUrl: '/designs/design-1/thumbnail' }));

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(PRODUCT_PAGE));
    expect(sentTexts(1)).toEqual(['second']);
    expect(uploadMock).toHaveBeenCalledTimes(2);
  });

  it('pictures the side that has the artwork when the open one is empty', async () => {
    renderEditor(design({}, { back: ['logo'] }));
    expect(screen.getByTestId('canvas')).toHaveTextContent('front');

    clickOrder();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(PRODUCT_PAGE));
    expect(mockPictured).toEqual(['back']);
  });

  it('pictures the open side when it has artwork, whatever the other has', async () => {
    renderEditor(design({}, { front: ['a'], back: ['b'] }));
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Back/ }), { button: 0 });
    await waitFor(() => expect(screen.getByTestId('canvas')).toHaveTextContent('back'));

    clickOrder();

    await waitFor(() => expect(mockPush).toHaveBeenCalled());
    expect(mockPictured).toEqual(['back']);
  });

  it('keeps the picture of an approved design that was not edited', async () => {
    renderEditor(design({ moderationStatus: 'APPROVED' }));

    clickOrder();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(PRODUCT_PAGE));
    expect(uploadMock).not.toHaveBeenCalled();
  });

  it('does not send a customer who left the editor to the product page', async () => {
    let finish: (value: { thumbnailUrl: string }) => void = () => {};
    uploadMock.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const editor = renderEditor();
    clickOrder();
    await waitFor(() => expect(uploadMock).toHaveBeenCalled());

    editor.unmount();
    await act(async () => finish({ thumbnailUrl: '/designs/design-1/thumbnail' }));

    expect(mockPush).not.toHaveBeenCalled();
  });

  it.each([
    ['was edited', design({ moderationStatus: 'APPROVED' }), true],
    ['has no picture', design({ moderationStatus: 'APPROVED', thumbnailUrl: null }), false],
  ])('takes a picture of an approved design that %s', async (_case, existing, edit) => {
    renderEditor(existing);
    if (edit) act(() => mockEdit('new'));

    clickOrder();

    await waitFor(() => expect(mockPush).toHaveBeenCalled());
    expect(uploadMock).toHaveBeenCalledTimes(1);
  });

  it('writes nothing to order an approved design that was not edited', async () => {
    renderEditor(design({ moderationStatus: 'APPROVED' }, { back: ['logo'] }));

    clickOrder();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(PRODUCT_PAGE));
    expect(updateMock).not.toHaveBeenCalled();
    expect(uploadMock).not.toHaveBeenCalled();
    expect(screen.getByTestId('canvas')).toHaveTextContent('front');
  });

  it('keeps the picture of a design approved while the workshop stayed open', async () => {
    renderEditor();
    act(() => mockEdit('new'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(orderLink()).toBeInTheDocument());
    updateMock.mockClear();
    jest.mocked(getDesign).mockResolvedValue(design({ moderationStatus: 'APPROVED' }));

    clickOrder();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(PRODUCT_PAGE));
    expect(updateMock).not.toHaveBeenCalled();
    expect(uploadMock).toHaveBeenCalledTimes(1);
  });

  it('renames an approved design without sending its drawing', async () => {
    renderEditor(design({ moderationStatus: 'APPROVED' }));
    fireEvent.change(screen.getByLabelText('Design name'), { target: { value: 'New name' } });

    clickOrder();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(PRODUCT_PAGE));
    expect(updateMock).toHaveBeenCalledWith('design-1', { name: 'New name' });
    expect(uploadMock).not.toHaveBeenCalled();
  });

  it('waits for the fonts before it saves', async () => {
    let arrive: () => void = () => {};
    mockFonts = new Promise<void>((resolve) => (arrive = resolve));
    renderEditor();

    clickOrder();
    await act(async () => {});
    expect(updateMock).not.toHaveBeenCalled();

    await act(async () => arrive());
    await waitFor(() => expect(mockPush).toHaveBeenCalled());
  });

  it('saves a text typed during the preparation', async () => {
    let finish: (value: { thumbnailUrl: string }) => void = () => {};
    uploadMock.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    renderEditor();
    clickOrder();
    await waitFor(() => expect(uploadMock).toHaveBeenCalledTimes(1));

    mockTyping = 'typed';
    await act(async () => finish({ thumbnailUrl: '/designs/design-1/thumbnail' }));

    await waitFor(() => expect(mockPush).toHaveBeenCalled());
    expect(sentTexts(1)).toEqual(['typed']);
    expect(uploadMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['the open side of a product with one side', 'front', { front: ['a'] }, 1],
    ['the open side', 'front', { front: ['a'] }, 2],
    ['the side that holds the artwork', 'back', { back: ['b'] }, 2],
  ])('gives up with a message when %s cannot be loaded', async (_case, failing, texts, sides) => {
    mockFailing.add(failing);
    renderEditor(design({}, texts), { ...context, views: context.views.slice(0, sides) });

    clickOrder();

    expect((await screen.findByRole('alert')).textContent).toMatch(
      /could not prepare your design for ordering/i
    );
    expect(orderLink()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('gives up after a while when a side never finishes loading', async () => {
    jest.useFakeTimers();
    mockHeld.add('front');
    renderEditor();

    clickOrder();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000);
    });

    expect(screen.getByRole('alert').textContent).toMatch(
      /could not prepare your design for ordering/i
    );
    expect(orderLink()).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('gives up after a while when a request never answers, and ignores a late answer', async () => {
    jest.useFakeTimers();
    let finish: (value: { thumbnailUrl: string }) => void = () => {};
    uploadMock.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderEditor();

    clickOrder();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000);
    });

    expect(screen.getByRole('alert').textContent).toMatch(
      /could not prepare your design for ordering/i
    );
    expect(orderLink()).toBeInTheDocument();
    await act(async () => {
      finish({ thumbnailUrl: '/designs/design-1/thumbnail' });
    });
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('gives up the order when a tab is clicked while a side loads', async () => {
    mockHeld.add('back');
    renderEditor(design({}, { back: ['logo'] }));
    clickOrder();
    await screen.findByText('Preparing your order…');

    fireEvent.mouseDown(screen.getByRole('tab', { name: /Front/ }), { button: 0 });

    await waitFor(() => expect(orderLink()).toBeInTheDocument());
    expect(mockPush).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it('holds the automatic save while a side loads', async () => {
    jest.useFakeTimers();
    mockHeld.add('front');
    renderEditor();
    act(() => mockEdit('new'));

    clickOrder();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });
    expect(updateMock).not.toHaveBeenCalled();

    await act(async () => {
      mockRelease();
      await jest.advanceTimersByTimeAsync(5000);
    });
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('orders a design whose name was emptied, without sending the empty name', async () => {
    renderEditor();
    fireEvent.change(screen.getByLabelText('Design name'), { target: { value: '  ' } });

    clickOrder();

    await waitFor(() => expect(mockPush).toHaveBeenCalled());
    expect(updateMock.mock.calls[0]![1].name).toBeUndefined();
  });

  it('keeps the keyboard focus while it prepares', async () => {
    uploadMock.mockReturnValue(new Promise(() => {}));
    renderEditor();
    const link = orderLink();
    link.focus();

    clickOrder();

    await screen.findByText('Preparing your order…');
    expect(document.activeElement).toBe(link);
    expect(link).toHaveAttribute('aria-disabled', 'true');
  });

  /** An approved design whose status takes a while to come back. */
  function renderSlowCheck() {
    const approved = design({ moderationStatus: 'APPROVED' });
    renderEditor(approved);
    let answer: () => void = () => {};
    jest
      .mocked(getDesign)
      .mockReturnValue(new Promise((resolve) => (answer = () => resolve(approved))));
    return () => act(async () => answer());
  }

  it.each([
    ['made', () => act(() => mockEdit('late'))],
    ['still being typed', () => (mockTyping = 'late')],
  ])('saves a change %s while the status is checked', async (_case, change) => {
    const answer = renderSlowCheck();
    clickOrder();
    change();

    await answer();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(PRODUCT_PAGE));
    expect(sentTexts(0)).toEqual(['late']);
    expect(uploadMock).toHaveBeenCalledTimes(1);
  });

  it('saves later a change made during a save, when the order then fails', async () => {
    jest.useFakeTimers();
    renderEditor();
    let saved: () => void = () => {};
    updateMock.mockReturnValueOnce(new Promise((resolve) => (saved = () => resolve(design()))));
    updateMock.mockRejectedValueOnce({ message: 'No network' });
    // The picture is slow: the held automatic save of the change comes and goes meanwhile.
    uploadMock.mockReturnValueOnce(
      new Promise((resolve) => setTimeout(() => resolve({ thumbnailUrl: '/t' }), 5000))
    );
    clickOrder();
    await act(async () => {});
    act(() => mockEdit('during'));
    await act(async () => {
      saved();
      await jest.advanceTimersByTimeAsync(5000);
    });
    expect(screen.getByRole('alert')).toBeInTheDocument();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(3000);
    });

    expect(updateMock).toHaveBeenCalledTimes(3);
    expect(sentTexts(2)).toEqual(['during']);
  });

  it('saves a change made during a manual Save before it orders', async () => {
    renderEditor();
    jest.mocked(getDesign).mockResolvedValue(design({ moderationStatus: 'APPROVED' }));
    let saved: () => void = () => {};
    updateMock.mockReturnValueOnce(new Promise((resolve) => (saved = () => resolve(design()))));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    act(() => mockEdit('during'));
    await act(async () => saved());
    await waitFor(() => expect(orderLink()).toBeInTheDocument());

    clickOrder();

    await waitFor(() => expect(mockPush).toHaveBeenCalled());
    expect(sentTexts(1)).toEqual(['during']);
  });

  it.each([
    ['its status cannot be read', () => jest.mocked(getDesign).mockRejectedValue(new Error('x'))],
    ['its new name cannot be saved', () => updateMock.mockRejectedValue(new Error('x'))],
  ])('keeps an approved design in the workshop when %s', async (_case, fail) => {
    renderEditor(design({ moderationStatus: 'APPROVED' }));
    fail();
    fireEvent.change(screen.getByLabelText('Design name'), { target: { value: 'New name' } });

    clickOrder();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
    expect(uploadMock).not.toHaveBeenCalled();
  });

  it('gives up when the design keeps changing', async () => {
    let edits = 0;
    uploadMock.mockImplementation(async () => {
      act(() => mockEdit(`edit ${(edits += 1)}`));
      return { thumbnailUrl: '/t' };
    });
    renderEditor();

    clickOrder();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(uploadMock).toHaveBeenCalledTimes(3);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('stays on the side being saved when a tab is clicked', async () => {
    uploadMock.mockReturnValue(new Promise(() => {}));
    renderEditor();
    clickOrder();
    await waitFor(() => expect(uploadMock).toHaveBeenCalled());

    fireEvent.mouseDown(screen.getByRole('tab', { name: /Back/ }), { button: 0 });

    expect(screen.getByTestId('canvas')).toHaveTextContent('front');
    expect(screen.getByText('Preparing your order…')).toBeInTheDocument();
  });

  it('announces the preparation without announcing the link itself', async () => {
    uploadMock.mockReturnValue(new Promise(() => {}));
    renderEditor();
    const region = () => document.querySelector('[aria-live="polite"]');
    expect(region()).toBeEmptyDOMElement();
    expect(region()).not.toContainElement(orderLink());

    clickOrder();

    await waitFor(() => expect(region()).toHaveTextContent('Preparing your design'));
  });
});
