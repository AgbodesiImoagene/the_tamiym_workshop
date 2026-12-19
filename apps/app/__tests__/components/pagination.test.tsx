/** TTW-354: the shared `Pagination` footer and page helpers (`@tamiym/ui`). */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Pagination, buildPageQuery, clampPage, parsePageParam } from '@tamiym/ui';

function renderPager(props: Partial<React.ComponentProps<typeof Pagination>> = {}) {
  const onPageChange = jest.fn();
  render(
    <Pagination
      label="Orders"
      page={2}
      totalPages={3}
      total={25}
      limit={10}
      noun="order"
      onPageChange={onPageChange}
      {...props}
    />
  );
  return { onPageChange, user: userEvent.setup() };
}

describe('Pagination', () => {
  it('names the landmark and shows the row range and the page', () => {
    renderPager();
    expect(screen.getByRole('navigation', { name: 'Orders pagination' })).toBeInTheDocument();
    expect(screen.getByText('11–20 of 25 orders · Page 2 of 3')).toBeInTheDocument();
  });

  it('uses the singular for one row and shows a short last page', () => {
    renderPager({ page: 1, totalPages: 1, total: 1 });
    expect(screen.getByText('1–1 of 1 order · Page 1 of 1')).toBeInTheDocument();
  });

  it('uses an irregular plural when given', () => {
    renderPager({ noun: 'category', nounPlural: 'categories' });
    expect(screen.getByText('11–20 of 25 categories · Page 2 of 3')).toBeInTheDocument();
  });

  it('asks for the previous and next pages', async () => {
    const { onPageChange, user } = renderPager();
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPageChange).toHaveBeenNthCalledWith(1, 1);
    expect(onPageChange).toHaveBeenNthCalledWith(2, 3);
  });

  it('disables Previous on the first page and Next on the last', () => {
    renderPager({ page: 1 });
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('disables Next on the last page', () => {
    renderPager({ page: 3 });
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('disables both buttons while the next page loads', () => {
    renderPager({ busy: true });
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });
});

describe('page helpers', () => {
  it('parsePageParam reads whole numbers from 1 and falls back to 1', () => {
    expect(parsePageParam('4')).toBe(4);
    expect(parsePageParam('0')).toBe(1);
    expect(parsePageParam('-2')).toBe(1);
    expect(parsePageParam('abc')).toBe(1);
    expect(parsePageParam(null)).toBe(1);
  });

  it('clampPage keeps a page inside 1..totalPages', () => {
    expect(clampPage(9, 3)).toBe(3);
    expect(clampPage(0, 3)).toBe(1);
    expect(clampPage(2, 0)).toBe(1);
  });

  it('buildPageQuery leaves out empty filters and encodes values', () => {
    expect(buildPageQuery({ page: 2, limit: 10, status: 'PAID', q: '', payment: undefined })).toBe(
      'page=2&limit=10&status=PAID'
    );
    expect(buildPageQuery({ q: 'a b&c' })).toBe('q=a+b%26c');
  });
});
