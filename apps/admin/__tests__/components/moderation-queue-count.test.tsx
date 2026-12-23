/** TTW-391: the number of items waiting, next to the Designs and Media tabs. */
import { act, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ModerationQueueCount } from '@/components/moderation-queue-count';
import { apiClient } from '@/lib/api';

jest.mock('@/lib/api', () => ({ apiClient: { get: jest.fn() } }));
const get = jest.mocked(apiClient.get);

function show(href: string) {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <ModerationQueueCount href={href} />
    </QueryClientProvider>
  );
}

const totals = (pending: number, flagged: number) =>
  get.mockImplementation(async (url: string) => ({
    total: url.includes('status=FLAGGED') ? flagged : pending,
  }));

beforeEach(() => get.mockReset());

describe('ModerationQueueCount', () => {
  it('adds the pending and the flagged items of the designs queue', async () => {
    totals(3, 2);
    show('/admin/moderation/designs');
    expect(await screen.findByText('5')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(expect.stringContaining('/admin/designs?'));
    expect(get).toHaveBeenCalledWith(expect.stringContaining('limit=1'));
  });

  it('counts the media queue from its own endpoint', async () => {
    totals(1, 0);
    show('/admin/moderation/media');
    expect(await screen.findByText('1')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(expect.stringContaining('/admin/media?'));
  });

  it('shows nothing when no item waits', async () => {
    totals(0, 0);
    const { container } = show('/admin/moderation/designs');
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    await act(async () => {}); // let both answers settle before looking
    expect(container).toBeEmptyDOMElement();
  });

  it('shows nothing, and no error, when the count cannot be read', async () => {
    get.mockRejectedValue(new Error('boom'));
    const { container } = show('/admin/moderation/media');
    await waitFor(() => expect(get).toHaveBeenCalled());
    await act(async () => {}); // let the failure settle before looking
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does not ask for a count on the tabs that have none', () => {
    const { container } = show('/admin/moderation/campaigns');
    expect(get).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps the number out of the tab name', async () => {
    totals(4, 0);
    show('/admin/moderation/designs');
    expect(await screen.findByText('4')).toHaveAttribute('aria-hidden', 'true');
  });
});
