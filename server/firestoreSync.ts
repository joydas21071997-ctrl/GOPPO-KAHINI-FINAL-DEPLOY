import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applicationDefault } from 'firebase-admin/app';
import { getFirebaseRuntimeConfig } from './firebaseAuth.ts';
import type {
  AdSettings,
  CategoryConfig,
  ContentCategory,
  EditorGrant,
  OrderRecord,
  StoryItem,
  StoryTicketEntitlement,
  UserProfile,
} from '../src/types/content.ts';
import { normalizeAdSettings } from '../src/utils/adConfig.ts';

type FirestoreValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

let cachedMetadataToken: { token: string; expiresAt: number } | null = null;
let metadataUnavailableUntil = 0;

export async function getCloudMetadataAccessToken(): Promise<string | null> {
  if (
    process.env.GOPPO_DISABLE_CLOUD_METADATA === 'true' ||
    process.env.NODE_ENV === 'test'
  ) {
    return null;
  }

  const now = Date.now();
  if (cachedMetadataToken && cachedMetadataToken.expiresAt > now + 30_000) {
    return cachedMetadataToken.token;
  }
  if (now < metadataUnavailableUntil) {
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1200);
  try {
    const res = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
      {
        headers: { 'Metadata-Flavor': 'Google' },
        signal: controller.signal,
      },
    );
    if (!res.ok) {
      metadataUnavailableUntil = now + 5 * 60_000;
      return null;
    }
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) {
      metadataUnavailableUntil = now + 5 * 60_000;
      return null;
    }
    cachedMetadataToken = {
      token: data.access_token,
      expiresAt: now + Math.max(60, Number(data.expires_in) || 300) * 1000,
    };
    return cachedMetadataToken.token;
  } catch {
    metadataUnavailableUntil = now + 5 * 60_000;
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

let cachedAdcToken: { token: string; expiresAt: number } | null = null;

async function getApplicationDefaultAccessToken(): Promise<string | null> {
  if (process.env.GOPPO_DISABLE_CLOUD_METADATA === 'true' || process.env.NODE_ENV === 'test') {
    return null;
  }
  const credPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  if (!credPath) {
    const wellKnown = process.env.APPDATA
      ? path.join(process.env.APPDATA, 'gcloud', 'application_default_credentials.json')
      : path.join(os.homedir(), '.config', 'gcloud', 'application_default_credentials.json');
    try {
      if (!fs.existsSync(wellKnown)) return null;
    } catch {
      return null;
    }
  }
  const now = Date.now();
  if (cachedAdcToken && cachedAdcToken.expiresAt > now + 30_000) {
    return cachedAdcToken.token;
  }
  try {
    const credential = applicationDefault();
    const token = await credential.getAccessToken();
    if (!token.access_token) return null;
    const expiresIn = Number(token.expires_in) || 300;
    cachedAdcToken = {
      token: token.access_token,
      expiresAt: now + Math.max(60, expiresIn) * 1000,
    };
    return cachedAdcToken.token;
  } catch {
    return null;
  }
}

async function resolveAuthToken(preferredBearer?: string): Promise<string | null> {
  if (preferredBearer && preferredBearer.split('.').length === 3) {
    return preferredBearer;
  }
  return getCloudMetadataAccessToken();
}

// Server credentials are preferred so profile writes work under Firestore rules
// in Cloud Run and in development/staging with Application Default Credentials.
async function resolveProfileAuthToken(preferredBearer?: string): Promise<string | null> {
  const metadataToken = await getCloudMetadataAccessToken();
  if (metadataToken) return metadataToken;
  const adcToken = await getApplicationDefaultAccessToken();
  if (adcToken) return adcToken;
  if (preferredBearer && preferredBearer.split('.').length === 3) {
    return preferredBearer;
  }
  return null;
}

function getDocBaseUrl(): string | null {
  const { projectId, databaseId } = getFirebaseRuntimeConfig();
  if (!projectId) return null;
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId,
  )}/databases/${encodeURIComponent(databaseId || '(default)')}/documents`;
}

function encodeValue(val: unknown, timestampKeys = new Set(['updatedAt', 'createdAt', 'verifiedAt', 'lastCompletedAt'])): FirestoreValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => encodeValue(item, timestampKeys)),
      },
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (timestampKeys.has(k) && typeof v === 'string' && !Number.isNaN(Date.parse(v))) {
        fields[k] = { timestampValue: new Date(v).toISOString() };
      } else {
        fields[k] = encodeValue(v, timestampKeys);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function toFirestoreDocument(obj: Record<string, unknown>): {
  fields: Record<string, FirestoreValue>;
} {
  const encoded = encodeValue(obj) as { mapValue?: { fields?: Record<string, FirestoreValue> } };
  return { fields: encoded.mapValue?.fields || {} };
}

function decodeValue(val: FirestoreValue): unknown {
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map(decodeValue);
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = decodeValue(v);
    }
    return out;
  }
  return null;
}

export type UserPhoneLookupResult =
  | { status: 'found'; phone: string | null }
  | { status: 'not_found' }
  | { status: 'unavailable' };

export type UserPhoneWriteResult = 'ok' | 'not_found' | 'unavailable' | 'failed';

export type UserProfileFieldsWriteResult = 'ok' | 'not_found' | 'unavailable';

export interface UserProfileFieldsUpdate {
  name?: string;
  preferredLanguage?: UserProfile['preferredLanguage'];
}

export interface UserProfilePhoneStore {
  readPhone(uid: string, preferredBearer?: string): Promise<UserPhoneLookupResult>;
  savePhone(user: UserProfile, preferredBearer?: string): Promise<UserPhoneWriteResult>;
  updateProfileFields(
    uid: string,
    fields: UserProfileFieldsUpdate,
    preferredBearer?: string,
  ): Promise<UserProfileFieldsWriteResult>;
  ensureUserDocument(
    uid: string,
    fields: UserProfileFieldsUpdate,
    preferredBearer?: string,
  ): Promise<UserProfileFieldsWriteResult>;
}

export type FirestorePatchPrecondition = 'none' | 'must_exist' | 'must_not_exist';

interface FirestoreErrorInfo {
  status?: string;
  message?: string;
}

async function readFirestoreErrorInfo(res: Response): Promise<FirestoreErrorInfo> {
  try {
    const raw = await res.text();
    if (!raw) return {};
    const parsed = JSON.parse(raw) as {
      error?: { status?: string; message?: string };
    };
    return { status: parsed?.error?.status, message: parsed?.error?.message };
  } catch {
    return {};
  }
}

function isGenuineMissingDocumentError(res: Response, info: FirestoreErrorInfo): boolean {
  if (res.status !== 404) return false;
  const msg = (info.message || '').toLowerCase();
  if (!msg) return false;
  // Configuration failures also return HTTP 404. Never treat them as a missing profile.
  if (/project[^/]{0,120}(not found|does not exist)/i.test(msg)) return false;
  if (/database[^/]{0,120}(not found|does not exist)/i.test(msg)) return false;
  if (msg.includes('no document to update')) return true;
  return msg.includes('document') && (msg.includes('not found') || msg.includes('does not exist'));
}

export function buildFirestorePatchUrl(
  baseUrl: string,
  docPath: string,
  payload: Record<string, unknown>,
  precondition: FirestorePatchPrecondition = 'none',
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(payload)) {
    if (value !== undefined) {
      params.append('updateMask.fieldPaths', key);
    }
  }
  if (precondition === 'must_exist') {
    params.set('currentDocument.exists', 'true');
  } else if (precondition === 'must_not_exist') {
    params.set('currentDocument.exists', 'false');
  }
  const query = params.toString();
  return `${baseUrl}/${docPath}${query ? `?${query}` : ''}`;
}

async function patchDocWithStatus(
  docPath: string,
  payload: Record<string, unknown>,
  preferredBearer?: string,
  precondition: FirestorePatchPrecondition = 'none',
  preferServerCredentials = false,
): Promise<'ok' | 'not_found' | 'exists' | 'unavailable'> {
  const hasDefinedFields = Object.values(payload).some((value) => value !== undefined);
  if (!hasDefinedFields) return 'unavailable';
  const baseUrl = getDocBaseUrl();
  const token = preferServerCredentials
    ? await resolveProfileAuthToken(preferredBearer)
    : await resolveAuthToken(preferredBearer);
  if (!baseUrl || !token) return 'unavailable';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(buildFirestorePatchUrl(baseUrl, docPath, payload, precondition), {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(toFirestoreDocument(payload)),
      signal: controller.signal,
    });
    if (!res.ok) {
      const info = await readFirestoreErrorInfo(res);
      if (precondition === 'must_exist' && isGenuineMissingDocumentError(res, info)) {
        return 'not_found';
      }
      if (
        precondition === 'must_not_exist' &&
        res.status === 409 &&
        ((info.status || '').toUpperCase() === 'ALREADY_EXISTS' ||
          /already exists/i.test(info.message || ''))
      ) {
        return 'exists';
      }
      if (process.env.NODE_ENV !== 'test' && process.env.GOPPO_NO_AUTOSTART !== 'true') {
        console.warn(`[FirestoreSync] PATCH ${docPath} failed with HTTP ${res.status}`);
      }
      return 'unavailable';
    }
    return 'ok';
  } catch (err) {
    if (process.env.NODE_ENV !== 'test' && process.env.GOPPO_NO_AUTOSTART !== 'true') {
      const msg = err instanceof Error ? err.message : 'network error';
      console.warn(`[FirestoreSync] PATCH ${docPath} error: ${msg}`);
    }
    return 'unavailable';
  } finally {
    clearTimeout(timer);
  }
}

async function patchDoc(
  docPath: string,
  payload: Record<string, unknown>,
  preferredBearer?: string,
): Promise<boolean> {
  return (await patchDocWithStatus(docPath, payload, preferredBearer, 'none')) === 'ok';
}

async function deleteDoc(docPath: string, preferredBearer?: string): Promise<boolean> {
  const baseUrl = getDocBaseUrl();
  const token = await resolveAuthToken(preferredBearer);
  if (!baseUrl || !token) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`${baseUrl}/${docPath}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function listCollectionDocs(
  collectionName: string,
  preferredBearer?: string,
): Promise<Array<Record<string, unknown>>> {
  const baseUrl = getDocBaseUrl();
  const token = await resolveAuthToken(preferredBearer);
  if (!baseUrl || !token) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`${baseUrl}/${collectionName}?pageSize=100`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      documents?: Array<{ fields?: Record<string, FirestoreValue> }>;
    };
    return (data.documents || []).map((doc) => {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(doc.fields || {})) {
        out[k] = decodeValue(v);
      }
      return out;
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function commitDocWithRequestTime(
  docPath: string,
  payload: Record<string, unknown>,
  preferredBearer?: string,
): Promise<boolean> {
  const { projectId, databaseId } = getFirebaseRuntimeConfig();
  const baseUrl = getDocBaseUrl();
  const token = await resolveAuthToken(preferredBearer);
  if (!projectId || !baseUrl || !token) return false;

  const fullDocName = `projects/${projectId}/databases/${databaseId || '(default)'}/documents/${docPath}`;
  const cleanPayload: Record<string, unknown> = { ...payload };
  delete cleanPayload.updatedAt;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`${baseUrl}:commit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: fullDocName,
              fields: toFirestoreDocument(cleanPayload).fields,
            },
            updateTransforms: [
              {
                fieldPath: 'updatedAt',
                setToServerValue: 'REQUEST_TIME',
              },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function syncStoryToFirestoreRest(
  story: StoryItem,
  bearerToken?: string,
): Promise<boolean> {
  const docId = story.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return commitDocWithRequestTime(
    `stories/${docId}`,
    {
      ...story,
      id: docId,
    },
    bearerToken,
  );
}

export async function deleteStoryFromFirestoreRest(
  storyId: string,
  bearerToken?: string,
): Promise<boolean> {
  const docId = storyId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return deleteDoc(`stories/${encodeURIComponent(docId)}`, bearerToken);
}

export async function syncCategoryToFirestoreRest(
  categoryId: ContentCategory,
  enabledByAdmin: boolean,
  actorUid: string,
  bearerToken?: string,
): Promise<void> {
  await commitDocWithRequestTime(
    `categories/${categoryId}`,
    {
      id: categoryId,
      enabledByAdmin,
      updatedBy: actorUid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || 'system',
    },
    bearerToken,
  );
}

export async function syncEditorToFirestoreRest(
  grant: EditorGrant,
  bearerToken?: string,
): Promise<void> {
  if (!grant.uid || !/^[a-zA-Z0-9_-]+$/.test(grant.uid)) return;
  await commitDocWithRequestTime(
    `editors/${grant.uid}`,
    {
      uid: grant.uid,
      email: grant.email,
      name: grant.name,
      role: 'editor',
      permissions: grant.permissions,
      grantedBy: grant.grantedBy,
    },
    bearerToken,
  );
}

export async function deleteEditorFromFirestoreRest(
  uid: string,
  bearerToken?: string,
): Promise<void> {
  if (!uid || !/^[a-zA-Z0-9_-]+$/.test(uid)) return;
  await deleteDoc(`editors/${encodeURIComponent(uid)}`, bearerToken);
}

export async function syncOrderToFirestoreRest(
  order: OrderRecord,
  user?: UserProfile,
  preferredBearer?: string,
): Promise<boolean> {
  const safeOrderId = order.orderId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const firestoreUserId = user?.firebaseUid || order.userId;
  return patchDoc(
    `orders/${encodeURIComponent(safeOrderId)}`,
    {
      ...order,
      userId: firestoreUserId,
      orderId: safeOrderId,
    },
    preferredBearer,
  );
}

export type StoryLookupResult =
  | { status: 'found'; story: StoryItem }
  | { status: 'not_found' }
  | { status: 'unavailable' };

export type OrderLookupResult =
  | { status: 'found'; order: OrderRecord }
  | { status: 'not_found' }
  | { status: 'unavailable' };

export async function fetchStoryLookupFromFirestoreRest(
  storyId: string,
  preferredBearer?: string,
): Promise<StoryLookupResult> {
  const cleanId = (storyId || '').trim();
  if (!cleanId || !/^[a-zA-Z0-9_-]{1,128}$/.test(cleanId)) {
    return { status: 'not_found' };
  }
  const baseUrl = getDocBaseUrl();
  if (!baseUrl) {
    return { status: 'unavailable' };
  }

  const url = `${baseUrl}/stories/${encodeURIComponent(cleanId)}`;
  const decodeStoryDoc = async (res: Response): Promise<StoryLookupResult> => {
    if (res.status === 404) return { status: 'not_found' };
    if (!res.ok) return { status: 'unavailable' };
    const data = (await res.json().catch(() => null)) as {
      fields?: Record<string, FirestoreValue>;
    } | null;
    if (!data?.fields) return { status: 'unavailable' };
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data.fields)) {
      out[k] = decodeValue(v);
    }
    if (!out.id || !out.title || typeof out.ticketPriceInr !== 'number') {
      return { status: 'unavailable' };
    }
    return { status: 'found', story: out as unknown as StoryItem };
  };

  const tryFetch = async (bearer?: string | null): Promise<StoryLookupResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(url, {
        headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
        signal: controller.signal,
      });
      return await decodeStoryDoc(res);
    } catch {
      return { status: 'unavailable' };
    } finally {
      clearTimeout(timer);
    }
  };

  // 1) Try caller's Firebase ID token if provided (works for both published & staff-visible drafts)
  if (preferredBearer && preferredBearer.split('.').length === 3) {
    const withUser = await tryFetch(preferredBearer);
    if (withUser.status === 'found' || withUser.status === 'not_found') {
      return withUser;
    }
  }

  // 2) Try public unauthenticated GET (allowed by firestore.rules for publicationStatus == 'published')
  const publicStory = await tryFetch(null);
  if (publicStory.status === 'found' || publicStory.status === 'not_found') {
    return publicStory;
  }

  // 3) Fallback to GCE metadata token for IAM-enabled Cloud Run environments
  const metaToken = await getCloudMetadataAccessToken();
  if (metaToken) {
    return tryFetch(metaToken);
  }
  return { status: 'unavailable' };
}

export async function fetchStoryFromFirestoreRest(
  storyId: string,
  preferredBearer?: string,
): Promise<StoryItem | null> {
  const result = await fetchStoryLookupFromFirestoreRest(storyId, preferredBearer);
  return result.status === 'found' ? result.story : null;
}

export async function fetchOrderLookupFromFirestoreRest(
  orderId: string,
): Promise<OrderLookupResult> {
  const cleanId = (orderId || '').trim();
  if (!cleanId || !/^[a-zA-Z0-9_-]{1,64}$/.test(cleanId)) {
    return { status: 'not_found' };
  }
  const baseUrl = getDocBaseUrl();
  const token = await getCloudMetadataAccessToken();
  if (!baseUrl || !token) {
    return { status: 'unavailable' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`${baseUrl}/orders/${encodeURIComponent(cleanId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    if (res.status === 404) return { status: 'not_found' };
    if (!res.ok) return { status: 'unavailable' };
    const data = (await res.json().catch(() => null)) as {
      fields?: Record<string, FirestoreValue>;
    } | null;
    if (!data?.fields) return { status: 'unavailable' };
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data.fields)) {
      out[k] = decodeValue(v);
    }
    if (
      typeof out.orderId !== 'string' ||
      typeof out.userId !== 'string' ||
      typeof out.amountInr !== 'number' ||
      typeof out.status !== 'string'
    ) {
      return { status: 'unavailable' };
    }
    return { status: 'found', order: out as unknown as OrderRecord };
  } catch {
    return { status: 'unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function syncUserPhoneToFirestoreRest(
  user: UserProfile,
  preferredBearer?: string,
): Promise<UserPhoneWriteResult> {
  const uid = user.firebaseUid || user.id;
  if (!uid || !/^[a-zA-Z0-9_-]+$/.test(uid)) return 'failed';
  const digits = String(user.phone || '').replace(/\D/g, '');
  const phone = digits.length > 10 ? digits.slice(-10) : digits;
  if (!/^[6-9]\d{9}$/.test(phone)) return 'failed';
  const status = await patchDocWithStatus(
    `users/${encodeURIComponent(uid)}`,
    {
      uid,
      phone,
      updatedAt: new Date().toISOString(),
    },
    preferredBearer,
    'must_exist',
    true,
  );
  if (status === 'ok') return 'ok';
  if (status === 'not_found') return 'not_found';
  return 'unavailable';
}

export async function fetchUserPhoneFromFirestoreRest(
  uid: string,
  preferredBearer?: string,
): Promise<UserPhoneLookupResult> {
  if (!uid || !/^[a-zA-Z0-9_-]+$/.test(uid)) return { status: 'not_found' };
  const baseUrl = getDocBaseUrl();
  const token = await resolveProfileAuthToken(preferredBearer);
  if (!baseUrl || !token) return { status: 'unavailable' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`${baseUrl}/users/${encodeURIComponent(uid)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    if (!res.ok) {
      const info = await readFirestoreErrorInfo(res);
      if (isGenuineMissingDocumentError(res, info)) return { status: 'not_found' };
      return { status: 'unavailable' };
    }
    const data = (await res.json()) as { fields?: Record<string, FirestoreValue> };
    if (!data || typeof data !== 'object') return { status: 'unavailable' };
    const phoneVal = data.fields?.phone;
    return {
      status: 'found',
      phone: phoneVal && 'stringValue' in phoneVal ? phoneVal.stringValue : null,
    };
  } catch {
    return { status: 'unavailable' };
  } finally {
    clearTimeout(timer);
  }
}

export async function syncUserProfileFieldsToFirestoreRest(
  uid: string,
  fields: UserProfileFieldsUpdate,
  preferredBearer?: string,
): Promise<UserProfileFieldsWriteResult> {
  if (!uid || !/^[a-zA-Z0-9_-]+$/.test(uid)) return 'unavailable';
  const payload: Record<string, unknown> = {};
  if (typeof fields.name === 'string' && fields.name.trim()) {
    payload.name = fields.name.trim().slice(0, 120);
  }
  if (fields.preferredLanguage === 'bn' || fields.preferredLanguage === 'hi') {
    payload.preferredLanguage = fields.preferredLanguage;
  }
  if (Object.keys(payload).length === 0) return 'ok';
  payload.updatedAt = new Date().toISOString();
  const status = await patchDocWithStatus(
    `users/${encodeURIComponent(uid)}`,
    payload,
    preferredBearer,
    'must_exist',
    true,
  );
  if (status === 'ok') return 'ok';
  if (status === 'not_found') return 'not_found';
  return 'unavailable';
}

export async function ensureUserProfileDocumentInFirestoreRest(
  uid: string,
  fields: UserProfileFieldsUpdate,
  preferredBearer?: string,
): Promise<UserProfileFieldsWriteResult> {
  if (!uid || !/^[a-zA-Z0-9_-]+$/.test(uid)) return 'unavailable';
  const name =
    typeof fields.name === 'string' && fields.name.trim()
      ? fields.name.trim().slice(0, 120)
      : 'Goppo Kahini Listener';
  const preferredLanguage = fields.preferredLanguage === 'hi' ? 'hi' : 'bn';
  const now = new Date().toISOString();
  const status = await patchDocWithStatus(
    `users/${encodeURIComponent(uid)}`,
    {
      uid,
      name,
      preferredLanguage,
      createdAt: now,
      updatedAt: now,
    },
    preferredBearer,
    'must_not_exist',
    true,
  );
  if (status === 'ok' || status === 'exists') return 'ok';
  if (status === 'not_found') return 'not_found';
  return 'unavailable';
}

export async function syncEntitlementToFirestoreRest(
  user: UserProfile,
  ent: StoryTicketEntitlement,
  preferredBearer?: string,
): Promise<boolean> {
  const uid = user.firebaseUid || user.id;
  if (!uid || !/^[a-zA-Z0-9_-]+$/.test(uid)) return false;
  const safeStoryId = ent.storyId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return patchDoc(
    `users/${encodeURIComponent(uid)}/entitlements/${encodeURIComponent(safeStoryId)}`,
    {
      storyId: safeStoryId,
      userId: uid,
      remainingListens: ent.remainingListens,
      totalListensUsed: ent.totalListensUsed,
      completedEpisodeIdsInCycle: ent.completedEpisodeIdsInCycle || [],
      lastOrderId: ent.lastOrderId,
      updatedAt: ent.updatedAt || new Date().toISOString(),
    },
    preferredBearer,
  );
}

async function listPublishedStoriesPublic(): Promise<Array<Record<string, unknown>>> {
  const baseUrl = getDocBaseUrl();
  if (!baseUrl) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${baseUrl}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'stories' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'publicationStatus' },
              op: 'EQUAL',
              value: { stringValue: 'published' },
            },
          },
          limit: 100,
        },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      document?: { fields?: Record<string, FirestoreValue> };
    }>;
    const outList: Array<Record<string, unknown>> = [];
    for (const row of rows || []) {
      if (!row?.document?.fields) continue;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row.document.fields)) {
        out[k] = decodeValue(v);
      }
      outList.push(out);
    }
    return outList;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function hydrateCatalogFromFirestoreIfAvailable(): Promise<{
  stories?: StoryItem[];
  categories?: Array<{ id: ContentCategory; enabledByAdmin: boolean }>;
  editors?: EditorGrant[];
} | null> {
  const token = await getCloudMetadataAccessToken();
  const [storiesRawAuth, categoriesRaw, editorsRaw] = token
    ? await Promise.all([
        listCollectionDocs('stories', token),
        listCollectionDocs('categories', token),
        listCollectionDocs('editors', token),
      ])
    : [[], [], []];

  // If IAM-backed metadata token returned 403 / empty, fall back to published-only public query
  const storiesRaw =
    storiesRawAuth.length > 0 ? storiesRawAuth : await listPublishedStoriesPublic();

  if (storiesRaw.length === 0 && categoriesRaw.length === 0 && editorsRaw.length === 0) {
    return null;
  }

  return {
    stories: storiesRaw.length > 0 ? (storiesRaw as unknown as StoryItem[]) : undefined,
    categories:
      categoriesRaw.length > 0
        ? (categoriesRaw as unknown as Array<{ id: ContentCategory; enabledByAdmin: boolean }>)
        : undefined,
    editors: editorsRaw.length > 0 ? (editorsRaw as unknown as EditorGrant[]) : undefined,
  };
}

export async function syncAdSettingsToFirestoreRest(
  settings: AdSettings,
  settingId: 'draft' | 'published',
  actorUid: string,
  bearerToken?: string,
): Promise<boolean> {
  const { projectId, databaseId } = getFirebaseRuntimeConfig();
  const baseUrl = getDocBaseUrl();
  const token = await resolveAuthToken(bearerToken);
  if (!projectId || !baseUrl || !token || !actorUid) return false;

  const norm = normalizeAdSettings(settings, settingId);
  const safeUid = actorUid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const fullDocName = `projects/${projectId}/databases/${databaseId || '(default)'}/documents/ad_settings/${settingId}`;

  const docFields: Record<string, unknown> = {
    enabled: norm.enabled,
    version: Math.max(1, norm.version || 1),
    status: settingId,
    socialBarScript: norm.socialBarScript,
    socialBarMobileScript: norm.socialBarMobileScript,
    popunderScript: norm.popunderScript,
    popunderMobileScript: norm.popunderMobileScript,
    smartlinkUrl: norm.smartlinkUrl,
    banner320x50Code: norm.banner320x50Code,
    banner320x50DesktopCode: norm.banner320x50DesktopCode,
    banner160x300Code: norm.banner160x300Code,
    nativeAdCode: norm.nativeAdCode,
    nativeAdMobileCode: norm.nativeAdMobileCode,
    enabledTypes: norm.enabledTypes,
    pages: norm.pages,
    slots: norm.slots,
    devices: norm.devices,
    ...(norm.publishedAt ? { publishedAt: norm.publishedAt } : {}),
    updatedBy: safeUid,
  };

  try {
    const res = await fetch(`${baseUrl}:commit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: fullDocName,
              fields: toFirestoreDocument(docFields).fields,
            },
            updateTransforms: [
              {
                fieldPath: 'updatedAt',
                setToServerValue: 'REQUEST_TIME',
              },
            ],
          },
        ],
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchPublishedAdSettingsFromFirestoreRest(): Promise<AdSettings | null> {
  const baseUrl = getDocBaseUrl();
  if (!baseUrl) return null;

  let apiKey = (process.env.FIREBASE_API_KEY || '').trim();
  if (!apiKey) {
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { apiKey?: string };
        apiKey = (cfg.apiKey || '').trim();
      }
    } catch {
      // Optional key
    }
  }

  try {
    const url = apiKey
      ? `${baseUrl}/ad_settings/published?key=${encodeURIComponent(apiKey)}`
      : `${baseUrl}/ad_settings/published`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const doc = (await res.json()) as { fields?: Record<string, FirestoreValue> };
    if (!doc?.fields) return null;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(doc.fields)) {
      out[k] = decodeValue(v);
    }
    return normalizeAdSettings(out, 'published');
  } catch {
    return null;
  }
}

export interface HydratedPlatformGatewaySetting {
  provider: 'cashfree' | 'razorpay' | 'sandbox';
  enabled: boolean;
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}

export async function fetchPlatformSettingsFromFirestoreRest(): Promise<{
  nPassMonthlyPriceInr?: number;
  paymentGateway?: HydratedPlatformGatewaySetting;
} | null> {
  const baseUrl = getDocBaseUrl();
  const token = await resolveAuthToken();
  if (!baseUrl || !token) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${baseUrl}/settings/platform`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const doc = (await res.json()) as { fields?: Record<string, FirestoreValue> };
    if (!doc?.fields) return null;
    const decoded: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(doc.fields)) {
      decoded[k] = decodeValue(v);
    }

    const pgRaw = decoded.paymentGateway as Record<string, unknown> | undefined;
    const paymentGateway: HydratedPlatformGatewaySetting | undefined =
      pgRaw && typeof pgRaw === 'object'
        ? {
            provider:
              pgRaw.provider === 'razorpay' || pgRaw.provider === 'sandbox'
                ? pgRaw.provider
                : 'cashfree',
            enabled: Boolean(pgRaw.enabled),
            keyId: typeof pgRaw.keyId === 'string' ? pgRaw.keyId.trim() : '',
            keySecret: typeof pgRaw.keySecret === 'string' ? pgRaw.keySecret.trim() : '',
            webhookSecret:
              typeof pgRaw.webhookSecret === 'string' ? pgRaw.webhookSecret.trim() : '',
          }
        : undefined;

    return {
      nPassMonthlyPriceInr:
        typeof decoded.nPassMonthlyPriceInr === 'number'
          ? decoded.nPassMonthlyPriceInr
          : undefined,
      paymentGateway,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ==================== AFFILIATE SYNC FUNCTIONS ====================

export async function syncAffiliateApplicationToFirestoreRest(
  application: any,
  preferredBearer?: string,
): Promise<boolean> {
  const safeId = (application?.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (!safeId) return false;
  return patchDoc(`affiliateApplications/${encodeURIComponent(safeId)}`, application, preferredBearer);
}

export async function syncAffiliateToFirestoreRest(
  affiliate: any,
  preferredBearer?: string,
): Promise<boolean> {
  const safeId = (affiliate?.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (!safeId) return false;
  return patchDoc(`affiliates/${encodeURIComponent(safeId)}`, affiliate, preferredBearer);
}

export async function syncAffiliateLinkToFirestoreRest(
  link: any,
  preferredBearer?: string,
): Promise<boolean> {
  const safeId = (link?.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (!safeId) return false;
  return patchDoc(`affiliateLinks/${encodeURIComponent(safeId)}`, link, preferredBearer);
}

export async function syncAffiliateClickToFirestoreRest(
  click: any,
  preferredBearer?: string,
): Promise<boolean> {
  const safeId = (click?.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (!safeId) return false;
  return patchDoc(`affiliateClicks/${encodeURIComponent(safeId)}`, click, preferredBearer);
}

export async function syncAffiliateAttributionToFirestoreRest(
  attribution: any,
  preferredBearer?: string,
): Promise<boolean> {
  const safeId = (attribution?.customerId || attribution?.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (!safeId) return false;
  return patchDoc(`affiliateAttributions/${encodeURIComponent(safeId)}`, attribution, preferredBearer);
}

export async function syncAffiliateCommissionToFirestoreRest(
  commission: any,
  preferredBearer?: string,
): Promise<boolean> {
  const safeId = (commission?.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (!safeId) return false;
  return patchDoc(`affiliateCommissions/${encodeURIComponent(safeId)}`, commission, preferredBearer);
}

export async function syncAffiliateWithdrawalToFirestoreRest(
  withdrawal: any,
  preferredBearer?: string,
): Promise<boolean> {
  const safeId = (withdrawal?.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (!safeId) return false;
  return patchDoc(`affiliateWithdrawals/${encodeURIComponent(safeId)}`, withdrawal, preferredBearer);
}

export async function syncAffiliateSettingsToFirestoreRest(
  settings: any,
  preferredBearer?: string,
): Promise<boolean> {
  return patchDoc('affiliateSettings/default', settings, preferredBearer);
}

export async function syncAffiliatePaymentDetailsToFirestoreRest(
  paymentDetails: any,
  preferredBearer?: string,
): Promise<boolean> {
  const safeId = (paymentDetails?.affiliateId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (!safeId) return false;
  return patchDoc(`affiliatePaymentDetails/${encodeURIComponent(safeId)}`, paymentDetails, preferredBearer);
}
