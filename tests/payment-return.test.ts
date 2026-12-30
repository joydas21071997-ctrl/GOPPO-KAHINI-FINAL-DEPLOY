import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createGoppoApp } from '../server.ts';

process.env.GOPPO_NO_AUTOSTART = 'true';
process.env.GOPPO_DISABLE_CLOUD_METADATA = 'true';

const SYNTHETIC_APP_ID = 'return-test-placeholder-id';
const SYNTHETIC_SECRET = 'return-test-placeholder-secret';
const STORY_ID = 'story_return_test';
const STORY_PRICE = 5;
const EXPECTED_BASE = 'https://return-test.example';

let tempDir = '';
let server: http.Server | null = null;
let baseUrl = '';
let originalFetch: typeof fetch | null = null;
let lastCreateBody: Record<string, unknown> | null = null;
let lastOrderAmount = 0;
let cfStatus = 'ACTIVE';
let cfPayments: Array<Record<string, unknown>> = [];

function writeState() {
  fs.writeFileSync(
    path.join(tempDir, 'platform-state-v2.json'),
    JSON.stringify({
      stories: [
        {
          id: STORY_ID,
          title: 'Return Test Story',
          category: 'audio',
          mediaType: 'audio',
          language: 'bn',
          publicationStatus: 'published',
          accessPolicy: 'ticket_only',
          ticketPriceInr: STORY_PRICE,
          episodes: [{ id: 'ep-1', title: 'Free', isFree: true }, { id: 'ep-2', title: 'Paid' }],
        },
      ],
      deletedStoryIds: [],
      categoryToggles: { audio: true, animation: true, films: true },
      users: {},
      editors: {},
      sessions: {},
      orders: [],
      progressByUser: {},
      usedGatewayPaymentIds: [],
      nPassMonthlyPriceInr: 9,
      pricingMigratedTo9: true,
    }),
    'utf-8',
  );
}

beforeAll(async () => {
  process.env.APP_URL = EXPECTED_BASE;
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goppo-return-test-'));
  writeState();

  originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith('https://api.cashfree.com/pg/orders')) {
      const method = (init?.method || 'GET').toUpperCase();
      if (method === 'POST') {
        const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
        lastCreateBody = body;
        lastOrderAmount = Number(body.order_amount || 0);
        return new Response(
          JSON.stringify({
            cf_order_id: 'cf_test_123',
            order_id: body.order_id,
            payment_session_id: 'session_test_123',
            order_status: 'ACTIVE',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith('/payments')) {
        return new Response(JSON.stringify(cfPayments), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      const orderId = decodeURIComponent(url.split('/orders/')[1]?.split('/')[0] || '');
      return new Response(
        JSON.stringify({
          order_id: orderId,
          cf_order_id: 'cf_test_123',
          order_status: cfStatus,
          order_amount: lastOrderAmount,
          order_currency: 'INR',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    return originalFetch!(input, init);
  }) as typeof fetch;

  const { app } = createGoppoApp({
    dataDir: tempDir,
    isProductionOverride: true,
    allowSandboxOverride: false,
    skipCloudHydration: true,
    disableLiveFirebaseAdmin: true,
    paymentGatewayOverride: {
      enabled: true,
      provider: 'cashfree',
      keyId: SYNTHETIC_APP_ID,
      keySecret: SYNTHETIC_SECRET,
    },
  });

  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server!.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  if (originalFetch) globalThis.fetch = originalFetch;
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server!.close((err) => (err ? reject(err) : resolve()));
    });
    server = null;
  }
  if (tempDir) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    tempDir = '';
  }
});

async function loginListener() {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'return-test@example.test', name: 'Return Test' }),
  });
  expect(res.status).toBe(200);
  return res.json() as Promise<{ token: string; user: { id: string } }>;
}

describe('payment return URL', () => {
  test('story ticket order returns to the original story page', async () => {
    const login = await loginListener();
    const res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login.token}`,
      },
      body: JSON.stringify({
        itemType: 'story_ticket',
        storyId: STORY_ID,
        paymentMethod: 'upi',
        language: 'bn',
      }),
    });

    expect(res.status).toBe(200);
    expect(lastCreateBody?.order_meta).toMatchObject({
      return_url: `${EXPECTED_BASE}/series/${STORY_ID}?cf_order_id={order_id}`,
      notify_url: `${EXPECTED_BASE}/api/cashfree/webhook`,
    });
  });

  test('N Pass order returns to the library page', async () => {
    const login = await loginListener();
    const res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login.token}`,
      },
      body: JSON.stringify({
        itemType: 'npass_monthly',
        paymentMethod: 'upi',
        language: 'bn',
      }),
    });

    expect(res.status).toBe(200);
    expect(lastCreateBody?.order_meta).toMatchObject({
      return_url: `${EXPECTED_BASE}/library?cf_order_id={order_id}`,
    });
  });
});

describe('payment verification retry', () => {
  test('returns pending first, then verifies after payment completion', async () => {
    const login = await loginListener();
    cfStatus = 'ACTIVE';
    cfPayments = [];

    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login.token}`,
      },
      body: JSON.stringify({
        itemType: 'story_ticket',
        storyId: STORY_ID,
        paymentMethod: 'upi',
        language: 'bn',
      }),
    });
    expect(orderRes.status).toBe(200);
    const created = (await orderRes.json()) as { order: { orderId: string } };

    const pendingRes = await fetch(`${baseUrl}/api/orders/${created.order.orderId}/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login.token}`,
      },
    });
    expect(pendingRes.status).toBe(402);
    const pendingData = await pendingRes.json();
    expect(pendingData.reason).toBe('PAYMENT_NOT_COMPLETED');
    expect(pendingData.verified).toBe(false);

    cfStatus = 'PAID';
    cfPayments = [
      {
        payment_status: 'SUCCESS',
        payment_amount: STORY_PRICE,
        payment_currency: 'INR',
        cf_payment_id: 777,
      },
    ];

    const verifiedRes = await fetch(`${baseUrl}/api/orders/${created.order.orderId}/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login.token}`,
      },
    });
    expect(verifiedRes.status).toBe(200);
    const verifiedData = await verifiedRes.json();
    expect(verifiedData.verified).toBe(true);
    expect(verifiedData.user.storyEntitlements[STORY_ID].remainingListens).toBe(2);

    const replayRes = await fetch(`${baseUrl}/api/orders/${created.order.orderId}/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login.token}`,
      },
    });
    expect(replayRes.status).toBe(200);
    const replayData = await replayRes.json();
    expect(replayData.verified).toBe(true);
  });
});
describe('payment return path safety', () => {
  test('ignores unsafe client-provided returnPath and uses the story page', async () => {
    const login = await loginListener();
    const res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login.token}`,
      },
      body: JSON.stringify({
        itemType: 'story_ticket',
        storyId: STORY_ID,
        paymentMethod: 'upi',
        language: 'bn',
        returnPath: 'https://evil.example/steal',
      }),
    });

    expect(res.status).toBe(200);
    expect(lastCreateBody?.order_meta).toMatchObject({
      return_url: `${EXPECTED_BASE}/series/${STORY_ID}?cf_order_id={order_id}`,
    });
  });

  test('accepts a safe matching returnPath', async () => {
    const login = await loginListener();
    const res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login.token}`,
      },
      body: JSON.stringify({
        itemType: 'story_ticket',
        storyId: STORY_ID,
        paymentMethod: 'upi',
        language: 'bn',
        returnPath: `/series/${STORY_ID}`,
      }),
    });

    expect(res.status).toBe(200);
    expect(lastCreateBody?.order_meta).toMatchObject({
      return_url: `${EXPECTED_BASE}/series/${STORY_ID}?cf_order_id={order_id}`,
    });
  });
});
