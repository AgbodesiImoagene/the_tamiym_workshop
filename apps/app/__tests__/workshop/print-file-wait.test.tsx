/** TTW-384: waiting for the print files never keeps a customer from buying for long. */
import { act, renderHook } from '@testing-library/react';
import { useWaitForPrintFiles } from '@/components/workshop/design-face-pictures';

describe('useWaitForPrintFiles', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('waits while busy, up to the limit, then lets the customer go on', () => {
    const { result } = renderHook(() => useWaitForPrintFiles(true, 20_000));
    expect(result.current).toBe(true);

    act(() => {
      jest.advanceTimersByTime(19_999);
    });
    expect(result.current).toBe(true);

    act(() => {
      jest.advanceTimersByTime(2);
    });
    expect(result.current).toBe(false);
  });

  it('does not wait when nothing is going on, and waits again for the next job', () => {
    const { result, rerender } = renderHook(({ busy }) => useWaitForPrintFiles(busy, 1000), {
      initialProps: { busy: false },
    });
    expect(result.current).toBe(false);

    rerender({ busy: true });
    expect(result.current).toBe(true);
    act(() => {
      jest.advanceTimersByTime(1500);
    });
    expect(result.current).toBe(false);

    rerender({ busy: false });
    rerender({ busy: true });
    expect(result.current).toBe(true);
  });
});
