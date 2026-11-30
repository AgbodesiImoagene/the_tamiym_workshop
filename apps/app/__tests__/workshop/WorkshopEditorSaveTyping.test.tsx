/**
 * TTW-285: a text being typed on the canvas is reported only when the editing ends. A manual Save
 * ends it and sends what the canvas shows; the auto-save leaves the customer typing.
 */
import { useEffect } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TooltipProvider } from '@tamiym/ui';
import WorkshopEditor from '@/components/workshop/WorkshopEditor';
import { createDesign, updateDesign, type Design, type WorkshopContext } from '@/lib/designs';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

const mockFinishTextEditing = jest.fn();
let mockReport: (text: string) => void = () => {};

// A canvas holding the text "old" while the customer is retyping it as "typed".
jest.mock('next/dynamic', () => () => {
  function FakeCanvas(props: {
    onLayersChange: (json: unknown) => void;
    controlRef: { current: unknown };
  }) {
    const { onLayersChange, controlRef } = props;
    useEffect(() => {
      mockReport = (text) => onLayersChange({ objects: [{ type: 'i-text', text }] });
      controlRef.current = {
        finishTextEditing: () => {
          mockFinishTextEditing();
          mockReport('typed');
        },
      };
    });
    return <div data-testid="canvas" />;
  }
  return FakeCanvas;
});

jest.mock('@/components/workshop/SharePanel', () => () => null);

jest.mock('@/lib/designs', () => ({
  createDesign: jest.fn().mockResolvedValue({ id: 'design-1' }),
  updateDesign: jest.fn().mockResolvedValue({ id: 'design-1' }),
  uploadThumbnail: jest.fn(),
  uploadDesignAsset: jest.fn(),
  designAssetFileUrl: (id: string) => `/files/${id}`,
}));

const context: WorkshopContext = {
  product: { id: 'prod-1', name: 'Classic Tee', slug: 'classic-tee', options: [] },
  views: [
    {
      id: 'view-1',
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

const savedDesign = {
  id: 'design-1',
  name: 'Old design',
  designData: {
    version: 1,
    productId: 'prod-1',
    views: {
      front: {
        productViewId: 'view-1',
        fabricJson: { objects: [{ type: 'i-text', text: 'old' }] },
        isUsed: true,
        layerCount: 1,
      },
    },
  },
} as unknown as Design;

function renderEditor(existingDesign?: Design) {
  return render(
    <TooltipProvider>
      <WorkshopEditor workshopContext={context} existingDesign={existingDesign} />
    </TooltipProvider>
  );
}

const typedFront = expect.objectContaining({
  designData: expect.objectContaining({
    views: expect.objectContaining({
      front: expect.objectContaining({
        fabricJson: { objects: [expect.objectContaining({ text: 'typed' })] },
      }),
    }),
  }),
});

describe('WorkshopEditor saving a text being typed (TTW-285)', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.useRealTimers());

  it('sends the typed text when a new design is saved', async () => {
    renderEditor();
    act(() => mockReport('old'));

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(createDesign).toHaveBeenCalled());
    expect(createDesign).toHaveBeenCalledWith(typedFront);
  });

  it('sends the typed text when an existing design is saved', async () => {
    renderEditor(savedDesign);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(updateDesign).toHaveBeenCalled());
    expect(updateDesign).toHaveBeenCalledWith('design-1', typedFront);
  });

  it('auto-saves what was reported and does not end the typing', async () => {
    jest.useFakeTimers();
    renderEditor(savedDesign);
    act(() => mockReport('reported'));

    await act(async () => {
      await jest.advanceTimersByTimeAsync(3000);
    });

    expect(mockFinishTextEditing).not.toHaveBeenCalled();
    expect(updateDesign).toHaveBeenCalledTimes(1);
    expect(jest.mocked(updateDesign).mock.calls[0][1].designData?.views.front).toMatchObject({
      fabricJson: { objects: [{ text: 'reported' }] },
    });
  });
});
