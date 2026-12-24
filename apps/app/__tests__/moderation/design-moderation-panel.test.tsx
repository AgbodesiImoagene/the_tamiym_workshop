/**
 * TTW-393: the owner sees why a design was rejected or flagged, can appeal, follow and withdraw.
 * Only the HTTP client is mocked; the panel, dialog, form and schema are the real ones.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DesignModerationPanel } from '@/components/design-moderation-panel';
import { apiClient } from '@/lib/api';
import type { DesignModeration } from '@/lib/designs';

jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  apiClient: { get: jest.fn(), post: jest.fn() },
}));
const post = apiClient.post as jest.Mock;

const base: DesignModeration = {
  decisionId: 'dec1',
  outcome: 'REJECTED',
  customerExplanation: 'Your content was rejected under our content policy.',
  decidedAt: '2026-12-20T10:00:00.000Z',
  appealableUntil: '2027-01-03T10:00:00.000Z',
  canAppeal: true,
  appeal: null,
};

function show(moderation: DesignModeration | null | undefined) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = jest.spyOn(client, 'invalidateQueries');
  render(
    <QueryClientProvider client={client}>
      <DesignModerationPanel designName="Tee" moderation={moderation} />
    </QueryClientProvider>
  );
  return { invalidate };
}

beforeEach(() => jest.clearAllMocks());

describe('DesignModerationPanel', () => {
  it('shows nothing when there is nothing to act on or follow', () => {
    show(null);
    expect(screen.queryByText(/appeal/i)).toBeNull();
    show(undefined);
    expect(screen.queryByText(/appeal/i)).toBeNull();
  });

  it('shows the reason and an Appeal button for a rejected design', () => {
    show(base);
    expect(screen.getByText(base.customerExplanation as string)).toBeInTheDocument();
    expect(screen.getByText(/appeal until/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Appeal' })).toBeEnabled();
  });

  it('asks for a message and sends nothing without one', async () => {
    const user = userEvent.setup();
    show(base);
    await user.click(screen.getByRole('button', { name: 'Appeal' }));
    await user.click(screen.getByRole('button', { name: 'Send appeal' }));
    expect(await screen.findByText(/write a message/i)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('refuses a message over 2000 characters', async () => {
    const user = userEvent.setup();
    show(base);
    await user.click(screen.getByRole('button', { name: 'Appeal' }));
    await user.click(screen.getByLabelText(/your message/i));
    await user.paste('a'.repeat(2001));
    await user.click(screen.getByRole('button', { name: 'Send appeal' }));
    expect(await screen.findByText(/at most 2000/i)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('sends the appeal once, closes the dialog and refreshes the designs', async () => {
    const user = userEvent.setup();
    let release: (v: unknown) => void = () => {};
    post.mockReturnValue(new Promise((r) => (release = r)));
    const { invalidate } = show(base);
    await user.click(screen.getByRole('button', { name: 'Appeal' }));
    await user.click(screen.getByLabelText(/your message/i));
    await user.paste('  This artwork is school-safe.  ');
    const send = screen.getByRole('button', { name: 'Send appeal' });
    await user.click(send);
    await user.click(send); // double click while sending
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith('/moderation/appeals', {
      decisionId: 'dec1',
      statement: 'This artwork is school-safe.',
    });
    release({ id: 'ap1', status: 'PENDING' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['my-designs'] });
  });

  it('keeps the dialog and says why when the API refuses', async () => {
    const user = userEvent.setup();
    post.mockRejectedValue({ statusCode: 409, message: 'An active appeal already exists' });
    show(base);
    await user.click(screen.getByRole('button', { name: 'Appeal' }));
    await user.click(screen.getByLabelText(/your message/i));
    await user.paste('Please look again.');
    await user.click(screen.getByRole('button', { name: 'Send appeal' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/already/i);
    expect(screen.getByRole('button', { name: 'Send appeal' })).toBeEnabled();
  });

  it('follows a pending appeal and lets the owner withdraw it after a confirmation', async () => {
    const user = userEvent.setup();
    post.mockResolvedValue({ id: 'ap1', status: 'WITHDRAWN' });
    const { invalidate } = show({
      ...base,
      canAppeal: false,
      appeal: { id: 'ap1', status: 'PENDING', createdAt: '2026-12-21T10:00:00.000Z' },
    });
    expect(screen.queryByRole('button', { name: 'Appeal' })).toBeNull();
    expect(screen.getByText(/waiting for review/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Withdraw appeal' }));
    expect(post).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Withdraw' }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/moderation/appeals/ap1/withdraw'));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['my-designs'] }));
  });

  it('says so when the appeal was resolved meanwhile and cannot be withdrawn', async () => {
    const user = userEvent.setup();
    post.mockRejectedValue({ statusCode: 400, message: 'Only PENDING appeals can be withdrawn' });
    show({
      ...base,
      canAppeal: false,
      appeal: { id: 'ap1', status: 'PENDING', createdAt: '2026-12-21T10:00:00.000Z' },
    });
    await user.click(screen.getByRole('button', { name: 'Withdraw appeal' }));
    await user.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only PENDING appeals can be withdrawn'
    );
  });

  it('says the window is closed, with no Appeal button', () => {
    show({ ...base, canAppeal: false, appealableUntil: '2026-12-01T10:00:00.000Z' });
    expect(screen.getByText(/appeal window closed/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Appeal' })).toBeNull();
  });

  it('reports an upheld appeal as final, with nothing left to do (TTW-393)', () => {
    show({
      ...base,
      canAppeal: false,
      appeal: { id: 'ap1', status: 'UPHELD', createdAt: '2026-12-21T10:00:00.000Z' },
    });
    expect(screen.getByText(/we kept our decision/i)).toBeInTheDocument();
    expect(screen.getByText(/this decision is final/i)).toBeInTheDocument();
    expect(screen.queryByText(/window closed/i)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('reports an accepted appeal with the explanation, and nothing to act on', () => {
    show({
      ...base,
      outcome: 'APPROVED',
      customerExplanation: 'We looked again and approved your design.',
      canAppeal: false,
      appeal: { id: 'ap1', status: 'OVERTURNED', createdAt: '2026-12-21T10:00:00.000Z' },
    });
    expect(screen.getByText(/your appeal was accepted/i)).toBeInTheDocument();
    expect(screen.getByText('We looked again and approved your design.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('reports a withdrawn appeal and allows a new one', () => {
    show({
      ...base,
      appeal: { id: 'ap1', status: 'WITHDRAWN', createdAt: '2026-12-21T10:00:00.000Z' },
    });
    expect(screen.getByText(/you withdrew your appeal/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Appeal' })).toBeEnabled();
  });
});
