import { useEffect, useRef } from 'react';
import { setLeaveGuard } from './leave-guard';

export const LEAVE_MESSAGE =
  'Leave the workshop? Your latest changes are not saved with “Save”: they may be lost, and the design picture will not be updated.';

/** The parts of the Navigation API used here; not every browser has it. */
type TraverseEvent = Event & {
  navigationType?: string;
  destination?: { sameDocument?: boolean };
};

/** The link of a plain click that would replace this page by another one of the app. */
function leavingLink(event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0) return false;
  // The browser opens these elsewhere: this page stays.
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) {
    return false;
  }
  // A link that keeps the work by itself says so.
  if (link.dataset.leaveGuard === 'off') return false;
  const url = new URL(link.href, window.location.href);
  // Another site unloads the page: the browser's own warning covers it.
  if (url.origin !== window.location.origin) return false;
  return url.pathname !== window.location.pathname || url.search !== window.location.search;
}

/**
 * TTW-291: while `hasUnsavedWork` answers true, ask before the customer leaves the page: a link
 * of the app, the back and forward buttons where the browser lets a page hold them, a reload or
 * a closed tab (the browser words that question itself), and whatever calls `mayLeave`.
 */
export function useLeaveWarning(
  hasUnsavedWork: () => boolean,
  /** The customer chose to leave unsaved work behind: nothing of it may be sent afterwards. */
  onLeave: () => void
) {
  const hasUnsavedWorkRef = useRef(hasUnsavedWork);
  const onLeaveRef = useRef(onLeave);
  useEffect(() => {
    hasUnsavedWorkRef.current = hasUnsavedWork;
    onLeaveRef.current = onLeave;
  });

  useEffect(() => {
    const ask = () => {
      if (!hasUnsavedWorkRef.current()) return true;
      if (!window.confirm(LEAVE_MESSAGE)) return false;
      onLeaveRef.current();
      return true;
    };

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedWorkRef.current()) return;
      event.preventDefault();
      // Older browsers read this instead.
      event.returnValue = '';
    };
    // Before the link's own handler, which then never runs.
    const onClick = (event: MouseEvent) => {
      if (!leavingLink(event) || ask()) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const onNavigate = (event: TraverseEvent) => {
      if (event.navigationType !== 'traverse' || !event.cancelable) return;
      // A page of another document is covered by `beforeunload`.
      if (event.destination?.sameDocument === false) return;
      if (!ask()) event.preventDefault();
    };

    const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
    const release = setLeaveGuard(ask);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    navigation?.addEventListener('navigate', onNavigate);
    return () => {
      release();
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
      navigation?.removeEventListener('navigate', onNavigate);
    };
  }, []);
}
