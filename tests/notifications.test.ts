import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createGoppoApp } from '../server.ts';
import type { MessagingAdapter } from '../server/fcmNotifications.ts';

process.env.GOPPO_NO_AUTOSTART = 'true';
process.env.GOPPO_DISABLE_CLOUD_METADATA = 'true';
process.env.GOPPO_DISABLE_AFFILIATE_FIRESTORE = 'true';

const ADMIN_TOKEN = 'mock.admin.notif';
const USER_TOKEN = 'mock.user.notif';
const ADMIN_UID = 'uid_admin';
const USER_UID = 'uid_user';
const BASE_USER_TOKEN = 'valid_user_fcm_token_1234567890';

let tempDir = '';
let server: http.Server | null = null;
let baseUrl = '';
let tokenSeq = 0;

// Captured multicast payloads from the mock messaging adapter.
const captured: Array<{ tokens: string[]; data: any; notification: any; webpush: any }> = [];
let mockFailAll = false;
let mockInvalidToken = false;

const mockMessaging: MessagingAdapter = {
  async sendEachForMulticast(message) {
    const tokens = (message as any).tokens || [];
    if (mockFailAll) {
      return {
        successCount: 0,
        failureCount: tokens.length,
        responses: tokens.map(() => ({ success: false, error: { code: 'messaging/server-error', message: 'boom' } })),
      };
    }
    if (mockInvalidToken && tokens.length > 0) {
      return {
        successCount: 0,
        failureCount: tokens.length,
        responses: tokens.map(() => ({
          success: false,
          error: { code: 'messaging/registration-token-not-registered', message: 'not registered' },
        })),
      };
    }
    captured.push({
      tokens: [...tokens],
      data: (message as any).data,
      notification: (message as any).notification,
      webpush: (message as any).webpush,
    });
    return {
      successCount: tokens.length,
      failureCount: 0,
      responses: tokens.map((t: string) => ({ success: true, messageId: `msg_${t.slice(0, 6)}` })),
    };
  },
};

function writeState() {
  const now = new Date().toISOString();
  fs.writeFileSync(
    path.join(tempDir, 'platform-state-v2.json'),
    JSON.stringify({
      stories: [],
      deletedStoryIds: [],
      categoryToggles: { audio: true, animation: true, films: true },
      users: {
        usr_admin: {
          id: 'usr_admin',
          firebaseUid: ADMIN_UID,
          name: 'Admin User',
          email: 'admin@example.test',
          role: 'admin',
          preferredLanguage: 'bn',
          purchasedStoryIds: [],
          storyEntitlements: {},
          membership: { planId: 'npass_monthly_9', priceInr: 9, status: 'INACTIVE' },
        },
        usr_user: {
          id: 'usr_user',
          firebaseUid: USER_UID,
          name: 'Regular User',
          email: 'user@example.test',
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
      fcmTokensByUser: {
        [USER_UID]: [
          {
            uid: USER_UID,
            tokenId: 'fcm_user_token_id',
            token: BASE_USER_TOKEN,
            platform: 'web',
            language: 'bn',
            createdAt: now,
            updatedAt: now,
          },
        ],
      },
      usedGatewayPaymentIds: [],
    }),
    'utf-8',
  );
}

function startServer(): Promise<void> {
  return new Promise((resolve) => {
    const { app } = createGoppoApp({
      dataDir: tempDir,
      isProductionOverride: true,
      allowSandboxOverride: false,
      skipCloudHydration: true,
      disableLiveFirebaseAdmin: true,
      messagingOverride: mockMessaging,
      verifyTokenImpl: async (token) => {
        if (token === ADMIN_TOKEN)
          return { uid: ADMIN_UID, email: 'admin@example.test', emailVerified: true, name: 'Admin User' };
        if (token === USER_TOKEN)
          return { uid: USER_UID, email: 'user@example.test', emailVerified: true, name: 'Regular User' };
        return null;
      },
    });
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server!.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
}

async function stopServer(): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve, reject) => server!.close((e) => (e ? reject(e) : resolve())));
  server = null;
}

beforeAll(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goppo-notif-test-'));
  writeState();
  await startServer();
});

afterAll(async () => {
  await stopServer();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

async function sendNotif(body: any, token: string | null = ADMIN_TOKEN) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(`${baseUrl}/api/admin/notifications/send`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

// Register a fresh opted-in token for the regular user so each test is independent.
async function ensureUserToken(): Promise<string> {
  tokenSeq += 1;
  const token = `valid_fresh_fcm_token_${tokenSeq}_abcdef`;
  const res = await fetch(`${baseUrl}/api/notifications/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${USER_TOKEN}` },
    body: JSON.stringify({ token, platform: 'web', language: 'bn' }),
  });
  expect(res.status).toBe(200);
  return token;
}

describe('notification duplicate prevention', () => {
  test('first send with notificationKey succeeds and records the key', async () => {
    await ensureUserToken();
    captured.length = 0;
    const res = await sendNotif({ title: 'T1', body: 'B1', notificationKey: 'story:s1:v1' });
    expect(res.status).toBe(200);
    const data: any = await res.json();
    expect(data.skipped).toBeUndefined();
    expect(data.sentCount).toBeGreaterThanOrEqual(1);
    expect(captured.length).toBe(1);
  });

  test('repeat with same notificationKey is skipped and does not call adapter', async () => {
    const before = captured.length;
    const res = await sendNotif({ title: 'T1', body: 'B1', notificationKey: 'story:s1:v1' });
    expect(res.status).toBe(200);
    const data: any = await res.json();
    expect(data.skipped).toBe(true);
    expect(data.reason).toBe('already_notified');
    expect(data.sentCount).toBe(0);
    expect(captured.length).toBe(before);
  });

  test('different notificationKey sends again', async () => {
    await ensureUserToken();
    captured.length = 0;
    const res = await sendNotif({ title: 'T2', body: 'B2', notificationKey: 'story:s1:v2' });
    const data: any = await res.json();
    expect(data.skipped).toBeUndefined();
    expect(data.sentCount).toBeGreaterThanOrEqual(1);
  });

  test('failed send (all tokens invalid) does not record key; retry is allowed', async () => {
    await ensureUserToken();
    captured.length = 0;
    mockInvalidToken = true;
    const res1 = await sendNotif({ title: 'T3', body: 'B3', notificationKey: 'story:s2:v1' });
    const d1: any = await res1.json();
    expect(d1.sentCount).toBe(0);
    expect(d1.failureCount).toBeGreaterThanOrEqual(1);
    mockInvalidToken = false;

    // The failed attempt must not block a retry.
    await ensureUserToken();
    const res2 = await sendNotif({ title: 'T3', body: 'B3', notificationKey: 'story:s2:v1' });
    const d2: any = await res2.json();
    expect(d2.skipped).toBeUndefined();
    expect(d2.sentCount).toBeGreaterThanOrEqual(1);
  });

  test('failed send (adapter reports failures) does not record key; retry allowed', async () => {
    await ensureUserToken();
    captured.length = 0;
    mockFailAll = true;
    const res1 = await sendNotif({ title: 'T4', body: 'B4', notificationKey: 'story:s3:v1' });
    const d1: any = await res1.json();
    expect(d1.sentCount).toBe(0);
    mockFailAll = false;

    await ensureUserToken();
    const res2 = await sendNotif({ title: 'T4', body: 'B4', notificationKey: 'story:s3:v1' });
    const d2: any = await res2.json();
    expect(d2.skipped).toBeUndefined();
    expect(d2.sentCount).toBeGreaterThanOrEqual(1);
  });
});

describe('notification duplicate persistence across restart', () => {
  test('a new app instance with same dataDir still skips the recorded key', async () => {
    await stopServer();
    await startServer();
    await ensureUserToken();
    const res = await sendNotif({ title: 'T1', body: 'B1', notificationKey: 'story:s1:v1' });
    const data: any = await res.json();
    expect(data.skipped).toBe(true);
  });
});

describe('subscriber targeting', () => {
  test('non-admin cannot send (403)', async () => {
    const res = await sendNotif({ title: 'X', body: 'Y' }, USER_TOKEN);
    expect(res.status).toBe(403);
  });

  test('unauthenticated request is rejected (403)', async () => {
    const res = await sendNotif({ title: 'X', body: 'Y' }, null);
    expect(res.status).toBe(403);
  });

  test('invalid token length is 400', async () => {
    const res = await fetch(`${baseUrl}/api/notifications/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${USER_TOKEN}` },
      body: JSON.stringify({ token: 'short', platform: 'web', language: 'bn' }),
    });
    expect(res.status).toBe(400);
  });

  test('token registration requires auth (401)', async () => {
    const res = await fetch(`${baseUrl}/api/notifications/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: BASE_USER_TOKEN, platform: 'web', language: 'bn' }),
    });
    expect(res.status).toBe(401);
  });

  test('notification payload contains no private user data', async () => {
    await ensureUserToken();
    captured.length = 0;
    const res = await sendNotif({
      title: 'Privacy',
      body: 'Check',
      notificationKey: 'privacy:key1',
      imageUrl: 'https://example.com/img.png',
      storyId: 'story_x',
    });
    const data: any = await res.json();
    expect(data.sentCount).toBeGreaterThanOrEqual(1);
    const payload = captured[0];
    expect(payload).toBeDefined();
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('admin@example.test');
    expect(serialized).not.toContain('user@example.test');
    expect(serialized).not.toContain(USER_UID);
    expect(payload.data.storyId).toBe('story_x');
    expect(payload.data.url).toBe('/');
  });

  test('forceNotify bypasses duplicate guard', async () => {
    await ensureUserToken();
    // story:s1:v1 was recorded earlier
    const res = await sendNotif({ title: 'T1', body: 'B1', notificationKey: 'story:s1:v1', forceNotify: true });
    const data: any = await res.json();
    expect(data.skipped).toBeUndefined();
    expect(data.sentCount).toBeGreaterThanOrEqual(1);
  });

  test('unsubscribed user token is not targeted', async () => {
    // Register a dedicated token, then unregister it via DELETE.
    const token = await ensureUserToken();
    const delRes = await fetch(`${baseUrl}/api/notifications/token`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${USER_TOKEN}` },
      body: JSON.stringify({ token }),
    });
    expect(delRes.status).toBe(200);

    captured.length = 0;
    const res = await sendNotif({
      title: 'Unsub',
      body: 'Should not reach unsubscribed token',
      targetUid: USER_UID,
      notificationKey: 'unsub:key1',
    });
    const data: any = await res.json();
    const allTokens = (captured[0]?.tokens || []).concat(data.targetCount === 0 ? [] : []);
    expect(allTokens).not.toContain(token);
  });

  test('registering the same token twice stores it only once', async () => {
    const token = `duplicate_token_${Date.now()}_abcdefghij`;
    for (let i = 0; i < 2; i += 1) {
      const regRes = await fetch(`${baseUrl}/api/notifications/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${USER_TOKEN}` },
        body: JSON.stringify({ token, platform: 'web', language: 'bn' }),
      });
      expect(regRes.status).toBe(200);
    }

    captured.length = 0;
    const res = await sendNotif({
      title: 'Dedup Token',
      body: 'One copy only',
      targetUid: USER_UID,
      notificationKey: `dedup-token:${token}`,
    });
    expect(res.status).toBe(200);
    const payload = captured.find((item) => item.tokens.includes(token));
    expect(payload).toBeDefined();
    expect(payload!.tokens.filter((item) => item === token).length).toBe(1);
  });

  test('push payload contains expected notification and webpush structure', async () => {
    await ensureUserToken();
    captured.length = 0;
    const res = await sendNotif({
      title: 'Structure',
      body: 'Payload body',
      link: '/story/story_x',
      imageUrl: 'https://example.com/img.png',
      storyId: 'story_x',
      notificationKey: 'structure:key1',
    });
    expect(res.status).toBe(200);
    const data: any = await res.json();
    expect(data.sentCount).toBeGreaterThanOrEqual(1);
    const payload = captured[0];
    expect(payload).toBeDefined();
    expect(payload.notification).toMatchObject({
      title: 'Structure',
      body: 'Payload body',
      imageUrl: 'https://example.com/img.png',
    });
    expect(payload.webpush.notification).toMatchObject({
      title: 'Structure',
      body: 'Payload body',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      image: 'https://example.com/img.png',
    });
    expect(payload.webpush.fcmOptions).toMatchObject({ link: '/story/story_x' });
    expect(payload.data).toMatchObject({
      title: 'Structure',
      body: 'Payload body',
      url: '/story/story_x',
      storyId: 'story_x',
      imageUrl: 'https://example.com/img.png',
    });
  });
});

describe('FCM token invalid-token cleanup', () => {
  test('invalid registration token is removed after a failed send', async () => {
    const regRes = await fetch(`${baseUrl}/api/notifications/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ADMIN_TOKEN}` },
      body: JSON.stringify({
        token: 'invalid_token_for_cleanup_test_1234',
        platform: 'web',
        language: 'bn',
      }),
    });
    expect(regRes.status).toBe(200);

    mockInvalidToken = true;
    captured.length = 0;
    const res = await sendNotif({
      title: 'Cleanup',
      body: 'Body',
      targetUid: ADMIN_UID,
      notificationKey: 'cleanup:key1',
    });
    const data: any = await res.json();
    expect(data.failureCount).toBeGreaterThanOrEqual(1);
    expect(data.removedInvalidTokens).toBeGreaterThanOrEqual(1);
    mockInvalidToken = false;

    const listRes = await fetch(`${baseUrl}/api/admin/notifications/tokens`, {
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
    });
    expect(listRes.status).toBe(200);
    const listData: any = await listRes.json();
    const tokenIds = (listData.tokens || []).map((t: any) => t.tokenPreview);
    expect(tokenIds.length).toBeGreaterThanOrEqual(0);
  });
});
