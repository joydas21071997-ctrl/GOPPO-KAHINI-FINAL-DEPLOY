import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createGoppoApp } from '../server.ts';

process.env.GOPPO_NO_AUTOSTART = 'true';
process.env.GOPPO_DISABLE_CLOUD_METADATA = 'true';

const SYNTHETIC_APP_ID = 'webhook-test-placeholder-id';
const SYNTHETIC_KEY_SECRET = 'webhook-test-placeholder-key-secret';
const SYNTHETIC_WEBHOOK_SECRET = 'webhook-test-placeholder-webhook-secret';
const TEST_USER_ID = 'usr_webhook_test_listener';
const ORDER_AMOUNT = 99;

let tempDir = '';
let server: http.Server | null = null;
let baseUrl = '';

function makePendingOrder(orderId: string, amountInr = ORDER_AMOUNT) {
  return {
    orderId,
    userId: TEST_USER_ID,
    itemType: 'npass_monthly' as const,
    itemTitle: 'N Pass Monthly Membership',
    language: 'bn' as const,
    amountInr,
    paymentMethod: 'upi' as const,
    status: 'PENDING' as const,
    gatewayProvider: 'cashfree' as const,
    createdAt: '2026-12-29T00:00:00.000Z',
  };
}

function signPayload(rawBody: string, timestamp: string, secret = SYNTHETIC_WEBHOOK_SECRET): string {
  return crypto.createHmac('sha256', secret).update(`${timestamp}${rawBody}`).digest('base64');
}

async function postWebhook(
  rawBody: string,
  headers: { signature?: string; timestamp?: string } = {},
): Promise<{ status: number; contentType: string; raw: string; json: Record<string, unknown> | null }> {
  const timestamp = headers.timestamp ?? '1798531000000';
  const signature = headers.signature ?? signPayload(rawBody, timestamp);
  const requestHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
  if (signature !== '') requestHeaders['x-webhook-signature'] = signature;
  if (timestamp !== '') requestHeaders['x-webhook-timestamp'] = timestamp;

  const res = await fetch(`${baseUrl}/api/cashfree/webhook`, {
    method: 'POST',
    headers: requestHeaders,
    body: rawBody,
  });
  const raw = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    json = null;
  }
  return {
    status: res.status,
    contentType: (res.headers.get('content-type') || '').toLowerCase(),
    raw,
    json,
  };
}

function successPayload(orderId: string, cfPaymentId: number, amount = ORDER_AMOUNT, currency = 'INR'): string {
  return JSON.stringify({
    type: 'PAYMENT_SUCCESS_WEBHOOK',
    event_time: '2026-12-29T00:05:00Z',
    data: {
      order: {
        order_id: orderId,
        order_amount: amount,
        order_currency: currency,
        order_status: 'PAID',
      },
      payment: {
        cf_payment_id: cfPaymentId,
        payment_status: 'SUCCESS',
        payment_amount: amount,
        payment_currency: currency,
      },
    },
  });
}

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goppo-webhook-test-'));
  fs.writeFileSync(
    path.join(tempDir, 'platform-state-v2.json'),
    JSON.stringify({
      stories: [],
      deletedStoryIds: [],
      categoryToggles: { audio: true, animation: true, films: true },
      users: {
        [TEST_USER_ID]: {
          id: TEST_USER_ID,
          firebaseUid: 'fb_webhook_test_listener',
          name: 'Webhook Test Listener',
          email: 'webhook-test@example.test',
          role: 'listener',
          preferredLanguage: 'bn',
          purchasedStoryIds: [],
          storyEntitlements: {},
          membership: { planId: 'npass_monthly_9', priceInr: 9, status: 'INACTIVE' },
        },
      },
      editors: {},
      sessions: {},
      orders: [
        makePendingOrder('GK-TEST-SUCCESS'),
        makePendingOrder('GK-TEST-FAIL'),
        makePendingOrder('GK-TEST-MISMATCH'),
        makePendingOrder('GK-TEST-DUP-A'),
        makePendingOrder('GK-TEST-DUP-B'),
      ],
      progressByUser: {},
      usedGatewayPaymentIds: [],
      nPassMonthlyPriceInr: 9,
      pricingMigratedTo9: true,
    }),
    'utf-8',
  );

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
      keySecret: SYNTHETIC_KEY_SECRET,
      webhookSecret: SYNTHETIC_WEBHOOK_SECRET,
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

describe('Cashfree webhook handler', () => {
  test('valid signature with missing order_id returns 200 ignored', async () => {
    const payload = JSON.stringify({ type: 'PAYMENT_SUCCESS_WEBHOOK', data: {} });
    const result = await postWebhook(payload);
    expect(result.status).toBe(200);
    expect(result.contentType).toContain('application/json');
    expect(result.json).toEqual({ ok: true, ignored: true, reason: 'MISSING_ORDER_ID' });
  });

  test('rejects a request with no signature headers', async () => {
    const payload = JSON.stringify({ type: 'PAYMENT_SUCCESS_WEBHOOK', data: {} });
    const result = await postWebhook(payload, { signature: '', timestamp: '' });
    expect(result.status).toBe(401);
    expect(result.json).toEqual({ error: 'Invalid Cashfree webhook signature.' });
  });

  test('rejects a request with a wrong signature', async () => {
    const payload = JSON.stringify({ type: 'PAYMENT_SUCCESS_WEBHOOK', data: {} });
    const timestamp = '1798531000000';
    const wrongSignature = signPayload(payload, timestamp, 'wrong-test-secret');
    const result = await postWebhook(payload, { signature: wrongSignature, timestamp });
    expect(result.status).toBe(401);
    expect(result.json).toEqual({ error: 'Invalid Cashfree webhook signature.' });
  });

  test('rejects a request with a missing timestamp header', async () => {
    const payload = JSON.stringify({ type: 'PAYMENT_SUCCESS_WEBHOOK', data: {} });
    const result = await postWebhook(payload, {
      signature: signPayload(payload, '1798531000000'),
      timestamp: '',
    });
    expect(result.status).toBe(401);
    expect(result.json).toEqual({ error: 'Invalid Cashfree webhook signature.' });
  });

  test('valid signature with unknown order_id returns 404', async () => {
    const payload = successPayload('GK-UNKNOWN-ORDER-404', 910001);
    const result = await postWebhook(payload);
    expect(result.status).toBe(404);
    expect(result.json).toEqual({ error: 'Order not found.' });
  });

  test('verifies a success event and treats a replay as already verified', async () => {
    const payload = successPayload('GK-TEST-SUCCESS', 920001);
    const first = await postWebhook(payload);
    expect(first.status).toBe(200);
    expect(first.json).toEqual({ ok: true, verified: true, orderId: 'GK-TEST-SUCCESS' });

    const replay = await postWebhook(payload);
    expect(replay.status).toBe(200);
    expect(replay.json).toEqual({ ok: true, alreadyVerified: true });
  });

  test('rejects a reused gateway payment id on another order with 409', async () => {
    const first = await postWebhook(successPayload('GK-TEST-DUP-A', 920002));
    expect(first.status).toBe(200);
    expect(first.json).toEqual({ ok: true, verified: true, orderId: 'GK-TEST-DUP-A' });

    const second = await postWebhook(successPayload('GK-TEST-DUP-B', 920002));
    expect(second.status).toBe(409);
    expect(second.json).toEqual({ error: 'Duplicate gateway payment ID.' });
  });

  test('marks a pending order FAILED on a failure event and returns 200', async () => {
    const payload = JSON.stringify({
      type: 'PAYMENT_FAILED_WEBHOOK',
      event_time: '2026-12-29T00:06:00Z',
      data: {
        order: {
          order_id: 'GK-TEST-FAIL',
          order_amount: ORDER_AMOUNT,
          order_currency: 'INR',
          order_status: 'ACTIVE',
        },
        payment: {
          cf_payment_id: 930001,
          payment_status: 'FAILED',
          payment_amount: ORDER_AMOUNT,
          payment_currency: 'INR',
        },
      },
    });
    const result = await postWebhook(payload);
    expect(result.status).toBe(200);
    expect(result.json).toEqual({
      ok: true,
      failed: true,
      orderId: 'GK-TEST-FAIL',
      status: 'FAILED',
    });
  });

  test('returns 400 on amount or currency mismatch', async () => {
    const amountMismatch = await postWebhook(successPayload('GK-TEST-MISMATCH', 940001, ORDER_AMOUNT - 49));
    expect(amountMismatch.status).toBe(400);
    expect(amountMismatch.json).toEqual({ error: 'Amount or currency mismatch.' });

    const currencyMismatch = await postWebhook(
      successPayload('GK-TEST-MISMATCH', 940002, ORDER_AMOUNT, 'USD'),
    );
    expect(currencyMismatch.status).toBe(400);
    expect(currencyMismatch.json).toEqual({ error: 'Amount or currency mismatch.' });
  });

  test('verifies the signature against the exact raw body bytes', async () => {
    const prettyPayload = JSON.stringify(
      { type: 'PAYMENT_SUCCESS_WEBHOOK', data: {} },
      null,
      2,
    );
    const prettyValid = await postWebhook(prettyPayload);
    expect(prettyValid.status).toBe(200);
    expect(prettyValid.json).toEqual({ ok: true, ignored: true, reason: 'MISSING_ORDER_ID' });

    const minifiedPayload = JSON.stringify({ type: 'PAYMENT_SUCCESS_WEBHOOK', data: {} });
    const timestamp = '1798531000000';
    const signatureOverMinified = signPayload(minifiedPayload, timestamp);
    const parsedMismatch = await postWebhook(prettyPayload, {
      signature: signatureOverMinified,
      timestamp,
    });
    expect(parsedMismatch.status).toBe(401);
    expect(parsedMismatch.json).toEqual({ error: 'Invalid Cashfree webhook signature.' });
  });
});
