import type { OrderItemType } from '../types/content';

export interface PendingCheckoutRecord {
  orderId: string;
  storyId?: string;
  itemType: OrderItemType;
  savedAt: string;
}

export const PENDING_CHECKOUT_STORAGE_KEY = 'goppo_pending_checkout_v1';
export const MAX_PENDING_VERIFY_ATTEMPTS = 8;

export function buildPendingCheckoutRecord(input: {
  orderId: string;
  storyId?: string;
  itemType: OrderItemType;
}): PendingCheckoutRecord {
  return {
    orderId: input.orderId,
    storyId: input.storyId,
    itemType: input.itemType,
    savedAt: new Date().toISOString(),
  };
}

export function isValidPendingCheckoutRecord(value: unknown): value is PendingCheckoutRecord {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.orderId !== 'string' || !/^GK-[A-Z0-9-]+$/i.test(candidate.orderId)) {
    return false;
  }
  if (candidate.storyId !== undefined && typeof candidate.storyId !== 'string') {
    return false;
  }
  if (candidate.itemType !== 'story_ticket' && candidate.itemType !== 'npass_monthly') {
    return false;
  }
  if (typeof candidate.savedAt !== 'string') {
    return false;
  }
  return true;
}

export function savePendingCheckout(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  record: PendingCheckoutRecord,
): void {
  if (!storage) return;
  try {
    storage.setItem(PENDING_CHECKOUT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage failures; server verification still remains the source of truth.
  }
}

export function readPendingCheckout(
  storage: Pick<Storage, 'getItem'> | null | undefined,
): PendingCheckoutRecord | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isValidPendingCheckoutRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function clearPendingCheckout(
  storage: Pick<Storage, 'removeItem'> | null | undefined,
): void {
  if (!storage) return;
  try {
    storage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const navigatorWithStandalone = window.navigator as Navigator & { standalone?: boolean };
    if (navigatorWithStandalone.standalone === true) return true;
    if (typeof window.matchMedia === 'function') {
      return (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches
      );
    }
  } catch {
    return false;
  }
  return false;
}

export function isMobileUserAgent(userAgent: string): boolean {
  return /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(userAgent || '');
}

export function shouldUseSelfRedirect(params: {
  userAgent: string;
  isStandalone: boolean;
}): boolean {
  return params.isStandalone || isMobileUserAgent(params.userAgent);
}

export function getPendingVerifyRetryDelayMs(attempt: number): number {
  const delays = [1500, 3000, 5000, 8000, 10000];
  const index = Math.max(0, Math.min(delays.length - 1, attempt - 1));
  return delays[index];
}

export function isTransientVerifyStatus(status: number, reason?: string): boolean {
  if (status === 402 || status === 502 || status === 503 || status === 429 || status >= 500) {
    return true;
  }
  return (
    reason === 'PAYMENT_NOT_COMPLETED' ||
    reason === 'CASHFREE_VERIFY_ERROR' ||
    reason === 'LIVE_GATEWAY_NOT_AUTHORIZED'
  );
}

export function isFinalVerifyFailure(status: number, reason?: string): boolean {
  if (status === 400 || status === 401 || status === 403 || status === 404 || status === 409) {
    return !isTransientVerifyStatus(status, reason);
  }
  return false;
}

export function isSafeReturnPath(path: unknown): boolean {
  if (typeof path !== 'string' || path.length === 0) return false;
  if (!path.startsWith('/') || path.startsWith('//')) return false;
  if (path.includes('://') || path.includes('\\')) return false;
  if (/[<>"'`]/.test(path)) return false;
  const pathname = path.split('?')[0];
  const allowed = [
    '/',
    '/story/',
    '/series/',
    '/video/',
    '/episode/',
    '/library',
    '/account',
    '/audio-series',
    '/videos',
    '/premium',
    '/free-stories',
    '/stories',
    '/affiliate',
    '/admin',
  ];
  return allowed.some((prefix) => {
    if (prefix === '/') return pathname === '/';
    return pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`);
  });
}

export function sanitizeReturnPath(path: unknown, fallback = '/'): string {
  return isSafeReturnPath(path) ? String(path) : fallback;
}