import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createGoppoApp } from '../server.ts';
import {
  getAffiliateEncryptionKeySync,
  initAffiliateEncryptionKey,
} from '../server/affiliateFirestore.ts';

const SAVED_ENV = new Map<string, string | undefined>();
const ENV_KEYS = [
  'GOPPO_NO_AUTOSTART',
  'GOPPO_DISABLE_CLOUD_METADATA',
  'GOPPO_DISABLE_AFFILIATE_FIRESTORE',
  'K_SERVICE',
  'CLOUD_RUN_JOB',
  'NODE_ENV',
  'AFFILIATE_PAYMENT_ENCRYPTION_KEY',
  'GOPPO_USE_SECRET_MANAGER',
];
for (const key of ENV_KEYS) SAVED_ENV.set(key, process.env[key]);

const LISTENER_TOKEN = 'mock.prodlistener.token';
const ADMIN_TOKEN = 'mock.prodadmin.token';

let tempDir = '';
let server: http.Server | null = null;
let baseUrl = '';

beforeAll(async () => {
  process.env.GOPPO_NO_AUTOSTART = 'true';
  process.env.GOPPO_DISABLE_CLOUD_METADATA = 'true';
  process.env.GOPPO_DISABLE_AFFILIATE_FIRESTORE = 'true';
  process.env.K_SERVICE = 'test-cloud-run';
  delete process.env.CLOUD_RUN_JOB;
  delete process.env.NODE_ENV;

  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goppo-affiliate-prod-failclosed-'));

  const { app } = createGoppoApp({
    dataDir: tempDir,
    isProductionOverride: true,
    allowSandboxOverride: false,
    skipCloudHydration: true,
    disableLiveFirebaseAdmin: true,
    verifyTokenImpl: async (token) => {
      if (token === LISTENER_TOKEN) {
        return {
          uid: 'uid_prod_listener',
          email: 'prod-listener@example.test',
          emailVerified: true,
          name: 'Prod Listener',
        };
      }
      if (token === ADMIN_TOKEN) {
        return {
          uid: 'uid_prod_admin',
          email: 'joydas.21071997@gmail.com',
          emailVerified: true,
          name: 'Prod Admin',
        };
      }
      return null;
    },
  });

  server = http.createServer(app);
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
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
  for (const key of ENV_KEYS) {
    const value = SAVED_ENV.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('Affiliate production safety guards', () => {
  test('encryption key fails closed when missing or set to the dev fallback key', async () => {
    process.env.K_SERVICE = 'test-cloud-run';
    delete process.env.CLOUD_RUN_JOB;
    delete process.env.AFFILIATE_PAYMENT_ENCRYPTION_KEY;
    delete process.env.GOPPO_USE_SECRET_MANAGER;

    expect(() => getAffiliateEncryptionKeySync()).toThrow(/AFFILIATE_PAYMENT_ENCRYPTION_KEY/);
    await expect(initAffiliateEncryptionKey()).rejects.toThrow(/AFFILIATE_PAYMENT_ENCRYPTION_KEY/);

    process.env.AFFILIATE_PAYMENT_ENCRYPTION_KEY = 'dev-fallback-key-change-in-production-32b';
    expect(() => getAffiliateEncryptionKeySync()).toThrow(/AFFILIATE_PAYMENT_ENCRYPTION_KEY/);

    process.env.AFFILIATE_PAYMENT_ENCRYPTION_KEY = 'too-short';
    await expect(initAffiliateEncryptionKey()).rejects.toThrow(/too short/);

    process.env.AFFILIATE_PAYMENT_ENCRYPTION_KEY = 'test-valid-key-0123456789abcdef';
    expect(getAffiliateEncryptionKeySync()).toBe('test-valid-key-0123456789abcdef');
    await initAffiliateEncryptionKey();
  });

  test('production affiliate endpoints return 500 instead of falling back when Firestore is unavailable', async () => {
    const cases: Array<{ name: string; path: string; init: RequestInit }> = [
      { name: 'public settings', path: '/api/affiliate/settings', init: {} },
      {
        name: 'apply',
        path: '/api/affiliate/apply',
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${LISTENER_TOKEN}`,
          },
          body: JSON.stringify({ termsAccepted: true, fullName: 'Prod Listener' }),
        },
      },
      {
        name: 'payment details',
        path: '/api/affiliate/payment-details',
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${LISTENER_TOKEN}`,
          },
          body: JSON.stringify({ payoutMethod: 'upi', upiId: 'prod@upi' }),
        },
      },
      {
        name: 'attribution',
        path: '/api/affiliate/attribute',
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${LISTENER_TOKEN}`,
          },
          body: JSON.stringify({ shortCode: 'ABC12345' }),
        },
      },
      {
        name: 'withdrawal',
        path: '/api/affiliate/withdraw',
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${LISTENER_TOKEN}`,
          },
          body: JSON.stringify({ amount: 100, payoutMethod: 'upi' }),
        },
      },
      {
        name: 'admin applications',
        path: '/api/admin/affiliate/applications',
        init: { headers: { Authorization: `Bearer ${ADMIN_TOKEN}` } },
      },
      {
        name: 'admin withdrawals',
        path: '/api/admin/affiliate/withdrawals',
        init: { headers: { Authorization: `Bearer ${ADMIN_TOKEN}` } },
      },
      {
        name: 'admin settings write',
        path: '/api/admin/affiliate/settings',
        init: {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ADMIN_TOKEN}`,
          },
          body: JSON.stringify({ commissionRate: 15 }),
        },
      },
    ];

    for (const item of cases) {
      const res = await fetch(`${baseUrl}${item.path}`, item.init);
      expect(res.status, `${item.name} should fail closed`).toBe(500);
    }
  });
});
