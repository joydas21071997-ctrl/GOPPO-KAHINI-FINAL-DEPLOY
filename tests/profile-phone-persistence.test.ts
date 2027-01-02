import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createGoppoApp } from '../server.ts';
import {
  buildFirestorePatchUrl,
  ensureUserProfileDocumentInFirestoreRest,
  fetchUserPhoneFromFirestoreRest,
  syncAffiliateToFirestoreRest,
  syncEntitlementToFirestoreRest,
  syncOrderToFirestoreRest,
  syncUserPhoneToFirestoreRest,
  type UserProfilePhoneStore,
} from '../server/firestoreSync.ts';
import type {
  OrderRecord,
  StoryTicketEntitlement,
  UserProfile,
} from '../src/types/content.ts';

process.env.GOPPO_NO_AUTOSTART = 'true';
process.env.GOPPO_DISABLE_CLOUD_METADATA = 'true';

const ORIGINAL_PROJECT_ID = process.env.FIREBASE_PROJECT_ID;

let tempDir = '';
let server: http.Server | null = null;
let baseUrl = '';
let state: {
  users: Record<string, UserProfile>;
};

const docs = new Map<string, Record<string, unknown>>();
let writeMode: 'ok' | 'unavailable' = 'ok';
let readMode: 'ok' | 'unavailable' = 'ok';
let savedUids: string[] = [];
let readUids: string[] = [];

const memoryStore: UserProfilePhoneStore = {
  async readPhone(uid) {
    readUids.push(uid);
    if (readMode === 'unavailable') return { status: 'unavailable' };
    const doc = docs.get(uid);
    if (!doc) return { status: 'not_found' };
    return { status: 'found', phone: typeof doc.phone === 'string' ? doc.phone : null };
  },
  async savePhone(user) {
    const uid = user.firebaseUid || user.id;
    savedUids.push(uid);
    if (writeMode === 'unavailable') return 'unavailable';
    const existing = docs.get(uid);
    if (!existing) return 'not_found';
    docs.set(uid, {
      ...existing,
      uid,
      phone: user.phone,
      updatedAt: new Date().toISOString(),
    });
    return 'ok';
  },
  async updateProfileFields(uid, fields) {
    if (writeMode === 'unavailable') return 'unavailable';
    const existing = docs.get(uid);
    if (!existing) return 'not_found';
    docs.set(uid, { ...existing, ...fields, updatedAt: new Date().toISOString() });
    return 'ok';
  },
  async ensureUserDocument(uid, fields) {
    if (writeMode === 'unavailable') return 'unavailable';
    if (!docs.has(uid)) {
      const now = new Date().toISOString();
      docs.set(uid, {
        uid,
        name: fields.name || 'Goppo Kahini Listener',
        preferredLanguage: fields.preferredLanguage || 'bn',
        createdAt: now,
        updatedAt: now,
      });
    }
    return 'ok';
  },
};

function tokenFor(uid: string): string {
  return `tok.${uid}.sig`;
}

function readToken(uid: string): string {
  return tokenFor(uid);
}

function seedUserDoc(uid: string, fields: Record<string, unknown> = {}): void {
  docs.set(uid, {
    uid,
    name: `Original ${uid}`,
    preferredLanguage: 'hi',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    ...fields,
  });
}

async function authenticate(uid: string): Promise<void> {
  const res = await fetch(`${baseUrl}/api/auth/firebase`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${readToken(uid)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  expect(res.status).toBe(200);
}

async function savePhone(uid: string, phone: string): Promise<Response> {
  return fetch(`${baseUrl}/api/profile`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${readToken(uid)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ phone }),
  });
}

async function getProfile(uid: string): Promise<Response> {
  return fetch(`${baseUrl}/api/profile`, {
    headers: { Authorization: `Bearer ${readToken(uid)}` },
  });
}

async function createOrder(uid: string, customerPhone?: string): Promise<Response> {
  return fetch(`${baseUrl}/api/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${readToken(uid)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      itemType: 'story_ticket',
      storyId: 'missing-story',
      paymentMethod: 'upi',
      language: 'bn',
      ...(customerPhone ? { customerPhone } : {}),
    }),
  });
}

function localUser(uid: string): UserProfile | undefined {
  return Object.values(state.users).find((user) => user.firebaseUid === uid);
}

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goppo-profile-phone-test-'));
  const created = createGoppoApp({
    dataDir: tempDir,
    isProductionOverride: true,
    allowSandboxOverride: false,
    skipCloudHydration: true,
    disableLiveFirebaseAdmin: true,
    verifyTokenImpl: async (token: string) => {
      const parts = token.split('.');
      if (parts.length !== 3 || parts[0] !== 'tok') return null;
      const uid = parts[1];
      return {
        uid,
        email: `${uid}@example.test`,
        emailVerified: !uid.startsWith('unverified_'),
        name: `User ${uid}`,
      };
    },
    userPhoneStoreOverride: memoryStore,
    paymentGatewayOverride: { enabled: false },
  });
  state = created.state;

  server = http.createServer(created.app);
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

beforeEach(() => {
  docs.clear();
  writeMode = 'ok';
  readMode = 'ok';
  savedUids = [];
  readUids = [];
});

describe('profile phone Firestore persistence', () => {
  test('preserves existing Firestore user fields after a phone update', async () => {
    const uid = 'uid_preserve_fields';
    await authenticate(uid);
    seedUserDoc(uid, {
      name: 'Original Name',
      preferredLanguage: 'hi',
      createdAt: '2025-05-06T07:08:09.000Z',
      phone: '9811111111',
      extraProfileField: 'keep-me',
    });

    const res = await savePhone(uid, '9822222222');
    expect(res.status).toBe(200);

    const doc = docs.get(uid);
    expect(doc?.name).toBe('Original Name');
    expect(doc?.preferredLanguage).toBe('hi');
    expect(doc?.createdAt).toBe('2025-05-06T07:08:09.000Z');
    expect(doc?.extraProfileField).toBe('keep-me');
    expect(doc?.phone).toBe('9822222222');
  });

  test('uses a Firestore update mask for user phone writes and preserves apply behavior for other documents', async () => {
    const previousFetch = globalThis.fetch;
    process.env.FIREBASE_PROJECT_ID = 'demo-goppo-test';
    const calls: Array<{ url: string; method: string; body: string }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url,
        method: (init?.method || 'GET').toUpperCase(),
        body: String(init?.body || ''),
      });
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;

    try {
      const user = {
        id: 'usr_mask_test',
        firebaseUid: 'uid_mask_test',
        phone: '9812345678',
      } as UserProfile;

      expect(await syncUserPhoneToFirestoreRest(user, 'test.token.sig')).toBe('ok');
      const phoneCall = calls[0];
      const phoneUrl = new URL(phoneCall.url);
      expect(phoneCall.method).toBe('PATCH');
      expect(phoneUrl.searchParams.getAll('updateMask.fieldPaths')).toEqual([
        'uid',
        'phone',
        'updatedAt',
      ]);
      expect(phoneUrl.searchParams.get('currentDocument.exists')).toBe('true');
      const phoneBody = JSON.parse(phoneCall.body) as { fields: Record<string, unknown> };
      expect(Object.keys(phoneBody.fields).sort()).toEqual(['phone', 'uid', 'updatedAt']);

      const order = {
        orderId: 'order_mask_test',
        userId: 'usr_mask_test',
        itemType: 'story_ticket',
        itemTitle: 'Mask Test',
        language: 'bn',
        amountInr: 9,
        paymentMethod: 'upi',
        status: 'PENDING',
        createdAt: '2026-01-01T00:00:00.000Z',
      } as OrderRecord;
      expect(await syncOrderToFirestoreRest(order, user, 'test.token.sig')).toBe(true);
      const orderUrl = new URL(calls[1].url);
      expect(orderUrl.searchParams.getAll('updateMask.fieldPaths')).toContain('orderId');
      expect(orderUrl.searchParams.getAll('updateMask.fieldPaths')).toContain('amountInr');
      expect(orderUrl.searchParams.get('currentDocument.exists')).toBeNull();

      const entitlement = {
        storyId: 'story_mask_test',
        remainingListens: 2,
        totalListensUsed: 0,
        completedEpisodeIdsInCycle: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
      } as StoryTicketEntitlement;
      expect(await syncEntitlementToFirestoreRest(user, entitlement, 'test.token.sig')).toBe(true);
      const entitlementUrl = new URL(calls[2].url);
      expect(entitlementUrl.pathname).toContain('/users/uid_mask_test/entitlements/story_mask_test');
      expect(entitlementUrl.searchParams.getAll('updateMask.fieldPaths')).toContain(
        'remainingListens',
      );
      expect(entitlementUrl.searchParams.get('currentDocument.exists')).toBeNull();

      expect(
        await syncAffiliateToFirestoreRest(
          { id: 'aff_mask_test', displayName: 'Mask Affiliate' },
          'test.token.sig',
        ),
      ).toBe(true);
      const affiliateUrl = new URL(calls[3].url);
      expect(affiliateUrl.pathname).toContain('/affiliates/aff_mask_test');
      expect(affiliateUrl.searchParams.getAll('updateMask.fieldPaths')).toEqual([
        'id',
        'displayName',
      ]);
      expect(affiliateUrl.searchParams.get('currentDocument.exists')).toBeNull();

      expect(
        buildFirestorePatchUrl('https://firestore.example/documents', 'users/uid', {
          phone: '9812345678',
          skipped: undefined,
        }),
      ).toBe(
        'https://firestore.example/documents/users/uid?updateMask.fieldPaths=phone',
      );
    } finally {
      globalThis.fetch = previousFetch;
      if (ORIGINAL_PROJECT_ID === undefined) delete process.env.FIREBASE_PROJECT_ID;
      else process.env.FIREBASE_PROJECT_ID = ORIGINAL_PROJECT_ID;
    }
  });

  test('returns HTTP 503 on Firestore write failure and keeps the local phone unchanged', async () => {
    const uid = 'uid_write_failure';
    await authenticate(uid);
    seedUserDoc(uid, { phone: '9811111111' });
    expect((await savePhone(uid, '9811111111')).status).toBe(200);
    expect(localUser(uid)?.phone).toBe('9811111111');

    writeMode = 'unavailable';
    const res = await savePhone(uid, '9822222222');
    expect(res.status).toBe(503);
    const body = (await res.json()) as { reason?: string };
    expect(body.reason).toBe('FIRESTORE_WRITE_FAILED');
    expect(localUser(uid)?.phone).toBe('9811111111');
    expect(docs.get(uid)?.phone).toBe('9811111111');
  });

  test('returns HTTP 409 consistently when the Firestore user document does not exist', async () => {
    const uid = 'uid_missing_doc';
    await authenticate(uid);
    docs.delete(uid);

    const res = await savePhone(uid, '9811111111');
    expect(res.status).toBe(409);
    const body = (await res.json()) as { reason?: string };
    expect(body.reason).toBe('PROFILE_NOT_READY');
    expect(localUser(uid)?.phone).toBeUndefined();

    const profileRes = await getProfile(uid);
    expect(profileRes.status).toBe(409);
    expect(((await profileRes.json()) as { reason?: string }).reason).toBe('PROFILE_NOT_READY');

    const orderRes = await createOrder(uid, '9811111111');
    expect(orderRes.status).toBe(409);
    expect(((await orderRes.json()) as { reason?: string }).reason).toBe('PROFILE_NOT_READY');
  });

  test('uses the Firestore phone instead of a stale local phone for profile and order checks', async () => {
    const uid = 'uid_authoritative_phone';
    await authenticate(uid);
    seedUserDoc(uid, { phone: '9811111111' });
    const local = localUser(uid);
    expect(local).toBeDefined();
    local!.phone = '9822222222';

    const profileRes = await getProfile(uid);
    expect(profileRes.status).toBe(200);
    const profileData = (await profileRes.json()) as { user: { phone?: string } };
    expect(profileData.user.phone).toBe('9811111111');

    const staleOrderRes = await createOrder(uid, '9822222222');
    expect(staleOrderRes.status).toBe(400);
    const staleOrderBody = (await staleOrderRes.json()) as { reason?: string };
    expect(staleOrderBody.reason).toBe('PHONE_MISMATCH');
  });

  test('clears a stale local phone when Firestore has no saved phone', async () => {
    const uid = 'uid_no_cloud_phone';
    await authenticate(uid);
    seedUserDoc(uid);
    const local = localUser(uid);
    expect(local).toBeDefined();
    local!.phone = '9822222222';

    const profileRes = await getProfile(uid);
    expect(profileRes.status).toBe(200);
    const profileData = (await profileRes.json()) as { user: { phone?: string } };
    expect(profileData.user.phone).toBeUndefined();

    const orderRes = await createOrder(uid);
    expect(orderRes.status).toBe(400);
    const orderBody = (await orderRes.json()) as { reason?: string };
    expect(orderBody.reason).toBe('PHONE_REQUIRED');
  });

  test('returns HTTP 503 when Firestore phone read fails for profile and order creation', async () => {
    const uid = 'uid_read_failure';
    await authenticate(uid);
    seedUserDoc(uid, { phone: '9811111111' });
    readMode = 'unavailable';

    const profileRes = await getProfile(uid);
    expect(profileRes.status).toBe(503);
    const profileBody = (await profileRes.json()) as { reason?: string };
    expect(profileBody.reason).toBe('PROFILE_PHONE_UNAVAILABLE');

    const orderRes = await createOrder(uid, '9811111111');
    expect(orderRes.status).toBe(503);
    const orderBody = (await orderRes.json()) as { reason?: string };
    expect(orderBody.reason).toBe('PHONE_VERIFICATION_UNAVAILABLE');
  });

  test('keeps each user phone isolated and rejects another user phone at order time', async () => {
    const aliceUid = 'uid_phone_alice';
    const bobUid = 'uid_phone_bob';
    await authenticate(aliceUid);
    await authenticate(bobUid);
    seedUserDoc(aliceUid, { phone: '9811111111' });
    seedUserDoc(bobUid, { phone: '9822222222' });

    const aliceProfile = (await (await getProfile(aliceUid)).json()) as {
      user: { phone?: string };
    };
    const bobProfile = (await (await getProfile(bobUid)).json()) as { user: { phone?: string } };
    expect(aliceProfile.user.phone).toBe('9811111111');
    expect(bobProfile.user.phone).toBe('9822222222');

    expect((await savePhone(aliceUid, '9833333333')).status).toBe(200);
    expect(savedUids).toEqual([aliceUid]);
    expect(docs.get(aliceUid)?.phone).toBe('9833333333');
    expect(docs.get(bobUid)?.phone).toBe('9822222222');

    const bobOrderWithAlicePhone = await createOrder(bobUid, '9833333333');
    expect(bobOrderWithAlicePhone.status).toBe(400);
    const body = (await bobOrderWithAlicePhone.json()) as { reason?: string };
    expect(body.reason).toBe('PHONE_MISMATCH');
    expect(readUids).toContain(aliceUid);
    expect(readUids).toContain(bobUid);
  });

  test('creates a user profile document for a new unverified Firebase user and allows phone save', async () => {
    const uid = 'unverified_new_user';
    await authenticate(uid);

    const doc = docs.get(uid);
    expect(doc).toBeDefined();
    expect(doc?.uid).toBe(uid);
    expect(typeof doc?.name).toBe('string');
    expect(doc?.preferredLanguage).toBe('bn');
    expect(typeof doc?.createdAt).toBe('string');

    const local = localUser(uid);
    expect(local?.role).toBe('listener');

    const res = await savePhone(uid, '9812345678');
    expect(res.status).toBe(200);
    expect(docs.get(uid)?.phone).toBe('9812345678');
  });

  test('does not overwrite an existing Firestore user document during sign-in', async () => {
    const uid = 'uid_existing_preserve';
    seedUserDoc(uid, {
      name: 'Kept Name',
      preferredLanguage: 'hi',
      createdAt: '2024-02-03T04:05:06.000Z',
      phone: '9811111111',
      extraProfileField: 'keep-me',
    });

    await authenticate(uid);

    const doc = docs.get(uid);
    expect(doc?.name).toBe('Kept Name');
    expect(doc?.preferredLanguage).toBe('hi');
    expect(doc?.createdAt).toBe('2024-02-03T04:05:06.000Z');
    expect(doc?.phone).toBe('9811111111');
    expect(doc?.extraProfileField).toBe('keep-me');
  });

  test('synchronizes profile fields and phone outside production (development and staging)', async () => {
    const tempDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'goppo-profile-staging-test-'));
    const staging = createGoppoApp({
      dataDir: tempDir2,
      isProductionOverride: false,
      allowSandboxOverride: false,
      skipCloudHydration: true,
      disableLiveFirebaseAdmin: true,
      verifyTokenImpl: async (token: string) => {
        const parts = token.split('.');
        if (parts.length !== 3 || parts[0] !== 'tok') return null;
        const uid = parts[1];
        return {
          uid,
          email: `${uid}@example.test`,
          emailVerified: true,
          name: `User ${uid}`,
        };
      },
      userPhoneStoreOverride: memoryStore,
      paymentGatewayOverride: { enabled: false },
    });
    const stagingServer = http.createServer(staging.app);
    await new Promise<void>((resolve) => stagingServer.listen(0, '127.0.0.1', () => resolve()));
    const stagingBase = `http://127.0.0.1:${(stagingServer.address() as AddressInfo).port}`;

    try {
      const uid = 'uid_staging_sync';
      const token = tokenFor(uid);
      const authRes = await fetch(`${stagingBase}/api/auth/firebase`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      expect(authRes.status).toBe(200);
      expect(docs.get(uid)).toBeDefined();

      const phoneRes = await fetch(`${stagingBase}/api/profile`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '9811111111' }),
      });
      expect(phoneRes.status).toBe(200);
      expect(docs.get(uid)?.phone).toBe('9811111111');

      docs.set(uid, {
        ...(docs.get(uid) || {}),
        createdAt: '2025-01-01T00:00:00.000Z',
        extraProfileField: 'keep-me',
      });
      const updateRes = await fetch(`${stagingBase}/api/auth/firebase`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: 'hi', name: 'Staging Name' }),
      });
      expect(updateRes.status).toBe(200);
      const doc = docs.get(uid);
      expect(doc?.name).toBe('Staging Name');
      expect(doc?.preferredLanguage).toBe('hi');
      expect(doc?.phone).toBe('9811111111');
      expect(doc?.createdAt).toBe('2025-01-01T00:00:00.000Z');
      expect(doc?.extraProfileField).toBe('keep-me');
    } finally {
      await new Promise<void>((resolve, reject) =>
        stagingServer.close((err) => (err ? reject(err) : resolve())),
      );
      fs.rmSync(tempDir2, { recursive: true, force: true });
    }
  });

  test('distinguishes missing documents from permission and configuration failures', async () => {
    const previousFetch = globalThis.fetch;
    process.env.FIREBASE_PROJECT_ID = 'demo-goppo-test';
    const requests: Array<{ url: string; method: string }> = [];
    let nextResponse: () => Response = () => new Response('{}', { status: 200 });
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      requests.push({ url, method: (init?.method || 'GET').toUpperCase() });
      return nextResponse();
    }) as typeof fetch;

    const errorResponse = (status: number, code: string, message: string) =>
      () =>
        new Response(JSON.stringify({ error: { code: status, status: code, message } }), {
          status,
          headers: { 'content-type': 'application/json' },
        });

    try {
      nextResponse = errorResponse(
        404,
        'NOT_FOUND',
        'Document "projects/demo-goppo-test/databases/(default)/documents/users/uid_rest" not found.',
      );
      expect(await fetchUserPhoneFromFirestoreRest('uid_rest', 'test.token.sig')).toEqual({
        status: 'not_found',
      });

      nextResponse = errorResponse(404, 'NOT_FOUND', "Project 'demo-goppo-test' not found.");
      expect(await fetchUserPhoneFromFirestoreRest('uid_rest', 'test.token.sig')).toEqual({
        status: 'unavailable',
      });

      nextResponse = errorResponse(403, 'PERMISSION_DENIED', 'Missing or insufficient permissions.');
      expect(await fetchUserPhoneFromFirestoreRest('uid_rest', 'test.token.sig')).toEqual({
        status: 'unavailable',
      });

      const user = {
        id: 'usr_rest_test',
        firebaseUid: 'uid_rest',
        phone: '9812345678',
      } as UserProfile;

      nextResponse = errorResponse(
        404,
        'NOT_FOUND',
        'No document to update: projects/demo-goppo-test/databases/(default)/documents/users/uid_rest',
      );
      expect(await syncUserPhoneToFirestoreRest(user, 'test.token.sig')).toBe('not_found');

      nextResponse = errorResponse(403, 'PERMISSION_DENIED', 'Missing or insufficient permissions.');
      expect(await syncUserPhoneToFirestoreRest(user, 'test.token.sig')).toBe('unavailable');

      nextResponse = errorResponse(
        404,
        'NOT_FOUND',
        "Database '(default)' not found for project 'demo-goppo-test'.",
      );
      expect(
        await ensureUserProfileDocumentInFirestoreRest(
          'uid_rest',
          { name: 'Rest User', preferredLanguage: 'bn' },
          'test.token.sig',
        ),
      ).toBe('unavailable');

      nextResponse = errorResponse(409, 'ALREADY_EXISTS', 'Document already exists.');
      expect(
        await ensureUserProfileDocumentInFirestoreRest(
          'uid_rest',
          { name: 'Rest User', preferredLanguage: 'bn' },
          'test.token.sig',
        ),
      ).toBe('ok');
      const createUrl = new URL(requests[requests.length - 1].url);
      expect(requests[requests.length - 1].method).toBe('PATCH');
      expect(createUrl.searchParams.get('currentDocument.exists')).toBe('false');
      expect(createUrl.searchParams.getAll('updateMask.fieldPaths')).toEqual([
        'uid',
        'name',
        'preferredLanguage',
        'createdAt',
        'updatedAt',
      ]);
    } finally {
      globalThis.fetch = previousFetch;
      if (ORIGINAL_PROJECT_ID === undefined) delete process.env.FIREBASE_PROJECT_ID;
      else process.env.FIREBASE_PROJECT_ID = ORIGINAL_PROJECT_ID;
    }
  });
});
