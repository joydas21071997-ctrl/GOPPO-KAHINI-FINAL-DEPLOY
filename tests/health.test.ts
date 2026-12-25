import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createGoppoApp } from '../server.ts';

process.env.GOPPO_NO_AUTOSTART = 'true';
process.env.GOPPO_DISABLE_CLOUD_METADATA = 'true';

const SYNTHETIC_APP_ID = 'health-test-placeholder-id';
const SYNTHETIC_SECRET = 'health-test-placeholder-secret';
const SYNTHETIC_WEBHOOK_SECRET = 'health-test-placeholder-webhook';

let tempDir = '';
let server: http.Server | null = null;
let baseUrl = '';

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goppo-health-test-'));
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

describe('Backend health and payment status endpoints', () => {
  test('GET /api/health returns HTTP 200 JSON with healthy service metadata', async () => {
    const res = await fetch(`${baseUrl}/api/health`, {
      headers: { Accept: 'application/json' },
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const cacheControl = (res.headers.get('cache-control') || '').toLowerCase();
    const rawBody = await res.text();

    expect(res.status).toBe(200);
    expect(contentType).toContain('application/json');
    expect(cacheControl).toContain('no-store');
    expect(rawBody.trimStart().toLowerCase().startsWith('<!doctype')).toBe(false);
    expect(rawBody.trimStart().toLowerCase().startsWith('<html')).toBe(false);

    const payload = JSON.parse(rawBody) as Record<string, unknown>;
    expect(payload.ok).toBe(true);
    expect(payload.status).toBe('healthy');
    expect(payload.environment).toBe('production');
    expect(typeof payload.service).toBe('string');
    expect(payload.gatewayConfigured).toBe(true);
    expect(typeof payload.firestoreConfigured).toBe('boolean');
    expect(typeof payload.uptimeSeconds).toBe('number');
    expect(typeof payload.timestamp).toBe('string');
  });

  test('GET /api/payments/status returns HTTP 200 JSON with non-secret Cashfree flags only', async () => {
    const res = await fetch(`${baseUrl}/api/payments/status`, {
      headers: { Accept: 'application/json' },
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const cacheControl = (res.headers.get('cache-control') || '').toLowerCase();
    const rawBody = await res.text();

    expect(res.status).toBe(200);
    expect(contentType).toContain('application/json');
    expect(cacheControl).toContain('no-store');
    expect(rawBody.trimStart().toLowerCase().startsWith('<!doctype')).toBe(false);
    expect(rawBody.trimStart().toLowerCase().startsWith('<html')).toBe(false);

    // Ensure no credential values are ever leaked
    expect(rawBody).not.toContain(SYNTHETIC_APP_ID);
    expect(rawBody).not.toContain(SYNTHETIC_SECRET);
    expect(rawBody).not.toContain(SYNTHETIC_WEBHOOK_SECRET);

    const payload = JSON.parse(rawBody) as Record<string, unknown>;
    expect(payload.liveGatewayConnected).toBe(true);
    expect(payload.provider).toBe('cashfree');
    expect(payload.enabled).toBe(true);
    expect(payload.cashfreeMode).toBe('production');
    expect(payload.hasAppId).toBe(true);
    expect(payload.hasSecretKey).toBe(true);
    expect(payload.hasWebhookSecret).toBe(true);
    expect(payload.sandboxModeEnabled).toBe(false);
    expect(payload.webhookPath).toBe('/api/cashfree/webhook');
  });
});
