import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
  type Auth,
} from 'firebase/auth';
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  setDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import { getAffiliateAdminFirestore } from '../server/affiliateFirestore.ts';

const FS_HOST = (process.env.FIRESTORE_EMULATOR_HOST || '').trim();
const AUTH_HOST = (process.env.FIREBASE_AUTH_EMULATOR_HOST || '').trim();
const PROJECT = (process.env.FIREBASE_PROJECT_ID || '').trim();
const DB_ID = (process.env.FIREBASE_DATABASE_ID || '').trim();
const RULES_SAFE =
  Boolean(FS_HOST && AUTH_HOST) &&
  PROJECT.startsWith('demo-') &&
  PROJECT !== 'goppo-kahini' &&
  DB_ID === '(default)';

const describeRules = RULES_SAFE ? describe : describe.skip;
const rulesTest = (name: string, fn: () => Promise<void> | void) => test(name, fn, 30000);

let adminDb: any;
let appA: FirebaseApp;
let appB: FirebaseApp;
let dbA: Firestore;
let dbB: Firestore;
let authA: Auth;
let authB: Auth;
let anonDb: Firestore;

const AFF_A = 'AFF_RULES_A';
const AFF_B = 'AFF_RULES_B';
const UID_A = 'uid_rules_a';
const UID_B = 'uid_rules_b';

async function createAuthUser(email: string, password: string) {
  const url = `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  if (!res.ok && res.status !== 400) {
    throw new Error(`Auth emulator signup failed with HTTP ${res.status}`);
  }
}

async function connectClient(appName: string) {
  const app = initializeApp(
    { apiKey: 'demo-api-key', authDomain: `${PROJECT}.firebaseapp.com`, projectId: PROJECT },
    appName,
  );
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, FS_HOST.split(':')[0] || '127.0.0.1', Number(FS_HOST.split(':')[1] || 8080));
  return { app, auth, db };
}

async function expectDenied(action: () => Promise<unknown>) {
  let denied = false;
  try {
    await action();
  } catch (error: any) {
    const code = String(error?.code || '');
    if (code.includes('permission-denied') || code.includes('insufficient-permission')) {
      denied = true;
    } else {
      throw error;
    }
  }
  expect(denied).toBe(true);
}

describeRules('Firestore emulator affiliate security rules', () => {
  beforeAll(async () => {
    if (!RULES_SAFE) throw new Error('Rules emulator safety gate failed');
    process.env.GOPPO_NO_AUTOSTART = 'true';
    process.env.K_SERVICE = 'rules-emulator-test';
    adminDb = getAffiliateAdminFirestore();
    if (!adminDb) throw new Error('Admin SDK emulator connection unavailable');

    const now = new Date().toISOString();
    const docs: Array<[string, string, Record<string, any>]> = [
      [
        'affiliates',
        AFF_A,
        {
          affiliateId: AFF_A,
          userId: 'usr_rules_a',
          firebaseUid: UID_A,
          status: 'active',
          totalCommissionAvailable: 150,
          totalCommissionPending: 150,
          updatedAt: now,
        },
      ],
      [
        'affiliates',
        AFF_B,
        {
          affiliateId: AFF_B,
          userId: 'usr_rules_b',
          firebaseUid: UID_B,
          status: 'active',
          totalCommissionAvailable: 900,
          totalCommissionPending: 900,
          updatedAt: now,
        },
      ],
      [
        'affiliateApplications',
        'app_rules_a',
        { id: 'app_rules_a', userId: 'usr_rules_a', firebaseUid: UID_A, status: 'pending' },
      ],
      [
        'affiliateApplications',
        'app_rules_b',
        { id: 'app_rules_b', userId: 'usr_rules_b', firebaseUid: UID_B, status: 'pending' },
      ],
      [
        'affiliateLinks',
        'link_rules_a',
        { id: 'link_rules_a', affiliateId: AFF_A, shortCode: 'RULESA12', status: 'active' },
      ],
      [
        'affiliateLinks',
        'link_rules_b',
        { id: 'link_rules_b', affiliateId: AFF_B, shortCode: 'RULESB12', status: 'active' },
      ],
      [
        'affiliateClicks',
        'click_rules_a',
        { id: 'click_rules_a', affiliateId: AFF_A, shortCode: 'RULESA12' },
      ],
      [
        'affiliateAttributions',
        'attr_rules_customer',
        { id: 'attr_rules_customer', customerId: 'customer_rules_x', affiliateId: AFF_A },
      ],
      [
        'affiliateCommissions',
        'comm_rules_a',
        { id: 'comm_rules_a', affiliateId: AFF_A, customerId: 'customer_rules_y', commissionAmount: 150 },
      ],
      [
        'affiliateCommissions',
        'comm_rules_b',
        { id: 'comm_rules_b', affiliateId: AFF_B, customerId: 'customer_rules_z', commissionAmount: 900 },
      ],
      [
        'affiliateWithdrawals',
        'wd_rules_a',
        { id: 'wd_rules_a', affiliateId: AFF_A, amount: 100, status: 'pending' },
      ],
      [
        'affiliateWithdrawals',
        'wd_rules_b',
        { id: 'wd_rules_b', affiliateId: AFF_B, amount: 900, status: 'pending' },
      ],
      [
        'affiliatePaymentDetails',
        AFF_A,
        { affiliateId: AFF_A, firebaseUid: UID_A, userId: 'usr_rules_a', payoutMethod: 'upi', upiId: 'gcm:secret' },
      ],
      [
        'affiliatePaymentDetails',
        AFF_B,
        { affiliateId: AFF_B, firebaseUid: UID_B, userId: 'usr_rules_b', payoutMethod: 'upi', upiId: 'gcm:secret' },
      ],
      ['affiliateSettings', 'default', { commissionRate: 15, minimumWithdrawalAmount: null }],
    ];
    for (const [collectionName, id, data] of docs) {
      await adminDb.collection(collectionName).doc(id).set(data, { merge: true });
    }

    const suffix = Date.now();
    const emailA = `rules-a-${suffix}@example.test`;
    const emailB = `rules-b-${suffix}@example.test`;
    await createAuthUser(emailA, 'RulesTestPass123!');
    await createAuthUser(emailB, 'RulesTestPass123!');

    const clientA = await connectClient(`rules-a-${suffix}`);
    appA = clientA.app;
    authA = clientA.auth;
    dbA = clientA.db;
    await createOrSignIn(authA, emailA, 'RulesTestPass123!');

    const clientB = await connectClient(`rules-b-${suffix}`);
    appB = clientB.app;
    authB = clientB.auth;
    dbB = clientB.db;
    await createOrSignIn(authB, emailB, 'RulesTestPass123!');

    const anonApp = initializeApp(
      { apiKey: 'demo-api-key', authDomain: `${PROJECT}.firebaseapp.com`, projectId: PROJECT },
      `rules-anon-${suffix}`,
    );
    anonDb = getFirestore(anonApp);
    connectFirestoreEmulator(anonDb, FS_HOST.split(':')[0] || '127.0.0.1', Number(FS_HOST.split(':')[1] || 8080));
  });

  async function createOrSignIn(auth: Auth, email: string, password: string) {
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch {
      await createUserWithEmailAndPassword(auth, email, password);
    }
  }

  afterAll(async () => {
    // Delete only the synthetic rules documents created by this test.
    if (adminDb) {
      const ids: Array<[string, string]> = [
        ['affiliates', AFF_A],
        ['affiliates', AFF_B],
        ['affiliateApplications', 'app_rules_a'],
        ['affiliateApplications', 'app_rules_b'],
        ['affiliateLinks', 'link_rules_a'],
        ['affiliateLinks', 'link_rules_b'],
        ['affiliateClicks', 'click_rules_a'],
        ['affiliateAttributions', 'attr_rules_customer'],
        ['affiliateCommissions', 'comm_rules_a'],
        ['affiliateCommissions', 'comm_rules_b'],
        ['affiliateWithdrawals', 'wd_rules_a'],
        ['affiliateWithdrawals', 'wd_rules_b'],
        ['affiliatePaymentDetails', AFF_A],
        ['affiliatePaymentDetails', AFF_B],
        ['affiliateSettings', 'default'],
      ];
      for (const [collectionName, id] of ids) {
        try {
          await adminDb.collection(collectionName).doc(id).delete();
        } catch {
          // Ignore cleanup errors after emulator shutdown.
        }
      }
    }
    for (const app of [appA, appB]) {
      if (app) await deleteApp(app).catch(() => {});
    }
    delete process.env.K_SERVICE;
  });

  rulesTest('unauthenticated clients cannot read affiliate or payment data', async () => {
    await expectDenied(() => getDoc(doc(anonDb, 'affiliates', AFF_A)));
    await expectDenied(() => getDoc(doc(anonDb, 'affiliateCommissions', 'comm_rules_a')));
    await expectDenied(() => getDoc(doc(anonDb, 'affiliateWithdrawals', 'wd_rules_a')));
    await expectDenied(() => getDoc(doc(anonDb, 'affiliatePaymentDetails', AFF_A)));
    await expectDenied(() => getDoc(doc(anonDb, 'affiliateSettings', 'default')));
  });

  rulesTest('affiliate A reads own records and cannot read affiliate B records', async () => {
    // The test auth UIDs are generated by the Auth emulator; link the seeded
    // affiliate docs to those real UIDs before owner checks.
    const uidA = authA.currentUser?.uid || '';
    const uidB = authB.currentUser?.uid || '';
    expect(uidA).toBeTruthy();
    expect(uidB).toBeTruthy();
    await adminDb.collection('affiliates').doc(AFF_A).update({ firebaseUid: uidA });
    await adminDb.collection('affiliates').doc(AFF_B).update({ firebaseUid: uidB });
    await adminDb.collection('affiliateApplications').doc('app_rules_a').update({ firebaseUid: uidA });
    await adminDb.collection('affiliateApplications').doc('app_rules_b').update({ firebaseUid: uidB });

    expect((await getDoc(doc(dbA, 'affiliates', AFF_A))).exists()).toBe(true);
    await expectDenied(() => getDoc(doc(dbA, 'affiliates', AFF_B)));

    expect((await getDoc(doc(dbA, 'affiliateApplications', 'app_rules_a'))).exists()).toBe(true);
    await expectDenied(() => getDoc(doc(dbA, 'affiliateApplications', 'app_rules_b')));

    expect((await getDoc(doc(dbA, 'affiliateLinks', 'link_rules_a'))).exists()).toBe(true);
    await expectDenied(() => getDoc(doc(dbA, 'affiliateLinks', 'link_rules_b')));

    expect((await getDoc(doc(dbA, 'affiliateCommissions', 'comm_rules_a'))).exists()).toBe(true);
    await expectDenied(() => getDoc(doc(dbA, 'affiliateCommissions', 'comm_rules_b')));

    expect((await getDoc(doc(dbA, 'affiliateWithdrawals', 'wd_rules_a'))).exists()).toBe(true);
    await expectDenied(() => getDoc(doc(dbA, 'affiliateWithdrawals', 'wd_rules_b')));

    // Clicks are admin-only in the rules.
    await expectDenied(() => getDoc(doc(dbA, 'affiliateClicks', 'click_rules_a')));
  });

  rulesTest('owner-scoped list query returns only the signed-in affiliate records', async () => {
    const uidA = authA.currentUser?.uid || '';
    const ownCommissions = await getDocs(
      query(collection(dbA, 'affiliateCommissions'), where('affiliateId', '==', AFF_A)),
    );
    expect(ownCommissions.docs.map((d) => d.id)).toEqual(['comm_rules_a']);
    const ownWithdrawals = await getDocs(
      query(collection(dbA, 'affiliateWithdrawals'), where('affiliateId', '==', AFF_A)),
    );
    expect(ownWithdrawals.docs.map((d) => d.id)).toEqual(['wd_rules_a']);
    const ownAffiliates = await getDocs(
      query(collection(dbA, 'affiliates'), where('firebaseUid', '==', uidA)),
    );
    expect(ownAffiliates.docs.map((d) => d.id)).toEqual([AFF_A]);
  });

  rulesTest('payment details are denied even to their owner; all client writes are denied', async () => {
    await expectDenied(() => getDoc(doc(dbA, 'affiliatePaymentDetails', AFF_A)));
    await expectDenied(() => getDoc(doc(dbB, 'affiliatePaymentDetails', AFF_B)));
    await expectDenied(() => getDoc(doc(dbA, 'affiliatePaymentDetails', AFF_B)));

    await expectDenied(() =>
      setDoc(doc(dbA, 'affiliatePaymentDetails', AFF_A), { upiId: 'attacker@upi', payoutMethod: 'upi' }),
    );
    await expectDenied(() =>
      setDoc(doc(dbA, 'affiliates', AFF_A), { totalCommissionAvailable: 999999 }),
    );
    await expectDenied(() =>
      setDoc(doc(dbA, 'affiliateCommissions', 'comm_rules_a'), { commissionAmount: 999999 }),
    );
    await expectDenied(() =>
      setDoc(doc(dbA, 'affiliateWithdrawals', 'wd_rules_b'), { amount: 1, status: 'paid' }),
    );

    const settings = await getDoc(doc(dbA, 'affiliateSettings', 'default'));
    expect(settings.exists()).toBe(true);
  });
});
