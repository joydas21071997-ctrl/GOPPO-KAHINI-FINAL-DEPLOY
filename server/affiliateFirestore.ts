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
    return databaseId && databaseId !== '(default)'
      ? getFirestore(cachedAdminApp, databaseId)
      : getFirestore(cachedAdminApp);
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

export async function getAffiliateEncryptionKey(): Promise<string> {
  const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE || process.env.CLOUD_RUN_JOB);
  
  // Try Google Secret Manager first (production)
  if (process.env.GOPPO_USE_SECRET_MANAGER === 'true') {
    try {
      const { SecretManagerServiceClient } = await import('@google-cloud/secret-manager' as any);
      const client = new SecretManagerServiceClient();
      const projectId = process.env.GCP_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT;
      if (projectId) {
        const name = `projects/${projectId}/secrets/AFFILIATE_PAYMENT_ENCRYPTION_KEY/versions/latest`;
        const [version] = await client.accessSecretVersion({ name });
        const payload = version.payload?.data?.toString();
        if (payload) return payload;
      }
    } catch (err) {
      // In production, fail closed - do not fall back to dev key
      if (isProduction) {
        throw new Error('Secret Manager unavailable in production: ' + (err instanceof Error ? err.message : String(err)));
      }
      // In dev, fall through to env var
    }
  }
  
  // In production without Secret Manager, require env var (no dev fallback)
  if (isProduction) {
    const envKey = process.env.AFFILIATE_PAYMENT_ENCRYPTION_KEY;
    if (!envKey || envKey === 'dev-fallback-key-change-in-production-32b') {
      throw new Error('AFFILIATE_PAYMENT_ENCRYPTION_KEY not configured in production');
    }
    return envKey;
  }
  
  // Dev fallback
  return process.env.AFFILIATE_PAYMENT_ENCRYPTION_KEY || 'dev-fallback-key-change-in-production-32b';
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
      if (commission.affiliateId) {
        const affRef = db.collection('affiliates').doc(commission.affiliateId);
        const affSnap = await tx.get(affRef);
        if (affSnap.exists) {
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
      tx.set(commRef, patch, { merge: true });

      if (current.affiliateId) {
        const affRef = db.collection('affiliates').doc(current.affiliateId);
        const affSnap = await tx.get(affRef);
        if (affSnap.exists) {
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
