/**
 * TTW-291: a page holding work that would be lost registers a question here, and whatever takes
 * the customer away from it without a link (the sign-out button) asks it first.
 */
type LeaveGuard = () => boolean;

let guard: LeaveGuard | null = null;

/** Registers the question of the open page. Returns the way to withdraw it. */
export function setLeaveGuard(next: LeaveGuard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}

/** False when the customer chose to stay. */
export function mayLeave(): boolean {
  return guard ? guard() : true;
}
