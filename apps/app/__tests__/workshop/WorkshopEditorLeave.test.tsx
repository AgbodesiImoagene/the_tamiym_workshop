/** TTW-291: leaving the workshop with work that "Save" has not kept asks first. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TooltipProvider } from '@tamiym/ui';
import WorkshopEditor from '@/components/workshop/WorkshopEditor';
import { mayLeave } from '@/lib/leave-guard';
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

let mockEdit: () => void = () => {};
/** A text being typed: the canvas reports it only when the editing ends. */
let mockTyping = false;

jest.mock('next/dynamic', () => () => {
  const { useEffect: useMounted } = jest.requireActual<typeof import('react')>('react');
  function FakeCanvas(props: {
    onLayersChange: (json: unknown) => void;
    onHistoryChange: (state: { canUndo: boolean; canRedo: boolean }) => void;
    onReadyChange: (ready: boolean) => void;
    controlRef: { current: unknown };
  }) {
    const { onLayersChange, onHistoryChange, onReadyChange, controlRef } = props;
    mockEdit = () => {
      onLayersChange({ objects: [{ type: 'i-text', text: 'changed' }] });
      onHistoryChange({ canUndo: true, canRedo: false });
    };
    useMounted(() => {
      controlRef.current = {
        finishTextEditing: () => {
          if (!mockTyping) return;
          mockTyping = false;
          mockEdit();
        },
        toDataURL: () => 'data:image/webp;base64,AAAA',
      };
      onReadyChange(true);
    }, []);
    return <div data-testid="canvas" />;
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

const context: WorkshopContext = {
  product: { id: 'prod-1', name: 'Classic Tee', slug: 'classic-tee', options: [] },
  views: [
    {
      id: 'view-front',
      key: 'front',
      displayName: 'Front',
      sortOrder: 0,
      isDesignable: true,
      isDefault: true,
      printArea: null,
      templateLayers: [],
      effects: [],
    },
  ],
};

const saved = {
  id: 'design-1',
  productId: 'prod-1',
  name: 'Old design',
  thumbnailUrl: '/designs/design-1/thumbnail',
  moderationStatus: 'PENDING',
  designData: { version: 1, productId: 'prod-1', views: {} },
} as unknown as Design;

const confirmMock = jest.fn();

/** The editor beside a link of the page around it, as the sidebar is. */
function renderEditor(existing: Design | null = saved) {
  return render(
    <TooltipProvider>
      <a href="/dashboard">Home</a>
      <a href="/dashboard" target="_blank" rel="noreferrer">
        Home in a new tab
      </a>
      <a href="#help">Help</a>
      <a href="https://example.com/">Elsewhere</a>
      <WorkshopEditor workshopContext={context} existingDesign={existing ?? undefined} />
    </TooltipProvider>
  );
}

/** Whether a click on the link went on to the page: false when the customer was kept. */
function follow(name: string, init: Record<string, unknown> = {}) {
  const link = screen.getByRole('link', { name });
  let reached: boolean | undefined;
  const watch = (event: Event) => {
    reached = !event.defaultPrevented;
    event.preventDefault(); // jsdom cannot navigate
  };
  link.addEventListener('click', watch);
  fireEvent.click(link, init);
  link.removeEventListener('click', watch);
  return reached === true;
}

function unload() {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

const BACK_ARROW = 'Back to Design Workshop';

describe('leaving the Design Workshop (TTW-291)', () => {
  const realConfirm = window.confirm;
  beforeEach(() => {
    jest.clearAllMocks();
    mockTyping = false;
    confirmMock.mockReturnValue(false);
    window.confirm = confirmMock;
    jest.mocked(updateDesign).mockResolvedValue(saved);
    jest.mocked(uploadThumbnail).mockResolvedValue({ thumbnailUrl: '/t' });
    global.fetch = jest.fn().mockResolvedValue({ blob: async () => new Blob(['x']) });
  });
  afterEach(() => {
    window.confirm = realConfirm;
    jest.useRealTimers();
  });

  it('asks nothing when nothing changed', () => {
    renderEditor();

    expect(follow('Home')).toBe(true);
    expect(unload()).toBe(false);
    expect(mayLeave()).toBe(true);
    expect(confirmMock).not.toHaveBeenCalled();
  });

  it.each(['Home', BACK_ARROW])('keeps a customer who cancels on "%s"', (name) => {
    renderEditor();
    act(() => mockEdit());

    expect(follow(name)).toBe(false);
    expect(confirmMock).toHaveBeenCalledTimes(1);
    expect(confirmMock.mock.calls[0]![0]).toMatch(/not saved/i);
  });

  it('lets a customer who confirms leave, and saves nothing', () => {
    renderEditor();
    act(() => mockEdit());
    confirmMock.mockReturnValue(true);

    expect(follow('Home')).toBe(true);
    expect(updateDesign).not.toHaveBeenCalled();
  });

  it('drops the waiting automatic save of a customer who leaves', async () => {
    jest.useFakeTimers();
    renderEditor();
    act(() => mockEdit());
    confirmMock.mockReturnValue(true);

    follow('Home');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });

    expect(updateDesign).not.toHaveBeenCalled();
  });

  it('keeps the automatic save of a customer who stays', async () => {
    jest.useFakeTimers();
    renderEditor();
    act(() => mockEdit());

    follow('Home');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });

    expect(updateDesign).toHaveBeenCalledTimes(1);
  });

  it('asks nothing after an approved design was renamed on the way to its order', async () => {
    jest.mocked(getDesign).mockResolvedValue({ ...saved, moderationStatus: 'APPROVED' });
    renderEditor();
    fireEvent.change(screen.getByLabelText('Design name'), { target: { value: 'New name' } });

    fireEvent.click(screen.getByRole('link', { name: 'Order this design' }));
    await waitFor(() => expect(updateDesign).toHaveBeenCalled());
    await act(async () => {});

    expect(follow('Home')).toBe(true);
    expect(confirmMock).not.toHaveBeenCalled();
  });

  it('gives up the order being prepared when the customer leaves', async () => {
    let finish: () => void = () => {};
    jest
      .mocked(uploadThumbnail)
      .mockReturnValue(new Promise((resolve) => (finish = () => resolve({ thumbnailUrl: '/t' }))));
    renderEditor();
    act(() => mockEdit());
    fireEvent.click(screen.getByRole('link', { name: 'Order this design' }));
    await waitFor(() => expect(uploadThumbnail).toHaveBeenCalled());
    confirmMock.mockReturnValue(true);

    follow('Home');
    await act(async () => finish());

    expect(mockPush).not.toHaveBeenCalled();
  });

  it('asks the browser to warn before a reload or a closed tab', () => {
    renderEditor();
    act(() => mockEdit());

    expect(unload()).toBe(true);
  });

  it('asks for the sign-out button too', () => {
    renderEditor();
    act(() => mockEdit());

    expect(mayLeave()).toBe(false);
    confirmMock.mockReturnValue(true);
    expect(mayLeave()).toBe(true);
  });

  it('asks nothing after "Save"', async () => {
    renderEditor();
    act(() => mockEdit());

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(uploadThumbnail).toHaveBeenCalled());
    await act(async () => {});

    expect(follow('Home')).toBe(true);
    expect(unload()).toBe(false);
    expect(confirmMock).not.toHaveBeenCalled();
  });

  it('still asks when "Save" could not send the picture', async () => {
    jest.mocked(uploadThumbnail).mockRejectedValue(new Error('storage'));
    renderEditor();
    act(() => mockEdit());

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(uploadThumbnail).toHaveBeenCalled());
    await act(async () => {});

    expect(follow('Home')).toBe(false);
  });

  it('still asks after an automatic save, which takes no picture', async () => {
    jest.useFakeTimers();
    renderEditor();
    act(() => mockEdit());
    await act(async () => {
      await jest.advanceTimersByTimeAsync(3000);
    });
    expect(updateDesign).toHaveBeenCalled();

    expect(follow('Home')).toBe(false);
  });

  it('asks for a new name that was not saved, and not once it is', async () => {
    renderEditor();
    fireEvent.change(screen.getByLabelText('Design name'), { target: { value: 'New name' } });
    expect(follow('Home')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(uploadThumbnail).toHaveBeenCalled());
    await act(async () => {});

    expect(follow('Home')).toBe(true);
  });

  it('counts a text still being typed', () => {
    renderEditor();
    mockTyping = true;

    expect(follow('Home')).toBe(false);
  });

  it('asks for a new design with artwork, never saved', () => {
    renderEditor(null);
    expect(follow('Home')).toBe(true);

    act(() => mockEdit());

    expect(follow('Home')).toBe(false);
  });

  it.each([
    ['a click for a new tab', 'Home', { metaKey: true }],
    ['a link that opens a new tab', 'Home in a new tab', {}],
    ['an anchor of the same page', 'Help', {}],
    // Another site unloads the page: the browser's own warning covers it.
    ['another site', 'Elsewhere', {}],
  ])('does not ask for %s', (_case, name, init) => {
    renderEditor();
    act(() => mockEdit());

    expect(follow(name, init)).toBe(true);
    expect(confirmMock).not.toHaveBeenCalled();
  });

  it('does not ask for "Order this design", which saves first', () => {
    jest.mocked(updateDesign).mockReturnValue(new Promise(() => {}));
    renderEditor();
    act(() => mockEdit());

    fireEvent.click(screen.getByRole('link', { name: 'Order this design' }));

    expect(confirmMock).not.toHaveBeenCalled();
    expect(screen.getByText('Preparing your order…')).toBeInTheDocument();
  });

  it('asks nothing once the workshop is closed', () => {
    const editor = renderEditor();
    act(() => mockEdit());
    editor.unmount();

    expect(unload()).toBe(false);
    expect(mayLeave()).toBe(true);
  });

  describe('with the browser back and forward buttons', () => {
    const navigation = new EventTarget();
    beforeEach(() => Object.assign(window, { navigation }));
    afterEach(() => Reflect.deleteProperty(window, 'navigation'));

    function traverse(over: Record<string, unknown> = {}) {
      const event = Object.assign(new Event('navigate', { cancelable: true }), {
        navigationType: 'traverse',
        destination: { sameDocument: true },
        ...over,
      });
      navigation.dispatchEvent(event);
      return event.defaultPrevented;
    }

    it('keeps a customer who cancels', () => {
      renderEditor();
      act(() => mockEdit());

      expect(traverse()).toBe(true);
    });

    it.each([
      ['a change of page by the app itself', { navigationType: 'push' }],
      ['a page the browser reloads', { destination: { sameDocument: false } }],
    ])('does not ask for %s', (_case, over) => {
      renderEditor();
      act(() => mockEdit());

      expect(traverse(over)).toBe(false);
      expect(confirmMock).not.toHaveBeenCalled();
    });
  });
});
