import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createGoppoApp } from '../server.ts';
import {
  clearCommissionTx,
  createAffiliateApplicationTx,
  createAttributionTx,
  createCommissionTx,
  createWithdrawalTx,
  getAffiliateAdminFirestore,
  initAffiliateEncryptionKey,
  loadAffiliateStateFromFirestore,
  processDueCommissions,
  recordAffiliateClickAtomic,
  reverseCommissionTx,
  reviewAffiliateApplicationTx,
  reviewWithdrawalTx,
} from '../server/affiliateFirestore.ts';

const EMULATOR_HOST = (process.env.FIRESTORE_EMULATOR_HOST || '').trim();
const EMULATOR_PROJECT = (process.env.FIREBASE_PROJECT_ID || '').trim();
const EMULATOR_DB = (process.env.FIREBASE_DATABASE_ID || '').trim();
// Safety gate: these tests run only against an explicitly named demo emulator project.
const EMULATOR_SAFE =
  Boolean(EMULATOR_HOST) &&
  EMULATOR_PROJECT.startsWith('demo-') &&
  EMULATOR_PROJECT !== 'goppo-kahini' &&
  EMULATOR_DB === '(default)';

const describeEmu = EMULATOR_SAFE ? describe : describe.skip;
const emuTest = (name: string, fn: () => Promise<void> | void) => test(name, fn, 30000);

const AFFILIATE_COLLECTIONS = [
  'affiliateApplications',
  'affiliates',
  'affiliateLinks',
  'affiliateClicks',
  'affiliateAttributions',
  'affiliateCommissions',
  'affiliateWithdrawals',
  'affiliateSettings',
  'affiliatePaymentDetails',
];

const TEST_KEY = 'emulator-only-test-key-0123456789abcdef';
const SYNTHETIC_APP_ID = 'emulator-test-app-id';
const SYNTHETIC_KEY_SECRET = 'emulator-test-key-secret';
const SYNTHETIC_WEBHOOK_SECRET = 'emulator-test-webhook-secret';
const STORY_ID = 'story_emu_1';

const AFF_TOKEN = 'mock.emulaff.token';
const CUSTOMER_TOKEN = 'mock.emulcust.token';
const ADMIN_TOKEN = 'mock.emuladmin.token';
const OTHER_TOKEN = 'mock.emulother.token';

const ENV_KEYS = [
  'GOPPO_NO_AUTOSTART',
  'GOPPO_DISABLE_CLOUD_METADATA',
  'GOPPO_DISABLE_AFFILIATE_FIRESTORE',
  'K_SERVICE',
  'CLOUD_RUN_JOB',
  'AFFILIATE_PAYMENT_ENCRYPTION_KEY',
];
const SAVED_ENV = new Map<string, string | undefined>();
for (const key of ENV_KEYS) SAVED_ENV.set(key, process.env[key]);

const nowIso = () => new Date().toISOString();
const daysAgoIso = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

function makeAffiliate(id: string, overrides: Record<string, any> = {}) {
  const now = nowIso();
  return {
    affiliateId: id,
    userId: `usr_${id}`,
    firebaseUid: `uid_${id}`,
    displayName: `Affiliate ${id}`,
    email: `${id}@example.test`,
    status: 'active',
    applicationId: `app_${id}`,
    commissionRate: 15,
    createdAt: now,
    updatedAt: now,
    approvedBy: 'admin',
    approvedAt: now,
    totalClicks: 0,
    totalSales: 0,
    totalCommissionEarned: 0,
    totalCommissionPending: 0,
    totalCommissionAvailable: 0,
    totalWithdrawn: 0,
    ...overrides,
  };
}

function makeApplication(id: string, userId: string, firebaseUid: string) {
  const now = nowIso();
  return {
    id,
    userId,
    firebaseUid,
    displayName: 'Emulator Applicant',
    email: `${userId}@example.test`,
    preferredLanguage: 'bn',
    status: 'pending',
    termsAccepted: true,
    termsAcceptedAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

function makeCommission(
  id: string,
  affiliateId: string,
  customerId: string,
  orderId: string,
  overrides: Record<string, any> = {},
) {
  const now = overrides.paymentVerifiedAt || nowIso();
  return {
    id,
    affiliateId,
    customerId,
    orderId,
    storyId: STORY_ID,
    ticketPrice: 1000,
    commissionRate: 15,
    commissionAmount: 150,
    currency: 'INR',
    paymentVerified: true,
    paymentVerifiedAt: now,
    status: 'pending',
    refundStatus: 'none',
    statusHistory: [
      { status: 'pending', at: now, by: 'system (verified payment)', note: 'created' },
    ],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeWithdrawal(
  id: string,
  affiliateId: string,
  amount: number,
  overrides: Record<string, any> = {},
) {
  const now = nowIso();
  return {
    id,
    affiliateId,
    amount,
    currency: 'INR',
    payoutMethod: 'upi',
    upiId: 'gcm:placeholder',
    status: 'pending',
    requestedAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeWebhookSignature(rawBody: string, timestamp: string): string {
  return crypto.createHmac('sha256', SYNTHETIC_WEBHOOK_SECRET).update(`${timestamp}${rawBody}`).digest('base64');
}

describeEmu('Firestore emulator affiliate transactions', () => {
  let tempDir = '';
  let server: http.Server | null = null;
  let baseUrl = '';
  let db: any;
  let appState: any;

  async function clearAffiliateCollections() {
    for (const collection of AFFILIATE_COLLECTIONS) {
      const snap = await db.collection(collection).get();
      for (const doc of snap.docs) {
        await doc.ref.delete();
      }
    }
  }

  async function setDoc(collection: string, id: string, data: Record<string, any>) {
    await db.collection(collection).doc(id).set(data, { merge: false });
  }

  async function getDocData(collection: string, id: string) {
    const snap = await db.collection(collection).doc(id).get();
    return snap.exists ? snap.data() : null;
  }

  async function countCollection(collection: string) {
    const snap = await db.collection(collection).get();
    return snap.size;
  }

  async function postWebhook(rawBody: string) {
    const timestamp = '1798531000000';
    const signature = makeWebhookSignature(rawBody, timestamp);
    const res = await fetch(`${baseUrl}/api/cashfree/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-signature': signature,
        'x-webhook-timestamp': timestamp,
      },
      body: rawBody,
    });
    const raw = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(raw);
    } catch {
      json = null;
    }
    return { status: res.status, json };
  }

  beforeAll(async () => {
    // Re-assert the safety gate inside the hook before touching Firestore.
    if (!EMULATOR_SAFE) throw new Error('Emulator safety gate failed');

    process.env.GOPPO_NO_AUTOSTART = 'true';
    process.env.GOPPO_DISABLE_CLOUD_METADATA = 'true';
    delete process.env.GOPPO_DISABLE_AFFILIATE_FIRESTORE;
    process.env.K_SERVICE = 'emulator-test';
    delete process.env.CLOUD_RUN_JOB;
    process.env.AFFILIATE_PAYMENT_ENCRYPTION_KEY = TEST_KEY;
    await initAffiliateEncryptionKey();

    db = getAffiliateAdminFirestore();
    if (!db) throw new Error('Emulator Firestore Admin client is unavailable');

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goppo-emulator-api-'));
    const now = nowIso();
    fs.writeFileSync(
      path.join(tempDir, 'platform-state-v2.json'),
      JSON.stringify({
        stories: [
          {
            id: STORY_ID,
            title: 'Emulator Ticket Story',
            category: 'audio',
            mediaType: 'audio',
            language: 'bn',
            publicationStatus: 'published',
            accessPolicy: 'ticket_only',
            ticketPriceInr: 1000,
            episodes: [{ id: 'ep-emu-1', title: 'Episode 1', isFree: false }],
          },
        ],
        deletedStoryIds: [],
        categoryToggles: { audio: true, animation: true, films: true },
        users: {
          usr_aff: {
            id: 'usr_aff',
            firebaseUid: 'uid_aff',
            name: 'Emulator Affiliate',
            email: 'aff-emu@example.test',
            role: 'listener',
            preferredLanguage: 'bn',
            purchasedStoryIds: [],
            storyEntitlements: {},
            membership: { planId: 'npass_monthly_9', priceInr: 9, status: 'INACTIVE' },
          },
          usr_customer: {
            id: 'usr_customer',
            firebaseUid: 'uid_customer',
            name: 'Emulator Customer',
            email: 'cust-emu@example.test',
            role: 'listener',
            preferredLanguage: 'bn',
            purchasedStoryIds: [],
            storyEntitlements: {},
            membership: { planId: 'npass_monthly_9', priceInr: 9, status: 'INACTIVE' },
          },
          usr_other: {
            id: 'usr_other',
            firebaseUid: 'uid_other',
            name: 'Emulator Other',
            email: 'other-emu@example.test',
            role: 'listener',
            preferredLanguage: 'bn',
            purchasedStoryIds: [],
            storyEntitlements: {},
            membership: { planId: 'npass_monthly_9', priceInr: 9, status: 'INACTIVE' },
          },
          usr_admin: {
            id: 'usr_admin',
            firebaseUid: 'uid_admin',
            name: 'Emulator Admin',
            email: 'joydas.21071997@gmail.com',
            role: 'admin',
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
        affiliateApplications: {},
        affiliates: {},
        affiliateLinks: {},
        affiliateClicks: [],
        affiliateAttributions: {},
        affiliateCommissions: {},
        affiliateWithdrawals: {},
        affiliateSettings: {
          commissionRate: 15,
          minimumWithdrawalAmount: null,
          commissionClearanceDays: null,
          attributionStorageStrategy: 'server_session',
          selfReferralPrevention: true,
        },
        affiliateShortCodeIndex: {},
        affiliateAttributionByCustomer: {},
        affiliatePaymentDetails: {},
        usedGatewayPaymentIds: [],
        nPassMonthlyPriceInr: 9,
        pricingMigratedTo9: true,
      }),
      'utf-8',
    );

    const { app, state } = createGoppoApp({
      dataDir: tempDir,
      isProductionOverride: true,
      allowSandboxOverride: false,
      skipCloudHydration: true,
      disableLiveFirebaseAdmin: true,
      verifyTokenImpl: async (token) => {
        if (token === AFF_TOKEN) {
          return { uid: 'uid_aff', email: 'aff-emu@example.test', emailVerified: true, name: 'Emulator Affiliate' };
        }
        if (token === CUSTOMER_TOKEN) {
          return { uid: 'uid_customer', email: 'cust-emu@example.test', emailVerified: true, name: 'Emulator Customer' };
        }
        if (token === ADMIN_TOKEN) {
          return { uid: 'uid_admin', email: 'joydas.21071997@gmail.com', emailVerified: true, name: 'Emulator Admin' };
        }
        if (token === OTHER_TOKEN) {
          return { uid: 'uid_other', email: 'other-emu@example.test', emailVerified: true, name: 'Emulator Other' };
        }
        return null;
      },
      paymentGatewayOverride: {
        enabled: true,
        provider: 'cashfree',
        keyId: SYNTHETIC_APP_ID,
        keySecret: SYNTHETIC_KEY_SECRET,
        webhookSecret: SYNTHETIC_WEBHOOK_SECRET,
      },
    });
    appState = state;

    server = http.createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    await clearAffiliateCollections();
  });

  beforeEach(async () => {
    await clearAffiliateCollections();
  });

  afterAll(async () => {
    try {
      if (db) await clearAffiliateCollections();
    } catch {
      // Ignore cleanup errors when the emulator has already stopped.
    }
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

  emuTest('concurrent affiliate application creation is atomic and duplicate-safe', async () => {
    const application = makeApplication('affapp_emu_concurrent', 'usr_applicant_1', 'uid_applicant_1');
    const [first, second] = await Promise.all([
      createAffiliateApplicationTx({
        application,
        userId: 'usr_applicant_1',
        firebaseUid: 'uid_applicant_1',
      }),
      createAffiliateApplicationTx({
        application,
        userId: 'usr_applicant_1',
        firebaseUid: 'uid_applicant_1',
      }),
    ]);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect([first, second].filter((r) => r.created).length).toBe(1);
    expect([first, second].find((r) => !r.created)?.reason).toBe('ALREADY_EXISTS');
    expect(await countCollection('affiliateApplications')).toBe(1);

    const duplicate = await createAffiliateApplicationTx({
      application: makeApplication('affapp_emu_other_doc', 'usr_applicant_1', 'uid_applicant_1'),
      userId: 'usr_applicant_1',
      firebaseUid: 'uid_applicant_1',
    });
    expect(duplicate).toMatchObject({ ok: true, created: false, reason: 'ALREADY_EXISTS' });

    await setDoc(
      'affiliates',
      'AFF-EMU-EXISTING',
      makeAffiliate('AFF-EMU-EXISTING', { userId: 'usr_existing_aff', firebaseUid: 'uid_existing_aff' }),
    );
    const existingAffiliate = await createAffiliateApplicationTx({
      application: makeApplication('affapp_emu_existing_aff', 'usr_existing_aff', 'uid_existing_aff'),
      userId: 'usr_existing_aff',
      firebaseUid: 'uid_existing_aff',
    });
    expect(existingAffiliate).toMatchObject({ ok: true, created: false, reason: 'ALREADY_AFFILIATE' });
  });

  emuTest('application approval and rejection are transactional and concurrent approval is safe', async () => {
    await setDoc(
      'affiliateApplications',
      'app_emu_review_1',
      makeApplication('app_emu_review_1', 'usr_review_1', 'uid_review_1'),
    );

    const [approveA, approveB] = await Promise.all([
      reviewAffiliateApplicationTx({
        applicationId: 'app_emu_review_1',
        applicationPatch: { status: 'approved', reviewedBy: 'admin' },
        affiliateWrites: [
          {
            affiliateId: 'AFF-EMU-REVIEW-A',
            data: makeAffiliate('AFF-EMU-REVIEW-A', {
              userId: 'usr_review_1',
              firebaseUid: 'uid_review_1',
              applicationId: 'app_emu_review_1',
            }),
            createOnly: true,
          },
        ],
        action: 'approve',
      }),
      reviewAffiliateApplicationTx({
        applicationId: 'app_emu_review_1',
        applicationPatch: { status: 'approved', reviewedBy: 'admin' },
        affiliateWrites: [
          {
            affiliateId: 'AFF-EMU-REVIEW-B',
            data: makeAffiliate('AFF-EMU-REVIEW-B', {
              userId: 'usr_review_1',
              firebaseUid: 'uid_review_1',
              applicationId: 'app_emu_review_1',
            }),
            createOnly: true,
          },
        ],
        action: 'approve',
      }),
    ]);

    expect([approveA, approveB].filter((r) => r.ok).length).toBe(1);
    expect([approveA, approveB].find((r) => !r.ok)?.reason).toBe('ALREADY_APPROVED');
    expect((await getDocData('affiliateApplications', 'app_emu_review_1'))?.status).toBe('approved');
    expect(await countCollection('affiliates')).toBe(1);

    await setDoc(
      'affiliateApplications',
      'app_emu_review_2',
      makeApplication('app_emu_review_2', 'usr_review_2', 'uid_review_2'),
    );
    const rejected = await reviewAffiliateApplicationTx({
      applicationId: 'app_emu_review_2',
      applicationPatch: { status: 'rejected', reviewedBy: 'admin', rejectionReason: 'Incomplete details' },
      action: 'reject',
    });
    expect(rejected).toEqual({ ok: true });
    const rejectedApp = await getDocData('affiliateApplications', 'app_emu_review_2');
    expect(rejectedApp?.status).toBe('rejected');
    expect(rejectedApp?.rejectionReason).toBe('Incomplete details');
    expect(await countCollection('affiliates')).toBe(1);
  });

  emuTest('first valid referral attribution wins under concurrent requests', async () => {
    const [first, second] = await Promise.all([
      createAttributionTx({
        customerId: 'cust_attr_concurrent',
        affiliateId: 'AFF-ATTR-A',
        attribution: {
          id: 'affattr_emu_a',
          customerId: 'cust_attr_concurrent',
          affiliateId: 'AFF-ATTR-A',
          shortCode: 'CODEA111',
          storyId: STORY_ID,
          attributedAt: nowIso(),
          isActive: true,
        },
      }),
      createAttributionTx({
        customerId: 'cust_attr_concurrent',
        affiliateId: 'AFF-ATTR-B',
        attribution: {
          id: 'affattr_emu_b',
          customerId: 'cust_attr_concurrent',
          affiliateId: 'AFF-ATTR-B',
          shortCode: 'CODEB222',
          storyId: STORY_ID,
          attributedAt: nowIso(),
          isActive: true,
        },
      }),
    ]);

    expect([first, second].filter((r) => r.ok && r.created).length).toBe(1);
    const loser = [first, second].find((r) => !r.created);
    expect(loser).toMatchObject({ ok: true, created: false, reason: 'ALREADY_ATTRIBUTED' });

    const winnerAffiliate = first.created ? 'AFF-ATTR-A' : 'AFF-ATTR-B';
    const state = await loadAffiliateStateFromFirestore();
    expect(state?.affiliateAttributionByCustomer?.cust_attr_concurrent).toBe(winnerAffiliate);
    const attrSnap = await db
      .collection('affiliateAttributions')
      .where('customerId', '==', 'cust_attr_concurrent')
      .get();
    const realAttributions = attrSnap.docs.filter((d: any) => d.id.startsWith('affattr_'));
    expect(realAttributions.length).toBe(1);
  });

  emuTest('concurrent referral clicks increment counters without lost updates', async () => {
    const affiliate = makeAffiliate('AFF-CLICKS');
    const link = {
      id: 'afflink_emu_clicks',
      affiliateId: 'AFF-CLICKS',
      storyId: STORY_ID,
      shortCode: 'CLICK123',
      status: 'active',
      createdAt: nowIso(),
      updatedAt: nowIso(),
      createdBy: 'usr_AFF-CLICKS',
      clicks: 0,
      uniqueClicks: 0,
      conversions: 0,
    };
    await setDoc('affiliates', 'AFF-CLICKS', affiliate);
    await setDoc('affiliateLinks', link.id, link);

    const results = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        recordAffiliateClickAtomic({
          click: {
            id: `click_emu_${index}`,
            shortCode: link.shortCode,
            affiliateId: affiliate.affiliateId,
            storyId: STORY_ID,
            visitorId: `visitor_${index}`,
            clickedAt: nowIso(),
            isUnique: true,
          },
          linkId: link.id,
          affiliateId: affiliate.affiliateId,
          now: nowIso(),
        }),
      ),
    );

    expect(results.every(Boolean)).toBe(true);
    const updatedLink = await getDocData('affiliateLinks', link.id);
    const updatedAffiliate = await getDocData('affiliates', 'AFF-CLICKS');
    expect(updatedLink?.clicks).toBe(12);
    expect(updatedLink?.uniqueClicks).toBe(12);
    expect(updatedAffiliate?.totalClicks).toBe(12);
    expect(await countCollection('affiliateClicks')).toBe(12);
  });

  emuTest('commission creation prevents duplicate and first-purchase races', async () => {
    await setDoc('affiliates', 'AFF-COMM', makeAffiliate('AFF-COMM'));
    await setDoc('affiliateLinks', 'afflink_emu_comm', {
      id: 'afflink_emu_comm',
      affiliateId: 'AFF-COMM',
      storyId: STORY_ID,
      shortCode: 'COMM1234',
      status: 'active',
      createdAt: nowIso(),
      updatedAt: nowIso(),
      createdBy: 'usr_AFF-COMM',
      clicks: 0,
      uniqueClicks: 0,
      conversions: 0,
    });

    const commission = makeCommission('affcomm_emu_order_1', 'AFF-COMM', 'cust_comm_1', 'order_emu_1');
    const first = await createCommissionTx({
      commissionId: commission.id,
      commission,
      affiliateId: 'AFF-COMM',
      customerId: 'cust_comm_1',
      commissionAmount: 150,
      linkId: 'afflink_emu_comm',
    });
    expect(first).toMatchObject({ ok: true, created: true });

    const duplicate = await createCommissionTx({
      commissionId: commission.id,
      commission,
      affiliateId: 'AFF-COMM',
      customerId: 'cust_comm_1',
      commissionAmount: 150,
      linkId: 'afflink_emu_comm',
    });
    expect(duplicate).toMatchObject({ ok: true, created: false, reason: 'ALREADY_EXISTS' });

    const sameCustomerNewOrder = await createCommissionTx({
      commissionId: 'affcomm_emu_order_2',
      commission: makeCommission('affcomm_emu_order_2', 'AFF-COMM', 'cust_comm_1', 'order_emu_2'),
      affiliateId: 'AFF-COMM',
      customerId: 'cust_comm_1',
      commissionAmount: 150,
      linkId: 'afflink_emu_comm',
    });
    expect(sameCustomerNewOrder).toMatchObject({
      ok: true,
      created: false,
      reason: 'CUSTOMER_ALREADY_COMMISSIONED',
    });

    let aff = await getDocData('affiliates', 'AFF-COMM');
    expect(aff.totalSales).toBe(1);
    expect(aff.totalCommissionEarned).toBe(150);
    expect(aff.totalCommissionPending).toBe(150);
    expect((await getDocData('affiliateLinks', 'afflink_emu_comm')).conversions).toBe(1);

    // Concurrent different orders for the same customer: only one commission can win.
    await setDoc('affiliates', 'AFF-COMM-RACE', makeAffiliate('AFF-COMM-RACE'));
    const raceResults = await Promise.all([
      createCommissionTx({
        commissionId: 'affcomm_emu_race_a',
        commission: makeCommission('affcomm_emu_race_a', 'AFF-COMM-RACE', 'cust_comm_race', 'order_race_a'),
        affiliateId: 'AFF-COMM-RACE',
        customerId: 'cust_comm_race',
        commissionAmount: 150,
      }),
      createCommissionTx({
        commissionId: 'affcomm_emu_race_b',
        commission: makeCommission('affcomm_emu_race_b', 'AFF-COMM-RACE', 'cust_comm_race', 'order_race_b'),
        affiliateId: 'AFF-COMM-RACE',
        customerId: 'cust_comm_race',
        commissionAmount: 150,
      }),
    ]);
    expect(raceResults.filter((r) => r.ok && r.created).length).toBe(1);
    expect(raceResults.find((r) => !r.created)).toMatchObject({ ok: true, created: false });
    aff = await getDocData('affiliates', 'AFF-COMM-RACE');
    expect(aff.totalSales).toBe(1);
    expect(aff.totalCommissionPending).toBe(150);

    await setDoc('affiliates', 'AFF-INACTIVE', makeAffiliate('AFF-INACTIVE', { status: 'suspended' }));
    const inactive = await createCommissionTx({
      commissionId: 'affcomm_emu_inactive',
      commission: makeCommission('affcomm_emu_inactive', 'AFF-INACTIVE', 'cust_inactive', 'order_inactive'),
      affiliateId: 'AFF-INACTIVE',
      customerId: 'cust_inactive',
      commissionAmount: 150,
    });
    expect(inactive).toMatchObject({ ok: false, created: false, reason: 'AFFILIATE_NOT_ACTIVE' });
  });

  emuTest('manual and automatic commission clearance obey policy and are idempotent', async () => {
    await setDoc(
      'affiliates',
      'AFF-CLEAR',
      makeAffiliate('AFF-CLEAR', { totalCommissionEarned: 150, totalCommissionPending: 150 }),
    );
    const manual = makeCommission('affcomm_emu_manual', 'AFF-CLEAR', 'cust_manual', 'order_manual');
    await setDoc('affiliateCommissions', manual.id, manual);

    const notConfigured = await clearCommissionTx({
      commissionId: manual.id,
      clearedBy: 'system (clearance rule)',
      manual: false,
      clearanceDays: null,
      now: nowIso(),
    });
    expect(notConfigured).toMatchObject({ ok: false, cleared: false, reason: 'CLEARANCE_NOT_CONFIGURED' });
    expect((await getDocData('affiliateCommissions', manual.id)).status).toBe('pending');

    const cleared = await clearCommissionTx({
      commissionId: manual.id,
      clearedBy: 'admin_emu',
      manual: true,
      now: nowIso(),
    });
    expect(cleared).toMatchObject({ ok: true, cleared: true });
    expect((await getDocData('affiliateCommissions', manual.id)).status).toBe('available');
    let aff = await getDocData('affiliates', 'AFF-CLEAR');
    expect(aff.totalCommissionPending).toBe(0);
    expect(aff.totalCommissionAvailable).toBe(150);

    const duplicate = await clearCommissionTx({
      commissionId: manual.id,
      clearedBy: 'admin_emu',
      manual: true,
      now: nowIso(),
    });
    expect(duplicate).toMatchObject({ ok: false, cleared: false, reason: 'INVALID_TRANSITION_available' });
    aff = await getDocData('affiliates', 'AFF-CLEAR');
    expect(aff.totalCommissionAvailable).toBe(150);

    await setDoc(
      'affiliates',
      'AFF-FUTURE',
      makeAffiliate('AFF-FUTURE', { totalCommissionEarned: 150, totalCommissionPending: 150 }),
    );
    const future = makeCommission('affcomm_emu_future', 'AFF-FUTURE', 'cust_future', 'order_future', {
      paymentVerifiedAt: nowIso(),
    });
    await setDoc('affiliateCommissions', future.id, future);
    const tooNew = await clearCommissionTx({
      commissionId: future.id,
      clearedBy: 'system (clearance rule)',
      manual: false,
      clearanceDays: 30,
      now: nowIso(),
    });
    expect(tooNew).toMatchObject({ ok: false, cleared: false, reason: 'NOT_YET_ELIGIBLE' });
    expect((await getDocData('affiliateCommissions', future.id)).status).toBe('pending');

    await setDoc(
      'affiliates',
      'AFF-DUE',
      makeAffiliate('AFF-DUE', { totalCommissionEarned: 150, totalCommissionPending: 150 }),
    );
    const due = makeCommission('affcomm_emu_due', 'AFF-DUE', 'cust_due', 'order_due', {
      paymentVerifiedAt: daysAgoIso(40),
    });
    await setDoc('affiliateCommissions', due.id, due);
    const autoCleared = await clearCommissionTx({
      commissionId: due.id,
      clearedBy: 'system (clearance rule)',
      manual: false,
      clearanceDays: 30,
      now: nowIso(),
    });
    expect(autoCleared).toMatchObject({ ok: true, cleared: true });
    expect((await getDocData('affiliateCommissions', due.id)).status).toBe('available');
    aff = await getDocData('affiliates', 'AFF-DUE');
    expect(aff.totalCommissionPending).toBe(0);
    expect(aff.totalCommissionAvailable).toBe(150);

    // Batch automatic clearance clears only due commissions and is idempotent.
    await setDoc(
      'affiliates',
      'AFF-BATCH',
      makeAffiliate('AFF-BATCH', { totalCommissionEarned: 300, totalCommissionPending: 300 }),
    );
    const oldOne = makeCommission('affcomm_emu_batch_old', 'AFF-BATCH', 'cust_b1', 'order_b1', {
      paymentVerifiedAt: daysAgoIso(45),
    });
    const newOne = makeCommission('affcomm_emu_batch_new', 'AFF-BATCH', 'cust_b2', 'order_b2', {
      paymentVerifiedAt: daysAgoIso(2),
    });
    await setDoc('affiliateCommissions', oldOne.id, oldOne);
    await setDoc('affiliateCommissions', newOne.id, newOne);

    const batchFirst = await processDueCommissions(30, nowIso());
    expect(batchFirst.ok).toBe(true);
    expect(batchFirst.cleared.map((c) => c.id)).toEqual([oldOne.id]);
    expect((await getDocData('affiliateCommissions', oldOne.id)).status).toBe('available');
    expect((await getDocData('affiliateCommissions', newOne.id)).status).toBe('pending');
    aff = await getDocData('affiliates', 'AFF-BATCH');
    expect(aff.totalCommissionAvailable).toBe(150);
    expect(aff.totalCommissionPending).toBe(150);

    const batchSecond = await processDueCommissions(30, nowIso());
    expect(batchSecond.ok).toBe(true);
    expect(batchSecond.cleared.length).toBe(0);
  });

  emuTest('refund reversal is transactional, idempotent, and handles pending/available balances', async () => {
    await setDoc(
      'affiliates',
      'AFF-REFUND-PENDING',
      makeAffiliate('AFF-REFUND-PENDING', { totalCommissionEarned: 150, totalCommissionPending: 150 }),
    );
    const pendingCommission = makeCommission(
      'affcomm_emu_refund_pending',
      'AFF-REFUND-PENDING',
      'cust_refund_1',
      'order_refund_1',
    );
    await setDoc('affiliateCommissions', pendingCommission.id, pendingCommission);

    const reversed = await reverseCommissionTx({
      orderId: 'order_refund_1',
      reversedBy: 'system (refund)',
      reason: 'Payment refunded',
    });
    expect(reversed).toMatchObject({ ok: true, reversed: true });
    let commission = await getDocData('affiliateCommissions', pendingCommission.id);
    expect(commission.status).toBe('reversed');
    expect(commission.refundStatus).toBe('reversed');
    expect(commission.statusHistory.length).toBe(2);
    let aff = await getDocData('affiliates', 'AFF-REFUND-PENDING');
    expect(aff.totalCommissionEarned).toBe(0);
    expect(aff.totalCommissionPending).toBe(0);
    expect(aff.totalCommissionAvailable).toBe(0);

    const replay = await reverseCommissionTx({
      orderId: 'order_refund_1',
      reversedBy: 'system (refund)',
      reason: 'Payment refunded',
    });
    expect(replay).toMatchObject({ ok: true, reversed: false, reason: 'ALREADY_REVERSED' });
    aff = await getDocData('affiliates', 'AFF-REFUND-PENDING');
    expect(aff.totalCommissionEarned).toBe(0);

    await setDoc(
      'affiliates',
      'AFF-REFUND-AVAILABLE',
      makeAffiliate('AFF-REFUND-AVAILABLE', { totalCommissionEarned: 150, totalCommissionAvailable: 150 }),
    );
    const availableCommission = makeCommission(
      'affcomm_emu_refund_available',
      'AFF-REFUND-AVAILABLE',
      'cust_refund_2',
      'order_refund_2',
      { status: 'available', availableAt: nowIso() },
    );
    await setDoc('affiliateCommissions', availableCommission.id, availableCommission);
    const reversedAvailable = await reverseCommissionTx({
      orderId: 'order_refund_2',
      reversedBy: 'system (refund)',
      reason: 'Payment refunded',
    });
    expect(reversedAvailable).toMatchObject({ ok: true, reversed: true });
    aff = await getDocData('affiliates', 'AFF-REFUND-AVAILABLE');
    expect(aff.totalCommissionEarned).toBe(0);
    expect(aff.totalCommissionAvailable).toBe(0);

    const missing = await reverseCommissionTx({
      orderId: 'order_refund_missing',
      reversedBy: 'system (refund)',
      reason: 'Payment refunded',
    });
    expect(missing).toMatchObject({ ok: true, reversed: false, reason: 'NO_COMMISSION' });

    // Concurrent duplicate refunds must reverse exactly once.
    await setDoc(
      'affiliates',
      'AFF-REFUND-RACE',
      makeAffiliate('AFF-REFUND-RACE', { totalCommissionEarned: 150, totalCommissionPending: 150 }),
    );
    const raceCommission = makeCommission(
      'affcomm_emu_refund_race',
      'AFF-REFUND-RACE',
      'cust_refund_race',
      'order_refund_race',
    );
    await setDoc('affiliateCommissions', raceCommission.id, raceCommission);
    const [refundA, refundB] = await Promise.all([
      reverseCommissionTx({ orderId: 'order_refund_race', reversedBy: 'system (refund)', reason: 'refund' }),
      reverseCommissionTx({ orderId: 'order_refund_race', reversedBy: 'system (refund)', reason: 'refund' }),
    ]);
    expect([refundA, refundB].filter((r) => r.ok && r.reversed).length).toBe(1);
    expect([refundA, refundB].find((r) => r.ok && !r.reversed)?.reason).toBe('ALREADY_REVERSED');
    aff = await getDocData('affiliates', 'AFF-REFUND-RACE');
    expect(aff.totalCommissionEarned).toBe(0);
    expect(aff.totalCommissionPending).toBe(0);
  });

  emuTest('withdrawal reservation, concurrent requests, and review transitions are safe', async () => {
    await setDoc('affiliates', 'AFF-WD', makeAffiliate('AFF-WD'));
    await setDoc(
      'affiliateCommissions',
      'affcomm_emu_wd_1',
      makeCommission('affcomm_emu_wd_1', 'AFF-WD', 'cust_wd_1', 'order_wd_1', {
        status: 'available',
        availableAt: nowIso(),
      }),
    );

    const belowMin = await createWithdrawalTx({
      withdrawal: makeWithdrawal('affwd_emu_below_min', 'AFF-WD', 50),
      affiliateId: 'AFF-WD',
      amount: 50,
      minWithdrawal: 100,
    });
    expect(belowMin).toMatchObject({ ok: false, reason: 'BELOW_MINIMUM' });

    const insufficient = await createWithdrawalTx({
      withdrawal: makeWithdrawal('affwd_emu_insufficient', 'AFF-WD', 200),
      affiliateId: 'AFF-WD',
      amount: 200,
      minWithdrawal: 100,
    });
    expect(insufficient).toMatchObject({ ok: false, reason: 'INSUFFICIENT_BALANCE' });

    const reserved = await createWithdrawalTx({
      withdrawal: makeWithdrawal('affwd_emu_1', 'AFF-WD', 100),
      affiliateId: 'AFF-WD',
      amount: 100,
      minWithdrawal: 100,
    });
    expect(reserved).toEqual({ ok: true });
    let withdrawal = await getDocData('affiliateWithdrawals', 'affwd_emu_1');
    expect(withdrawal?.status).toBe('pending');
    expect((await getDocData('affiliates', 'AFF-WD'))?.lastWithdrawalRequestAt).toBeTruthy();

    const duplicatePending = await createWithdrawalTx({
      withdrawal: makeWithdrawal('affwd_emu_2', 'AFF-WD', 10),
      affiliateId: 'AFF-WD',
      amount: 10,
      minWithdrawal: 10,
    });
    expect(duplicatePending).toMatchObject({ ok: false, reason: 'PENDING_WITHDRAWAL_EXISTS' });

    // Concurrent withdrawal requests must not both reserve the same balance.
    await setDoc('affiliates', 'AFF-WD-RACE', makeAffiliate('AFF-WD-RACE'));
    await setDoc(
      'affiliateCommissions',
      'affcomm_emu_wd_race',
      makeCommission('affcomm_emu_wd_race', 'AFF-WD-RACE', 'cust_wd_race', 'order_wd_race', {
        status: 'available',
        availableAt: nowIso(),
      }),
    );
    const [wdA, wdB] = await Promise.all([
      createWithdrawalTx({
        withdrawal: makeWithdrawal('affwd_emu_race_a', 'AFF-WD-RACE', 100),
        affiliateId: 'AFF-WD-RACE',
        amount: 100,
        minWithdrawal: 100,
      }),
      createWithdrawalTx({
        withdrawal: makeWithdrawal('affwd_emu_race_b', 'AFF-WD-RACE', 100),
        affiliateId: 'AFF-WD-RACE',
        amount: 100,
        minWithdrawal: 100,
      }),
    ]);
    expect([wdA, wdB].filter((r) => r.ok).length).toBe(1);
    const wdLoser = [wdA, wdB].find((r) => !r.ok);
    expect(['PENDING_WITHDRAWAL_EXISTS', 'INSUFFICIENT_BALANCE']).toContain(wdLoser?.reason);
    const raceDocs = await db
      .collection('affiliateWithdrawals')
      .where('affiliateId', '==', 'AFF-WD-RACE')
      .get();
    expect(raceDocs.size).toBe(1);

    // Concurrent approval transitions: only one can approve.
    await setDoc('affiliates', 'AFF-WD-REVIEW', makeAffiliate('AFF-WD-REVIEW'));
    await setDoc(
      'affiliateCommissions',
      'affcomm_emu_wd_review',
      makeCommission('affcomm_emu_wd_review', 'AFF-WD-REVIEW', 'cust_wd_review', 'order_wd_review', {
        status: 'available',
        availableAt: nowIso(),
      }),
    );
    await createWithdrawalTx({
      withdrawal: makeWithdrawal('affwd_emu_review', 'AFF-WD-REVIEW', 100),
      affiliateId: 'AFF-WD-REVIEW',
      amount: 100,
      minWithdrawal: 100,
    });
    const [approveA, approveB] = await Promise.all([
      reviewWithdrawalTx({
        withdrawalId: 'affwd_emu_review',
        action: 'approve',
        patch: { status: 'approved', updatedAt: nowIso() },
      }),
      reviewWithdrawalTx({
        withdrawalId: 'affwd_emu_review',
        action: 'approve',
        patch: { status: 'approved', updatedAt: nowIso() },
      }),
    ]);
    expect([approveA, approveB].filter((r) => r.ok).length).toBe(1);
    expect([approveA, approveB].find((r) => !r.ok)?.reason).toContain('INVALID_TRANSITION');
    const paid = await reviewWithdrawalTx({
      withdrawalId: 'affwd_emu_review',
      action: 'paid',
      patch: { status: 'paid', paidAt: nowIso(), paymentReference: 'EMU-REF' },
    });
    expect(paid.ok).toBe(true);
    const invalidPaid = await reviewWithdrawalTx({
      withdrawalId: 'affwd_emu_review',
      action: 'paid',
      patch: { status: 'paid', paidAt: nowIso() },
    });
    expect(invalidPaid).toMatchObject({ ok: false, reason: 'INVALID_TRANSITION_paid' });

    // Rejecting a pending withdrawal releases the reservation for a later request.
    await setDoc('affiliates', 'AFF-WD-REJECT', makeAffiliate('AFF-WD-REJECT'));
    await setDoc(
      'affiliateCommissions',
      'affcomm_emu_wd_reject',
      makeCommission('affcomm_emu_wd_reject', 'AFF-WD-REJECT', 'cust_wd_reject', 'order_wd_reject', {
        status: 'available',
        availableAt: nowIso(),
      }),
    );
    await createWithdrawalTx({
      withdrawal: makeWithdrawal('affwd_emu_reject_1', 'AFF-WD-REJECT', 100),
      affiliateId: 'AFF-WD-REJECT',
      amount: 100,
      minWithdrawal: 100,
    });
    const rejected = await reviewWithdrawalTx({
      withdrawalId: 'affwd_emu_reject_1',
      action: 'reject',
      patch: { status: 'rejected', rejectionReason: 'Invalid payout details', updatedAt: nowIso() },
    });
    expect(rejected.ok).toBe(true);
    const afterReject = await createWithdrawalTx({
      withdrawal: makeWithdrawal('affwd_emu_reject_2', 'AFF-WD-REJECT', 100),
      affiliateId: 'AFF-WD-REJECT',
      amount: 100,
      minWithdrawal: 100,
    });
    expect(afterReject).toEqual({ ok: true });

    // The stored withdrawal remains intact for admin review.
    withdrawal = await getDocData('affiliateWithdrawals', 'affwd_emu_1');
    expect(withdrawal?.status).toBe('pending');
  });

  emuTest('simultaneous clearance and refund on one commission end in a consistent state', async () => {
    await setDoc(
      'affiliates',
      'AFF-RACE-MIX',
      makeAffiliate('AFF-RACE-MIX', { totalCommissionEarned: 150, totalCommissionPending: 150 }),
    );
    const commission = makeCommission(
      'affcomm_emu_mix',
      'AFF-RACE-MIX',
      'cust_mix',
      'order_mix',
      { paymentVerifiedAt: daysAgoIso(40) },
    );
    await setDoc('affiliateCommissions', commission.id, commission);

    const [clearResult, reverseResult] = await Promise.all([
      clearCommissionTx({
        commissionId: commission.id,
        clearedBy: 'admin_emu',
        manual: true,
        now: nowIso(),
      }),
      reverseCommissionTx({
        orderId: 'order_mix',
        reversedBy: 'system (refund)',
        reason: 'Payment refunded',
      }),
    ]);

    expect(reverseResult.ok).toBe(true);
    expect(reverseResult.reversed).toBe(true);
    expect(clearResult.ok === false || clearResult.ok === true).toBe(true);
    const finalCommission = await getDocData('affiliateCommissions', commission.id);
    expect(finalCommission.status).toBe('reversed');
    const finalAffiliate = await getDocData('affiliates', 'AFF-RACE-MIX');
    expect(finalAffiliate.totalCommissionEarned).toBe(0);
    expect(finalAffiliate.totalCommissionPending).toBe(0);
    expect(finalAffiliate.totalCommissionAvailable).toBe(0);
  });

  emuTest('Firestore unavailable returns explicit failure instead of silent success', async () => {
    process.env.GOPPO_DISABLE_AFFILIATE_FIRESTORE = 'true';
    try {
      const result = await createWithdrawalTx({
        withdrawal: makeWithdrawal('affwd_emu_unavailable', 'AFF-UNAVAILABLE', 100),
        affiliateId: 'AFF-UNAVAILABLE',
        amount: 100,
        minWithdrawal: 10,
      });
      expect(result).toEqual({ ok: false, reason: 'FIRESTORE_UNAVAILABLE' });
    } finally {
      delete process.env.GOPPO_DISABLE_AFFILIATE_FIRESTORE;
    }
  });

  emuTest('full affiliate API lifecycle uses Firestore, encrypts payout data, and reverses on refund', async () => {
    const authHeaders = (token: string) => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    });

    // 1. Application created by affiliate user.
    const applyRes = await fetch(`${baseUrl}/api/affiliate/apply`, {
      method: 'POST',
      headers: authHeaders(AFF_TOKEN),
      body: JSON.stringify({ termsAccepted: true, fullName: 'Emulator Affiliate', phone: '9999999999' }),
    });
    expect(applyRes.status).toBe(201);
    const applyBody = (await applyRes.json()) as any;
    const applicationId = applyBody.application.id as string;
    expect((await getDocData('affiliateApplications', applicationId))?.status).toBe('pending');

    // 2. Admin approves application.
    const reviewRes = await fetch(
      `${baseUrl}/api/admin/affiliate/applications/${applicationId}/review`,
      {
        method: 'POST',
        headers: authHeaders(ADMIN_TOKEN),
        body: JSON.stringify({ action: 'approve' }),
      },
    );
    expect(reviewRes.status).toBe(200);
    const affiliateSnap = await db.collection('affiliates').where('userId', '==', 'usr_aff').limit(1).get();
    expect(affiliateSnap.size).toBe(1);
    const affiliateId = affiliateSnap.docs[0].id as string;
    expect((await getDocData('affiliateApplications', applicationId))?.status).toBe('approved');

    // 3. Affiliate creates a story-specific link.
    const linkRes = await fetch(`${baseUrl}/api/affiliate/links`, {
      method: 'POST',
      headers: authHeaders(AFF_TOKEN),
      body: JSON.stringify({ storyId: STORY_ID }),
    });
    expect(linkRes.status).toBe(201);
    const linkBody = (await linkRes.json()) as any;
    const shortCode = linkBody.link.shortCode as string;

    // 4. Referral redirect records a click in Firestore.
    const redirectRes = await fetch(`${baseUrl}/r/${shortCode}`, { redirect: 'manual' });
    expect(redirectRes.status).toBe(302);
    expect(redirectRes.headers.get('location') || '').toContain(`/story/${STORY_ID}?aff=${shortCode}`);
    expect(await countCollection('affiliateClicks')).toBe(1);
    expect((await getDocData('affiliates', affiliateId)).totalClicks).toBe(1);

    // 5. Customer attribution is first-wins.
    const attributeRes = await fetch(`${baseUrl}/api/affiliate/attribute`, {
      method: 'POST',
      headers: authHeaders(CUSTOMER_TOKEN),
      body: JSON.stringify({ shortCode }),
    });
    expect(attributeRes.status).toBe(200);
    expect(await attributeRes.json()).toMatchObject({ ok: true, attributed: true });
    expect((await getDocData('affiliateAttributions', 'customer_uid_customer'))?.affiliateId).toBe(affiliateId);

    const attributeAgain = await fetch(`${baseUrl}/api/affiliate/attribute`, {
      method: 'POST',
      headers: authHeaders(CUSTOMER_TOKEN),
      body: JSON.stringify({ shortCode }),
    });
    expect(attributeAgain.status).toBe(200);
    expect(await attributeAgain.json()).toMatchObject({ ok: true, alreadyAttributed: true });

    // 6. Payment details are encrypted at rest, masked for the affiliate, and decrypted only for admin API.
    const detailsRes = await fetch(`${baseUrl}/api/affiliate/payment-details`, {
      method: 'POST',
      headers: authHeaders(AFF_TOKEN),
      body: JSON.stringify({ payoutMethod: 'upi', upiId: 'emul.aff@upi' }),
    });
    expect(detailsRes.status).toBe(201);
    const detailsBody = (await detailsRes.json()) as any;
    expect(detailsBody.paymentDetails.upiId).toContain('****');
    expect(detailsBody.paymentDetails.upiId).not.toContain('emul.aff@upi');

    const storedDetails = await getDocData('affiliatePaymentDetails', affiliateId);
    expect(storedDetails?.upiId).toStartWith('gcm:');
    expect(storedDetails?.upiId).not.toContain('emul.aff@upi');

    const ownDetailsRes = await fetch(`${baseUrl}/api/affiliate/payment-details`, {
      headers: authHeaders(AFF_TOKEN),
    });
    expect(ownDetailsRes.status).toBe(200);
    const ownDetails = (await ownDetailsRes.json()) as any;
    expect(ownDetails.paymentDetails.upiId).toContain('****');
    expect(JSON.stringify(ownDetails)).not.toContain('emul.aff@upi');

    const nonAdminAdminDetails = await fetch(
      `${baseUrl}/api/admin/affiliate/payment-details/${affiliateId}`,
      { headers: authHeaders(AFF_TOKEN) },
    );
    expect(nonAdminAdminDetails.status).toBe(403);

    const adminDetailsRes = await fetch(
      `${baseUrl}/api/admin/affiliate/payment-details/${affiliateId}`,
      { headers: authHeaders(ADMIN_TOKEN) },
    );
    expect(adminDetailsRes.status).toBe(200);
    const adminDetails = (await adminDetailsRes.json()) as any;
    expect(adminDetails.paymentDetails.upiId).toBe('emul.aff@upi');

    // 7. Verified Story Ticket webhook creates exactly one 15% pending commission.
    const orderId = 'GK-EMU-ORDER-1';
    appState.orders.unshift({
      orderId,
      userId: 'usr_customer',
      itemType: 'story_ticket',
      storyId: STORY_ID,
      itemTitle: 'Emulator Ticket Story',
      language: 'bn',
      amountInr: 1000,
      paymentMethod: 'upi',
      status: 'PENDING',
      gatewayProvider: 'cashfree',
      createdAt: nowIso(),
    });
    const successPayload = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      event_time: nowIso(),
      data: {
        order: {
          order_id: orderId,
          order_amount: 1000,
          order_currency: 'INR',
          order_status: 'PAID',
        },
        payment: {
          cf_payment_id: 900001,
          payment_status: 'SUCCESS',
          payment_amount: 1000,
          payment_currency: 'INR',
        },
      },
    });
    const successWebhook = await postWebhook(successPayload);
    expect(successWebhook.status).toBe(200);
    expect(successWebhook.json?.verified).toBe(true);

    const commissionId = `affcomm_${orderId}`;
    const createdCommission = await getDocData('affiliateCommissions', commissionId);
    expect(createdCommission?.status).toBe('pending');
    expect(createdCommission?.commissionAmount).toBe(150);
    expect(createdCommission?.affiliateId).toBe(affiliateId);
    expect(await countCollection('affiliateCommissions')).toBe(1);

    // Replay the same webhook: no duplicate commission and no doubled counters.
    const replayWebhook = await postWebhook(successPayload);
    expect(replayWebhook.status).toBe(200);
    expect(replayWebhook.json?.alreadyVerified).toBe(true);
    expect(await countCollection('affiliateCommissions')).toBe(1);
    let affiliateDoc = await getDocData('affiliates', affiliateId);
    expect(affiliateDoc.totalSales).toBe(1);
    expect(affiliateDoc.totalCommissionEarned).toBe(150);
    expect(affiliateDoc.totalCommissionPending).toBe(150);

    // 8. Admin manually clears commission; duplicate clear is rejected.
    const clearRes = await fetch(`${baseUrl}/api/admin/affiliate/commissions/${commissionId}/clear`, {
      method: 'POST',
      headers: authHeaders(ADMIN_TOKEN),
    });
    expect(clearRes.status).toBe(200);
    expect((await getDocData('affiliateCommissions', commissionId))?.status).toBe('available');

    const duplicateClearRes = await fetch(
      `${baseUrl}/api/admin/affiliate/commissions/${commissionId}/clear`,
      { method: 'POST', headers: authHeaders(ADMIN_TOKEN) },
    );
    expect(duplicateClearRes.status).toBe(409);

    // 9. Admin configures minimum withdrawal; withdrawal is reserved and payout snapshot is encrypted.
    const settingsRes = await fetch(`${baseUrl}/api/admin/affiliate/settings`, {
      method: 'POST',
      headers: authHeaders(ADMIN_TOKEN),
      body: JSON.stringify({ minimumWithdrawalAmount: 100 }),
    });
    expect(settingsRes.status).toBe(200);

    const withdrawRes = await fetch(`${baseUrl}/api/affiliate/withdraw`, {
      method: 'POST',
      headers: authHeaders(AFF_TOKEN),
      body: JSON.stringify({ amount: 100, payoutMethod: 'upi' }),
    });
    expect(withdrawRes.status).toBe(201);
    const withdrawBody = (await withdrawRes.json()) as any;
    const withdrawalId = withdrawBody.withdrawal.id as string;
    expect(withdrawBody.withdrawal.upiId).toContain('****');
    expect(JSON.stringify(withdrawBody)).not.toContain('emul.aff@upi');

    const storedWithdrawal = await getDocData('affiliateWithdrawals', withdrawalId);
    expect(storedWithdrawal?.upiId).toStartWith('gcm:');
    expect(storedWithdrawal?.upiId).not.toContain('emul.aff@upi');

    const dashboardRes = await fetch(`${baseUrl}/api/affiliate/dashboard`, {
      headers: authHeaders(AFF_TOKEN),
    });
    expect(dashboardRes.status).toBe(200);
    const dashboard = (await dashboardRes.json()) as any;
    expect(dashboard.withdrawals[0].upiId).toContain('****');
    expect(JSON.stringify(dashboard)).not.toContain('emul.aff@upi');
    expect(dashboard.stats.availableBalance).toBe(50);

    const adminWithdrawalsRes = await fetch(`${baseUrl}/api/admin/affiliate/withdrawals`, {
      headers: authHeaders(ADMIN_TOKEN),
    });
    expect(adminWithdrawalsRes.status).toBe(200);
    const adminWithdrawals = (await adminWithdrawalsRes.json()) as any;
    expect(adminWithdrawals.withdrawals[0].upiId).toBe('emul.aff@upi');

    const secondWithdrawRes = await fetch(`${baseUrl}/api/affiliate/withdraw`, {
      method: 'POST',
      headers: authHeaders(AFF_TOKEN),
      body: JSON.stringify({ amount: 10, payoutMethod: 'upi' }),
    });
    expect(secondWithdrawRes.status).toBe(400);

    // 10. Refund webhook reverses an available commission even though the order is VERIFIED.
    const refundPayload = JSON.stringify({
      type: 'REFUND_SUCCESS_WEBHOOK',
      event_time: nowIso(),
      data: {
        order: {
          order_id: orderId,
          order_amount: 1000,
          order_currency: 'INR',
          order_status: 'PAID',
        },
        payment: {
          cf_payment_id: 900001,
          payment_status: 'REFUNDED',
          payment_amount: 1000,
          payment_currency: 'INR',
        },
      },
    });
    const refundWebhook = await postWebhook(refundPayload);
    expect(refundWebhook.status).toBe(200);
    expect(refundWebhook.json).toMatchObject({ ok: true, refunded: true, orderId });
    const refundedCommission = await getDocData('affiliateCommissions', commissionId);
    expect(refundedCommission?.status).toBe('reversed');
    expect(refundedCommission?.refundStatus).toBe('reversed');
    affiliateDoc = await getDocData('affiliates', affiliateId);
    expect(affiliateDoc.totalCommissionEarned).toBe(0);
    expect(affiliateDoc.totalCommissionAvailable).toBe(0);

    const refundReplay = await postWebhook(refundPayload);
    expect(refundReplay.status).toBe(200);
    expect(refundReplay.json).toMatchObject({ ok: true, refunded: true });
    affiliateDoc = await getDocData('affiliates', affiliateId);
    expect(affiliateDoc.totalCommissionEarned).toBe(0);

    // 11. Tampered GCM ciphertext fails authentication and never leaks plaintext.
    const staleDetails = await getDocData('affiliatePaymentDetails', affiliateId);
    const parts = String(staleDetails.upiId).split(':');
    const tamperedTag = parts[2].slice(0, -2) + (parts[2].endsWith('00') ? '11' : '00');
    await db.collection('affiliatePaymentDetails').doc(affiliateId).update({
      upiId: `gcm:${parts[1]}:${tamperedTag}:${parts[3]}`,
    });
    const tamperedRes = await fetch(`${baseUrl}/api/affiliate/payment-details`, {
      headers: authHeaders(AFF_TOKEN),
    });
    expect(tamperedRes.status).toBe(200);
    const tamperedBody = (await tamperedRes.json()) as any;
    expect(JSON.stringify(tamperedBody)).not.toContain('emul.aff@upi');
    expect(tamperedBody.paymentDetails?.upiId || '').not.toContain('gcm:');

    // 12. Legacy CBC ciphertext remains readable and is masked for the affiliate.
    const keyBuf = crypto.createHash('sha256').update(TEST_KEY).digest();
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-cbc', keyBuf, iv);
    const encrypted = cipher.update('legacy-emu@upi', 'utf8', 'hex') + cipher.final('hex');
    await db.collection('affiliatePaymentDetails').doc(affiliateId).update({
      upiId: `${iv.toString('hex')}:${encrypted}`,
    });

    const legacyOwnRes = await fetch(`${baseUrl}/api/affiliate/payment-details`, {
      headers: authHeaders(AFF_TOKEN),
    });
    expect(legacyOwnRes.status).toBe(200);
    const legacyOwn = (await legacyOwnRes.json()) as any;
    expect(legacyOwn.paymentDetails.upiId).toContain('****');
    expect(JSON.stringify(legacyOwn)).not.toContain('legacy-emu@upi');

    const legacyAdminRes = await fetch(
      `${baseUrl}/api/admin/affiliate/payment-details/${affiliateId}`,
      { headers: authHeaders(ADMIN_TOKEN) },
    );
    expect(legacyAdminRes.status).toBe(200);
    const legacyAdmin = (await legacyAdminRes.json()) as any;
    expect(legacyAdmin.paymentDetails.upiId).toBe('legacy-emu@upi');

    // 13. Another listener cannot use admin payout endpoints or read the affiliate's payment details.
    const otherAdminRes = await fetch(
      `${baseUrl}/api/admin/affiliate/payment-details/${affiliateId}`,
      { headers: authHeaders(OTHER_TOKEN) },
    );
    expect(otherAdminRes.status).toBe(403);
  });
});
