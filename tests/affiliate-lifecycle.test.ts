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

const STORY_ID = 'story_affiliate_lifecycle';
const LISTENER_TOKEN = 'mock.listener.token';
const OTHER_TOKEN = 'mock.other.token';
const AUTO_TOKEN = 'mock.auto.token';
const ADMIN_TOKEN = 'mock.admin.token';

let tempDir = '';
let server: http.Server | null = null;
let baseUrl = '';

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

function writeState() {
  const now = new Date().toISOString();
  fs.writeFileSync(
    path.join(tempDir, 'platform-state-v2.json'),
    JSON.stringify({
      stories: [
        {
          id: STORY_ID,
          title: 'Affiliate Lifecycle Story',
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
        usr_listener: {
          id: 'usr_listener',
          firebaseUid: 'uid_listener',
          name: 'Affiliate Listener',
          email: 'affiliate-test@example.test',
          role: 'listener',
          preferredLanguage: 'bn',
          purchasedStoryIds: [],
          storyEntitlements: {},
          membership: { planId: 'npass_monthly_9', priceInr: 9, status: 'INACTIVE' },
        },
        usr_other: {
          id: 'usr_other',
          firebaseUid: 'uid_other',
          name: 'Other Listener',
          email: 'affiliate-other@example.test',
          role: 'listener',
          preferredLanguage: 'bn',
          purchasedStoryIds: [],
          storyEntitlements: {},
          membership: { planId: 'npass_monthly_9', priceInr: 9, status: 'INACTIVE' },
        },
        usr_auto: {
          id: 'usr_auto',
          firebaseUid: 'uid_auto',
          name: 'Auto Clearance Listener',
          email: 'affiliate-auto@example.test',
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
        app_test1: {
          id: 'app_test1',
          userId: 'usr_listener',
          firebaseUid: 'uid_listener',
          displayName: 'Affiliate Listener',
          email: 'affiliate-test@example.test',
          status: 'approved',
          termsAccepted: true,
          termsAcceptedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      },
      affiliates: {
        'AFF-TEST1': {
          affiliateId: 'AFF-TEST1',
          userId: 'usr_listener',
          firebaseUid: 'uid_listener',
          displayName: 'Affiliate Listener',
          email: 'affiliate-test@example.test',
          status: 'active',
          applicationId: 'app_test1',
          commissionRate: 15,
          createdAt: now,
          updatedAt: now,
          approvedBy: 'admin',
          approvedAt: now,
          totalClicks: 0,
          totalSales: 1,
          totalCommissionEarned: 150,
          totalCommissionPending: 150,
          totalCommissionAvailable: 0,
          totalWithdrawn: 0,
        },
        'AFF-AUTO': {
          affiliateId: 'AFF-AUTO',
          userId: 'usr_auto',
          firebaseUid: 'uid_auto',
          displayName: 'Auto Clearance Listener',
          email: 'affiliate-auto@example.test',
          status: 'active',
          applicationId: 'app_auto',
          commissionRate: 15,
          createdAt: now,
          updatedAt: now,
          approvedBy: 'admin',
          approvedAt: now,
          totalClicks: 0,
          totalSales: 2,
          totalCommissionEarned: 300,
          totalCommissionPending: 300,
          totalCommissionAvailable: 0,
          totalWithdrawn: 0,
        },
      },
      affiliateLinks: {},
      affiliateClicks: [],
      affiliateAttributions: {},
      affiliateCommissions: {
        affcomm_test1: {
          id: 'affcomm_test1',
          affiliateId: 'AFF-TEST1',
          customerId: 'cust_test1',
          orderId: 'order_test1',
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
            { status: 'pending', at: now, by: 'system (verified payment)', note: 'Commission created' },
          ],
          createdAt: now,
          updatedAt: now,
        },
        affcomm_old: {
          id: 'affcomm_old',
          affiliateId: 'AFF-AUTO',
          customerId: 'cust_old',
          orderId: 'order_old',
          storyId: STORY_ID,
          ticketPrice: 1000,
          commissionRate: 15,
          commissionAmount: 150,
          currency: 'INR',
          paymentVerified: true,
          paymentVerifiedAt: isoDaysAgo(31),
          status: 'pending',
          refundStatus: 'none',
          statusHistory: [
            { status: 'pending', at: isoDaysAgo(31), by: 'system (verified payment)' },
          ],
          createdAt: isoDaysAgo(31),
          updatedAt: isoDaysAgo(31),
        },
        affcomm_new: {
          id: 'affcomm_new',
          affiliateId: 'AFF-AUTO',
          customerId: 'cust_new',
          orderId: 'order_new',
          storyId: STORY_ID,
          ticketPrice: 1000,
          commissionRate: 15,
          commissionAmount: 150,
          currency: 'INR',
          paymentVerified: true,
          paymentVerifiedAt: isoDaysAgo(1),
          status: 'pending',
          refundStatus: 'none',
          statusHistory: [
            { status: 'pending', at: isoDaysAgo(1), by: 'system (verified payment)' },
          ],
          createdAt: isoDaysAgo(1),
          updatedAt: isoDaysAgo(1),
        },
      },
      affiliateWithdrawals: {},
      affiliateSettings: {
        commissionRate: 15,
        minimumWithdrawalAmount: 100,
        commissionClearanceDays: null,
        attributionStorageStrategy: 'server_session',
        selfReferralPrevention: true,
      },
      affiliateShortCodeIndex: {},
      affiliateAttributionByCustomer: {},
      affiliatePaymentDetails: {},
      usedGatewayPaymentIds: [],
    }),
    'utf-8',
  );
}

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goppo-affiliate-lifecycle-'));
  writeState();
  const { app } = createGoppoApp({
    dataDir: tempDir,
    isProductionOverride: true,
    allowSandboxOverride: false,
    skipCloudHydration: true,
    disableLiveFirebaseAdmin: true,
    verifyTokenImpl: async (token) => {
      if (token === LISTENER_TOKEN) {
        return { uid: 'uid_listener', email: 'affiliate-test@example.test', emailVerified: true, name: 'Affiliate Listener' };
      }
      if (token === OTHER_TOKEN) {
        return { uid: 'uid_other', email: 'affiliate-other@example.test', emailVerified: true, name: 'Other Listener' };
      }
      if (token === AUTO_TOKEN) {
        return { uid: 'uid_auto', email: 'affiliate-auto@example.test', emailVerified: true, name: 'Auto Clearance Listener' };
      }
      if (token === ADMIN_TOKEN) {
        return { uid: 'uid_admin', email: 'joydas.21071997@gmail.com', emailVerified: true, name: 'Admin' };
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
    await new Promise<void>((resolve, reject) => server!.close((err) => (err ? reject(err) : resolve())));
    server = null;
  }
  if (tempDir) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    tempDir = '';
  }
});

function authHeaders(token: string): Record<string, string> {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
}

async function postDetails(token: string, body: Record<string, unknown>) {
  return fetch(`${baseUrl}/api/affiliate/payment-details`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
}

async function getDetails(token: string) {
  const res = await fetch(`${baseUrl}/api/affiliate/payment-details`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return { status: res.status, json: (await res.json()) as any };
}

describe('Affiliate payment details per-method clear', () => {
  test('saves UPI then bank while preserving the other method', async () => {
    const upiRes = await postDetails(LISTENER_TOKEN, { payoutMethod: 'upi', upiId: 'affiliate@upi' });
    expect(upiRes.status).toBe(201);
    const bankRes = await postDetails(LISTENER_TOKEN, {
      payoutMethod: 'bank_transfer',
      accountHolderName: 'Affiliate Listener',
      accountNumber: '123456789012',
      ifscCode: 'HDFC0001234',
      bankName: 'HDFC Bank',
    });
    expect(bankRes.status).toBe(201);
    const { json } = await getDetails(LISTENER_TOKEN);
    expect(json.paymentDetails.payoutMethod).toBe('bank_transfer');
    expect(json.paymentDetails.upiId).toContain('****');
    expect(json.paymentDetails.bankDetails.accountNumber).toBe('XXXX-XXXX-9012');
  });

  test('clearing UPI clears only UPI and keeps bank as preferred', async () => {
    const res = await fetch(`${baseUrl}/api/affiliate/payment-details?scope=upi`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${LISTENER_TOKEN}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.cleared).toBe('upi');
    expect(body.paymentDetails.upiId).toBeUndefined();
    expect(body.paymentDetails.payoutMethod).toBe('bank_transfer');
    expect(body.paymentDetails.bankDetails.accountNumber).toBe('XXXX-XXXX-9012');
    const { json } = await getDetails(LISTENER_TOKEN);
    expect(json.paymentDetails.upiId).toBeUndefined();
    expect(json.paymentDetails.bankDetails.accountNumber).toBe('XXXX-XXXX-9012');

    // Re-add UPI so both methods exist again; preferred method becomes UPI.
    const upiRes = await postDetails(LISTENER_TOKEN, { payoutMethod: 'upi', upiId: 'affiliate@upi' });
    expect(upiRes.status).toBe(201);
    const after = await getDetails(LISTENER_TOKEN);
    expect(after.json.paymentDetails.paymentDetails ?? after.json.paymentDetails).toBeTruthy();
    expect(after.json.paymentDetails.payoutMethod).toBe('upi');
    expect(after.json.paymentDetails.upiId).toContain('****');
  });

  test('clearing bank clears only bank and keeps UPI as preferred', async () => {
    const res = await fetch(`${baseUrl}/api/affiliate/payment-details?scope=bank`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${LISTENER_TOKEN}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.cleared).toBe('bank');
    expect(body.paymentDetails.bankDetails).toBeUndefined();
    expect(body.paymentDetails.payoutMethod).toBe('upi');
    expect(body.paymentDetails.upiId).toContain('****');
    const { json } = await getDetails(LISTENER_TOKEN);
    expect(json.paymentDetails.bankDetails).toBeUndefined();
    expect(json.paymentDetails.upiId).toContain('****');
  });

  test('intentional clear all removes every payment detail', async () => {
    const res = await fetch(`${baseUrl}/api/affiliate/payment-details?scope=all`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${LISTENER_TOKEN}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.cleared).toBe('all');
    expect(body.paymentDetails).toBeNull();
    const { json } = await getDetails(LISTENER_TOKEN);
    expect(json.paymentDetails).toBeNull();

    // Re-add UPI for the withdrawal test below.
    const upiRes = await postDetails(LISTENER_TOKEN, { payoutMethod: 'upi', upiId: 'affiliate@upi' });
    expect(upiRes.status).toBe(201);
  });

  test('invalid scope is rejected and non-admin cannot use admin clear', async () => {
    const bad = await fetch(`${baseUrl}/api/affiliate/payment-details?scope=everything`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${LISTENER_TOKEN}` },
    });
    expect(bad.status).toBe(400);

    const nonAdmin = await fetch(
      `${baseUrl}/api/admin/affiliate/payment-details/AFF-TEST1?scope=all`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${LISTENER_TOKEN}` } },
    );
    expect(nonAdmin.status).toBe(403);

    const adminRes = await fetch(
      `${baseUrl}/api/admin/affiliate/payment-details/AFF-TEST1?scope=all`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${ADMIN_TOKEN}` } },
    );
    expect(adminRes.status).toBe(200);
    const { json } = await getDetails(LISTENER_TOKEN);
    expect(json.paymentDetails).toBeNull();

    // Restore UPI details for the withdrawal flow.
    const upiRes = await postDetails(LISTENER_TOKEN, { payoutMethod: 'upi', upiId: 'affiliate@upi' });
    expect(upiRes.status).toBe(201);
  });
});

describe('Affiliate commission lifecycle', () => {
  test('default policy keeps commissions pending (no invented clearance period)', async () => {
    const res = await fetch(`${baseUrl}/api/affiliate/dashboard`, {
      headers: { Authorization: `Bearer ${LISTENER_TOKEN}` },
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.stats.pendingCommission).toBe(150);
    expect(data.stats.availableBalance).toBe(0);
    expect(data.commissions[0].status).toBe('pending');

    const autoRes = await fetch(`${baseUrl}/api/affiliate/dashboard`, {
      headers: { Authorization: `Bearer ${AUTO_TOKEN}` },
    });
    const autoData = (await autoRes.json()) as any;
    expect(autoData.stats.pendingCommission).toBe(300);
    expect(autoData.stats.availableBalance).toBe(0);
  });

  test('admin can inspect and manually clear a commission; duplicate clear is rejected', async () => {
    const listRes = await fetch(`${baseUrl}/api/admin/affiliate/commissions`, {
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
    });
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as any;
    const target = list.commissions.find((c: any) => c.id === 'affcomm_test1');
    expect(target.status).toBe('pending');
    expect(Array.isArray(target.statusHistory)).toBe(true);

    const clearRes = await fetch(`${baseUrl}/api/admin/affiliate/commissions/affcomm_test1/clear`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
    });
    expect(clearRes.status).toBe(200);
    const cleared = (await clearRes.json()) as any;
    expect(cleared.commission.status).toBe('available');
    expect(cleared.commission.statusHistory.some((h: any) => h.status === 'available')).toBe(true);

    const duplicateRes = await fetch(`${baseUrl}/api/admin/affiliate/commissions/affcomm_test1/clear`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
    });
    expect(duplicateRes.status).toBe(409);

    const dashRes = await fetch(`${baseUrl}/api/affiliate/dashboard`, {
      headers: { Authorization: `Bearer ${LISTENER_TOKEN}` },
    });
    const dash = (await dashRes.json()) as any;
    expect(dash.stats.pendingCommission).toBe(0);
    expect(dash.stats.availableBalance).toBe(150);
    expect(dash.commissions.find((c: any) => c.id === 'affcomm_test1').status).toBe('available');
  });

  test('withdrawal uses available balance and paid withdrawals stay consumed', async () => {
    const wd1 = await fetch(`${baseUrl}/api/affiliate/withdraw`, {
      method: 'POST',
      headers: authHeaders(LISTENER_TOKEN),
      body: JSON.stringify({ amount: 100, payoutMethod: 'upi' }),
    });
    expect(wd1.status).toBe(201);
    const wd1Data = (await wd1.json()) as any;
    const wd1Id = wd1Data.withdrawal.id as string;

    const dash1Res = await fetch(`${baseUrl}/api/affiliate/dashboard`, {
      headers: { Authorization: `Bearer ${LISTENER_TOKEN}` },
    });
    const dash1 = (await dash1Res.json()) as any;
    expect(dash1.stats.availableBalance).toBe(50);

    const wdDuplicate = await fetch(`${baseUrl}/api/affiliate/withdraw`, {
      method: 'POST',
      headers: authHeaders(LISTENER_TOKEN),
      body: JSON.stringify({ amount: 50, payoutMethod: 'upi' }),
    });
    expect(wdDuplicate.status).toBe(400);

    const approve = await fetch(`${baseUrl}/api/admin/affiliate/withdrawals/${wd1Id}/review`, {
      method: 'POST',
      headers: authHeaders(ADMIN_TOKEN),
      body: JSON.stringify({ action: 'approve' }),
    });
    expect(approve.status).toBe(200);
    const paid = await fetch(`${baseUrl}/api/admin/affiliate/withdrawals/${wd1Id}/review`, {
      method: 'POST',
      headers: authHeaders(ADMIN_TOKEN),
      body: JSON.stringify({ action: 'paid', paymentReference: 'TEST-REF-1' }),
    });
    expect(paid.status).toBe(200);

    // Paid withdrawal must still count against available balance.
    const dash2Res = await fetch(`${baseUrl}/api/affiliate/dashboard`, {
      headers: { Authorization: `Bearer ${LISTENER_TOKEN}` },
    });
    const dash2 = (await dash2Res.json()) as any;
    expect(dash2.stats.availableBalance).toBe(50);

    // Lower the minimum so the remaining balance can be withdrawn.
    const minRes = await fetch(`${baseUrl}/api/admin/affiliate/settings`, {
      method: 'POST',
      headers: authHeaders(ADMIN_TOKEN),
      body: JSON.stringify({ minimumWithdrawalAmount: 10 }),
    });
    expect(minRes.status).toBe(200);

    const wd2 = await fetch(`${baseUrl}/api/affiliate/withdraw`, {
      method: 'POST',
      headers: authHeaders(LISTENER_TOKEN),
      body: JSON.stringify({ amount: 50, payoutMethod: 'upi' }),
    });
    expect(wd2.status).toBe(201);

    const dash3Res = await fetch(`${baseUrl}/api/affiliate/dashboard`, {
      headers: { Authorization: `Bearer ${LISTENER_TOKEN}` },
    });
    const dash3 = (await dash3Res.json()) as any;
    expect(dash3.stats.availableBalance).toBe(0);
  });

  test('configured clearance rule clears only commissions older than the configured days', async () => {
    const settingsRes = await fetch(`${baseUrl}/api/admin/affiliate/settings`, {
      method: 'POST',
      headers: authHeaders(ADMIN_TOKEN),
      body: JSON.stringify({ commissionClearanceDays: 30 }),
    });
    expect(settingsRes.status).toBe(200);

    const dashRes = await fetch(`${baseUrl}/api/affiliate/dashboard`, {
      headers: { Authorization: `Bearer ${AUTO_TOKEN}` },
    });
    expect(dashRes.status).toBe(200);
    const dash = (await dashRes.json()) as any;
    const oldCom = dash.commissions.find((c: any) => c.id === 'affcomm_old');
    const newCom = dash.commissions.find((c: any) => c.id === 'affcomm_new');
    expect(oldCom.status).toBe('available');
    expect(newCom.status).toBe('pending');
    expect(dash.stats.pendingCommission).toBe(150);
    expect(dash.stats.availableBalance).toBe(150);
  });

  test('commission admin endpoints reject non-admin users', async () => {
    const list = await fetch(`${baseUrl}/api/admin/affiliate/commissions`, {
      headers: { Authorization: `Bearer ${LISTENER_TOKEN}` },
    });
    expect(list.status).toBe(403);
    const clear = await fetch(`${baseUrl}/api/admin/affiliate/commissions/affcomm_new/clear`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${LISTENER_TOKEN}` },
    });
    expect(clear.status).toBe(403);
  });
});
