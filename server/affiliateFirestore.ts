import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { applicationDefault, getApps, initializeApp, type App as AdminApp } from 'firebase-admin/app';
import { getFirestore, type Firestore as AdminFirestore, FieldValue, Transaction } from 'firebase-admin/firestore';
import { getFirebaseRuntimeConfig } from './firebaseAuth.ts';

const ADMIN_APP_NAME = 'goppo-kahini-affiliate-admin';
let cachedAdminApp: AdminApp | null = null;

export function getAffiliateAdminFirestore(): AdminFirestore | null {
  // Test harness guard: never touch real Firestore from automated tests.
  if (process.env.GOPPO_DISABLE_AFFILIATE_FIRESTORE === 'true') return null;
  // Skip if no Google Cloud credentials available (dev environment)
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS && !process.env.K_SERVICE && !process.env.CLOUD_RUN_JOB) {
    // Check for well-known ADC file
    const wellKnown = process.env.APPDATA
      ? path.join(process.env.APPDATA, 'gcloud', 'application_default_credentials.json')
      : path.join(os.homedir(), '.config', 'gcloud', 'application_default_credentials.json');
    try {
      if (!fs.existsSync(wellKnown)) return null;
    } catch {
      return null;
    }
  }
  const existing = getApps().find((a) => a.name === ADMIN_APP_NAME);
  if (existing) {
    cachedAdminApp = existing;
  } else if (!cachedAdminApp) {
    const { projectId } = getFirebaseRuntimeConfig();
    if (!projectId) return null;
    try {
      cachedAdminApp = initializeApp({ projectId, credential: applicationDefault() }, ADMIN_APP_NAME);
    } catch {
      return null;
    }
  }
  if (!cachedAdminApp) return null;
  const { databaseId } = getFirebaseRuntimeConfig();
  try {
    const db =
      databaseId && databaseId !== '(default)'
        ? getFirestore(cachedAdminApp, databaseId)
        : getFirestore(cachedAdminApp);
    // Affiliate models carry optional fields (phone, upiId, bankDetails, ...).
    // Without this setting the Admin SDK rejects writes that contain undefined.
    try {
      db.settings({ ignoreUndefinedProperties: true });
    } catch {
      // Settings are immutable after the client starts; first call configures them.
    }
    return db;
  } catch {
    return null;
  }
}

export async function loadAffiliateStateFromFirestore(): Promise<Record<string, any> | null> {
  const db = getAffiliateAdminFirestore();
  if (!db) return null;
  try {
    const collections = [
      'affiliateApplications',
      'affiliates',
      'affiliateLinks',
      'affiliateClicks',
      'affiliateAttributions',
      'affiliateCommissions',
      'affiliateWithdrawals',
      'affiliatePaymentDetails',
    ];
    const result: Record<string, any> = {
      affiliateApplications: {},
      affiliates: {},
      affiliateLinks: {},
      affiliateClicks: [],
      affiliateAttributions: {},
      affiliateCommissions: {},
      affiliateWithdrawals: {},
      affiliatePaymentDetails: {},
      affiliateSettings: null,
      affiliateShortCodeIndex: {},
      affiliateAttributionByCustomer: {},
    };

    // Load each collection
    for (const col of collections) {
      const snap = await db.collection(col).get();
      if (col === 'affiliateClicks') {
        result[col] = snap.docs.map((d) => d.data());
      } else {
        const map: Record<string, any> = {};
        snap.docs.forEach((d) => { map[d.id] = d.data(); });
        result[col] = map;
      }
    }

    // Load settings
    const settingsDoc = await db.collection('affiliateSettings').doc('default').get();
    if (settingsDoc.exists) {
      result.affiliateSettings = settingsDoc.data();
    }

    // Load attribution by customer (from affiliateAttributions collection)
    const attrSnap = await db.collection('affiliateAttributions').get();
    const attrByCustomer: Record<string, string> = {};
    attrSnap.docs.forEach((d) => {
      const data = d.data();
      if (data.customerId && data.affiliateId) {
        attrByCustomer[data.customerId] = data.affiliateId;
      }
    });
    result.affiliateAttributionByCustomer = attrByCustomer;

    // Build short code index from links
    const linkSnap = await db.collection('affiliateLinks').get();
    const shortCodeIndex: Record<string, string> = {};
    linkSnap.docs.forEach((d) => {
      const data = d.data();
      if (data.shortCode) shortCodeIndex[data.shortCode] = data.id;
    });
    result.affiliateShortCodeIndex = shortCodeIndex;

    return result;
  } catch (err) {
    console.error('[AffiliateFirestore] Failed to load state:', err);
    return null;
  }
}

export async function saveAffiliateDoc(collection: string, docId: string, data: any): Promise<boolean> {
  const db = getAffiliateAdminFirestore();
  if (!db) return false;
  try {
    await db.collection(collection).doc(docId).set(data, { merge: true });
    return true;
  } catch (err) {
    console.error(`[AffiliateFirestore] Failed to save ${collection}/${docId}:`, err);
    return false;
  }
}

export async function deleteAffiliateDoc(collection: string, docId: string): Promise<boolean> {
  const db = getAffiliateAdminFirestore();
  if (!db) return false;
  try {
    await db.collection(collection).doc(docId).delete();
    return true;
  } catch (err) {
    console.error(`[AffiliateFirestore] Failed to delete ${collection}/${docId}:`, err);
    return false;
  }
}

const DEV_FALLBACK_ENCRYPTION_KEY = 'dev-fallback-key-change-in-production-32b';
let cachedAffiliateEncryptionKey: string | null = null;

async function accessSecretVersionFromManager(projectId: string, secretName: string): Promise<string> {
  const credential = applicationDefault();
  const accessToken = await credential.getAccessToken();
  if (!accessToken?.access_token) {
    throw new Error('Unable to obtain Google Cloud access token');
  }
  const url =
    `https://secretmanager.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/secrets/${encodeURIComponent(secretName)}/versions/latest:access`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken.access_token}` },
  });
  if (!res.ok) {
    throw new Error(`Secret Manager returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as any;
  const base64Payload = data?.payload?.data;
  if (!base64Payload) throw new Error('Secret payload is empty');
  const decoded = Buffer.from(base64Payload, 'base64').toString('utf8').trim();
  if (!decoded) throw new Error('Secret payload is empty');
  return decoded;
}

export async function getAffiliateEncryptionKey(): Promise<string> {
  const isProduction = isProductionRuntime();
  const projectId =
    process.env.GCP_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || getFirebaseRuntimeConfig().projectId;

  // Optional direct Secret Manager access (no extra SDK dependency; uses Admin ADC).
  if (process.env.GOPPO_USE_SECRET_MANAGER === 'true') {
    if (!projectId) {
      if (isProduction) throw new Error('GCP project ID is required for Secret Manager access');
    } else {
      try {
        const key = await accessSecretVersionFromManager(projectId, 'AFFILIATE_PAYMENT_ENCRYPTION_KEY');
        if (key) return key;
      } catch (err) {
        if (isProduction) {
          throw new Error(
            'Secret Manager unavailable in production: ' + (err instanceof Error ? err.message : String(err)),
          );
        }
      }
    }
  }

  const envKey = (process.env.AFFILIATE_PAYMENT_ENCRYPTION_KEY || '').trim();
  if (envKey && envKey !== DEV_FALLBACK_ENCRYPTION_KEY) return envKey;

  if (isProduction) {
    throw new Error('AFFILIATE_PAYMENT_ENCRYPTION_KEY not configured in production');
  }
  return DEV_FALLBACK_ENCRYPTION_KEY;
}

/** Resolve and cache the encryption key before the server starts accepting requests. */
export async function initAffiliateEncryptionKey(): Promise<void> {
  const key = await getAffiliateEncryptionKey();
  if (!key || key.length < 16) {
    throw new Error('AFFILIATE_PAYMENT_ENCRYPTION_KEY is missing or too short');
  }
  if (isProductionRuntime() && key === DEV_FALLBACK_ENCRYPTION_KEY) {
    throw new Error('Dev fallback encryption key is not allowed in production');
  }
  cachedAffiliateEncryptionKey = key;
}

/** Synchronous accessor for request handlers; fails closed in production. */
export function getAffiliateEncryptionKeySync(): string {
  const envKey = (process.env.AFFILIATE_PAYMENT_ENCRYPTION_KEY || '').trim();
  if (envKey && envKey !== DEV_FALLBACK_ENCRYPTION_KEY) return envKey;
  if (cachedAffiliateEncryptionKey && cachedAffiliateEncryptionKey !== DEV_FALLBACK_ENCRYPTION_KEY) {
    return cachedAffiliateEncryptionKey;
  }
  if (isProductionRuntime()) {
    throw new Error('AFFILIATE_PAYMENT_ENCRYPTION_KEY not configured in production');
  }
  return DEV_FALLBACK_ENCRYPTION_KEY;
}

export async function runAffiliateTransaction<T>(
  fn: (transaction: Transaction) => Promise<T>,
): Promise<T | null> {
  const db = getAffiliateAdminFirestore();
  if (!db) return null;
  try {
    return await db.runTransaction(fn);
  } catch (err) {
    console.error('[AffiliateFirestore] Transaction failed:', err);
    return null;
  }
}

export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE || process.env.CLOUD_RUN_JOB);
}

/** Atomically persist multiple affiliate documents in one batch. */
export async function saveAffiliateDocsAtomically(
  writes: Array<{ collection: string; docId: string; data: any; merge?: boolean }>,
): Promise<boolean> {
  const db = getAffiliateAdminFirestore();
  if (!db) return false;
  try {
    const batch = db.batch();
    for (const item of writes) {
      batch.set(db.collection(item.collection).doc(item.docId), item.data, {
        merge: item.merge !== false,
      });
    }
    await batch.commit();
    return true;
  } catch (err) {
    console.error('[AffiliateFirestore] Batch save failed:', err);
    return false;
  }
}

/**
 * Atomically create an affiliate application, rejecting duplicates for the same
 * user or Firebase UID across all instances.
 */
export async function createAffiliateApplicationTx(input: {
  application: any;
  userId: string;
  firebaseUid: string;
}): Promise<{ ok: boolean; created: boolean; reason?: string }> {
  const db = getAffiliateAdminFirestore();
  if (!db) return { ok: false, created: false, reason: 'FIRESTORE_UNAVAILABLE' };
  try {
    return await db.runTransaction(async (tx) => {
      const appsRef = db.collection('affiliateApplications');
      // Deterministic application document also acts as a write-conflict lock
      // for concurrent submissions by the same user.
      const appRef = appsRef.doc(input.application.id);
      const existingDoc = await tx.get(appRef);
      if (existingDoc.exists) return { ok: true, created: false, reason: 'ALREADY_EXISTS' };
      const byUser = await tx.get(appsRef.where('userId', '==', input.userId).limit(1));
      if (!byUser.empty) return { ok: true, created: false, reason: 'ALREADY_EXISTS' };
      if (input.firebaseUid && input.firebaseUid !== input.userId) {
        const byUid = await tx.get(
          appsRef.where('firebaseUid', '==', input.firebaseUid).limit(1),
        );
        if (!byUid.empty) return { ok: true, created: false, reason: 'ALREADY_EXISTS' };
      }
      const affSnap = await tx.get(
        db.collection('affiliates').where('userId', '==', input.userId).limit(1),
      );
      if (!affSnap.empty) return { ok: true, created: false, reason: 'ALREADY_AFFILIATE' };
      tx.set(appsRef.doc(input.application.id), input.application);
      return { ok: true, created: true };
    });
  } catch (err) {
    console.error('[AffiliateFirestore] createAffiliateApplicationTx failed:', err);
    return { ok: false, created: false, reason: 'TRANSACTION_FAILED' };
  }
}

/**
 * Atomically review an application and update/create the linked affiliate.
 * Prevents duplicate approval creating a second affiliate record.
 */
export async function reviewAffiliateApplicationTx(input: {
  applicationId: string;
  applicationPatch: any;
  affiliateWrites?: Array<{ affiliateId: string; data: any; createOnly?: boolean }>;
  action: string;
}): Promise<{ ok: boolean; reason?: string }> {
  const db = getAffiliateAdminFirestore();
  if (!db) return { ok: false, reason: 'FIRESTORE_UNAVAILABLE' };
  try {
    return await db.runTransaction(async (tx) => {
      const appRef = db.collection('affiliateApplications').doc(input.applicationId);
      const snap = await tx.get(appRef);
      if (!snap.exists) return { ok: false, reason: 'NOT_FOUND' };
      const current = snap.data() as any;
      if (input.action === 'approve' && current?.status === 'approved') {
        return { ok: false, reason: 'ALREADY_APPROVED' };
      }
      const writes = input.affiliateWrites || [];
      for (const write of writes) {
        if (write.createOnly) {
          const existing = await tx.get(db.collection('affiliates').doc(write.affiliateId));
          if (existing.exists) return { ok: false, reason: 'AFFILIATE_ALREADY_EXISTS' };
        }
      }
      tx.set(appRef, input.applicationPatch, { merge: true });
      for (const write of writes) {
        tx.set(db.collection('affiliates').doc(write.affiliateId), write.data, { merge: true });
      }
      return { ok: true };
    });
  } catch (err) {
    console.error('[AffiliateFirestore] reviewAffiliateApplicationTx failed:', err);
    return { ok: false, reason: 'TRANSACTION_FAILED' };
  }
}

/**
 * Atomically record the first valid attribution for a customer. Later attempts
 * return ALREADY_ATTRIBUTED and never overwrite the first valid attribution.
 */
export async function createAttributionTx(input: {
  customerId: string;
  affiliateId: string;
  attribution: any;
}): Promise<{ ok: boolean; created: boolean; reason?: string }> {
  const db = getAffiliateAdminFirestore();
  if (!db) return { ok: false, created: false, reason: 'FIRESTORE_UNAVAILABLE' };
  try {
    return await db.runTransaction(async (tx) => {
      const mapRef = db.collection('affiliateAttributions').doc(`customer_${input.customerId}`);
      const existing = await tx.get(mapRef);
      if (existing.exists) return { ok: true, created: false, reason: 'ALREADY_ATTRIBUTED' };
      tx.set(db.collection('affiliateAttributions').doc(input.attribution.id), input.attribution);
      tx.set(mapRef, {
        customerId: input.customerId,
        affiliateId: input.affiliateId,
      });
      return { ok: true, created: true };
    });
  } catch (err) {
    console.error('[AffiliateFirestore] createAttributionTx failed:', err);
    return { ok: false, created: false, reason: 'TRANSACTION_FAILED' };
  }
}

/** Atomically record a referral click and increment link/affiliate counters. */
export async function recordAffiliateClickAtomic(input: {
  click: any;
  linkId: string;
  affiliateId: string;
  now: string;
}): Promise<boolean> {
  const db = getAffiliateAdminFirestore();
  if (!db) return false;
  try {
    const batch = db.batch();
    batch.set(db.collection('affiliateClicks').doc(input.click.id), input.click);
    batch.set(
      db.collection('affiliateLinks').doc(input.linkId),
      {
        clicks: FieldValue.increment(1),
        uniqueClicks: FieldValue.increment(1),
        updatedAt: input.now,
      },
      { merge: true },
    );
    batch.set(
      db.collection('affiliates').doc(input.affiliateId),
      { totalClicks: FieldValue.increment(1), updatedAt: input.now },
      { merge: true },
    );
    await batch.commit();
    return true;
  } catch (err) {
    console.error('[AffiliateFirestore] recordAffiliateClickAtomic failed:', err);
    return false;
  }
}

/**
 * Atomically create a commission for the FIRST eligible story ticket purchase
 * of a referred customer. Deterministic commission id makes webhook retries
 * idempotent. Duplicate-by-customer is checked inside the transaction so two
 * concurrent payments for the same customer cannot both earn a commission.
 */
export async function createCommissionTx(input: {
  commissionId: string;
  commission: any;
  affiliateId: string;
  customerId: string;
  commissionAmount: number;
  linkId?: string;
}): Promise<{ ok: boolean; created: boolean; reason?: string }> {
  const db = getAffiliateAdminFirestore();
  if (!db) return { ok: false, created: false, reason: 'FIRESTORE_UNAVAILABLE' };
  try {
    return await db.runTransaction(async (tx) => {
      const commRef = db.collection('affiliateCommissions').doc(input.commissionId);
      const existing = await tx.get(commRef);
      if (existing.exists) return { ok: true, created: false, reason: 'ALREADY_EXISTS' };

      const dupSnap = await tx.get(
        db.collection('affiliateCommissions').where('customerId', '==', input.customerId).limit(1),
      );
      if (!dupSnap.empty) {
        return { ok: true, created: false, reason: 'CUSTOMER_ALREADY_COMMISSIONED' };
      }

      const affRef = db.collection('affiliates').doc(input.affiliateId);
      const affSnap = await tx.get(affRef);
      if (!affSnap.exists) return { ok: false, created: false, reason: 'AFFILIATE_NOT_FOUND' };
      const aff = affSnap.data() as any;
      if (aff?.status !== 'active') return { ok: false, created: false, reason: 'AFFILIATE_NOT_ACTIVE' };

      tx.set(commRef, input.commission);
      tx.set(
        affRef,
        {
          totalSales: FieldValue.increment(1),
          totalCommissionEarned: FieldValue.increment(input.commissionAmount),
          totalCommissionPending: FieldValue.increment(input.commissionAmount),
          updatedAt: input.commission.updatedAt,
        },
        { merge: true },
      );
      if (input.linkId) {
        tx.set(
          db.collection('affiliateLinks').doc(input.linkId),
          { conversions: FieldValue.increment(1), updatedAt: input.commission.updatedAt },
          { merge: true },
        );
      }
      return { ok: true, created: true };
    });
  } catch (err) {
    console.error('[AffiliateFirestore] createCommissionTx failed:', err);
    return { ok: false, created: false, reason: 'TRANSACTION_FAILED' };
  }
}

/**
 * Atomically validate available balance and reserve it by creating a pending
 * withdrawal. Concurrent requests cannot spend the same balance: Firestore
 * re-runs the transaction on read conflict.
 */
export async function createWithdrawalTx(input: {
  withdrawal: any;
  affiliateId: string;
  amount: number;
  minWithdrawal: number;
}): Promise<{ ok: boolean; reason?: string }> {
  const db = getAffiliateAdminFirestore();
  if (!db) return { ok: false, reason: 'FIRESTORE_UNAVAILABLE' };
  try {
    return await db.runTransaction(async (tx) => {
      // Read and write the affiliate document inside the transaction. This is
      // a per-affiliate lock: two concurrent withdrawal requests conflict on
      // this document, so Firestore retries one and the retry sees the pending
      // withdrawal instead of both spending the same balance.
      const affRef = db.collection('affiliates').doc(input.affiliateId);
      const affSnap = await tx.get(affRef);
      if (!affSnap.exists) return { ok: false, reason: 'AFFILIATE_NOT_FOUND' };

      const commSnap = await tx.get(
        db
          .collection('affiliateCommissions')
          .where('affiliateId', '==', input.affiliateId)
          .where('status', '==', 'available'),
      );
      const wdSnap = await tx.get(
        db.collection('affiliateWithdrawals').where('affiliateId', '==', input.affiliateId),
      );
      let available = 0;
      commSnap.forEach((d) => {
        available += Number((d.data() as any).commissionAmount || 0);
      });
      let reserved = 0;
      let hasPending = false;
      wdSnap.forEach((d) => {
        const w = d.data() as any;
        if (w.status === 'pending') hasPending = true;
        if (
          w.status === 'pending' ||
          w.status === 'approved' ||
          w.status === 'processing' ||
          w.status === 'paid'
        ) {
          reserved += Number(w.amount || 0);
        }
      });
      available -= reserved;
      if (input.amount < input.minWithdrawal) return { ok: false, reason: 'BELOW_MINIMUM' };
      if (available <= 0 || input.amount > available) return { ok: false, reason: 'INSUFFICIENT_BALANCE' };
      if (hasPending) return { ok: false, reason: 'PENDING_WITHDRAWAL_EXISTS' };
      tx.set(db.collection('affiliateWithdrawals').doc(input.withdrawal.id), input.withdrawal);
      tx.set(
        affRef,
        {
          lastWithdrawalRequestAt: input.withdrawal.requestedAt || input.withdrawal.createdAt,
          updatedAt: input.withdrawal.updatedAt || input.withdrawal.requestedAt,
        },
        { merge: true },
      );
      return { ok: true };
    });
  } catch (err) {
    console.error('[AffiliateFirestore] createWithdrawalTx failed:', err);
    return { ok: false, reason: 'TRANSACTION_FAILED' };
  }
}

/**
 * Atomically update withdrawal status with allowed transitions only.
 */
export async function reviewWithdrawalTx(input: {
  withdrawalId: string;
  action: 'approve' | 'reject' | 'paid';
  patch: Record<string, any>;
}): Promise<{ ok: boolean; reason?: string; withdrawal?: any }> {
  const db = getAffiliateAdminFirestore();
  if (!db) return { ok: false, reason: 'FIRESTORE_UNAVAILABLE' };
  try {
    return await db.runTransaction(async (tx) => {
      const ref = db.collection('affiliateWithdrawals').doc(input.withdrawalId);
      const snap = await tx.get(ref);
      if (!snap.exists) return { ok: false, reason: 'NOT_FOUND' };
      const current = snap.data() as any;
      const status = current.status;
      const allowed =
        (input.action === 'approve' && status === 'pending') ||
        (input.action === 'reject' && status === 'pending') ||
        (input.action === 'paid' && status === 'approved');
      if (!allowed) return { ok: false, reason: `INVALID_TRANSITION_${status}` };
      tx.set(ref, input.patch, { merge: true });
      return { ok: true, withdrawal: { ...current, ...input.patch } };
    });
  } catch (err) {
    console.error('[AffiliateFirestore] reviewWithdrawalTx failed:', err);
    return { ok: false, reason: 'TRANSACTION_FAILED' };
  }
}

/**
 * Atomically and idempotently reverse the commission for a refunded order.
 */
export async function reverseCommissionTx(input: {
  orderId: string;
  reversedBy: string;
  reason: string;
}): Promise<{ ok: boolean; reversed: boolean; reason?: string }> {
  const db = getAffiliateAdminFirestore();
  if (!db) return { ok: false, reversed: false, reason: 'FIRESTORE_UNAVAILABLE' };
  try {
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(
        db.collection('affiliateCommissions').where('orderId', '==', input.orderId).limit(1),
      );
      if (snap.empty) return { ok: true, reversed: false, reason: 'NO_COMMISSION' };
      const commDoc = snap.docs[0];
      const commission = commDoc.data() as any;
      if (commission.status === 'reversed') {
        return { ok: true, reversed: false, reason: 'ALREADY_REVERSED' };
      }
      const now = new Date().toISOString();
      const history = Array.isArray(commission.statusHistory) ? commission.statusHistory : [];
      // All reads must happen before any writes inside a Firestore transaction.
      const affRef = commission.affiliateId
        ? db.collection('affiliates').doc(commission.affiliateId)
        : null;
      const affSnap = affRef ? await tx.get(affRef) : null;

      tx.set(
        commDoc.ref,
        {
          status: 'reversed',
          refundStatus: 'reversed',
          reversedAt: now,
          reversedBy: input.reversedBy,
          reversalReason: input.reason,
          updatedAt: now,
          statusHistory: [
            ...history,
            { status: 'reversed', at: now, by: input.reversedBy, note: input.reason },
          ],
        },
        { merge: true },
      );
      if (affRef && affSnap?.exists) {
        const aff = affSnap.data() as any;
        const amount = Number(commission.commissionAmount || 0);
        const patch: Record<string, any> = {
          totalCommissionEarned: FieldValue.increment(-amount),
          updatedAt: now,
        };
        if (commission.status === 'available') {
          patch.totalCommissionAvailable = FieldValue.increment(-amount);
        } else if (commission.status === 'pending') {
          patch.totalCommissionPending = FieldValue.increment(-amount);
        }
        if (aff && aff.status) patch.status = aff.status;
        tx.set(affRef, patch, { merge: true });
      }
      return { ok: true, reversed: true };
    });
  } catch (err) {
    console.error('[AffiliateFirestore] reverseCommissionTx failed:', err);
    return { ok: false, reversed: false, reason: 'TRANSACTION_FAILED' };
  }
}

/** Authoritative settings document for withdrawal and clearance decisions. */
export async function getAffiliateSettingsFromFirestore(): Promise<{
  ok: boolean;
  settings?: any;
  reason?: string;
}> {
  const db = getAffiliateAdminFirestore();
  if (!db) return { ok: false, reason: 'FIRESTORE_UNAVAILABLE' };
  try {
    const snap = await db.collection('affiliateSettings').doc('default').get();
    return { ok: true, settings: snap.exists ? snap.data() : null };
  } catch (err) {
    console.error('[AffiliateFirestore] Failed to read settings:', err);
    return { ok: false, reason: 'READ_FAILED' };
  }
}

/**
 * Atomically clear one pending commission to 'available'.
 *
 * Eligibility rule:
 * - Manual clearance by an admin is always allowed for a pending, non-refunded commission.
 * - Automatic clearance requires a configured positive `clearanceDays` and a commission
 *   whose verified payment is at least that many days old.
 *
 * The transaction checks the current status, so duplicate calls cannot credit twice.
 */
export async function clearCommissionTx(input: {
  commissionId: string;
  clearedBy: string;
  manual: boolean;
  clearanceDays?: number | null;
  now: string;
}): Promise<{
  ok: boolean;
  cleared: boolean;
  commission?: any;
  reason?: string;
}> {
  const db = getAffiliateAdminFirestore();
  if (!db) return { ok: false, cleared: false, reason: 'FIRESTORE_UNAVAILABLE' };
  try {
    return await db.runTransaction(async (tx) => {
      const commRef = db.collection('affiliateCommissions').doc(input.commissionId);
      const snap = await tx.get(commRef);
      if (!snap.exists) return { ok: false, cleared: false, reason: 'NOT_FOUND' };
      const current = snap.data() as any;
      if (current.status !== 'pending') {
        return { ok: false, cleared: false, reason: `INVALID_TRANSITION_${current.status}` };
      }
      if (current.reversedAt || current.refundStatus === 'reversed') {
        return { ok: false, cleared: false, reason: 'COMMISSION_REVERSED' };
      }

      let note = 'Manual admin clearance';
      if (!input.manual) {
        const days = Number(input.clearanceDays || 0);
        if (!Number.isFinite(days) || days <= 0) {
          return { ok: false, cleared: false, reason: 'CLEARANCE_NOT_CONFIGURED' };
        }
        const baseMs = Date.parse(current.paymentVerifiedAt || current.createdAt || '');
        const nowMs = Date.parse(input.now);
        if (!Number.isFinite(baseMs) || !Number.isFinite(nowMs)) {
          return { ok: false, cleared: false, reason: 'INVALID_TIMESTAMP' };
        }
        if (nowMs < baseMs + days * 24 * 60 * 60 * 1000) {
          return { ok: false, cleared: false, reason: 'NOT_YET_ELIGIBLE' };
        }
        note = `Auto clearance after ${days} day(s)`;
      }

      const history = Array.isArray(current.statusHistory) ? current.statusHistory : [];
      const patch = {
        status: 'available',
        availableAt: input.now,
        updatedAt: input.now,
        statusHistory: [
          ...history,
          { status: 'available', at: input.now, by: input.clearedBy, note },
        ],
      };
      // All reads must happen before any writes inside a Firestore transaction.
      const affRef = current.affiliateId
        ? db.collection('affiliates').doc(current.affiliateId)
        : null;
      const affSnap = affRef ? await tx.get(affRef) : null;

      tx.set(commRef, patch, { merge: true });
      if (affRef && affSnap?.exists) {
        const amount = Number(current.commissionAmount || 0);
        tx.set(
          affRef,
          {
            totalCommissionPending: FieldValue.increment(-amount),
            totalCommissionAvailable: FieldValue.increment(amount),
            updatedAt: input.now,
          },
          { merge: true },
        );
      }
      return { ok: true, cleared: true, commission: { ...current, ...patch } };
    });
  } catch (err) {
    console.error('[AffiliateFirestore] clearCommissionTx failed:', err);
    return { ok: false, cleared: false, reason: 'TRANSACTION_FAILED' };
  }
}

/**
 * Process all pending commissions that are due under the configured clearance rule.
 * Safe to call repeatedly: each commission is cleared in its own transaction.
 */
export async function processDueCommissions(
  clearanceDays: number | null | undefined,
  now: string,
): Promise<{
  ok: boolean;
  cleared: Array<{ id: string; commission: any }>;
  reason?: string;
}> {
  const days = Number(clearanceDays || 0);
  if (!Number.isFinite(days) || days <= 0) {
    return { ok: true, cleared: [] };
  }
  const db = getAffiliateAdminFirestore();
  if (!db) return { ok: false, cleared: [], reason: 'FIRESTORE_UNAVAILABLE' };
  try {
    const snap = await db.collection('affiliateCommissions').where('status', '==', 'pending').get();
    const cleared: Array<{ id: string; commission: any }> = [];
    for (const doc of snap.docs) {
      const result = await clearCommissionTx({
        commissionId: doc.id,
        clearedBy: 'system (clearance rule)',
        manual: false,
        clearanceDays: days,
        now,
      });
      if (result.ok && result.cleared && result.commission) {
        cleared.push({ id: doc.id, commission: result.commission });
      } else if (!result.ok && result.reason === 'TRANSACTION_FAILED') {
        return { ok: false, cleared, reason: 'TRANSACTION_FAILED' };
      }
    }
    return { ok: true, cleared };
  } catch (err) {
    console.error('[AffiliateFirestore] processDueCommissions failed:', err);
    return { ok: false, cleared: [], reason: 'READ_FAILED' };
  }
}
