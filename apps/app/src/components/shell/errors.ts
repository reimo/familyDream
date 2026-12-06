import { ApiRequestError } from '@familydream/schemas';

/** Human-friendly message for any thrown error (API, network, other). */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiRequestError) {
    if (e.status === 401) return e.message && e.message !== 'Unauthorized' ? e.message : 'Your session has expired. Please sign in again.';
    if (e.status === 403) return "You don't have permission to do that.";
    return e.message || `Something went wrong (${e.status}).`;
  }
  if (e instanceof TypeError) return "Can't reach the FamilyDream server. Check your connection and try again.";
  if (e instanceof Error) return e.message;
  return 'Something went wrong.';
}
