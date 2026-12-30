import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createGoppoApp } from '../server.ts';

process.env.GOPPO_NO_AUTOSTART = 'true';
process.env.GOPPO_DISABLE_CLOUD_METADATA = 'true';
process.env.GOPPO_DISABLE_AFFILIATE_FIRESTORE = 'true';

const STORY_ID = 'story_anon_attr';
const AFFILIATE_TOKEN = 'mock.aff.token';
const CUSTOMER_TOKEN = 'mock.cust.token';
const SELF_TOKEN = 'mock.self.token';

let tempDir = '';
let server: http.Server | null = null;
let baseUrl = '';

function writeState(expiryDays: number | null) {
  const now = new Date().toISOString();
  fs.writeFileSync(
    path.join(tempDir, 'platform-state-v2.json'),
    JSON.stringify({
      stories: [
        {
          id: STORY_ID,
          title: 'Anon Attribution Story',
          category: 'audio',
          mediaType: 'audio',
          language: 'bn',
          publicationStatus: 'published',
          accessPolicy: 'ticket_only',
          ticketPriceInr: 1000,
          episodes: [{ id: 'ep-1', title: 'Episode 1', isFree: false }],
        },
      ],
      deletedStoryIds: [],
      categoryToggles: { audio: true, animation: true, films: true },
      users: {
        usr_aff: {
          id: 'usr_aff',
          firebaseUid: 'uid_aff',
          name: 'Affiliate User',
          email: 'aff@example.test',
          role: 'listener',
          preferredLanguage: 'bn',
          purchasedStoryIds: [],
          storyEntitlements: {},
          membership: { planId: 'npass_monthly_9', priceInr: 9, status: 'INACTIVE' },
        },
        usr_cust: {
          id: 'usr_cust',
          firebaseUid: 'uid_cust',
          name: 'Customer User',
          email: 'cust@example.test',
          role: 'listener',
          preferredLanguage: 'bn',
          purchasedStoryIds: [],
          storyEntitlements: {},
          membership: { planId: 'npass_monthly_9', priceInr: 9, status: 'INACTIVE' },
        },
      },
      editors: {},
      sessions: {},
      orders: [],
      progressByUser: {},
      adSettings: null,
      fcmTokensByUser: {},
      affiliateApplications: {
        app_aff: {
          id: 'app_aff',
          userId: 'usr_aff',
          firebaseUid: 'uid_aff',
          displayName: 'Affiliate User',
          email: 'aff@example.test',
          status: 'approved',
          termsAccepted: true,
          termsAcceptedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      },
      affiliates: {
        'AFF-ANON': {
          affiliateId: 'AFF-ANON',
          userId: 'usr_aff',
          firebaseUid: 'uid_aff',
          displayName: 'Affiliate User',
          email: 'aff@example.test',
          status: 'active',
          applicationId: 'app_aff',
          commissionRate: 15,
          createdAt: now,
          updatedAt: now,
        },
      },
      affiliateLinks: {},
      affiliateClicks: [],
      affiliateAttributions: {},
      affiliateCommissions: {},
      affiliateWithdrawals: {},
      affiliatePaymentDetails: {},
      affiliateSettings: {
        commissionRate: 15,
        minimumWithdrawalAmount: 100,
        commissionClearanceDays: null,
        attributionExpiryDays: expiryDays,
        attributionStorageStrategy: 'server_session',
        selfReferralPrevention: true,
      },
      affiliateShortCodeIndex: {},
      affiliateAttributionByCustomer: {},
      usedGatewayPaymentIds: [],
    }),
    'utf-8',
  );
}

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goppo-anon-attr-'));
  writeState(null);
  const { app } = createGoppoApp({
    dataDir: tempDir,
    isProductionOverride: true,
    allowSandboxOverride: false,
    skipCloudHydration: true,
    disableLiveFirebaseAdmin: true,
    verifyTokenImpl: async (token) => {
      if (token === AFFILIATE_TOKEN) return { uid: 'uid_aff', email: 'aff@example.test', emailVerified: true, name: 'Affiliate User' };
      if (token === CUSTOMER_TOKEN) return { uid: 'uid_cust', email: 'cust@example.test', emailVerified: true, name: 'Customer User' };
      if (token === SELF_TOKEN) return { uid: 'uid_aff', email: 'aff@example.test', emailVerified: true, name: 'Affiliate User' };
      return null;
    },
  });
  server = http.createServer(app);
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  if (server) await new Promise<void>((resolve, reject) => server!.close((e) => (e ? reject(e) : resolve())));
  fs.rmSync(tempDir, { recursive: true, force: true });
});

async function createLink(): Promise<string> {
  const res = await fetch(`${baseUrl}/api/affiliate/links`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AFFILIATE_TOKEN}` },
    body: JSON.stringify({ storyId: STORY_ID }),
  });
  const data: any = await res.json();
  return data.link.shortCode;
}

describe('anonymous affiliate attribution', () => {
  test('anonymous visit creates anon attribution and sets cookie', async () => {
    const shortCode = await createLink();
    const res = await fetch(`${baseUrl}/r/${shortCode}`, { redirect: 'manual' });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain(`/story/${STORY_ID}?aff=${shortCode}`);
    const setCookie = res.headers.get('set-cookie') || '';
    expect(setCookie).toContain('goppo_aff_vid=');
    const html = await res.text();
    expect(html).toContain('og:title');
    expect(html).toContain('og:image');
  });

  test('migration moves attribution to customer and is idempotent', async () => {
    const shortCode = await createLink();
    const res = await fetch(`${baseUrl}/r/${shortCode}`, { redirect: 'manual' });
    const setCookie = res.headers.get('set-cookie') || '';
    const m = setCookie.match(/goppo_aff_vid=([^;]+)/);
    expect(m).not.toBeNull();
    const visitorId = decodeURIComponent(m![1]);

    // migrate
    const mig = await fetch(`${baseUrl}/api/affiliate/attribute/migrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CUSTOMER_TOKEN}` },
      body: JSON.stringify({ visitorId }),
    });
    const migData: any = await mig.json();
    expect(migData.ok).toBe(true);
    expect(migData.migrated).toBe(true);

    // idempotent: second migrate returns alreadyAttributed (or migrated false)
    const mig2 = await fetch(`${baseUrl}/api/affiliate/attribute/migrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CUSTOMER_TOKEN}` },
      body: JSON.stringify({ visitorId }),
    });
    const mig2Data: any = await mig2.json();
    expect(mig2Data.ok).toBe(true);
    expect(mig2Data.alreadyAttributed || mig2Data.migrated === false).toBe(true);

    // attribution present
    const attr = await fetch(`${baseUrl}/api/affiliate/attribution`, {
      headers: { Authorization: `Bearer ${CUSTOMER_TOKEN}` },
    });
    const attrData: any = await attr.json();
    expect(attrData.hasAttribution).toBe(true);
  });

  test('first valid attribution wins', async () => {
    // create two links (two affiliates not possible with one affiliate; reuse same affiliate two links)
    const sc1 = await createLink();
    const r1 = await fetch(`${baseUrl}/r/${sc1}`, { redirect: 'manual' });
    const v1 = decodeURIComponent((r1.headers.get('set-cookie') || '').match(/goppo_aff_vid=([^;]+)/)![1]);
    await fetch(`${baseUrl}/api/affiliate/attribute/migrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CUSTOMER_TOKEN}` },
      body: JSON.stringify({ visitorId: v1 }),
    });

    // second visit should not overwrite
    const sc2 = await createLink();
    const r2 = await fetch(`${baseUrl}/r/${sc2}`, { redirect: 'manual' });
    const v2 = decodeURIComponent((r2.headers.get('set-cookie') || '').match(/goppo_aff_vid=([^;]+)/)![1]);
    const mig = await fetch(`${baseUrl}/api/affiliate/attribute/migrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CUSTOMER_TOKEN}` },
      body: JSON.stringify({ visitorId: v2 }),
    });
    const migData: any = await mig.json();
    expect(migData.alreadyAttributed).toBe(true);
  });

  test('self-referral prevention', async () => {
    const shortCode = await createLink();
    const res = await fetch(`${baseUrl}/r/${shortCode}`, { redirect: 'manual' });
    const visitorId = decodeURIComponent((res.headers.get('set-cookie') || '').match(/goppo_aff_vid=([^;]+)/)![1]);
    const mig = await fetch(`${baseUrl}/api/affiliate/attribute/migrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${SELF_TOKEN}` },
      body: JSON.stringify({ visitorId }),
    });
    const migData: any = await mig.json();
    expect(migData.migrated).not.toBe(true);
    expect(migData.reason).toBe('self_referral');
  });

  test('invalid visitor id rejected', async () => {
    const mig = await fetch(`${baseUrl}/api/affiliate/attribute/migrate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CUSTOMER_TOKEN}` },
      body: JSON.stringify({ visitorId: 'not-a-valid-id' }),
    });
    expect(mig.status).toBe(400);
  });

  test('normal story link has no affiliate tracking', async () => {
    // direct story URL should not set cookie
    const res = await fetch(`${baseUrl}/story/${STORY_ID}`, { redirect: 'manual' });
    const setCookie = res.headers.get('set-cookie') || '';
    expect(setCookie).not.toContain('goppo_aff_vid=');
  });
});

// Expiry behavior tests (separate server instance with configured expiry)
describe('anonymous attribution expiry', () => {
  let eTempDir = '';
  let eServer: http.Server | null = null;
  let eBaseUrl = '';

  beforeAll(async () => {
    eTempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goppo-anon-expiry-'));
    // write state with expiryDays = 1 and an already-expired anon attribution via direct file? 
    // We'll rely on creating a link then manipulating by using a server with expiryDays=1.
    const now = new Date().toISOString();
    fs.writeFileSync(
      path.join(eTempDir, 'platform-state-v2.json'),
      JSON.stringify({
        stories: [{ id: STORY_ID, title: 'Anon Attribution Story', category: 'audio', mediaType: 'audio', language: 'bn', publicationStatus: 'published', accessPolicy: 'ticket_only', ticketPriceInr: 1000, episodes: [{ id: 'ep-1', title: 'Episode 1', isFree: false }] }],
        deletedStoryIds: [],
        categoryToggles: { audio: true, animation: true, films: true },
        users: {
          usr_aff: { id: 'usr_aff', firebaseUid: 'uid_aff', name: 'Affiliate User', email: 'aff@example.test', role: 'listener', preferredLanguage: 'bn', purchasedStoryIds: [], storyEntitlements: {}, membership: { planId: 'npass_monthly_9', priceInr: 9, status: 'INACTIVE' } },
          usr_cust: { id: 'usr_cust', firebaseUid: 'uid_cust', name: 'Customer User', email: 'cust@example.test', role: 'listener', preferredLanguage: 'bn', purchasedStoryIds: [], storyEntitlements: {}, membership: { planId: 'npass_monthly_9', priceInr: 9, status: 'INACTIVE' } },
        },
        editors: {}, sessions: {}, orders: [], progressByUser: {}, adSettings: null, fcmTokensByUser: {},
        affiliateApplications: { app_aff: { id: 'app_aff', userId: 'usr_aff', firebaseUid: 'uid_aff', displayName: 'Affiliate User', email: 'aff@example.test', status: 'approved', termsAccepted: true, termsAcceptedAt: now, createdAt: now, updatedAt: now } },
        affiliates: { 'AFF-ANON': { affiliateId: 'AFF-ANON', userId: 'usr_aff', firebaseUid: 'uid_aff', displayName: 'Affiliate User', email: 'aff@example.test', status: 'active', applicationId: 'app_aff', commissionRate: 15, createdAt: now, updatedAt: now } },
        affiliateLinks: {}, affiliateClicks: [], affiliateAttributions: {}, affiliateCommissions: {}, affiliateWithdrawals: {}, affiliatePaymentDetails: {},
        affiliateSettings: { commissionRate: 15, minimumWithdrawalAmount: 100, commissionClearanceDays: null, attributionExpiryDays: 1, attributionStorageStrategy: 'server_session', selfReferralPrevention: true },
        affiliateShortCodeIndex: {}, affiliateAttributionByCustomer: {}, usedGatewayPaymentIds: [],
      }),
      'utf-8',
    );
    const { app } = createGoppoApp({
      dataDir: eTempDir,
      isProductionOverride: true,
      allowSandboxOverride: false,
      skipCloudHydration: true,
      disableLiveFirebaseAdmin: true,
      verifyTokenImpl: async (token) => {
        if (token === AFFILIATE_TOKEN) return { uid: 'uid_aff', email: 'aff@example.test', emailVerified: true, name: 'Affiliate User' };
        if (token === CUSTOMER_TOKEN) return { uid: 'uid_cust', email: 'cust@example.test', emailVerified: true, name: 'Customer User' };
        return null;
      },
    });
    eServer = http.createServer(app);
    await new Promise<void>((resolve) => eServer!.listen(0, '127.0.0.1', () => resolve()));
    const addr = eServer.address() as AddressInfo;
    eBaseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    if (eServer) await new Promise<void>((resolve, reject) => eServer!.close((e) => (e ? reject(e) : resolve())));
    fs.rmSync(eTempDir, { recursive: true, force: true });
  });

  async function createLink(base: string): Promise<string> {
    const res = await fetch(`${base}/api/affiliate/links`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AFFILIATE_TOKEN}` },
      body: JSON.stringify({ storyId: STORY_ID }),
    });
    const data: any = await res.json();
    return data.link.shortCode;
  }

  test('configured expiry sets expiresAt on anon attribution', async () => {
    const shortCode = await createLink(eBaseUrl);
    const res = await fetch(`${eBaseUrl}/r/${shortCode}`, { redirect: 'manual' });
    expect(res.status).toBe(302);
    // read persisted state file
    const stateRaw = fs.readFileSync(path.join(eTempDir, 'platform-state-v2.json'), 'utf-8');
    const state: any = JSON.parse(stateRaw);
    const anon = Object.values(state.affiliateAttributions || {}).find((a: any) => String(a.customerId).startsWith('anon_'));
    expect(anon).toBeTruthy();
    expect(typeof (anon as any).expiresAt).toBe('string');
  });

  test('no expiry when attributionExpiryDays unconfigured', async () => {
    const linkRes = await fetch(`${baseUrl}/api/affiliate/links`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AFFILIATE_TOKEN}` },
      body: JSON.stringify({ storyId: STORY_ID }),
    });
    const linkData: any = await linkRes.json();
    const shortCode = linkData.link.shortCode;
    const res = await fetch(`${baseUrl}/r/${shortCode}`, { redirect: 'manual' });
    expect(res.status).toBe(302);
    const stateRaw = fs.readFileSync(path.join(tempDir, 'platform-state-v2.json'), 'utf-8');
    const state: any = JSON.parse(stateRaw);
    const anon = Object.values(state.affiliateAttributions || {}).find((a: any) => String(a.customerId).startsWith('anon_'));
    expect(anon).toBeTruthy();
    expect((anon as any).expiresAt).toBeUndefined();
  });
});
