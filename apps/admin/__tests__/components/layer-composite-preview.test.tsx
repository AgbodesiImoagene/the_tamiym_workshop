/** TTW-383: the preview and the editor use the same square frame as the customer workshop. */
import { render, screen } from '@testing-library/react';
import { LayerCompositePreview } from '@/components/workshop/LayerCompositePreview';
import { PrintAreaEditor } from '@/components/workshop/PrintAreaEditor';
import type { PrintArea, TemplateLayer } from '@/lib/products';

const layer = {
  id: 'l1',
  key: 'base',
  zIndex: 0,
  opacity: 1,
  blendMode: 'NORMAL',
  imageUrl: 'https://example.com/base.png',
} as unknown as TemplateLayer;
const area = { x: 0.2, y: 0.1, width: 0.5, height: 0.4 } as PrintArea;

describe('LayerCompositePreview frame', () => {
  it('is a square frame and stretches layers like the workshop canvas', () => {
    render(<LayerCompositePreview layers={[layer]} printArea={area} />);
    const img = screen.getByRole('img');
    expect(img.className).toContain('object-fill');
    const frame = img.parentElement as HTMLElement;
    expect(frame.className).toContain('aspect-square');
    expect(frame.style.height).toBe('');
  });

  it('draws the print area as fractions of that frame', () => {
    render(<LayerCompositePreview layers={[layer]} printArea={area} />);
    const overlay = screen.getByText('Print area').parentElement as HTMLElement;
    expect(overlay.style.left).toBe('20%');
    expect(overlay.style.width).toBe('50%');
  });
});

describe('PrintAreaEditor frame', () => {
  it('is square too, so both show the same rectangle', () => {
    render(
      <PrintAreaEditor
        baseImageUrl="https://example.com/b.png"
        printArea={area}
        onSave={jest.fn()}
      />
    );
    const img = screen.getByAltText('Product base');
    expect(img.className).toContain('object-fill');
    const frame = img.parentElement?.parentElement as HTMLElement;
    expect(frame.style.paddingTop).toBe('100%');
  });
});
