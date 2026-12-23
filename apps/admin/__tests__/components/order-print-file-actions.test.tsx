/** TTW-384: the print file of each face on the admin order page: download it, or print it. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OrderPrintFiles } from '@/components/order-print-files';
import { apiFetch } from '@/lib/api';
import type { PrintFiles } from '@/lib/print-files';

jest.mock('@/lib/api', () => ({
  apiClient: { get: jest.fn() },
  apiFetch: jest.fn(),
}));

const fetchMock = jest.mocked(apiFetch);

const files = (overrides: Partial<PrintFiles['views'][number]> = {}): PrintFiles => ({
  designName: 'Team shirt',
  capturedAt: '2026-12-23T10:00:00.000Z',
  views: [
    {
      key: 'front',
      displayName: 'Front',
      sortOrder: 0,
      productViewId: 'pv-front',
      printArea: null,
      layers: [],
      printFile: { sha256: 'a'.repeat(64), width: 1200, height: 1000 },
      printFilePath: '/admin/orders/items/item-1/print-files/front',
      ...overrides,
    },
  ],
});

const png = () => new Blob(['png'], { type: 'image/png' });
const okResponse = () => new Response(png(), { status: 200 }) as unknown as Response;

let clicked: HTMLAnchorElement[] = [];
let printed: jest.Mock;

beforeAll(() => {
  Object.defineProperty(URL, 'createObjectURL', {
    value: jest.fn(() => 'blob:print-1'),
    writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', { value: jest.fn(), writable: true });
});

beforeEach(() => {
  jest.clearAllMocks();
  // A print frame removes itself after printing; a test must not inherit the previous one.
  document.querySelectorAll('iframe[data-print-frame]').forEach((frame) => frame.remove());
  clicked = [];
  printed = jest.fn();
  jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    clicked.push(this);
  });
  jest
    .spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get')
    .mockReturnValue({ focus: jest.fn(), print: printed } as unknown as Window);
  fetchMock.mockResolvedValue({ ok: true, status: 200, blob: async () => png() } as Response);
});

afterEach(() => jest.restoreAllMocks());

describe('print file of a face (TTW-384)', () => {
  it('offers Download and Print for a face that has a print file', () => {
    render(<OrderPrintFiles printFiles={files()} />);
    expect(screen.getByRole('button', { name: 'Download print file (Front)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Print (Front)' })).toBeInTheDocument();
  });

  it('downloads the PNG through the admin session, named after the face', async () => {
    render(<OrderPrintFiles printFiles={files()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Download print file (Front)' }));

    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(fetchMock).toHaveBeenCalledWith('/admin/orders/items/item-1/print-files/front');
    expect(clicked[0].download).toBe('print-file-front.png');
    expect(clicked[0].href).toBe('blob:print-1');
  });

  it('prints it from the site: a hidden frame holding the picture, then the print dialog', async () => {
    render(<OrderPrintFiles printFiles={files()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Print (Front)' }));

    const frame = await waitFor(() => {
      const found = document.querySelector('iframe[data-print-frame]');
      expect(found).not.toBeNull();
      return found as HTMLIFrameElement;
    });
    expect(frame.srcdoc).toContain('blob:print-1');
    expect(frame.getAttribute('aria-hidden')).toBe('true');
    await act(async () => {
      frame.dispatchEvent(new Event('load'));
    });
    expect(printed).toHaveBeenCalledTimes(1);
  });

  it('says so, and prints nothing, when the file cannot be fetched', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404, blob: async () => png() } as Response);
    render(<OrderPrintFiles printFiles={files()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Print (Front)' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not get the print file.');
    expect(document.querySelector('iframe[data-print-frame]')).toBeNull();
    expect(printed).not.toHaveBeenCalled();
  });

  it('refuses a body that is not a PNG', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      blob: async () => new Blob(['<svg/>'], { type: 'image/svg+xml' }),
    } as Response);
    render(<OrderPrintFiles printFiles={files()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Download print file (Front)' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(clicked).toHaveLength(0);
  });

  it('says there is no print file for a face placed before print files, with no buttons', () => {
    render(<OrderPrintFiles printFiles={files({ printFile: undefined, printFilePath: null })} />);
    expect(screen.getByText('No print file was recorded for this side.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Print \(Front\)/ })).not.toBeInTheDocument();
  });

  it('never fetches an address outside the admin print file paths', async () => {
    render(<OrderPrintFiles printFiles={files({ printFilePath: 'https://evil.example/x.png' })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Download print file (Front)' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
