// Thin typed wrapper around fetch for the browser.

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(path, {
    ...rest,
    headers: { ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...rest.headers },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    credentials: 'same-origin',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.location.href = '/';
    }
    const err = body?.error ?? {};
    throw new ApiError(res.status, err.code ?? 'ERROR', err.message ?? res.statusText, err.details);
  }
  return body as T;
}

/** Interval used for near-real-time status propagation (see NFR-03). */
export const POLL_INTERVAL_MS = 5_000;

export function money(value: string | number | null | undefined): string {
  const n = Number(value ?? 0);
  return '₺' + n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function date(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleDateString('en-GB') : '—';
}

export const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pending',
  IN_PROGRESS: 'In Progress',
  WAITING_PARTS: 'Waiting Parts',
  COMPLETED: 'Completed',
  INVOICED: 'Invoiced',
  CANCELLED: 'Cancelled',
};

export const STATUS_BADGE: Record<string, string> = {
  PENDING: 'badge-waiting',
  IN_PROGRESS: 'badge-progress',
  WAITING_PARTS: 'badge-waiting',
  COMPLETED: 'badge-completed',
  INVOICED: 'badge-paid',
  CANCELLED: 'badge-cancelled',
};

/** Mirrors the server state machine so the UI only offers valid actions.
 *  The server re-validates every transition. */
export const NEXT_STATUSES: Record<string, string[]> = {
  PENDING: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['WAITING_PARTS', 'COMPLETED', 'CANCELLED'],
  WAITING_PARTS: ['IN_PROGRESS', 'CANCELLED'],
  COMPLETED: ['IN_PROGRESS'],
  INVOICED: [],
  CANCELLED: [],
};
