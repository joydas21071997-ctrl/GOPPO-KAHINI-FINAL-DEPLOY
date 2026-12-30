import { describe, expect, test } from 'bun:test';
import {
  PENDING_CHECKOUT_STORAGE_KEY,
  buildPendingCheckoutRecord,
  clearPendingCheckout,
  getPendingVerifyRetryDelayMs,
  isStandaloneDisplayMode,
  readPendingCheckout,
  savePendingCheckout,
  shouldUseSelfRedirect,
  isSafeReturnPath,
  sanitizeReturnPath,
} from '../src/utils/pendingCheckout';

describe('pending checkout storage', () => {
  test('saves, reads and clears a pending checkout record', () => {
    const storage = new Map<string, string>();
    const store = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
    };

    const record = buildPendingCheckoutRecord({
      orderId: 'GK-TEST-PENDING',
      storyId: 'story_1',
      itemType: 'story_ticket',
    });

    savePendingCheckout(store, record);
    expect(storage.has(PENDING_CHECKOUT_STORAGE_KEY)).toBe(true);

    const restored = readPendingCheckout(store);
    expect(restored?.orderId).toBe('GK-TEST-PENDING');
    expect(restored?.storyId).toBe('story_1');
    expect(restored?.itemType).toBe('story_ticket');

    clearPendingCheckout(store);
    expect(readPendingCheckout(store)).toBeNull();
  });

  test('rejects invalid pending checkout records', () => {
    const store = {
      getItem: () => JSON.stringify({ orderId: 'bad', itemType: 'story_ticket', savedAt: 'now' }),
      setItem: () => {},
      removeItem: () => {},
    };

    expect(readPendingCheckout(store)).toBeNull();
  });

  test('uses retry delays in increasing order', () => {
    expect(getPendingVerifyRetryDelayMs(1)).toBe(1500);
    expect(getPendingVerifyRetryDelayMs(2)).toBe(3000);
    expect(getPendingVerifyRetryDelayMs(100)).toBe(10000);
  });
});

describe('cashfree redirect target', () => {
  test('uses same-window redirect for mobile or installed PWA', () => {
    expect(
      shouldUseSelfRedirect({ userAgent: 'Mozilla/5.0 (Linux; Android 14)', isStandalone: false }),
    ).toBe(true);
    expect(
      shouldUseSelfRedirect({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', isStandalone: true }),
    ).toBe(true);
  });

  test('keeps popup checkout on desktop browsers', () => {
    expect(
      shouldUseSelfRedirect({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', isStandalone: false }),
    ).toBe(false);
  });

  test('standalone detection is safe without window', () => {
    expect(isStandaloneDisplayMode()).toBe(false);
  });
});
describe('safe return path validation', () => {
  test('accepts internal story paths', () => {
    expect(isSafeReturnPath('/series/story_1')).toBe(true);
    expect(isSafeReturnPath('/story/story_1?cf_order_id=GK-1')).toBe(true);
    expect(isSafeReturnPath('/library')).toBe(true);
    expect(isSafeReturnPath('/')).toBe(true);
  });

  test('rejects open redirect attempts', () => {
    expect(isSafeReturnPath('https://evil.example')).toBe(false);
    expect(isSafeReturnPath('//evil.example')).toBe(false);
    expect(isSafeReturnPath('/\evil')).toBe(false);
    expect(isSafeReturnPath('/random-page')).toBe(false);
    expect(isSafeReturnPath('javascript:alert(1)')).toBe(false);
  });

  test('sanitizeReturnPath falls back', () => {
    expect(sanitizeReturnPath('https://evil.example', '/library')).toBe('/library');
    expect(sanitizeReturnPath('/series/story_1', '/library')).toBe('/series/story_1');
  });
});
