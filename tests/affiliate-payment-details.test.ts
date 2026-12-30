import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createGoppoApp } from '../server.ts';

process.env.GOPPO_NO_AUTOSTART = 'true';
process.env.GOPPO_DISABLE_CLOUD_METADATA = 'true';

const SYNTHETIC_APP_ID = 'affiliate-test-placeholder-id';
const SYNTHETIC_SECRET = 'affiliate-test-placeholder-secret';
const SYNTHETIC_WEBHOOK_SECRET = 'affiliate-test-placeholder-webhook';

let tempDir = '';
let server: http.Server | null = null;
let baseUrl = '';

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goppo-affiliate-test-'));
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

describe('Affiliate payment details API', () => {
  test('GET /api/affiliate/payment-details returns 401 without auth', async () => {
    const res = await fetch(`${baseUrl}/api/affiliate/payment-details`);
    expect(res.status).toBe(401);
  });

  test('POST /api/affiliate/payment-details returns 401 without auth', async () => {
    const res = await fetch(`${baseUrl}/api/affiliate/payment-details`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payoutMethod: 'upi', upiId: 'test@upi' }),
    });
    expect(res.status).toBe(401);
  });

  test('DELETE /api/affiliate/payment-details returns 401 without auth', async () => {
    const res = await fetch(`${baseUrl}/api/affiliate/payment-details`, {
      method: 'DELETE',
    });
    expect(res.status).toBe(401);
  });

  test('GET /api/admin/affiliate/payment-details/:id returns 403 without auth', async () => {
    const res = await fetch(`${baseUrl}/api/admin/affiliate/payment-details/test-affiliate-id`);
    expect(res.status).toBe(403);
  });

  test('GET /api/affiliate/settings returns 200', async () => {
    const res = await fetch(`${baseUrl}/api/affiliate/settings`);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(typeof json.commissionRate).toBe('number');
  });
});
