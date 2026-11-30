/**
 * TTW-284: a side added to a product after a design was saved is not in that design. What the
 * customer adds there must be saved against the product view, or the server records no view for it.
 */
import { useEffect } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TooltipProvider } from '@tamiym/ui';
import WorkshopEditor from '@/components/workshop/WorkshopEditor';
import { updateDesign, type Design, type WorkshopContext } from '@/lib/designs';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

// True until the typed text has been reported; set again before each test.
let mockTyping = true;

// A canvas that reports one text layer for whichever side it shows. A text is being typed on the
// front: it is reported once, when the editor asks the canvas to finish.
jest.mock('next/dynamic', () => () => {
  function FakeCanvas(props: {
    viewKey: string;
    onLayersChange: (json: unknown) => void;
    controlRef: { current: unknown };
  }) {
    const { viewKey, onLayersChange, controlRef } = props;
    useEffect(() => {
      onLayersChange({ objects: [{ type: 'i-text', text: viewKey }] });
      // eslint-disable-next-line react-hooks/exhaustive-deps -- once per side, as a load does
    }, [viewKey]);
    useEffect(() => {
      controlRef.current = {
        finishTextEditing: () => {
          if (!mockTyping || viewKey !== 'front') return;
          mockTyping = false;
          onLayersChange({ objects: [{ type: 'i-text', text: 'front typed' }] });
        },
      };
    });
    return <div data-testid="canvas" />;
  }
  return FakeCanvas;
});

jest.mock('@/components/workshop/SharePanel', () => () => null);

jest.mock('@/lib/designs', () => ({
  createDesign: jest.fn(),
  updateDesign: jest.fn().mockResolvedValue({ id: 'design-1' }),
  uploadThumbnail: jest.fn(),
  uploadDesignAsset: jest.fn(),
  designAssetFileUrl: (id: string) => `/files/${id}`,
}));

const side = (id: string, key: string, displayName: string, sortOrder: number) => ({
  id,
  key,
  displayName,
  sortOrder,
  isDesignable: true,
  isDefault: sortOrder === 0,
  printArea: null,
  templateLayers: [],
  effects: [],
});

const context: WorkshopContext = {
  product: { id: 'prod-1', name: 'Classic Tee', slug: 'classic-tee', options: [] },
  views: [side('view-1', 'front', 'Front', 0), side('view-2', 'back', 'Back', 1)],
};

/** Saved when the product only had a front. */
const savedDesign = {
  id: 'design-1',
  name: 'Old design',
  designData: {
    version: 1,
    productId: 'prod-1',
    views: {
      front: {
        productViewId: 'view-1',
        fabricJson: { objects: [] },
        isUsed: false,
        layerCount: 0,
      },
    },
  },
} as unknown as Design;

describe('WorkshopEditor saving a side the design did not hold (TTW-284)', () => {
  beforeEach(() => {
    mockTyping = true;
  });

  it('saves it against its product view, next to the side already there', async () => {
    render(
      <TooltipProvider>
        <WorkshopEditor workshopContext={context} existingDesign={savedDesign} />
      </TooltipProvider>
    );

    await userEvent.setup().click(screen.getByRole('tab', { name: /Back/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(updateDesign).toHaveBeenCalled());
    const [, sent] = jest.mocked(updateDesign).mock.calls.at(-1)!;
    expect(sent.designData?.views.back).toMatchObject({
      productViewId: 'view-2',
      isUsed: true,
      layerCount: 1,
    });
    expect(sent.designData?.views.front).toMatchObject({ productViewId: 'view-1' });
  });

  it('keeps the text still being typed on the side the customer leaves', async () => {
    render(
      <TooltipProvider>
        <WorkshopEditor workshopContext={context} existingDesign={savedDesign} />
      </TooltipProvider>
    );

    await userEvent.setup().click(screen.getByRole('tab', { name: /Back/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(updateDesign).toHaveBeenCalled());
    const [, sent] = jest.mocked(updateDesign).mock.calls.at(-1)!;
    expect(sent.designData?.views.front.fabricJson.objects).toEqual([
      expect.objectContaining({ text: 'front typed' }),
    ]);
    expect(sent.designData?.views.back.fabricJson.objects).toEqual([
      expect.objectContaining({ text: 'back' }),
    ]);
  });
});
