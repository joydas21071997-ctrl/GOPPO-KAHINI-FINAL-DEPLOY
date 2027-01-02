import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import {
  DEFAULT_TICKET_PRICE_INR,
  INITIAL_CATEGORIES,
  INITIAL_STORIES,
  MAX_LISTENS_PER_PURCHASE,
  NPASS_MONTHLY_PRICE_INR,
  synthesizeAtmosphericWav,
} from './server/catalogSeed.ts';
import {
  ALL_ADMIN_PERMISSIONS,
  EDITOR_ALLOWED_PERMISSIONS,
  checkFirestoreRoleDoc,
  getFirebaseRuntimeConfig,
  isEnvProvisionedOwner,
  parseFirestorePermissions,
  sanitizeEditorPermissions,
  verifyFirebaseIdToken,
  type VerifiedFirebaseToken,
} from './server/firebaseAuth.ts';
import { getAffiliateEncryptionKeySync } from './server/affiliateFirestore.ts';
import {
  createFcmNotificationService,
  type MessagingAdapter,
  type StoredFcmTokenRecord,
} from './server/fcmNotifications.ts';
import {
  createCashfreeOrder,
  detectCashfreeEnvironment,
  fetchCashfreeOrderPayments,
  fetchCashfreeOrderStatus,
  normalizeIndianMobile,
  verifyCashfreeWebhookSignature,
} from './server/cashfree.ts';
import {
  deleteEditorFromFirestoreRest,
  deleteStoryFromFirestoreRest,
  fetchOrderLookupFromFirestoreRest,
  fetchPlatformSettingsFromFirestoreRest,
  fetchUserPhoneFromFirestoreRest,
  fetchPublishedAdSettingsFromFirestoreRest,
  fetchStoryLookupFromFirestoreRest,
  hydrateCatalogFromFirestoreIfAvailable,
  syncAdSettingsToFirestoreRest,
  syncCategoryToFirestoreRest,
  syncEditorToFirestoreRest,
  syncEntitlementToFirestoreRest,
  syncOrderToFirestoreRest,
  syncStoryToFirestoreRest,
  syncUserPhoneToFirestoreRest,
  syncUserProfileFieldsToFirestoreRest,
  ensureUserProfileDocumentInFirestoreRest,
  type OrderLookupResult,
  type StoryLookupResult,
  type UserProfilePhoneStore,
} from './server/firestoreSync.ts';
import {
  createSignedMediaToken,
  createUniqueUploadFilename,
  extractUploadedFilenameFromUrl,
  fetchFromGcsFallback,
  MAX_IMAGE_BYTES,
  MAX_MEDIA_BYTES,
  type MediaFolder,
  type MediaKind,
  type MediaManifestEntry,
  type MediaTier,
  mirrorUploadToGcsIfAvailable,
  resolveExtensionSpec,
  resolveOrCreateSigningSecret,
  resolveSafeUploadPath,
  SAFE_UPLOAD_FILENAME_REGEX,
  stripMediaTokenQuery,
  verifyGatewayPaymentSignature,
  verifyMediaMagicBytes,
  verifySignedMediaToken,
  verifyWebhookHmacSignature,
} from './server/mediaStorage.ts';
import type {
  AccessPolicy,
  AdminPermission,
  AdSettings,
  BootstrapPayload,
  CategoryConfig,
  ContentCategory,
  EditorGrant,
  Language,
  OrderRecord,
  PlaybackProgress,
  StoryItem,
  StoryTicketEntitlement,
  UserProfile,
} from './src/types/content.ts';
import { createDefaultAdSettings, normalizeAdSettings } from './src/utils/adConfig.ts';
import {
  SECTION_AND_INFO_SEO_SPECS,
  getEpisodePath,
  getStoryPath,
} from './src/utils/routes.ts';

dotenv.config();

interface PersistedState {
  stories: StoryItem[];
  deletedStoryIds?: string[];
  categoryToggles: Record<ContentCategory, boolean>;
  users: Record<string, UserProfile>;
  editors?: Record<string, EditorGrant>; // keyed by lowercase email
  sessions: Record<string, string>; // opaque listener tokens only: token -> userId
  orders: OrderRecord[];
  usedGatewayPaymentIds?: string[]; // replay prevention for gateway payments
  progressByUser: Record<string, PlaybackProgress[]>;
  nPassMonthlyPriceInr?: number;
  pricingMigratedTo9?: boolean;
  adSettings?: AdSettings;
  adDraftSettings?: AdSettings;
  fcmTokensByUser?: Record<string, StoredFcmTokenRecord[]>;
  notifiedNotificationKeys?: string[]; // dedup keys for push notifications already sent
  // Affiliate system state
  affiliateApplications?: Record<string, import('./server/affiliateTypes.ts').AffiliateApplication>;
  affiliates?: Record<string, import('./server/affiliateTypes.ts').Affiliate>;
  affiliateLinks?: Record<string, import('./server/affiliateTypes.ts').AffiliateLink>;
  affiliateClicks?: import('./server/affiliateTypes.ts').AffiliateClick[];
  affiliateAttributions?: Record<string, import('./server/affiliateTypes.ts').AffiliateAttribution>;
  affiliateCommissions?: Record<string, import('./server/affiliateTypes.ts').AffiliateCommission>;
  affiliateWithdrawals?: Record<string, import('./server/affiliateTypes.ts').AffiliateWithdrawal>;
  affiliateSettings?: import('./server/affiliateTypes.ts').AffiliateSettings;
  affiliateShortCodeIndex?: Record<string, string>; // shortCode -> linkId
  affiliateAttributionByCustomer?: Record<string, string>; // customerId -> affiliateId
  affiliatePaymentDetails?: Record<string, import('./server/affiliateTypes.ts').AffiliatePaymentDetails>; // affiliateId -> payment details
}

export interface GoppoAppOptions {
  dataDir?: string;
  verifyTokenImpl?: (token: string) => Promise<VerifiedFirebaseToken | null>;
  isProductionOverride?: boolean;
  allowSandboxOverride?: boolean;
  paymentGatewayOverride?: {
    enabled: boolean;
    provider?: 'cashfree' | 'razorpay' | 'sandbox';
    keyId?: string;
    keySecret?: string;
    webhookSecret?: string;
  };
  skipCloudHydration?: boolean;
  messagingOverride?: MessagingAdapter;
  disableLiveFirebaseAdmin?: boolean;
  firestoreStoryFetcherOverride?: (
    storyId: string,
    preferredBearer?: string,
  ) => Promise<StoryLookupResult>;
  firestoreOrderFetcherOverride?: (orderId: string) => Promise<OrderLookupResult>;
  userPhoneStoreOverride?: UserProfilePhoneStore;
}

export function createGoppoApp(options: GoppoAppOptions = {}) {
  const IS_CLOUD_RUN = Boolean(process.env.K_SERVICE || process.env.CLOUD_RUN_JOB);
  const IS_TEST_HARNESS =
    process.env.GOPPO_NO_AUTOSTART === 'true' || process.env.NODE_ENV === 'test';
  const HAS_TEST_OVERRIDES = Boolean(
    options.verifyTokenImpl ||
      options.messagingOverride ||
      options.disableLiveFirebaseAdmin ||
      options.firestoreStoryFetcherOverride ||
      options.firestoreOrderFetcherOverride ||
      options.userPhoneStoreOverride,
  );
  if (IS_CLOUD_RUN && process.env.NODE_ENV === 'production' && !IS_TEST_HARNESS && HAS_TEST_OVERRIDES) {
    throw new Error(
      'SECURITY_VIOLATION: Mock authentication or Firebase Admin overrides are strictly forbidden in Cloud Run production.',
    );
  }
  const IS_PRODUCTION =
    typeof options.isProductionOverride === 'boolean'
      ? options.isProductionOverride
      : process.env.NODE_ENV === 'production' || IS_CLOUD_RUN;

  const SANDBOX_PAYMENT_ALLOWED =
    !IS_PRODUCTION &&
    (typeof options.allowSandboxOverride === 'boolean'
      ? options.allowSandboxOverride
      : process.env.ALLOW_SANDBOX_PAYMENT === 'true');

  const profilePhoneStore: UserProfilePhoneStore = options.userPhoneStoreOverride || {
    readPhone: (uid, preferredBearer) => fetchUserPhoneFromFirestoreRest(uid, preferredBearer),
    savePhone: (user, preferredBearer) => syncUserPhoneToFirestoreRest(user, preferredBearer),
    updateProfileFields: (uid, fields, preferredBearer) =>
      syncUserProfileFieldsToFirestoreRest(uid, fields, preferredBearer),
    ensureUserDocument: (uid, fields, preferredBearer) =>
      ensureUserProfileDocumentInFirestoreRest(uid, fields, preferredBearer),
  };

  let runtimeGatewayConfig: {
    provider: 'cashfree' | 'razorpay' | 'sandbox';
    enabled: boolean;
    keyId: string;
    keySecret: string;
    webhookSecret: string;
  } | null = null;

  const resolveGatewayConfig = () => {
    if (options.paymentGatewayOverride) {
      const ov = options.paymentGatewayOverride;
      const keyId = (ov.keyId || '').trim();
      const keySecret = (ov.keySecret || '').trim();
      const webhookSecret = (ov.webhookSecret || '').trim();
      const provider: 'cashfree' | 'razorpay' | 'sandbox' =
        ov.provider === 'cashfree' || ov.provider === 'razorpay' || ov.provider === 'sandbox'
          ? ov.provider
          : 'razorpay';
      return {
        provider,
        enabled: Boolean(ov.enabled),
        keyId,
        keySecret,
        webhookSecret,
        cashfreeEnv: detectCashfreeEnvironment(keySecret, process.env.CASHFREE_ENV, IS_PRODUCTION),
      };
    }

    const envKeyId = (process.env.CASHFREE_APP_ID || process.env.PAYMENT_GATEWAY_KEY_ID || '').trim();
    const envKeySecret = (
      process.env.CASHFREE_SECRET_KEY ||
      process.env.PAYMENT_GATEWAY_KEY_SECRET ||
      ''
    ).trim();
    const envWebhookSecret = (
      process.env.CASHFREE_WEBHOOK_SECRET ||
      process.env.PAYMENT_GATEWAY_WEBHOOK_SECRET ||
      ''
    ).trim();
    const envProviderRaw = (process.env.PAYMENT_GATEWAY_PROVIDER || '').trim().toLowerCase();
    const envProvider: 'cashfree' | 'razorpay' | 'sandbox' =
      envProviderRaw === 'razorpay'
        ? 'razorpay'
        : envProviderRaw === 'sandbox'
          ? 'sandbox'
          : envKeyId.startsWith('rzp_')
            ? 'razorpay'
            : 'cashfree';
    const envEnabled =
      process.env.PAYMENT_GATEWAY_ENABLED === 'true' ||
      Boolean(process.env.CASHFREE_APP_ID && process.env.CASHFREE_SECRET_KEY);

    const keyId = (runtimeGatewayConfig?.keyId || envKeyId).trim();
    const keySecret = (runtimeGatewayConfig?.keySecret || envKeySecret).trim();
    const webhookSecret = (runtimeGatewayConfig?.webhookSecret || envWebhookSecret).trim();
    const provider = runtimeGatewayConfig?.provider || envProvider;
    const enabled = runtimeGatewayConfig ? Boolean(runtimeGatewayConfig.enabled) : envEnabled;

    return {
      provider,
      enabled,
      keyId,
      keySecret,
      webhookSecret,
      cashfreeEnv: detectCashfreeEnvironment(keySecret, process.env.CASHFREE_ENV, IS_PRODUCTION),
    };
  };

  const isLiveGatewayConnected = () => {
    const cfg = resolveGatewayConfig();
    return Boolean(cfg.enabled && cfg.keyId && cfg.keySecret && cfg.provider !== 'sandbox');
  };

  const verifyIdTokenFn = options.verifyTokenImpl || verifyFirebaseIdToken;

  const DATA_DIR = path.resolve(
    process.cwd(),
    options.dataDir || process.env.GOPPO_DATA_DIR || '.goppo-data',
  );
  const STATE_FILE = path.join(DATA_DIR, 'platform-state-v2.json');
  const MEDIA_MANIFEST_FILE = path.join(DATA_DIR, 'media-manifest.json');
  const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
  const CHUNK_STAGING_DIR = path.join(DATA_DIR, 'upload-staging');

  for (const dir of [DATA_DIR, UPLOADS_DIR, CHUNK_STAGING_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const MEDIA_SIGNING_SECRET = resolveOrCreateSigningSecret(DATA_DIR);

function createDefaultState(): PersistedState {
  const categoryToggles: Record<ContentCategory, boolean> = {
    audio: true,
    animation: true,
    films: true,
  };
  for (const c of INITIAL_CATEGORIES) {
    categoryToggles[c.id] = c.enabledByAdmin;
  }

  return {
    stories: structuredClone(INITIAL_STORIES),
    deletedStoryIds: [],
    categoryToggles,
    users: {},
    editors: {},
    sessions: {},
    orders: [],
    progressByUser: {},
    adSettings: createDefaultAdSettings('published'),
    adDraftSettings: createDefaultAdSettings('draft'),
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
  };
}

function sortStoriesNewestFirst(list: StoryItem[]): StoryItem[] {
  return [...list].sort((a, b) => {
    const timeA = a.updatedAt ? Date.parse(a.updatedAt) : 0;
    const timeB = b.updatedAt ? Date.parse(b.updatedAt) : 0;
    return timeB - timeA;
  });
}

function ensureUserEntitlements(user: UserProfile): boolean {
  let changed = false;
  if (!user.storyEntitlements) {
    user.storyEntitlements = {};
    changed = true;
  }
  const nowIso = new Date().toISOString();

  for (const sid of user.purchasedStoryIds || []) {
    if (!user.storyEntitlements[sid]) {
      user.storyEntitlements[sid] = {
        storyId: sid,
        remainingListens: MAX_LISTENS_PER_PURCHASE,
        totalListensUsed: 0,
        completedEpisodeIdsInCycle: [],
        updatedAt: nowIso,
      };
      changed = true;
    }
  }

  const activePurchasedIds = Object.values(user.storyEntitlements)
    .filter((ent) => ent.remainingListens > 0)
    .map((ent) => ent.storyId);

  const prevIds = user.purchasedStoryIds || [];
  if (
    prevIds.length !== activePurchasedIds.length ||
    activePurchasedIds.some((id) => !prevIds.includes(id))
  ) {
    user.purchasedStoryIds = activePurchasedIds;
    changed = true;
  }

  return changed;
}

function loadState(): { state: PersistedState; loadedFromDisk: boolean } {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && Array.isArray(parsed.stories)) {
        if (!parsed.pricingMigratedTo9) {
          parsed.stories = parsed.stories.map((s) =>
            s.ticketPriceInr > 0
              ? { ...s, ticketPriceInr: DEFAULT_TICKET_PRICE_INR }
              : s,
          );
          parsed.pricingMigratedTo9 = true;
        }
        parsed.deletedStoryIds = Array.isArray(parsed.deletedStoryIds)
          ? Array.from(
              new Set(
                parsed.deletedStoryIds.filter(
                  (id): id is string => typeof id === 'string' && id.trim().length > 0,
                ),
              ),
            )
          : [];
        const deletedSet = new Set(parsed.deletedStoryIds);
        parsed.stories = sortStoriesNewestFirst(
          parsed.stories.filter((s) => s && s.id && !deletedSet.has(s.id)),
        );
        parsed.editors = parsed.editors || {};
        parsed.usedGatewayPaymentIds = Array.isArray(parsed.usedGatewayPaymentIds)
          ? parsed.usedGatewayPaymentIds
          : [];
        for (const u of Object.values(parsed.users || {})) {
          ensureUserEntitlements(u);
        }
        // Security Hardening: invalidate any legacy opaque sessions belonging to elevated accounts
        const cleanedSessions: Record<string, string> = {};
        for (const [tok, uid] of Object.entries(parsed.sessions || {})) {
          const targetUser = parsed.users?.[uid];
          if (targetUser && targetUser.role === 'listener' && !tok.startsWith('adm_')) {
            cleanedSessions[tok] = uid;
          }
        }
        parsed.sessions = cleanedSessions;
        parsed.adSettings = normalizeAdSettings(parsed.adSettings, 'published');
        parsed.adDraftSettings = normalizeAdSettings(
          parsed.adDraftSettings || parsed.adSettings,
          'draft',
        );
        parsed.fcmTokensByUser =
          parsed.fcmTokensByUser && typeof parsed.fcmTokensByUser === 'object'
            ? parsed.fcmTokensByUser
            : {};
        // Affiliate state initialization
        parsed.affiliateApplications = parsed.affiliateApplications || {};
        parsed.affiliates = parsed.affiliates || {};
        parsed.affiliateLinks = parsed.affiliateLinks || {};
        parsed.affiliateClicks = Array.isArray(parsed.affiliateClicks) ? parsed.affiliateClicks : [];
        parsed.affiliateAttributions = parsed.affiliateAttributions || {};
        parsed.affiliateCommissions = parsed.affiliateCommissions || {};
        parsed.affiliateWithdrawals = parsed.affiliateWithdrawals || {};
        parsed.affiliateSettings = parsed.affiliateSettings || {
          commissionRate: 15,
          minimumWithdrawalAmount: null,
          commissionClearanceDays: null,
          attributionStorageStrategy: 'server_session' as const,
          selfReferralPrevention: true,
        };
        parsed.affiliateShortCodeIndex = parsed.affiliateShortCodeIndex || {};
        parsed.affiliateAttributionByCustomer = parsed.affiliateAttributionByCustomer || {};
        parsed.affiliatePaymentDetails = parsed.affiliatePaymentDetails || {};
        return { state: parsed, loadedFromDisk: true };
      }
    }
  } catch {
    // Fall back safely to clean seed state if local cache is unreadable
  }
  const fresh = createDefaultState();
  fresh.pricingMigratedTo9 = true;
  fresh.usedGatewayPaymentIds = [];
  fresh.fcmTokensByUser = {};
  return { state: fresh, loadedFromDisk: false };
}

const { state, loadedFromDisk } = loadState();

// Affiliate state: loaded from disk initially, Firestore overrides in startServer()
const audioBufferCache = new Map<string, Buffer>();

function loadMediaManifest(): Record<string, MediaManifestEntry> {
  try {
    if (fs.existsSync(MEDIA_MANIFEST_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(MEDIA_MANIFEST_FILE, 'utf-8')) as Record<
        string,
        MediaManifestEntry
      >;
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // Fallback to empty manifest
  }
  return {};
}

const mediaManifest: Record<string, MediaManifestEntry> = loadMediaManifest();

function saveMediaManifest(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(MEDIA_MANIFEST_FILE, JSON.stringify(mediaManifest, null, 2), 'utf-8');
  } catch {
    // Non-fatal in read-only environments
  }
}

interface ChunkUploadSession {
  uploadId: string;
  userId: string;
  originalName: string;
  mediaType: MediaKind;
  folder: MediaFolder;
  mimeType: string;
  resolvedExt: string;
  accessTier: MediaTier;
  expectedSize: number;
  maxBytes: number;
  tempPath: string;
  bytesWritten: number;
  createdAt: number;
}
const UPLOAD_SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_UPLOAD_SESSIONS_PER_USER = 5;
const MAX_TOTAL_UPLOAD_SESSIONS = 40;
const uploadSessions = new Map<string, ChunkUploadSession>();

function pruneExpiredUploadSessions(): void {
  const now = Date.now();
  for (const [id, sess] of uploadSessions.entries()) {
    if (now - sess.createdAt > UPLOAD_SESSION_TTL_MS) {
      uploadSessions.delete(id);
      try {
        fs.rmSync(sess.tempPath, { force: true });
      } catch {
        // Ignore cleanup failure on missing temp file
      }
    }
  }
}

function saveStateBackup(reason: string): void {
  try {
    const backupDir = path.join(DATA_DIR, 'backups');
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }
    const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'snapshot';
    const backupFile = path.join(backupDir, `catalog-${safeReason}-${Date.now()}.json`);
    fs.writeFileSync(
      backupFile,
      JSON.stringify(
        {
          backedUpAt: new Date().toISOString(),
          reason: safeReason,
          stories: state.stories,
          categoryToggles: state.categoryToggles,
          nPassMonthlyPriceInr: state.nPassMonthlyPriceInr,
        },
        null,
        2,
      ),
      'utf-8',
    );
    const existing = fs
      .readdirSync(backupDir)
      .filter((f) => f.startsWith('catalog-') && f.endsWith('.json'))
      .sort();
    while (existing.length > 5) {
      const oldest = existing.shift();
      if (oldest) {
        fs.rmSync(path.join(backupDir, oldest), { force: true });
      }
    }
  } catch {
    // Non-fatal in read-only environments
  }
}

function saveState(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch {
    // Non-fatal in read-only environments; in-memory state remains active
  }
}

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

function findExistingUserForFirebase(verified: VerifiedFirebaseToken): UserProfile | undefined {
  const byUid = Object.values(state.users).find((u) => u.firebaseUid === verified.uid);
  if (byUid) return byUid;
  if (verified.email && verified.emailVerified) {
    return Object.values(state.users).find(
      (u) => u.email.toLowerCase() === verified.email.toLowerCase(),
    );
  }
  return undefined;
}

async function resolveFirebaseUserProfile(
  token: string,
  verified: VerifiedFirebaseToken,
  preferredLangOverride?: Language,
  clientNameOverride?: string,
  syncProfileDocument = false,
): Promise<UserProfile> {
  const existing = findExistingUserForFirebase(verified);

  // Determine highest authoritative server-side role
  let resolvedRole: UserProfile['role'] = 'listener';
  let resolvedPermissions: AdminPermission[] | undefined = undefined;

  const isOwnerByEnv = isEnvProvisionedOwner(verified);
  const firestoreAdminDoc =
    verified.emailVerified && !options.disableLiveFirebaseAdmin
      ? await checkFirestoreRoleDoc(token, 'admins', verified.uid)
      : null;
  const isOwnerByExistingRecord =
    verified.emailVerified && existing?.role === 'admin';

  if (isOwnerByEnv || firestoreAdminDoc !== null || isOwnerByExistingRecord) {
    resolvedRole = 'admin';
    resolvedPermissions = [...ALL_ADMIN_PERMISSIONS];
  } else if (verified.emailVerified) {
    // Check Editor grants (Firestore /editors/{uid} or server-stored state.editors)
    const firestoreEditorDoc = !options.disableLiveFirebaseAdmin
      ? await checkFirestoreRoleDoc(token, 'editors', verified.uid)
      : null;
    const localEditorGrant =
      (verified.email && state.editors?.[verified.email.toLowerCase()]) ||
      Object.values(state.editors || {}).find((ed) => ed.uid === verified.uid);

    if (firestoreEditorDoc !== null) {
      const perms = parseFirestorePermissions(firestoreEditorDoc);
      if (perms.length > 0) {
        resolvedRole = 'editor';
        resolvedPermissions = perms;
      }
    } else if (localEditorGrant) {
      const perms = sanitizeEditorPermissions(localEditorGrant.permissions);
      if (perms.length > 0) {
        resolvedRole = 'editor';
        resolvedPermissions = perms;
        if (!localEditorGrant.uid) {
          localEditorGrant.uid = verified.uid;
          saveState();
        }
      }
    }
  }

  const effectiveName =
    clientNameOverride ||
    verified.name ||
    (verified.email ? verified.email.split('@')[0] : 'Goppo Kahini User');

  if (existing) {
    const previousName = existing.name;
    const previousLanguage = existing.preferredLanguage;
    existing.firebaseUid = verified.uid;
    existing.role = resolvedRole;
    existing.permissions = resolvedPermissions;
    if (clientNameOverride) {
      existing.name = clientNameOverride;
    } else if (verified.name && (!existing.name || existing.name === existing.email.split('@')[0])) {
      existing.name = verified.name;
    }
    if (preferredLangOverride) {
      existing.preferredLanguage = preferredLangOverride;
    }
    ensureUserEntitlements(existing);
    saveState();
    if (syncProfileDocument) {
      await profilePhoneStore
        .ensureUserDocument(
          verified.uid,
          { name: existing.name, preferredLanguage: existing.preferredLanguage },
          token,
        )
        .catch(() => 'unavailable');
      if (existing.name !== previousName || existing.preferredLanguage !== previousLanguage) {
        const fields: { name?: string; preferredLanguage?: Language } = {};
        if (existing.name !== previousName) fields.name = existing.name;
        if (existing.preferredLanguage !== previousLanguage) {
          fields.preferredLanguage = existing.preferredLanguage;
        }
        await profilePhoneStore
          .updateProfileFields(verified.uid, fields, token)
          .catch(() => 'unavailable');
      }
    }
    return existing;
  }

  const newId = `usr_${crypto.randomBytes(6).toString('hex')}`;
  const created: UserProfile = {
    id: newId,
    firebaseUid: verified.uid,
    name: effectiveName,
    email: verified.email,
    role: resolvedRole,
    permissions: resolvedPermissions,
    preferredLanguage: preferredLangOverride || 'bn',
    purchasedStoryIds: [],
    storyEntitlements: {},
    membership: {
      planId: 'npass_monthly_9',
      priceInr: NPASS_MONTHLY_PRICE_INR,
      status: 'INACTIVE',
    },
  };
  state.users[newId] = created;
  saveState();
  await profilePhoneStore
    .ensureUserDocument(
      verified.uid,
      { name: created.name, preferredLanguage: created.preferredLanguage },
      token,
    )
    .catch(() => 'unavailable');
  return created;
}

async function resolveAuthenticatedUser(req: Request): Promise<UserProfile | null> {
  const token = extractBearerToken(req);
  if (!token) return null;

  // Cryptographically verify Firebase Auth ID tokens (JWT format)
  if (token.split('.').length === 3) {
    const verified = await verifyIdTokenFn(token);
    if (!verified) return null;
    return resolveFirebaseUserProfile(token, verified);
  }

  // Opaque local session tokens are strictly restricted to regular listeners ONLY.
  // Admin and Editor roles ALWAYS require cryptographically verified Firebase ID tokens.
  const userId = state.sessions[token];
  if (!userId) return null;
  const user = state.users[userId];
  if (!user || user.role !== 'listener') {
    return null;
  }
  return user;
}

function hasStaffPermission(user: UserProfile | null, permission: AdminPermission): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'editor') {
    return (
      EDITOR_ALLOWED_PERMISSIONS.includes(permission) &&
      Array.isArray(user.permissions) &&
      user.permissions.includes(permission)
    );
  }
  return false;
}

function hasAnyStaffAccess(user: UserProfile | null): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'editor') {
    return Array.isArray(user.permissions) && user.permissions.length > 0;
  }
  return false;
}

function computeCategories(): CategoryConfig[] {
  const categories: ContentCategory[] = ['audio', 'animation', 'films'];
  return categories.map((id) => {
    const published = state.stories.filter(
      (s) => s.category === id && s.publicationStatus === 'published',
    );
    return {
      id,
      enabledByAdmin: Boolean(state.categoryToggles[id]),
      publishedCountBn: published.filter((s) => s.language === 'bn').length,
      publishedCountHi: published.filter((s) => s.language === 'hi').length,
    };
  });
}

function userHasStoryAccess(user: UserProfile | null, story: StoryItem): boolean {
  if (!user) return false;
  if (story.ticketPriceInr <= 0) return true;
  if (ensureUserEntitlements(user)) {
    saveState();
  }
  const ent = user.storyEntitlements?.[story.id];
  const hasTicket =
    (story.accessPolicy === 'ticket_only' || story.accessPolicy === 'both') &&
    Boolean(ent && ent.remainingListens > 0);
  const hasNPass =
    user.membership.status === 'ACTIVE' &&
    (story.accessPolicy === 'npass_included' || story.accessPolicy === 'both');
  return hasTicket || hasNPass;
}

function sanitizeStoriesForViewer(stories: StoryItem[], user: UserProfile | null): StoryItem[] {
  const isStaff = hasStaffPermission(user, 'manage_stories') || user?.role === 'admin';
  const viewerUid = user?.id || 'viewer';

  return stories.map((story) => {
    const isFree = story.ticketPriceInr <= 0;
    const isPublished = story.publicationStatus === 'published';
    const entitled = isStaff || isFree || userHasStoryAccess(user, story);

    const signIfProtectedUpload = (
      rawUrl: string | undefined,
      epId: string,
      forceSign = false,
    ): string | undefined => {
      if (!rawUrl) return undefined;
      const clean = stripMediaTokenQuery(rawUrl);
      if (!clean) return undefined;
      const fn = extractUploadedFilenameFromUrl(clean);
      if (fn && (forceSign || fn.startsWith('prem_') || !isFree || !isPublished)) {
        const mt = createSignedMediaToken(
          MEDIA_SIGNING_SECRET,
          { fn, sid: story.id, eid: epId, uid: viewerUid },
          3600,
        );
        return `/api/uploads/${fn}?mt=${encodeURIComponent(mt)}`;
      }
      return clean;
    };

    const sanitizedEpisodes = (story.episodes || []).map((ep) => {
      const epAccessible = entitled || (isPublished && Boolean(ep.isFree));
      if (!epAccessible) {
        // Security: redact premium episode URLs for unauthenticated/unpaid visitors
        const { audioUrl: _a, videoUrl: _v, ...safeEp } = ep;
        return safeEp;
      }
      return {
        ...ep,
        audioUrl: signIfProtectedUpload(ep.audioUrl, ep.id, true),
        videoUrl: signIfProtectedUpload(ep.videoUrl, ep.id, true),
      };
    });

    if (!isPublished && isStaff) {
      return {
        ...story,
        coverArt: signIfProtectedUpload(story.coverArt, 'cover', true) || story.coverArt,
        heroArt: signIfProtectedUpload(story.heroArt, 'hero', true) || story.heroArt,
        trailerAudioUrl: signIfProtectedUpload(story.trailerAudioUrl, 'trailer', true),
        trailerVideoUrl: signIfProtectedUpload(story.trailerVideoUrl, 'trailer', true),
        episodes: sanitizedEpisodes,
      };
    }

    return {
      ...story,
      trailerAudioUrl: signIfProtectedUpload(story.trailerAudioUrl, 'trailer'),
      trailerVideoUrl: signIfProtectedUpload(story.trailerVideoUrl, 'trailer'),
      episodes: sanitizedEpisodes,
    };
  });
}

function isUploadFilePubliclyAccessible(fileName: string): {
  isPublicFree: boolean;
  isDraftOnly: boolean;
  owningStories: StoryItem[];
  inferredTier: MediaTier;
} {
  const targetUrl = `/api/uploads/${fileName}`;
  const manifest = mediaManifest[fileName];
  if (fileName.startsWith('prem_') || manifest?.accessTier === 'premium') {
    const owning = state.stories.filter((s) =>
      s.episodes.some(
        (ep) =>
          stripMediaTokenQuery(ep.audioUrl) === targetUrl ||
          stripMediaTokenQuery(ep.videoUrl) === targetUrl,
      ),
    );
    return { isPublicFree: false, isDraftOnly: false, owningStories: owning, inferredTier: 'premium' };
  }

  let referencedInFreeOrTrailer = false;
  const premiumOwning: StoryItem[] = [];
  let referencedInDraftOnly = false;

  for (const s of state.stories) {
    const isTrailerOrArt =
      stripMediaTokenQuery(s.trailerAudioUrl) === targetUrl ||
      stripMediaTokenQuery(s.trailerVideoUrl) === targetUrl ||
      stripMediaTokenQuery(s.coverArt) === targetUrl ||
      stripMediaTokenQuery(s.heroArt) === targetUrl;

    const matchedEpisodes = s.episodes.filter(
      (ep) =>
        stripMediaTokenQuery(ep.audioUrl) === targetUrl ||
        stripMediaTokenQuery(ep.videoUrl) === targetUrl,
    );

    if (isTrailerOrArt) {
      if (s.publicationStatus === 'published') {
        referencedInFreeOrTrailer = true;
      } else {
        referencedInDraftOnly = true;
      }
    }
    if (matchedEpisodes.length > 0) {
      if (s.publicationStatus !== 'published') {
        referencedInDraftOnly = true;
      } else if (s.ticketPriceInr <= 0 || matchedEpisodes.some((ep) => Boolean(ep.isFree))) {
        referencedInFreeOrTrailer = true;
      } else {
        premiumOwning.push(s);
      }
    }
  }

  if (referencedInFreeOrTrailer) {
    return { isPublicFree: true, isDraftOnly: false, owningStories: [], inferredTier: 'free' };
  }
  if (premiumOwning.length > 0) {
    return { isPublicFree: false, isDraftOnly: false, owningStories: premiumOwning, inferredTier: 'premium' };
  }
  // Fail-closed: draft-only, orphaned, or unattached uploads are NEVER publicly readable without auth or signed ?mt= token
  return {
    isPublicFree: false,
    isDraftOnly: referencedInDraftOnly ? true : true,
    owningStories: [],
    inferredTier: 'free',
  };
}

  saveState();
  if (!options.skipCloudHydration) {
    void hydrateCatalogFromFirestoreIfAvailable().then((cloudData) => {
      if (!cloudData) return;
      let updated = false;
      if (cloudData.stories && cloudData.stories.length > 0) {
        const deletedSet = new Set(state.deletedStoryIds || []);
        if (!loadedFromDisk) {
          // Fresh ephemeral boot without local disk state: Firestore holds the authoritative catalog,
          // so deleted demo stories from INITIAL_STORIES are not resurrected.
          state.stories = sortStoriesNewestFirst(
            cloudData.stories.filter((s) => s.id && s.title && !deletedSet.has(s.id)),
          );
        } else {
          const merged = new Map<string, StoryItem>();
          for (const s of state.stories) {
            if (!deletedSet.has(s.id)) merged.set(s.id, s);
          }
          for (const s of cloudData.stories) {
            if (!s.id || !s.title) continue;
            if (deletedSet.has(s.id)) {
              void deleteStoryFromFirestoreRest(s.id);
              continue;
            }
            merged.set(s.id, s);
          }
          state.stories = sortStoriesNewestFirst(Array.from(merged.values()));
        }
        updated = true;
      }
      if (cloudData.categories) {
        for (const cat of cloudData.categories) {
          if (cat.id && typeof cat.enabledByAdmin === 'boolean') {
            state.categoryToggles[cat.id] = cat.enabledByAdmin;
            updated = true;
          }
        }
      }
      if (cloudData.editors) {
        state.editors = state.editors || {};
        for (const ed of cloudData.editors) {
          if (ed.email) {
            state.editors[ed.email.toLowerCase()] = ed;
            updated = true;
          }
        }
      }
      if (updated) saveState();
    });
    void fetchPublishedAdSettingsFromFirestoreRest().then((cloudAds) => {
      if (!cloudAds) return;
      const fsTime = cloudAds.publishedAt ? Date.parse(cloudAds.publishedAt) : 0;
      const localTime = state.adSettings?.publishedAt ? Date.parse(state.adSettings.publishedAt) : 0;
      const localVer = state.adSettings?.version || 1;
      if (cloudAds.enabled && (!state.adSettings?.enabled || fsTime > localTime || cloudAds.version > localVer)) {
        state.adSettings = cloudAds;
        state.adDraftSettings = normalizeAdSettings({ ...cloudAds, status: 'draft' }, 'draft');
        saveState();
      }
    });
    void fetchPlatformSettingsFromFirestoreRest().then((platformCfg) => {
      if (!platformCfg) return;
      if (platformCfg.nPassMonthlyPriceInr && platformCfg.nPassMonthlyPriceInr > 0) {
        state.nPassMonthlyPriceInr = platformCfg.nPassMonthlyPriceInr;
      }
      if (platformCfg.paymentGateway && !runtimeGatewayConfig) {
        runtimeGatewayConfig = { ...platformCfg.paymentGateway };
      }
    });
  }

  state.notifiedNotificationKeys = state.notifiedNotificationKeys || [];
  const fcmService = createFcmNotificationService({
    localTokensByUser: state.fcmTokensByUser || (state.fcmTokensByUser = {}),
    saveLocalState: saveState,
    findUidByEmail: async (emailLower: string) => {
      const matchedUser = Object.values(state.users).find(
        (u) => (u.email || '').trim().toLowerCase() === emailLower,
      );
      return matchedUser?.firebaseUid || matchedUser?.id || null;
    },
    messagingOverride: options.messagingOverride,
    disableLiveFirebaseAdmin: options.disableLiveFirebaseAdmin,
  });

  const app = express();
  const allowedCorsOrigins = new Set(
    [
      'https://goppokahini.in',
      'https://www.goppokahini.in',
      ...(process.env.APP_URL ? [process.env.APP_URL.trim().replace(/\/+$/, '')] : []),
      ...(process.env.ADMIN_ALLOWED_ORIGINS || '')
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean),
    ].filter((o) => {
      try {
        const parsed = new URL(o);
        return parsed.protocol === 'https:' || (!IS_PRODUCTION && parsed.protocol === 'http:');
      } catch {
        return false;
      }
    }),
  );

  app.use((req: Request, res: Response, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    const origin = (req.headers.origin || '').trim().replace(/\/+$/, '');
    if (origin && allowedCorsOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '600');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });
  const standardJsonParser = express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: Buffer }).rawBody = buf;
    },
  });
  const largeAdminJsonParser = express.json({ limit: '50mb' });
  app.use((req: Request, res: Response, next) => {
    if (req.path === '/api/admin/upload-media' || req.path === '/api/admin/import') {
      largeAdminJsonParser(req, res, next);
      return;
    }
    standardJsonParser(req, res, next);
  });
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // ---------------------------------------------------------------------------
  // PUBLIC & AUTHENTICATED BOOTSTRAP (Always returns stories sorted newest first)
  // ---------------------------------------------------------------------------
  app.get('/api/bootstrap', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (user && ensureUserEntitlements(user)) {
      saveState();
    }
    const canSeeDrafts = hasStaffPermission(user, 'manage_stories');
    const sorted = sortStoriesNewestFirst(state.stories);
    const visibleStories = canSeeDrafts
      ? sorted
      : sorted.filter((s) => s.publicationStatus === 'published');

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const payload: BootstrapPayload = {
      stories: sanitizeStoriesForViewer(visibleStories, user),
      categories: computeCategories(),
      nPassMonthlyPriceInr: state.nPassMonthlyPriceInr || NPASS_MONTHLY_PRICE_INR,
      liveGatewayConnected: isLiveGatewayConnected(),
      sandboxModeEnabled: SANDBOX_PAYMENT_ALLOWED,
      user,
      orders: user ? state.orders.filter((o) => o.userId === user.id) : [],
      progress: user ? state.progressByUser[user.id] || [] : [],
      adSettings: normalizeAdSettings(state.adSettings, 'published'),
    };
    res.json(payload);
  });

  // Dedicated public no-cache endpoint for Published Ad Configuration (used by web + PWA)
  app.get('/api/ads/published', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({
      adSettings: normalizeAdSettings(state.adSettings, 'published'),
    });
  });

  // Public lightweight Cloud Run health check (non-secret status only)
  app.get('/api/health', (_req: Request, res: Response) => {
    const fbCfg = getFirebaseRuntimeConfig();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: process.env.K_SERVICE || 'goppo-kahini-api',
      status: 'healthy',
      environment: IS_PRODUCTION ? 'production' : 'development',
      gatewayConfigured: isLiveGatewayConnected(),
      firestoreConfigured: Boolean(fbCfg.projectId),
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  // Safe read-only Payment Gateway status endpoint (non-secret booleans/metadata only)
  app.get('/api/payments/status', (_req: Request, res: Response) => {
    const cfg = resolveGatewayConfig();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.json({
      liveGatewayConnected: Boolean(cfg.enabled && cfg.keyId && cfg.keySecret && cfg.provider !== 'sandbox'),
      provider: cfg.provider,
      enabled: cfg.enabled,
      cashfreeMode: cfg.provider === 'cashfree' ? cfg.cashfreeEnv : undefined,
      hasAppId: Boolean(cfg.keyId),
      hasSecretKey: Boolean(cfg.keySecret),
      hasWebhookSecret: Boolean(cfg.webhookSecret || cfg.keySecret),
      sandboxModeEnabled: SANDBOX_PAYMENT_ALLOWED,
      webhookPath: '/api/cashfree/webhook',
    });
  });

  // ---------------------------------------------------------------------------
  // ADVERTISEMENT SETTINGS MANAGEMENT (Draft + Publish workflow, Protected)
  // ---------------------------------------------------------------------------
  app.post('/api/admin/ads/draft', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Owner/Administrator role required to save ad draft settings.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const actorUid = user.firebaseUid || user.id || 'admin';
    const nextDraft = normalizeAdSettings(
      {
        ...(req.body || {}),
        status: 'draft',
        updatedAt: nowIso,
        updatedBy: actorUid,
      },
      'draft',
    );
    state.adDraftSettings = nextDraft;
    saveState();
    const bearer = extractBearerToken(req);
    const firestoreSynced = await syncAdSettingsToFirestoreRest(nextDraft, 'draft', actorUid, bearer);
    res.json({ ok: true, draftSettings: state.adDraftSettings, firestoreSynced });
  });

  const handlePublishAdsRoute = async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Owner/Administrator role required to publish ad settings.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const actorUid = user.firebaseUid || user.id || 'admin';
    const currentVersion = Math.max(0, state.adSettings?.version || 0, Number(req.body?.version) || 0);
    const nextVersion = currentVersion + 1;
    const nextPublished = normalizeAdSettings(
      {
        ...(req.body || {}),
        status: 'published',
        version: nextVersion,
        publishedAt: nowIso,
        updatedAt: nowIso,
        updatedBy: actorUid,
      },
      'published',
    );
    state.adSettings = nextPublished;
    state.adDraftSettings = normalizeAdSettings(
      { ...nextPublished, status: 'draft' },
      'draft',
    );
    saveState();
    const bearer = extractBearerToken(req);
    const [pubSynced] = await Promise.all([
      syncAdSettingsToFirestoreRest(state.adSettings, 'published', actorUid, bearer),
      syncAdSettingsToFirestoreRest(state.adDraftSettings, 'draft', actorUid, bearer),
    ]);
    res.json({
      ok: true,
      adSettings: state.adSettings,
      draftSettings: state.adDraftSettings,
      firestoreSynced: pubSynced,
    });
  };

  app.post('/api/admin/ads/publish', handlePublishAdsRoute);
  app.post('/api/admin/ads', handlePublishAdsRoute);

  // ---------------------------------------------------------------------------
  // HERO BOX SELECTION ENDPOINT (Protected: Admin or Editor with manage_hero)
  // ---------------------------------------------------------------------------
  app.post('/api/hero-selection', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!hasStaffPermission(user, 'manage_hero')) {
      res.status(403).json({
        error: 'Authorization required: Admin or Editor permission (manage_hero) needed.',
      });
      return;
    }

    const storyId = typeof req.body?.storyId === 'string' ? req.body.storyId.trim() : '';
    const target = state.stories.find((s) => s.id === storyId);
    if (!target) {
      res.status(404).json({ error: 'Story not found.' });
      return;
    }

    for (const s of state.stories) {
      if (s.language === target.language) {
        const nextHero = s.id === target.id;
        if (s.isFeaturedHero !== nextHero) {
          s.isFeaturedHero = nextHero;
          void syncStoryToFirestoreRest(s, extractBearerToken(req));
        }
      }
    }
    saveState();

    const sorted = sortStoriesNewestFirst(state.stories);
    res.json({
      stories: sorted,
      selectedHeroId: target.id,
    });
  });

  // ---------------------------------------------------------------------------
  // FIREBASE AUTHENTICATION SESSION EXCHANGE (Verified ID Token Required)
  // ---------------------------------------------------------------------------
  app.post('/api/auth/firebase', async (req: Request, res: Response) => {
    if (!getFirebaseRuntimeConfig().projectId) {
      res.status(503).json({
        error: 'Firebase authentication is currently disabled while awaiting new Firebase project setup.',
      });
      return;
    }

    const tokenFromHeader = extractBearerToken(req);
    const tokenFromBody = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    const idToken = tokenFromHeader || tokenFromBody;

    if (!idToken) {
      res.status(401).json({ error: 'Firebase ID token is required.' });
      return;
    }

    const verified = await verifyIdTokenFn(idToken);
    if (!verified) {
      res.status(401).json({ error: 'Invalid or expired Firebase authentication token.' });
      return;
    }

    const preferredLanguage: Language | undefined =
      req.body?.language === 'hi' ? 'hi' : req.body?.language === 'bn' ? 'bn' : undefined;
    const clientNameOverride =
      typeof req.body?.name === 'string' && req.body.name.trim().length > 0
        ? req.body.name.trim().slice(0, 120)
        : undefined;
    const user = await resolveFirebaseUserProfile(
      idToken,
      verified,
      preferredLanguage,
      clientNameOverride,
      true,
    );

    res.json({
      user,
      orders: state.orders.filter((o) => o.userId === user.id),
      progress: state.progressByUser[user.id] || [],
    });
  });

  // Resolve the authenticated user's own saved phone number (never another user's).
  const resolveAuthoritativeProfilePhone = async (
    user: UserProfile,
    preferredBearer?: string,
  ): Promise<
    | { status: 'ok'; phone: string | null }
    | { status: 'not_found' }
    | { status: 'unavailable' }
  > => {
    if (user.firebaseUid) {
      const cloud = await profilePhoneStore
        .readPhone(user.firebaseUid, preferredBearer)
        .catch(() => ({ status: 'unavailable' as const }));
      if (cloud.status === 'unavailable') {
        return { status: 'unavailable' };
      }
      if (cloud.status === 'not_found') {
        return { status: 'not_found' };
      }
      const normalized = normalizeIndianMobile(cloud.phone || undefined);
      if (normalized) {
        if (user.phone !== normalized) {
          user.phone = normalized;
          saveState();
        }
        return { status: 'ok', phone: normalized };
      }
      if (user.phone !== undefined) {
        delete user.phone;
        saveState();
      }
      return { status: 'ok', phone: null };
    }
    return { status: 'ok', phone: normalizeIndianMobile(user.phone) || null };
  };

  // GET /api/profile - return the authenticated user's own profile (including saved phone)
  app.get('/api/profile', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const phoneResult = await resolveAuthoritativeProfilePhone(
      user,
      extractBearerToken(req),
    );
    if (phoneResult.status === 'not_found') {
      res.status(409).json({
        error: 'Your profile is not ready yet. Please sign in again and retry.',
        reason: 'PROFILE_NOT_READY',
      });
      return;
    }
    if (phoneResult.status === 'unavailable') {
      res.status(503).json({
        error: 'Unable to verify your saved phone number. Please try again shortly.',
        reason: 'PROFILE_PHONE_UNAVAILABLE',
      });
      return;
    }
    res.json({ user });
  });

  // POST /api/profile - update the authenticated user's own profile phone number
  app.post('/api/profile', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const normalized = normalizeIndianMobile(rawPhone);
    if (!normalized) {
      res.status(400).json({
        error: 'Enter a valid 10-digit Indian mobile number (starting with 6-9).',
        reason: 'INVALID_PHONE',
      });
      return;
    }
    if (user.firebaseUid) {
      const writeResult = await profilePhoneStore
        .savePhone({ ...user, phone: normalized }, extractBearerToken(req))
        .catch(() => 'unavailable' as const);
      if (writeResult === 'not_found') {
        res.status(409).json({
          error: 'Your profile is not ready yet. Please sign in again and retry.',
          reason: 'PROFILE_NOT_READY',
        });
        return;
      }
      if (writeResult !== 'ok') {
        res.status(503).json({
          error: 'Could not save your phone number. Please try again.',
          reason: 'FIRESTORE_WRITE_FAILED',
        });
        return;
      }
    }
    user.phone = normalized;
    saveState();
    res.json({ ok: true, user });
  });

  // ---------------------------------------------------------------------------
  // LISTENER-ONLY EMAIL LOGIN / FREE REGISTRATION (Zero Admin/Editor Elevation)
  // ---------------------------------------------------------------------------
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const nameRaw = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const preferredLanguage: Language = req.body?.language === 'hi' ? 'hi' : 'bn';

    if (!emailRaw || !emailRaw.includes('@')) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }

    const envOwnerEmails = [
      ...(process.env.OWNER_ADMIN_EMAILS || '').split(','),
      ...(process.env.ADMIN_EMAIL || '').split(','),
    ]
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const existing = Object.values(state.users).find((u) => u.email.toLowerCase() === emailRaw);
    const isStaffAccount =
      envOwnerEmails.includes(emailRaw) ||
      Boolean(state.editors?.[emailRaw]) ||
      existing?.role === 'admin' ||
      existing?.role === 'editor';

    if (isStaffAccount || existing?.firebaseUid) {
      res.status(403).json({
        error:
          'Google/Firebase-linked, Administrator, and Editor accounts must sign in securely via Firebase Authentication.',
      });
      return;
    }

    let listenerUser = existing;
    if (!listenerUser) {
      const newId = `usr_${crypto.randomBytes(6).toString('hex')}`;
      listenerUser = {
        id: newId,
        name: nameRaw || emailRaw.split('@')[0],
        email: emailRaw,
        role: 'listener',
        preferredLanguage,
        purchasedStoryIds: [],
        storyEntitlements: {},
        membership: {
          planId: 'npass_monthly_9',
          priceInr: NPASS_MONTHLY_PRICE_INR,
          status: 'INACTIVE',
        },
      };
      state.users[newId] = listenerUser;
    } else if (nameRaw) {
      listenerUser.name = nameRaw;
    }

    ensureUserEntitlements(listenerUser);
    const token = crypto.randomBytes(24).toString('hex');
    state.sessions[token] = listenerUser.id;
    saveState();

    res.json({
      token,
      user: listenerUser,
      orders: state.orders.filter((o) => o.userId === listenerUser.id),
      progress: state.progressByUser[listenerUser.id] || [],
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      delete state.sessions[token];
      saveState();
    }
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // LISTENING PROGRESS PERSISTENCE
  // ---------------------------------------------------------------------------
  app.post('/api/progress', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required to sync progress.' });
      return;
    }
    const { storyId, episodeId, isTrailer, positionSeconds, durationSeconds } = req.body || {};
    if (typeof storyId !== 'string' || typeof episodeId !== 'string') {
      res.status(400).json({ error: 'Invalid playback progress payload.' });
      return;
    }

    const list = state.progressByUser[user.id] || [];
    const idx = list.findIndex((p) => p.storyId === storyId && p.episodeId === episodeId);
    const updated: PlaybackProgress = {
      storyId,
      episodeId,
      isTrailer: Boolean(isTrailer),
      positionSeconds: Math.max(0, Number(positionSeconds) || 0),
      durationSeconds: Math.max(1, Number(durationSeconds) || 1),
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) {
      list[idx] = updated;
    } else {
      list.unshift(updated);
    }
    state.progressByUser[user.id] = list.slice(0, 30);
    saveState();
    res.json({ progress: state.progressByUser[user.id] });
  });

  // ---------------------------------------------------------------------------
  // TICKET ORDER CREATION + VERIFICATION (Cashfree PG + HMAC Gateway Support)
  // ---------------------------------------------------------------------------
  const resolveOrderReturnBaseUrl = (req: Request): string => {
    const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (envUrl) return envUrl;
    const protoHeader = req.headers['x-forwarded-proto'];
    const proto = Array.isArray(protoHeader)
      ? protoHeader[0]
      : protoHeader?.split(',')[0]?.trim() || req.protocol || 'https';
    const host = req.get('host') || 'goppokahini.in';
    return `${proto}://${host}`;
  };

  const isSafeReturnPath = (value: unknown): value is string => {
    if (typeof value !== 'string' || value.length === 0) return false;
    if (!value.startsWith('/') || value.startsWith('//')) return false;
    if (value.includes('://') || value.includes('\\')) return false;
    if (/[<>"'`]/.test(value)) return false;
    const pathname = value.split('?')[0];
    const allowed = [
      '/',
      '/story/',
      '/series/',
      '/video/',
      '/episode/',
      '/library',
      '/account',
      '/audio-series',
      '/videos',
      '/premium',
      '/free-stories',
      '/stories',
      '/affiliate',
      '/admin',
    ];
    return allowed.some((prefix) => {
      if (prefix === '/') return pathname === '/';
      return pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`);
    });
  };

  const lookupAuthoritativeStory = async (
    storyId: string,
    preferredBearer?: string,
  ): Promise<StoryLookupResult> => {
    if (options.firestoreStoryFetcherOverride) {
      return options.firestoreStoryFetcherOverride(storyId, preferredBearer);
    }
    if (options.skipCloudHydration) {
      const local = state.stories.find((s) => s.id === storyId);
      return local ? { status: 'found', story: local } : { status: 'not_found' };
    }
    return fetchStoryLookupFromFirestoreRest(storyId, preferredBearer);
  };

  const upsertStoryInLocalCache = (story: StoryItem): void => {
    const idx = state.stories.findIndex((s) => s.id === story.id);
    if (idx >= 0) {
      state.stories[idx] = story;
    } else {
      state.stories.push(story);
    }
    state.stories = sortStoriesNewestFirst(state.stories);
    saveState();
  };

  const lookupAuthoritativeOrder = async (
    orderId: string,
    ownerUser?: UserProfile,
  ): Promise<
    | { status: 'found'; order: OrderRecord; fromCloud: boolean }
    | { status: 'not_found' }
    | { status: 'unavailable' }
  > => {
    const local = state.orders.find((o) => o.orderId === orderId);
    if (local) {
      if (
        ownerUser &&
        local.userId !== ownerUser.id &&
        (!ownerUser.firebaseUid || local.userId !== ownerUser.firebaseUid)
      ) {
        return { status: 'not_found' };
      }
      return { status: 'found', order: local, fromCloud: false };
    }

    const useCloudLookup =
      Boolean(options.firestoreOrderFetcherOverride) || !options.skipCloudHydration;
    if (!useCloudLookup) {
      return { status: 'not_found' };
    }

    const cloudRes = options.firestoreOrderFetcherOverride
      ? await options.firestoreOrderFetcherOverride(orderId)
      : await fetchOrderLookupFromFirestoreRest(orderId);
    if (cloudRes.status !== 'found') {
      return cloudRes;
    }

    const cloudOrder = cloudRes.order;
    if (
      ownerUser &&
      cloudOrder.userId !== ownerUser.id &&
      (!ownerUser.firebaseUid || cloudOrder.userId !== ownerUser.firebaseUid)
    ) {
      return { status: 'not_found' };
    }

    // Upsert once without creating duplicates
    if (!state.orders.some((o) => o.orderId === cloudOrder.orderId)) {
      state.orders.unshift(cloudOrder);
      saveState();
    }
    return { status: 'found', order: cloudOrder, fromCloud: true };
  };

  const resolveOrRecoverOrderOwner = (order: OrderRecord): UserProfile | null => {
    const direct = state.users[order.userId];
    if (direct) return direct;
    const byFirebaseUid = Object.values(state.users).find(
      (u) => u.firebaseUid === order.userId,
    );
    if (byFirebaseUid) return byFirebaseUid;
    if (!options.skipCloudHydration || options.firestoreOrderFetcherOverride) {
      // Minimal listener-only profile for multi-instance Cloud Run webhook recovery (never grants staff role)
      const recovered: UserProfile = {
        id: order.userId,
        firebaseUid: order.userId,
        name: 'Listener',
        email: '',
        role: 'listener',
        preferredLanguage: order.language === 'hi' ? 'hi' : 'bn',
        purchasedStoryIds: [],
        storyEntitlements: {},
        membership: {
          planId: 'npass_monthly_9',
          priceInr: NPASS_MONTHLY_PRICE_INR,
          status: 'INACTIVE',
        },
      };
      state.users[order.userId] = recovered;
      saveState();
      return recovered;
    }
    return null;
  };

  app.post('/api/orders', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in before creating an order.' });
      return;
    }

    const itemType = req.body?.itemType === 'npass_monthly' ? 'npass_monthly' : 'story_ticket';
    const paymentMethod =
      req.body?.paymentMethod === 'card' || req.body?.paymentMethod === 'netbanking'
        ? req.body.paymentMethod
        : 'upi';
    const language: Language = req.body?.language === 'hi' ? 'hi' : 'bn';
    const requestedReturnPath =
      typeof req.body?.returnPath === 'string' ? req.body.returnPath.trim() : '';

    // The saved profile phone is the only allowed source for Cashfree customer_phone.
    const phoneResult = await resolveAuthoritativeProfilePhone(
      user,
      extractBearerToken(req),
    );
    if (phoneResult.status === 'not_found') {
      res.status(409).json({
        error: 'Your profile is not ready yet. Please sign in again and retry.',
        reason: 'PROFILE_NOT_READY',
      });
      return;
    }
    if (phoneResult.status === 'unavailable') {
      res.status(503).json({
        error: 'Unable to verify your saved phone number. Please try again shortly.',
        reason: 'PHONE_VERIFICATION_UNAVAILABLE',
      });
      return;
    }
    const profilePhone = phoneResult.phone;
    if (!profilePhone) {
      res.status(400).json({
        error: 'A valid Indian mobile number is required before checkout. Add your phone number in your profile.',
        reason: 'PHONE_REQUIRED',
        user,
      });
      return;
    }
    const requestedPhoneRaw =
      typeof req.body?.customerPhone === 'string' ? req.body.customerPhone.trim() : '';
    if (requestedPhoneRaw) {
      const requestedPhone = normalizeIndianMobile(requestedPhoneRaw);
      if (!requestedPhone || requestedPhone !== profilePhone) {
        res.status(400).json({
          error: 'The phone number does not match your saved profile phone number.',
          reason: 'PHONE_MISMATCH',
        });
        return;
      }
    }

    let amountInr = NPASS_MONTHLY_PRICE_INR;
    let itemTitle = 'N Pass Monthly Membership';
    let storyId: string | undefined;
    let returnPath = itemType === 'npass_monthly' ? '/library' : '/';

    if (itemType === 'story_ticket') {
      const requestedStoryId = typeof req.body?.storyId === 'string' ? req.body.storyId.trim() : '';
      if (!requestedStoryId) {
        res.status(400).json({ error: 'Story ID is required.' });
        return;
      }

      // Always verify authoritative price, accessPolicy, and publicationStatus from Firestore
      // NEVER fall back to stale cached price if Firestore is unavailable.
      const storyLookup = await lookupAuthoritativeStory(
        requestedStoryId,
        extractBearerToken(req),
      );
      if (storyLookup.status === 'unavailable') {
        res.status(503).json({
          error: 'Unable to verify the latest story price from database. Please try again shortly.',
          reason: 'PRICE_VERIFICATION_UNAVAILABLE',
        });
        return;
      }
      if (storyLookup.status === 'not_found') {
        res.status(404).json({ error: 'Requested story was not found.' });
        return;
      }
      const targetStory = storyLookup.story;
      if (!options.skipCloudHydration || options.firestoreStoryFetcherOverride) {
        upsertStoryInLocalCache(targetStory);
      }
      if (targetStory.publicationStatus !== 'published') {
        res.status(400).json({
          error: 'This story is currently unpublished or a draft and cannot be purchased.',
          reason: 'STORY_UNAVAILABLE',
        });
        return;
      }
      if (targetStory.accessPolicy === 'npass_included') {
        res.status(400).json({ error: 'This item is available exclusively via N Pass.' });
        return;
      }
      if (targetStory.ticketPriceInr <= 0) {
        res.status(400).json({ error: 'This story is already free to listen.' });
        return;
      }
      amountInr = targetStory.ticketPriceInr;
      itemTitle = targetStory.title;
      storyId = targetStory.id;
      returnPath = getStoryPath(targetStory);
    }

    if (itemType === 'npass_monthly') {
      if (isSafeReturnPath(requestedReturnPath)) {
        returnPath = requestedReturnPath;
      }
    } else if (
      storyId &&
      isSafeReturnPath(requestedReturnPath) &&
      /^\/(story|series|video|episode)\//.test(requestedReturnPath) &&
      requestedReturnPath.includes(storyId)
    ) {
      returnPath = requestedReturnPath;
    }

    const gatewayCfg = resolveGatewayConfig();
    const liveConnected = Boolean(
      gatewayCfg.enabled && gatewayCfg.keyId && gatewayCfg.keySecret && gatewayCfg.provider !== 'sandbox',
    );

    const order: OrderRecord = {
      orderId: `GK-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      userId: user.id,
      itemType,
      storyId,
      itemTitle,
      language,
      amountInr,
      paymentMethod,
      status: 'PENDING',
      gatewayProvider: gatewayCfg.provider,
      createdAt: new Date().toISOString(),
    };

    if (liveConnected && gatewayCfg.provider === 'cashfree' && amountInr > 0) {
      try {
        const publicBase = resolveOrderReturnBaseUrl(req);
        const returnSeparator = returnPath.includes('?') ? '&' : '?';
        const returnUrl = `${publicBase}${returnPath}${returnSeparator}cf_order_id={order_id}`;
        const cfRes = await createCashfreeOrder({
          keyId: gatewayCfg.keyId,
          keySecret: gatewayCfg.keySecret,
          cashfreeEnv: gatewayCfg.cashfreeEnv,
          orderId: order.orderId,
          amountInr,
          customerId: user.firebaseUid || user.id,
          customerName: user.name,
          customerEmail: user.email,
          customerPhone: profilePhone,
          returnUrl,
          notifyUrl: `${publicBase}/api/cashfree/webhook`,
          orderNote: `Goppo Kahini - ${itemTitle}`,
        });
        order.gatewayOrderId = cfRes.cfOrderId;
        order.paymentSessionId = cfRes.paymentSessionId;
      } catch (err) {
        order.status = 'FAILED';
        order.failureReason = 'CASHFREE_ORDER_CREATION_FAILED';
        state.orders.unshift(order);
        saveState();
        void syncOrderToFirestoreRest(order, user);
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to initialize Cashfree payment session.',
          reason: 'CASHFREE_ORDER_CREATION_FAILED',
          order,
          liveGatewayConnected: true,
          sandboxModeEnabled: SANDBOX_PAYMENT_ALLOWED,
          gatewayProvider: 'cashfree',
        });
        return;
      }
    }

    state.orders.unshift(order);
    saveState();
    void syncOrderToFirestoreRest(order, user);
    res.json({
      order,
      liveGatewayConnected: liveConnected,
      sandboxModeEnabled: SANDBOX_PAYMENT_ALLOWED,
      gatewayProvider: gatewayCfg.provider,
      paymentSessionId: order.paymentSessionId,
      cashfreeMode: gatewayCfg.provider === 'cashfree' ? gatewayCfg.cashfreeEnv : undefined,
    });
  });

  async function grantVerifiedOrderEntitlement(
    order: OrderRecord,
    user: UserProfile,
    opts: { isSandbox: boolean; gatewayPaymentId?: string },
  ): Promise<void> {
    order.status = 'VERIFIED';
    order.failureReason = undefined;
    order.isSandboxVerification = opts.isSandbox;
    order.verifiedAt = new Date().toISOString();

    if (opts.gatewayPaymentId) {
      state.usedGatewayPaymentIds = state.usedGatewayPaymentIds || [];
      if (!state.usedGatewayPaymentIds.includes(opts.gatewayPaymentId)) {
        state.usedGatewayPaymentIds.push(opts.gatewayPaymentId);
      }
    }

    if (order.itemType === 'story_ticket' && order.storyId) {
      user.storyEntitlements = user.storyEntitlements || {};
      const existingEnt = user.storyEntitlements[order.storyId];
      const baseRemaining =
        existingEnt && existingEnt.remainingListens > 0 ? existingEnt.remainingListens : 0;
      const updatedEnt: StoryTicketEntitlement = {
        storyId: order.storyId,
        remainingListens: baseRemaining + MAX_LISTENS_PER_PURCHASE,
        totalListensUsed: existingEnt?.totalListensUsed ?? 0,
        completedEpisodeIdsInCycle: [],
        lastOrderId: order.orderId,
        lastCompletedAt: existingEnt?.lastCompletedAt,
        updatedAt: new Date().toISOString(),
      };
      user.storyEntitlements[order.storyId] = updatedEnt;
      ensureUserEntitlements(user);

      // Affiliate commission creation (server-side only, transactional in Firestore)
      // Only create commission on first eligible Story Ticket purchase by a referred customer.
      // Refresh affiliate records from Firestore so attribution/affiliate lookups are
      // authoritative across multiple Cloud Run instances.
      if (isProdRuntime()) {
        try {
          const fxState = await import('./server/affiliateFirestore.ts');
          const snapshot = await fxState.loadAffiliateStateFromFirestore();
          if (!snapshot) throw new Error('AFFILIATE_STATE_UNAVAILABLE');
          applyAffiliateStateSnapshot(snapshot);
        } catch {
          throw new Error('COMMISSION_PERSISTENCE_FAILED');
        }
      }
      const customerId = user.firebaseUid || user.id;

      // Enforce attribution expiry if configured.
      let attribution = state.affiliateAttributionByCustomer?.[customerId];
      if (attribution) {
        const attrRecord = Object.values(state.affiliateAttributions || {}).find(
          (a: any) => a.customerId === customerId && a.isActive,
        );
        if (attrRecord?.expiresAt && new Date(attrRecord.expiresAt).getTime() < Date.now()) {
          attribution = undefined;
        }
      }
      if (attribution) {
        const affiliate = state.affiliates?.[attribution];
        const aff = affiliate || Object.values(state.affiliates || {}).find(
          (a) => a.affiliateId === attribution,
        );

        if (aff && aff.status === 'active') {
          const selfReferral = aff.userId === user.id || aff.firebaseUid === customerId;
          const selfReferralPrevented = state.affiliateSettings?.selfReferralPrevention !== false;

          if (!selfReferral || !selfReferralPrevented) {
            const existingCommissions = Object.values(state.affiliateCommissions || {}).filter(
              (c) => c.customerId === customerId,
            );

            if (existingCommissions.length === 0) {
              // Authoritative ticket price from order (server-verified)
              const ticketPrice = order.amountInr;
              const commissionRate = aff.commissionRate || state.affiliateSettings?.commissionRate || 15;
              const commissionAmount = Math.round((ticketPrice * commissionRate) / 100 * 100) / 100;
              const now = new Date().toISOString();
              // Deterministic id => webhook retries are idempotent
              const safeOrderId = String(order.orderId).replace(/[^a-zA-Z0-9_-]/g, '_');
              const commissionId = `affcomm_${safeOrderId}`;
              const commission: import('./server/affiliateTypes.ts').AffiliateCommission = {
                id: commissionId,
                affiliateId: aff.affiliateId,
                customerId,
                orderId: order.orderId,
                storyId: order.storyId,
                ticketPrice,
                commissionRate,
                commissionAmount,
                currency: 'INR',
                paymentVerified: true,
                paymentVerifiedAt: order.verifiedAt || now,
                status: 'pending',
                refundStatus: 'none',
                statusHistory: [
                  {
                    status: 'pending',
                    at: now,
                    by: 'system (verified payment)',
                    note: 'Commission created after verified eligible payment',
                  },
                ],
                createdAt: now,
                updatedAt: now,
              };

              const link = Object.values(state.affiliateLinks || {}).find(
                (l) => l.affiliateId === aff.affiliateId && l.storyId === order.storyId,
              );

              let persistOk = true;
              let createdInTx = true;
              try {
                const fx = await import('./server/affiliateFirestore.ts');
                const txResult = await fx.createCommissionTx({
                  commissionId,
                  commission,
                  affiliateId: aff.affiliateId,
                  customerId,
                  commissionAmount,
                  linkId: link?.id,
                });
                if (txResult.ok) {
                  createdInTx = txResult.created;
                } else if (fx.isProductionRuntime()) {
                  persistOk = false;
                  console.error('[Affiliate] Commission transaction failed in production:', txResult.reason);
                }
              } catch (err) {
                const fxProd = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE || process.env.CLOUD_RUN_JOB);
                if (fxProd) {
                  persistOk = false;
                  console.error('[Affiliate] Commission persistence error:', err);
                }
              }

              if (!persistOk) {
                throw new Error('COMMISSION_PERSISTENCE_FAILED');
              }

              // Update in-memory cache only if the transaction created (or dev fallback)
              if (createdInTx) {
                state.affiliateCommissions = state.affiliateCommissions || {};
                state.affiliateCommissions[commissionId] = commission;
                aff.totalSales += 1;
                aff.totalCommissionEarned += commissionAmount;
                aff.totalCommissionPending += commissionAmount;
                aff.updatedAt = now;
                if (link) {
                  link.conversions += 1;
                  link.updatedAt = now;
                }
                saveState();
              }
            }
          }
        }
      }
    } else if (order.itemType === 'npass_monthly') {
      const now = new Date();
      const renews = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      user.membership = {
        planId: 'npass_monthly_9',
        priceInr: NPASS_MONTHLY_PRICE_INR,
        status: 'ACTIVE',
        activatedAt: now.toISOString(),
        renewsAt: renews.toISOString(),
        verifiedOrderId: order.orderId,
        isSandboxVerification: opts.isSandbox,
      };
    }

    saveState();
    void syncOrderToFirestoreRest(order, user).then((ok) => {
      if (!ok && IS_PRODUCTION && !IS_TEST_HARNESS) {
        console.error(
          `[PERSISTENCE_WARNING] Verified order ${order.orderId} failed to sync to Firestore. Check Cloud Run service account IAM (roles/datastore.user).`,
        );
      }
    });
    if (order.itemType === 'story_ticket' && order.storyId && user.storyEntitlements?.[order.storyId]) {
      void syncEntitlementToFirestoreRest(user, user.storyEntitlements[order.storyId]).then((ok) => {
        if (!ok && IS_PRODUCTION && !IS_TEST_HARNESS) {
          console.error(
            `[PERSISTENCE_WARNING] Entitlement for order ${order.orderId} failed to sync to Firestore. Check Cloud Run service account IAM (roles/datastore.user).`,
          );
        }
      });
    }
  }

  app.post('/api/orders/:orderId/verify', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const orderLookup = await lookupAuthoritativeOrder(req.params.orderId, user);
    if (orderLookup.status === 'unavailable') {
      res.status(503).json({
        verified: false,
        reason: 'ORDER_LOOKUP_UNAVAILABLE',
        error: 'Unable to retrieve order status from database. Please try again shortly.',
      });
      return;
    }
    if (orderLookup.status === 'not_found') {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const order = orderLookup.order;

    // Strict Idempotency: an already VERIFIED order must never grant duplicate listens
    if (order.status === 'VERIFIED') {
      res.json({
        verified: true,
        alreadyVerified: true,
        order,
        user,
        orders: state.orders.filter((o) => o.userId === user.id),
      });
      return;
    }

    const gatewayCfg = resolveGatewayConfig();
    const liveConnected = Boolean(
      gatewayCfg.enabled && gatewayCfg.keyId && gatewayCfg.keySecret && gatewayCfg.provider !== 'sandbox',
    );

    if (!liveConnected || !gatewayCfg.keySecret) {
      if (order.status === 'PENDING') {
        order.status = 'FAILED';
        order.failureReason = 'LIVE_GATEWAY_NOT_AUTHORIZED';
        saveState();
      }
      res.status(503).json({
        verified: false,
        reason: 'LIVE_GATEWAY_NOT_AUTHORIZED',
        order,
        orders: state.orders.filter((o) => o.userId === user.id),
      });
      return;
    }

    // Cashfree Server-to-Server PG Order & Payment Verification
    if (gatewayCfg.provider === 'cashfree') {
      try {
        const cfOrder = await fetchCashfreeOrderStatus({
          keyId: gatewayCfg.keyId,
          keySecret: gatewayCfg.keySecret,
          cashfreeEnv: gatewayCfg.cashfreeEnv,
          orderId: order.orderId,
        });

        const cfStatus = String(cfOrder.order_status || '').toUpperCase();
        if (cfStatus !== 'PAID') {
          if (cfStatus === 'ACTIVE') {
            res.status(402).json({
              verified: false,
              reason: 'PAYMENT_NOT_COMPLETED',
              gatewayStatus: cfStatus,
              order,
              orders: state.orders.filter((o) => o.userId === user.id),
            });
            return;
          }
          order.status = 'FAILED';
          order.failureReason = `CASHFREE_STATUS_${cfStatus || 'UNKNOWN'}`;
          saveState();
          void syncOrderToFirestoreRest(order, user);
          res.status(400).json({
            verified: false,
            reason: order.failureReason,
            gatewayStatus: cfStatus,
            order,
            orders: state.orders.filter((o) => o.userId === user.id),
          });
          return;
        }

        const cfCurrency = String(cfOrder.order_currency || '').trim().toUpperCase();
        const cfAmount = Number(cfOrder.order_amount);
        if (cfCurrency !== 'INR' || Number.isNaN(cfAmount) || Math.abs(cfAmount - order.amountInr) > 0.01) {
          order.status = 'FAILED';
          order.failureReason = 'AMOUNT_OR_CURRENCY_MISMATCH';
          saveState();
          void syncOrderToFirestoreRest(order, user);
          res.status(400).json({
            verified: false,
            reason: 'AMOUNT_OR_CURRENCY_MISMATCH',
            order,
            orders: state.orders.filter((o) => o.userId === user.id),
          });
          return;
        }

        const payments = await fetchCashfreeOrderPayments({
          keyId: gatewayCfg.keyId,
          keySecret: gatewayCfg.keySecret,
          cashfreeEnv: gatewayCfg.cashfreeEnv,
          orderId: order.orderId,
        });
        const paidTx = payments.find(
          (p) => String(p.payment_status || '').toUpperCase() === 'SUCCESS',
        );
        if (payments.length > 0 && !paidTx) {
          res.status(402).json({
            verified: false,
            reason: 'PAYMENT_NOT_COMPLETED',
            gatewayStatus: cfStatus,
            order,
            orders: state.orders.filter((o) => o.userId === user.id),
          });
          return;
        }
        if (paidTx) {
          const txCurrency = String(paidTx.payment_currency || 'INR').trim().toUpperCase();
          const txAmount = Number(paidTx.payment_amount ?? order.amountInr);
          if (txCurrency !== 'INR' || Number.isNaN(txAmount) || Math.abs(txAmount - order.amountInr) > 0.01) {
            order.status = 'FAILED';
            order.failureReason = 'AMOUNT_OR_CURRENCY_MISMATCH';
            saveState();
            void syncOrderToFirestoreRest(order, user);
            res.status(400).json({
              verified: false,
              reason: 'AMOUNT_OR_CURRENCY_MISMATCH',
              order,
              orders: state.orders.filter((o) => o.userId === user.id),
            });
            return;
          }
        }
        const cfPaymentId = paidTx?.cf_payment_id
          ? `cf_pay_${String(paidTx.cf_payment_id)}`
          : `cf_ord_${String(cfOrder.cf_order_id || order.orderId)}`;

        if (state.usedGatewayPaymentIds?.includes(cfPaymentId)) {
          res.status(409).json({
            verified: false,
            reason: 'DUPLICATE_PAYMENT_ID',
            order,
            orders: state.orders.filter((o) => o.userId === user.id),
          });
          return;
        }

        try {
          migrateAnonymousAttribution(req.headers?.cookie, user);
          await grantVerifiedOrderEntitlement(order, user, {
            isSandbox: false,
            gatewayPaymentId: cfPaymentId,
          });
        } catch {
          res.status(500).json({ verified: false, reason: 'COMMISSION_PERSISTENCE_FAILED', error: 'Payment verified but commission could not be saved. Please retry.' });
          return;
        }
        res.json({
          verified: true,
          order,
          user,
          orders: state.orders.filter((o) => o.userId === user.id),
        });
        return;
      } catch (err) {
        res.status(502).json({
          verified: false,
          reason: 'CASHFREE_VERIFY_ERROR',
          error: err instanceof Error ? err.message : 'Unable to verify Cashfree payment.',
          order,
          orders: state.orders.filter((o) => o.userId === user.id),
        });
        return;
      }
    }

    const gatewayPaymentId =
      typeof req.body?.razorpay_payment_id === 'string'
        ? req.body.razorpay_payment_id.trim()
        : typeof req.body?.gatewayPaymentId === 'string'
          ? req.body.gatewayPaymentId.trim()
          : '';
    const gatewayOrderId =
      typeof req.body?.razorpay_order_id === 'string'
        ? req.body.razorpay_order_id.trim()
        : typeof req.body?.gatewayOrderId === 'string'
          ? req.body.gatewayOrderId.trim()
          : order.orderId;
    const signature =
      typeof req.body?.razorpay_signature === 'string'
        ? req.body.razorpay_signature.trim()
        : typeof req.body?.signature === 'string'
          ? req.body.signature.trim()
          : '';
    const rawCurrency = typeof req.body?.currency === 'string' ? req.body.currency.trim().toUpperCase() : 'INR';
    const rawAmountInr =
      typeof req.body?.amountInr === 'number'
        ? req.body.amountInr
        : typeof req.body?.amountPaise === 'number'
          ? req.body.amountPaise / 100
          : order.amountInr;

    if (!gatewayPaymentId || !signature) {
      order.status = 'FAILED';
      order.failureReason = 'MISSING_GATEWAY_SIGNATURE';
      saveState();
      res.status(400).json({
        verified: false,
        reason: 'MISSING_GATEWAY_SIGNATURE',
        order,
        orders: state.orders.filter((o) => o.userId === user.id),
      });
      return;
    }

    if (rawCurrency !== 'INR' || Math.abs(rawAmountInr - order.amountInr) > 0.01) {
      order.status = 'FAILED';
      order.failureReason = 'AMOUNT_OR_CURRENCY_MISMATCH';
      saveState();
      res.status(400).json({
        verified: false,
        reason: 'AMOUNT_OR_CURRENCY_MISMATCH',
        order,
        orders: state.orders.filter((o) => o.userId === user.id),
      });
      return;
    }

    if (state.usedGatewayPaymentIds?.includes(gatewayPaymentId)) {
      res.status(409).json({
        verified: false,
        reason: 'DUPLICATE_PAYMENT_ID',
        order,
        orders: state.orders.filter((o) => o.userId === user.id),
      });
      return;
    }

    const signatureValid = verifyGatewayPaymentSignature({
      orderId: order.orderId,
      gatewayOrderId,
      gatewayPaymentId,
      signature,
      secret: gatewayCfg.keySecret,
    });
    if (!signatureValid) {
      order.status = 'FAILED';
      order.failureReason = 'INVALID_GATEWAY_SIGNATURE';
      saveState();
      res.status(400).json({
        verified: false,
        reason: 'INVALID_GATEWAY_SIGNATURE',
        order,
        orders: state.orders.filter((o) => o.userId === user.id),
      });
      return;
    }

    try {
      migrateAnonymousAttribution(req.headers?.cookie, user);
      await grantVerifiedOrderEntitlement(order, user, {
        isSandbox: false,
        gatewayPaymentId,
      });
    } catch {
      res.status(500).json({ verified: false, reason: 'COMMISSION_PERSISTENCE_FAILED', error: 'Payment verified but commission could not be saved. Please retry.' });
      return;
    }
    res.json({
      verified: true,
      order,
      user,
      orders: state.orders.filter((o) => o.userId === user.id),
    });
  });

  const handlePaymentWebhook = async (req: Request, res: Response) => {
    try {
      const gatewayCfg = resolveGatewayConfig();
      const liveConnected = Boolean(
        gatewayCfg.enabled && gatewayCfg.keyId && gatewayCfg.keySecret && gatewayCfg.provider !== 'sandbox',
      );
      const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;

      const cfSigHeader = String(req.headers['x-webhook-signature'] || '').trim();
      const cfTimestampHeader = String(req.headers['x-webhook-timestamp'] || '').trim();

      // Cashfree PG Webhook Path (x-webhook-signature + x-webhook-timestamp, Base64 HMAC-SHA256)
      if (cfSigHeader || cfTimestampHeader || req.path === '/api/cashfree/webhook') {
        const cfSecret = (gatewayCfg.webhookSecret || gatewayCfg.keySecret || '').trim();
        if (!liveConnected || !cfSecret) {
          res.status(503).json({ error: 'Cashfree webhook is not configured.' });
          return;
        }
        if (
          !rawBody ||
          !cfSigHeader ||
          !cfTimestampHeader ||
          !verifyCashfreeWebhookSignature({
            rawBody,
            signatureHeader: cfSigHeader,
            timestampHeader: cfTimestampHeader,
            secret: cfSecret,
          })
        ) {
          res.status(401).json({ error: 'Invalid Cashfree webhook signature.' });
          return;
        }

        const cfOrder = req.body?.data?.order;
        const cfPayment = req.body?.data?.payment;
        const eventType = String(req.body?.type || '').toUpperCase();
        const orderId = typeof cfOrder?.order_id === 'string' ? cfOrder.order_id.trim() : '';
        const paymentStatus = String(cfPayment?.payment_status || '').toUpperCase();
        const orderStatus = String(cfOrder?.order_status || '').toUpperCase();

        if (!orderId) {
          // Cashfree Dashboard Test sends a signed sample payload with no order_id.
          // Acknowledge it with 2xx so the endpoint test passes; nothing to apply.
          res.json({ ok: true, ignored: true, reason: 'MISSING_ORDER_ID' });
          return;
        }

        const orderLookup = await lookupAuthoritativeOrder(orderId);
        if (orderLookup.status === 'unavailable') {
          res.status(503).json({ error: 'Order database temporarily unavailable.', reason: 'ORDER_LOOKUP_UNAVAILABLE' });
          return;
        }
        if (orderLookup.status === 'not_found') {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        const order = orderLookup.order;
        const isRefundEvent =
          eventType.includes('REFUND') || paymentStatus === 'REFUND' || paymentStatus === 'REFUNDED';
        // Refund events must still be processed after an order is VERIFIED.
        if (order.status === 'VERIFIED' && !isRefundEvent) {
          res.json({ ok: true, alreadyVerified: true });
          return;
        }

        const isFailureEvent =
          paymentStatus === 'FAILED' ||
          paymentStatus === 'CANCELLED' ||
          paymentStatus === 'USER_DROPPED' ||
          paymentStatus === 'VOID' ||
          orderStatus === 'EXPIRED' ||
          orderStatus === 'TERMINATED' ||
          eventType.includes('FAILED') ||
          eventType.includes('USER_DROPPED');

        // Handle refund events (idempotent transaction)
        if (isRefundEvent) {
          try {
            const fx = await import('./server/affiliateFirestore.ts');
            const txResult = await fx.reverseCommissionTx({
              orderId,
              reversedBy: 'system (refund)',
              reason: 'Payment refunded',
            });
            if (!txResult.ok && fx.isProductionRuntime()) {
              res.status(500).json({ error: 'Refund reversal failed; webhook will retry.', reason: 'REFUND_REVERSAL_FAILED' });
              return;
            }
            const prodRuntime =
              process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE || process.env.CLOUD_RUN_JOB);
            const shouldApplyRefund =
              (txResult.ok && txResult.reversed) ||
              (!prodRuntime && !txResult.ok && txResult.reason === 'FIRESTORE_UNAVAILABLE');
            if (shouldApplyRefund) {
              const commission = Object.values(state.affiliateCommissions || {}).find(
                (c) => c.orderId === orderId,
              );
              if (commission && commission.status !== 'reversed') {
                const previousStatus = commission.status;
                const nowIso = new Date().toISOString();
                const amount = Number(commission.commissionAmount || 0);
                commission.status = 'reversed';
                commission.refundStatus = 'reversed';
                commission.reversedAt = nowIso;
                commission.reversedBy = 'system (refund)';
                commission.reversalReason = 'Payment refunded';
                commission.updatedAt = nowIso;
                if (!Array.isArray(commission.statusHistory)) commission.statusHistory = [];
                commission.statusHistory.push({
                  status: 'reversed',
                  at: nowIso,
                  by: 'system (refund)',
                  note: 'Payment refunded',
                });
                const aff =
                  (commission.affiliateId && state.affiliates?.[commission.affiliateId]) ||
                  Object.values(state.affiliates || {}).find(
                    (a) => a.affiliateId === commission.affiliateId,
                  );
                if (aff) {
                  aff.totalCommissionEarned = Math.max(0, Number(aff.totalCommissionEarned || 0) - amount);
                  if (previousStatus === 'pending') {
                    aff.totalCommissionPending = Math.max(0, Number(aff.totalCommissionPending || 0) - amount);
                  } else if (previousStatus === 'available') {
                    aff.totalCommissionAvailable = Math.max(0, Number(aff.totalCommissionAvailable || 0) - amount);
                  }
                  aff.updatedAt = nowIso;
                }
                saveState();
              }
            }
          } catch (err) {
            const fxProd = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE || process.env.CLOUD_RUN_JOB);
            if (fxProd) {
              res.status(500).json({ error: 'Refund reversal failed; webhook will retry.', reason: 'REFUND_REVERSAL_FAILED' });
              return;
            }
          }
          res.json({ ok: true, refunded: true, orderId: order.orderId });
          return;
        }

        if (isFailureEvent) {
          if (order.status === 'PENDING') {
            order.status = 'FAILED';
            order.failureReason = `CASHFREE_WEBHOOK_${paymentStatus || orderStatus || 'FAILED'}`;
            saveState();
            const ownerUser = resolveOrRecoverOrderOwner(order) || undefined;
            void syncOrderToFirestoreRest(order, ownerUser);
          }
          res.json({ ok: true, failed: true, orderId: order.orderId, status: paymentStatus || orderStatus });
          return;
        }

        if (paymentStatus !== 'SUCCESS' && orderStatus !== 'PAID') {
          res.json({ ok: true, ignored: true, status: paymentStatus || orderStatus || eventType });
          return;
        }

        const currency = String(
          cfPayment?.payment_currency || cfOrder?.order_currency || '',
        )
          .trim()
          .toUpperCase();
        const amountInr = Number(cfPayment?.payment_amount ?? cfOrder?.order_amount);
        if (currency !== 'INR' || Number.isNaN(amountInr) || Math.abs(amountInr - order.amountInr) > 0.01) {
          res.status(400).json({ error: 'Amount or currency mismatch.' });
          return;
        }

        const cfPayId = cfPayment?.cf_payment_id ? `cf_pay_${String(cfPayment.cf_payment_id)}` : '';
        if (cfPayId && state.usedGatewayPaymentIds?.includes(cfPayId)) {
          res.status(409).json({ error: 'Duplicate gateway payment ID.' });
          return;
        }

        const ownerUser = resolveOrRecoverOrderOwner(order);
        if (!ownerUser) {
          res.status(404).json({ error: 'Order owner not found.' });
          return;
        }

        try {
          await grantVerifiedOrderEntitlement(order, ownerUser, {
            isSandbox: false,
            gatewayPaymentId: cfPayId || undefined,
          });
        } catch {
          res.status(500).json({ error: 'Commission persistence failed; webhook will be retried.', reason: 'COMMISSION_PERSISTENCE_FAILED' });
          return;
        }
        res.json({ ok: true, verified: true, orderId: order.orderId });
        return;
      }

      // Standard / Razorpay Hex HMAC Webhook Path
      const webhookSecret = (gatewayCfg.webhookSecret || '').trim();
      if (!liveConnected || !webhookSecret) {
        res.status(503).json({ error: 'Payment gateway webhook is not configured.' });
        return;
      }

      const sigHeader = String(
        req.headers['x-razorpay-signature'] || req.headers['x-gateway-signature'] || '',
      );
      if (!rawBody || !verifyWebhookHmacSignature(rawBody, sigHeader, webhookSecret)) {
        res.status(401).json({ error: 'Invalid webhook signature.' });
        return;
      }

      const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
      const gatewayPaymentId =
        typeof req.body?.gatewayPaymentId === 'string' ? req.body.gatewayPaymentId.trim() : '';
      const currency =
        typeof req.body?.currency === 'string' ? req.body.currency.trim().toUpperCase() : '';
      const amountInr = Number(req.body?.amountInr);

      const orderLookup = await lookupAuthoritativeOrder(orderId);
      if (orderLookup.status === 'unavailable') {
        res.status(503).json({ error: 'Order database temporarily unavailable.', reason: 'ORDER_LOOKUP_UNAVAILABLE' });
        return;
      }
      if (orderLookup.status === 'not_found') {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const order = orderLookup.order;
      if (order.status === 'VERIFIED') {
        res.json({ ok: true, alreadyVerified: true });
        return;
      }
      if (currency !== 'INR' || Number.isNaN(amountInr) || Math.abs(amountInr - order.amountInr) > 0.01) {
        res.status(400).json({ error: 'Amount or currency mismatch.' });
        return;
      }
      if (gatewayPaymentId && state.usedGatewayPaymentIds?.includes(gatewayPaymentId)) {
        res.status(409).json({ error: 'Duplicate gateway payment ID.' });
        return;
      }

      const ownerUser = resolveOrRecoverOrderOwner(order);
      if (!ownerUser) {
        res.status(404).json({ error: 'Order owner not found.' });
        return;
      }

      try {
        await grantVerifiedOrderEntitlement(order, ownerUser, {
          isSandbox: false,
          gatewayPaymentId: gatewayPaymentId || undefined,
        });
      } catch {
        res.status(500).json({ error: 'Commission persistence failed; webhook will be retried.', reason: 'COMMISSION_PERSISTENCE_FAILED' });
        return;
      }
      res.json({ ok: true, verified: true, orderId: order.orderId });
    } catch {
      res.status(500).json({ error: 'Webhook processing error.' });
    }
  };

  // ---------------------------------------------------------------------------
  // AFFILIATE SYSTEM API ENDPOINTS
  // ---------------------------------------------------------------------------

  // Helper: generate cryptographically secure short code
  const generateShortCode = (): string => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[bytes[i] % chars.length];
    }
    return code;
  };

  // Helper: check if user is an active affiliate
  const getActiveAffiliate = (user: UserProfile): import('./server/affiliateTypes.ts').Affiliate | null => {
    if (!state.affiliates) return null;
    const aff = Object.values(state.affiliates).find(
      (a) => a.userId === user.id || a.firebaseUid === (user.firebaseUid || user.id),
    );
    if (!aff || aff.status !== 'active') return null;
    return aff;
  };

  // Helper: check if user is admin
  const isAdminUser = (user: UserProfile | null): boolean => {
    return user?.role === 'admin';
  };

  // Helper: mask sensitive string (show first 2 and last 2 chars)
  const maskSensitive = (value: string): string => {
    if (!value || value.length <= 4) return '****';
    return value.slice(0, 2) + '****' + value.slice(-2);
  };

  // Helper: mask bank account number (show last 4 digits)
  const maskBankAccount = (value: string): string => {
    if (!value || value.length <= 4) return '****';
    return 'XXXX-XXXX-' + value.slice(-4);
  };

  const isProdRuntime = (): boolean =>
    process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE || process.env.CLOUD_RUN_JOB);

  const migrateAnonymousAttribution = (cookieHeader: string | undefined, user: any): void => {
    try {
      const header = cookieHeader || '';
      const match = header.match(/(?:^|;\s*)goppo_aff_vid=([^;]+)/);
      if (!match) return;
      const visitorId = decodeURIComponent(match[1]).trim();
      if (!/^[a-f0-9]{16}$/i.test(visitorId)) return;
      const customerId = user?.firebaseUid || user?.id;
      if (!customerId) return;
      if (state.affiliateAttributionByCustomer?.[customerId]) return;
      const anonCustomerId = `anon_${visitorId}`;
      const anonAffiliateId = state.affiliateAttributionByCustomer?.[anonCustomerId];
      if (!anonAffiliateId) return;
      const anonRecord = Object.values(state.affiliateAttributions || {}).find(
        (a: any) => a.customerId === anonCustomerId && a.isActive,
      );
      if (!anonRecord) return;
      if (anonRecord.expiresAt && new Date(anonRecord.expiresAt).getTime() < Date.now()) return;
      const affiliate = Object.values(state.affiliates || {}).find(
        (a: any) => a.affiliateId === anonAffiliateId,
      );
      if (!affiliate || affiliate.status !== 'active') return;
      if (state.affiliateSettings?.selfReferralPrevention !== false) {
        if (affiliate.userId === user.id || affiliate.firebaseUid === customerId) return;
      }
      const attrId = `affattr_${crypto.randomBytes(8).toString('hex')}`;
      const attribution: any = {
        id: attrId,
        customerId,
        firebaseUid: user.firebaseUid,
        affiliateId: affiliate.affiliateId,
        shortCode: anonRecord.shortCode,
        storyId: anonRecord.storyId,
        attributedAt: new Date().toISOString(),
        expiresAt: anonRecord.expiresAt,
        isActive: true,
      };
      state.affiliateAttributions = state.affiliateAttributions || {};
      state.affiliateAttributions[attrId] = attribution;
      if (anonRecord.id && state.affiliateAttributions[anonRecord.id]) {
        state.affiliateAttributions[anonRecord.id].isActive = false;
      }
      state.affiliateAttributionByCustomer = state.affiliateAttributionByCustomer || {};
      state.affiliateAttributionByCustomer[customerId] = affiliate.affiliateId;
      saveState();
    } catch {
      // Best-effort.
    }
  };

  const applyAffiliateStateSnapshot = (snapshot: Record<string, any>) => {
    state.affiliateApplications = snapshot.affiliateApplications || {};
    state.affiliates = snapshot.affiliates || {};
    state.affiliateLinks = snapshot.affiliateLinks || {};
    state.affiliateClicks = Array.isArray(snapshot.affiliateClicks) ? snapshot.affiliateClicks : [];
    state.affiliateAttributions = snapshot.affiliateAttributions || {};
    state.affiliateCommissions = snapshot.affiliateCommissions || {};
    state.affiliateWithdrawals = snapshot.affiliateWithdrawals || {};
    state.affiliatePaymentDetails = snapshot.affiliatePaymentDetails || {};
    state.affiliateSettings = snapshot.affiliateSettings || {
      commissionRate: 15,
      minimumWithdrawalAmount: null,
      commissionClearanceDays: null,
      attributionStorageStrategy: 'server_session',
      selfReferralPrevention: true,
    };
    state.affiliateShortCodeIndex = snapshot.affiliateShortCodeIndex || {};
    state.affiliateAttributionByCustomer = snapshot.affiliateAttributionByCustomer || {};
  };

  /**
   * In production, reload affiliate records from Firestore for every request.
   * Firestore is authoritative across all Cloud Run instances. The in-memory
   * state is only a development/test fallback.
   */
  const hydrateAffiliateStateFromFirestore = async (): Promise<boolean> => {
    if (!isProdRuntime()) return true;
    try {
      const m = await import('./server/affiliateFirestore.ts');
      const snapshot = await m.loadAffiliateStateFromFirestore();
      if (!snapshot) return false;
      applyAffiliateStateSnapshot(snapshot);
      return true;
    } catch {
      return false;
    }
  };

  // Commission lifecycle: pending -> available (admin manual or configured clearance rule)
  // or pending/available -> reversed on refund. Default is manual only (no invented wait period).
  const applyCommissionClearedToState = (
    commissionId: string,
    clearedAt: string,
    clearedBy: string,
    note?: string,
  ): boolean => {
    const local = state.affiliateCommissions?.[commissionId];
    if (!local || local.status !== 'pending') return false;
    const amount = Number(local.commissionAmount || 0);
    local.status = 'available';
    local.availableAt = clearedAt;
    local.updatedAt = clearedAt;
    if (!Array.isArray(local.statusHistory)) local.statusHistory = [];
    local.statusHistory.push({
      status: 'available',
      at: clearedAt,
      by: clearedBy,
      ...(note ? { note } : {}),
    });
    const aff =
      (local.affiliateId && state.affiliates?.[local.affiliateId]) ||
      Object.values(state.affiliates || {}).find((a) => a.affiliateId === local.affiliateId);
    if (aff) {
      aff.totalCommissionPending = Math.max(0, Number(aff.totalCommissionPending || 0) - amount);
      aff.totalCommissionAvailable = Number(aff.totalCommissionAvailable || 0) + amount;
      aff.updatedAt = clearedAt;
    }
    saveState();
    return true;
  };

  const clearCommissionInMemory = (
    commissionId: string,
    clearedBy: string,
    manual: boolean,
  ): { ok: boolean; status?: number; error?: string; commission?: any } => {
    const commission = state.affiliateCommissions?.[commissionId];
    if (!commission) return { ok: false, status: 404, error: 'Commission not found.' };
    if (commission.status !== 'pending') {
      return { ok: false, status: 409, error: `Commission is already ${commission.status}.` };
    }
    if (commission.reversedAt || commission.refundStatus === 'reversed') {
      return { ok: false, status: 409, error: 'Commission is reversed and cannot be cleared.' };
    }
    if (!manual) {
      const days = Number(state.affiliateSettings?.commissionClearanceDays || 0);
      if (!Number.isFinite(days) || days <= 0) {
        return { ok: false, status: 409, error: 'Automatic commission clearance is not configured.' };
      }
      const baseMs = Date.parse(commission.paymentVerifiedAt || commission.createdAt || '');
      if (!Number.isFinite(baseMs) || Date.now() < baseMs + days * 24 * 60 * 60 * 1000) {
        return { ok: false, status: 409, error: 'Commission is not yet eligible for clearance.' };
      }
    }
    const nowIso = new Date().toISOString();
    const note = manual
      ? 'Manual admin clearance'
      : `Auto clearance after ${state.affiliateSettings?.commissionClearanceDays} day(s)`;
    applyCommissionClearedToState(commissionId, nowIso, clearedBy, note);
    return { ok: true, commission: state.affiliateCommissions?.[commissionId] };
  };

  const processDueCommissionClearance = async (): Promise<{
    ok: boolean;
    cleared: number;
    reason?: string;
  }> => {
    // Read authoritative settings from Firestore in production before applying the rule.
    try {
      const fxSettingsMod = await import('./server/affiliateFirestore.ts');
      const fsSettings = await fxSettingsMod.getAffiliateSettingsFromFirestore();
      if (fsSettings.ok && fsSettings.settings) {
        state.affiliateSettings = {
          ...(state.affiliateSettings || {}),
          ...fsSettings.settings,
        } as any;
      } else if (!fsSettings.ok && isProdRuntime()) {
        return { ok: false, cleared: 0, reason: fsSettings.reason || 'SETTINGS_UNAVAILABLE' };
      }
    } catch {
      if (isProdRuntime()) return { ok: false, cleared: 0, reason: 'SETTINGS_UNAVAILABLE' };
    }

    const daysRaw = state.affiliateSettings?.commissionClearanceDays;
    const days = typeof daysRaw === 'number' ? daysRaw : null;
    if (days === null || !Number.isFinite(days) || days <= 0) {
      return { ok: true, cleared: 0 };
    }
    const nowIso = new Date().toISOString();
    try {
      const fx = await import('./server/affiliateFirestore.ts');
      const res = await fx.processDueCommissions(days, nowIso);
      if (res.ok) {
        for (const item of res.cleared) {
          applyCommissionClearedToState(
            item.id,
            nowIso,
            'system (clearance rule)',
            `Auto clearance after ${days} day(s)`,
          );
        }
        return { ok: true, cleared: res.cleared.length };
      }
      if (isProdRuntime()) return { ok: false, cleared: 0, reason: res.reason || 'CLEARANCE_FAILED' };
    } catch (err) {
      if (isProdRuntime()) {
        return { ok: false, cleared: 0, reason: 'CLEARANCE_FAILED' };
      }
    }
    // Dev/test fallback when Firestore is unavailable.
    let cleared = 0;
    const nowMs = Date.parse(nowIso);
    for (const c of Object.values(state.affiliateCommissions || {})) {
      if (!c || c.status !== 'pending') continue;
      if (c.reversedAt || c.refundStatus === 'reversed') continue;
      const baseMs = Date.parse(c.paymentVerifiedAt || c.createdAt || '');
      if (!Number.isFinite(baseMs) || nowMs < baseMs + days * 24 * 60 * 60 * 1000) continue;
      if (
        applyCommissionClearedToState(
          c.id,
          nowIso,
          'system (clearance rule)',
          `Auto clearance after ${days} day(s)`,
        )
      ) {
        cleared += 1;
      }
    }
    return { ok: true, cleared };
  };

  // Helper: encrypt sensitive payment field at rest (AES-256-GCM)
  const encryptField = (value: string): string => {
    if (!value) return '';
    const key = getAffiliateEncryptionKeySync();
    const keyBuf = crypto.createHash('sha256').update(key).digest();
    const iv = crypto.randomBytes(12); // 96-bit IV for GCM
    const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, iv);
    let encrypted = cipher.update(value, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const authTag = cipher.getAuthTag();
    // Format: gcm:<iv>:<authTag>:<ciphertext>
    return 'gcm:' + iv.toString('hex') + ':' + authTag.toString('hex') + ':' + encrypted;
  };

  // Helper: decrypt sensitive payment field at rest (supports GCM and legacy CBC)
  const decryptField = (value: string): string => {
    if (!value) return value;
    const key = getAffiliateEncryptionKeySync();
    const keyBuf = crypto.createHash('sha256').update(key).digest();

    // GCM format: gcm:<iv>:<authTag>:<ciphertext>
    if (value.startsWith('gcm:')) {
      try {
        const parts = value.split(':');
        if (parts.length !== 4 || parts[1].length !== 24 || parts[2].length !== 32) return '';
        const iv = Buffer.from(parts[1], 'hex');
        const authTag = Buffer.from(parts[2], 'hex');
        const encrypted = parts[3];
        const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, iv);
        decipher.setAuthTag(authTag);
        let decrypted = decipher.update(encrypted, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
      } catch {
        // Tampered or invalid ciphertext
        return '';
      }
    }

    // Legacy CBC format: <iv>:<ciphertext>
    if (value.includes(':') && !value.startsWith('gcm:')) {
      try {
        const parts = value.split(':');
        if (parts.length !== 2 || parts[0].length !== 32) return '';
        const iv = Buffer.from(parts[0], 'hex');
        const encrypted = parts[1];
        const decipher = crypto.createDecipheriv('aes-256-cbc', keyBuf, iv);
        let decrypted = decipher.update(encrypted, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
      } catch {
        return '';
      }
    }

    return value;
  };

  const encryptWithdrawalPayoutFields = (withdrawal: any) => ({
    ...withdrawal,
    upiId: withdrawal.upiId ? encryptField(String(withdrawal.upiId)) : undefined,
    bankDetails: withdrawal.bankDetails
      ? {
          ...withdrawal.bankDetails,
          accountNumber: withdrawal.bankDetails.accountNumber
            ? encryptField(String(withdrawal.bankDetails.accountNumber))
            : undefined,
          ifscCode: withdrawal.bankDetails.ifscCode
            ? encryptField(String(withdrawal.bankDetails.ifscCode))
            : undefined,
        }
      : undefined,
  });

  const decryptStoredWithdrawal = (withdrawal: any) => ({
    ...withdrawal,
    upiId: withdrawal.upiId ? decryptField(String(withdrawal.upiId)) : undefined,
    bankDetails: withdrawal.bankDetails
      ? {
          accountHolderName: withdrawal.bankDetails.accountHolderName,
          accountNumber: withdrawal.bankDetails.accountNumber
            ? decryptField(String(withdrawal.bankDetails.accountNumber))
            : undefined,
          ifscCode: withdrawal.bankDetails.ifscCode
            ? decryptField(String(withdrawal.bankDetails.ifscCode))
            : undefined,
          bankName: withdrawal.bankDetails.bankName,
        }
      : undefined,
  });

  const maskWithdrawalForAffiliate = (withdrawal: any) => {
    const decrypted = decryptStoredWithdrawal(withdrawal);
    return {
      ...decrypted,
      upiId: decrypted.upiId ? maskSensitive(decrypted.upiId) : undefined,
      bankDetails: decrypted.bankDetails
        ? {
            accountHolderName: decrypted.bankDetails.accountHolderName,
            accountNumber: decrypted.bankDetails.accountNumber
              ? maskBankAccount(decrypted.bankDetails.accountNumber)
              : undefined,
            ifscCode: decrypted.bankDetails.ifscCode,
            bankName: decrypted.bankDetails.bankName,
          }
        : undefined,
    };
  };

  const maskStoredPaymentDetails = (details: any) => {
    const decryptedUpi = details.upiId ? decryptField(details.upiId) : undefined;
    const decryptedAccount = details.bankDetails?.accountNumber
      ? decryptField(details.bankDetails.accountNumber)
      : undefined;
    const decryptedIfsc = details.bankDetails?.ifscCode
      ? decryptField(details.bankDetails.ifscCode)
      : undefined;
    return {
      ...details,
      upiId: decryptedUpi ? maskSensitive(decryptedUpi) : undefined,
      bankDetails: details.bankDetails
        ? {
            accountHolderName: details.bankDetails.accountHolderName,
            accountNumber: decryptedAccount ? maskBankAccount(decryptedAccount) : undefined,
            ifscCode: decryptedIfsc,
            bankName: details.bankDetails.bankName,
          }
        : undefined,
    };
  };

  const clearPaymentDetailsScopeForAffiliate = async (
    affiliateId: string,
    rawScope: unknown,
  ): Promise<{
    ok: boolean;
    status: number;
    cleared?: 'upi' | 'bank' | 'all';
    paymentDetails?: any;
    error?: string;
  }> => {
    let scope: 'upi' | 'bank' | 'all';
    if (rawScope === undefined || rawScope === null || rawScope === '') {
      scope = 'all';
    } else if (rawScope === 'upi' || rawScope === 'bank' || rawScope === 'all') {
      scope = rawScope;
    } else {
      return { ok: false, status: 400, error: 'Invalid clear scope. Use upi, bank, or all.' };
    }

    const existing = state.affiliatePaymentDetails?.[affiliateId];
    if (!existing) {
      return { ok: true, status: 200, cleared: scope, paymentDetails: null };
    }

    const now = new Date().toISOString();
    let next: any = existing;
    if (scope === 'all') {
      next = null;
    } else if (scope === 'upi') {
      const bankDetails =
        existing.bankDetails && existing.bankDetails.accountNumber
          ? existing.bankDetails
          : undefined;
      next = bankDetails
        ? {
            ...existing,
            upiId: undefined,
            bankDetails,
            payoutMethod: 'bank_transfer',
            updatedAt: now,
          }
        : null;
    } else {
      const upiId = existing.upiId;
      next = upiId
        ? {
            ...existing,
            upiId,
            bankDetails: undefined,
            payoutMethod: 'upi',
            updatedAt: now,
          }
        : null;
    }

    // Validate the resulting state before saving.
    if (next) {
      const hasUpi = Boolean(next.upiId);
      const hasBank = Boolean(next.bankDetails?.accountNumber);
      if (!hasUpi && !hasBank) {
        next = null;
      } else {
        if (next.payoutMethod === 'upi' && !hasUpi) next.payoutMethod = 'bank_transfer';
        if (next.payoutMethod === 'bank_transfer' && !hasBank) next.payoutMethod = 'upi';
        if (next.payoutMethod !== 'upi' && next.payoutMethod !== 'bank_transfer') {
          return { ok: false, status: 400, error: 'Payment details are incomplete.' };
        }
      }
    }

    // Persist to Firestore first (authoritative in production).
    try {
      const m = await import('./server/affiliateFirestore.ts');
      const persisted = next
        ? await m.saveAffiliateDoc('affiliatePaymentDetails', affiliateId, next)
        : await m.deleteAffiliateDoc('affiliatePaymentDetails', affiliateId);
      if (!persisted && isProdRuntime()) {
        return { ok: false, status: 500, error: 'Failed to persist payment details to database.' };
      }
    } catch {
      if (isProdRuntime()) {
        return { ok: false, status: 500, error: 'Failed to persist payment details to database.' };
      }
    }

    state.affiliatePaymentDetails = state.affiliatePaymentDetails || {};
    if (next) state.affiliatePaymentDetails[affiliateId] = next;
    else delete state.affiliatePaymentDetails[affiliateId];
    saveState();

    return {
      ok: true,
      status: 200,
      cleared: scope,
      paymentDetails: next ? maskStoredPaymentDetails(next) : null,
    };
  };

  const ensureAffiliateStateFresh = async (res: Response): Promise<boolean> => {
    if (await hydrateAffiliateStateFromFirestore()) return true;
    res.status(500).json({
      error: 'Affiliate data is temporarily unavailable. Please try again.',
    });
    return false;
  };

  // GET /api/affiliate/settings - public affiliate settings
  app.get('/api/affiliate/settings', async (_req: Request, res: Response) => {
    if (!(await ensureAffiliateStateFresh(res))) return;
    const settings = state.affiliateSettings || {
      commissionRate: 15,
      minimumWithdrawalAmount: null,
      commissionClearanceDays: null,
      attributionStorageStrategy: 'server_session',
      selfReferralPrevention: true,
    };
    res.json({
      commissionRate: settings.commissionRate,
      minimumWithdrawalAmount: settings.minimumWithdrawalAmount,
      commissionClearanceDays: settings.commissionClearanceDays ?? null,
      selfReferralPrevention: settings.selfReferralPrevention,
    });
  });

  // POST /api/affiliate/apply - submit affiliate application
  app.post('/api/affiliate/apply', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    // Check for existing application
    const existingApp = Object.values(state.affiliateApplications || {}).find(
      (app) => app.userId === user.id || app.firebaseUid === (user.firebaseUid || user.id),
    );
    if (existingApp) {
      res.status(409).json({
        error: 'Application already exists.',
        application: existingApp,
      });
      return;
    }

    // Check if already an affiliate
    const existingAffiliate = Object.values(state.affiliates || {}).find(
      (a) => a.userId === user.id,
    );
    if (existingAffiliate) {
      res.status(409).json({ error: 'Already an affiliate.', affiliate: existingAffiliate });
      return;
    }

    const termsAccepted = Boolean(req.body?.termsAccepted);
    if (!termsAccepted) {
      res.status(400).json({ error: 'Terms must be accepted.' });
      return;
    }

    const now = new Date().toISOString();
    // Deterministic per-user id makes concurrent duplicate applications conflict
    // on the same document inside the Firestore transaction.
    const appId = `affapp_${crypto.createHash('sha256').update(`application:${user.id}`).digest('hex').slice(0, 16)}`;
    const application: import('./server/affiliateTypes.ts').AffiliateApplication = {
      id: appId,
      userId: user.id,
      firebaseUid: user.firebaseUid || user.id,
      displayName:
        typeof req.body?.fullName === 'string' && req.body.fullName.trim()
          ? req.body.fullName.trim()
          : user.name,
      email: user.email,
      phone: typeof req.body?.phone === 'string' ? req.body.phone.trim() : undefined,
      preferredLanguage: req.body?.preferredLanguage === 'hi' ? 'hi' : 'bn',
      socialDetails:
        typeof req.body?.socialDetails === 'string' ? req.body.socialDetails.trim() : undefined,
      status: 'pending',
      termsAccepted: true,
      termsAcceptedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    // Transactional duplicate check + insert in production.
    try {
      const m = await import('./server/affiliateFirestore.ts');
      const txResult = await m.createAffiliateApplicationTx({
        application,
        userId: user.id,
        firebaseUid: user.firebaseUid || user.id,
      });
      if (txResult.ok && txResult.created) {
        state.affiliateApplications = state.affiliateApplications || {};
        state.affiliateApplications[appId] = application;
        saveState();
        res.status(201).json({ ok: true, application });
        return;
      }
      if (txResult.ok && !txResult.created) {
        if (txResult.reason === 'ALREADY_AFFILIATE') {
          res.status(409).json({ error: 'Already an affiliate.' });
        } else {
          res.status(409).json({ error: 'Application already exists.' });
        }
        return;
      }
      if (m.isProductionRuntime()) {
        res.status(500).json({ error: 'Failed to persist application to database.' });
        return;
      }
    } catch {
      if (isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist application to database.' });
        return;
      }
    }

    // Development/test fallback when Firestore is unavailable.
    state.affiliateApplications = state.affiliateApplications || {};
    state.affiliateApplications[appId] = application;
    saveState();
    res.status(201).json({ ok: true, application });
  });

  // GET /api/affiliate/application - get current user's application status
  app.get('/api/affiliate/application', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const application = Object.values(state.affiliateApplications || {}).find(
      (app) => app.userId === user.id || app.firebaseUid === (user.firebaseUid || user.id),
    );

    const affiliate = Object.values(state.affiliates || {}).find(
      (a) => a.userId === user.id,
    );

    res.json({
      application: application || null,
      affiliate: affiliate || null,
      isAffiliate: Boolean(affiliate && affiliate.status === 'active'),
    });
  });

  // POST /api/affiliate/profile - update non-financial profile fields
  app.post('/api/affiliate/profile', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const affiliate = getActiveAffiliate(user);
    if (!affiliate) {
      res.status(403).json({ error: 'Active affiliate account required.' });
      return;
    }

    const fullName =
      typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : affiliate.displayName;
    if (fullName.length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }

    const rawMobile = typeof req.body?.mobile === 'string' ? req.body.mobile.replace(/\D/g, '') : '';
    if (rawMobile && rawMobile.length < 10) {
      res.status(400).json({ error: 'Valid mobile number is required.' });
      return;
    }
    const preferredLanguage = req.body?.preferredLanguage === 'hi' ? 'hi' : 'bn';
    const socialDetails =
      typeof req.body?.socialDetails === 'string'
        ? req.body.socialDetails.trim().slice(0, 500)
        : affiliate.socialDetails || '';
    const now = new Date().toISOString();

    const application = Object.values(state.affiliateApplications || {}).find(
      (app) => app.id === affiliate.applicationId || app.userId === affiliate.userId,
    );

    const updatedAffiliate = {
      ...affiliate,
      displayName: fullName,
      phone: rawMobile ? rawMobile.slice(-15) : affiliate.phone,
      preferredLanguage,
      socialDetails,
      updatedAt: now,
    };
    const updatedApplication = application
      ? {
          ...application,
          displayName: fullName,
          phone: rawMobile ? rawMobile.slice(-15) : application.phone,
          preferredLanguage,
          socialDetails,
          updatedAt: now,
        }
      : undefined;

    // Atomically persist both docs before changing local state.
    try {
      const m = await import('./server/affiliateFirestore.ts');
      const writes: Array<{ collection: string; docId: string; data: any }> = [
        { collection: 'affiliates', docId: affiliate.affiliateId, data: updatedAffiliate },
      ];
      if (updatedApplication) {
        writes.push({
          collection: 'affiliateApplications',
          docId: updatedApplication.id,
          data: updatedApplication,
        });
      }
      const ok = await m.saveAffiliateDocsAtomically(writes);
      if (!ok && isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist profile to database.' });
        return;
      }
    } catch {
      if (isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist profile to database.' });
        return;
      }
    }

    Object.assign(affiliate, updatedAffiliate);
    if (application && updatedApplication) Object.assign(application, updatedApplication);
    saveState();
    res.json({ ok: true, affiliate: updatedAffiliate, application: updatedApplication || null });
  });

  // POST /api/affiliate/links - create a story-specific referral link
  app.post('/api/affiliate/links', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const affiliate = getActiveAffiliate(user);
    if (!affiliate) {
      res.status(403).json({ error: 'Active affiliate account required.' });
      return;
    }

    const storyId = typeof req.body?.storyId === 'string' ? req.body.storyId.trim() : '';
    if (!storyId) {
      res.status(400).json({ error: 'Story ID is required.' });
      return;
    }

    // Verify story exists and is published
    const story = state.stories.find((s) => s.id === storyId && s.publicationStatus === 'published');
    if (!story) {
      res.status(404).json({ error: 'Published story not found.' });
      return;
    }

    // Generate unique short code
    let shortCode = '';
    let attempts = 0;
    while (attempts < 10) {
      const candidate = generateShortCode();
      if (!state.affiliateShortCodeIndex?.[candidate]) {
        shortCode = candidate;
        break;
      }
      attempts++;
    }
    if (!shortCode) {
      res.status(500).json({ error: 'Unable to generate unique short code.' });
      return;
    }

    const now = new Date().toISOString();
    const linkId = `afflink_${crypto.randomBytes(8).toString('hex')}`;
    const link: import('./server/affiliateTypes.ts').AffiliateLink = {
      id: linkId,
      affiliateId: affiliate.affiliateId,
      storyId,
      shortCode,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      createdBy: user.id,
      clicks: 0,
      uniqueClicks: 0,
      conversions: 0,
    };

    // Await Firestore persistence before changing local state.
    try {
      const m = await import('./server/affiliateFirestore.ts');
      const ok = await m.saveAffiliateDoc('affiliateLinks', linkId, link);
      if (!ok && isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist link to database.' });
        return;
      }
    } catch {
      if (isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist link to database.' });
        return;
      }
    }

    state.affiliateLinks = state.affiliateLinks || {};
    state.affiliateLinks[linkId] = link;
    state.affiliateShortCodeIndex = state.affiliateShortCodeIndex || {};
    state.affiliateShortCodeIndex[shortCode] = linkId;
    saveState();

    const baseUrl = (process.env.APP_URL || 'https://goppokahini.in').trim().replace(/\/+$/, '');
    const shortUrl = `${baseUrl}/r/${shortCode}`;

    res.status(201).json({ ok: true, link, shortUrl });
  });

  // GET /api/affiliate/links - list affiliate's links
  app.get('/api/affiliate/links', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const affiliate = getActiveAffiliate(user);
    if (!affiliate) {
      res.status(403).json({ error: 'Active affiliate account required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const links = Object.values(state.affiliateLinks || {}).filter(
      (l) => l.affiliateId === affiliate.affiliateId,
    );

    const baseUrl = (process.env.APP_URL || 'https://goppokahini.in').trim().replace(/\/+$/, '');
    const enrichedLinks = links.map((l) => ({
      ...l,
      shortUrl: `${baseUrl}/r/${l.shortCode}`,
      storyTitle: state.stories.find((s) => s.id === l.storyId)?.title || l.storyId,
    }));

    res.json({ links: enrichedLinks });
  });

  // GET /r/:shortCode - referral redirect endpoint
  app.get('/r/:shortCode', async (req: Request, res: Response) => {
    const shortCode = req.params.shortCode?.trim();
    if (!shortCode) {
      res.status(404).json({ error: 'Invalid referral link.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const linkId = state.affiliateShortCodeIndex?.[shortCode];
    if (!linkId) {
      res.status(404).json({ error: 'Referral link not found.' });
      return;
    }

    const link = state.affiliateLinks?.[linkId];
    if (!link || link.status !== 'active') {
      res.status(404).json({ error: 'Referral link is inactive.' });
      return;
    }

    const affiliate = state.affiliates?.[link.affiliateId] ||
      Object.values(state.affiliates || {}).find((a) => a.affiliateId === link.affiliateId);
    if (!affiliate || affiliate.status !== 'active') {
      res.status(404).json({ error: 'Affiliate account is inactive.' });
      return;
    }

    const story = state.stories.find((s) => s.id === link.storyId);
    if (!story || story.publicationStatus !== 'published') {
      res.status(404).json({ error: 'Story not found.' });
      return;
    }

    // Record click
    const visitorId = crypto.randomBytes(8).toString('hex');
    const now = new Date().toISOString();
    const click: import('./server/affiliateTypes.ts').AffiliateClick = {
      id: `click_${crypto.randomBytes(8).toString('hex')}`,
      shortCode,
      affiliateId: affiliate.affiliateId,
      storyId: link.storyId,
      visitorId,
      ipAddress: req.ip || req.socket?.remoteAddress || '',
      userAgent: req.headers['user-agent'] || '',
      referrer: req.headers.referer || '',
      clickedAt: now,
      isUnique: true,
    };

    // Persist click and counters atomically before updating local state.
    let clickPersisted = false;
    try {
      const m = await import('./server/affiliateFirestore.ts');
      clickPersisted = await m.recordAffiliateClickAtomic({
        click,
        linkId: link.id,
        affiliateId: affiliate.affiliateId,
        now,
      });
    } catch {
      clickPersisted = false;
    }
    if (!clickPersisted && isProdRuntime()) {
      res.status(500).json({ error: 'Failed to record referral click. Please try again.' });
      return;
    }

    if (clickPersisted) {
      state.affiliateClicks = state.affiliateClicks || [];
      state.affiliateClicks.push(click);
      link.clicks = (link.clicks || 0) + 1;
      link.uniqueClicks = (link.uniqueClicks || 0) + 1;
      link.updatedAt = now;
      affiliate.totalClicks = (affiliate.totalClicks || 0) + 1;
      saveState();
    }

    // Create anonymous attribution record so attribution survives anonymous browsing
    // and is migrated to the real customer on login/purchase (First Valid Attribution Wins).
    try {
      const anonCustomerId = `anon_${visitorId}`;
      if (!state.affiliateAttributionByCustomer?.[anonCustomerId]) {
        const nowIso = new Date().toISOString();
        const expiryDays = state.affiliateSettings?.attributionExpiryDays;
        const expiresAt = expiryDays && expiryDays > 0
          ? new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString()
          : undefined;
        const attrId = `affattr_${crypto.randomBytes(8).toString('hex')}`;
        const anonAttribution: import('./server/affiliateTypes.ts').AffiliateAttribution = {
          id: attrId,
          customerId: anonCustomerId,
          affiliateId: affiliate.affiliateId,
          shortCode,
          storyId: link.storyId,
          attributedAt: nowIso,
          expiresAt,
          isActive: true,
        };
        const m = await import('./server/affiliateFirestore.ts');
        const ok = await m.saveAffiliateDoc('affiliateAttributions', attrId, anonAttribution);
        if (ok || !isProdRuntime()) {
          state.affiliateAttributions = state.affiliateAttributions || {};
          state.affiliateAttributions[attrId] = anonAttribution;
          state.affiliateAttributionByCustomer = state.affiliateAttributionByCustomer || {};
          state.affiliateAttributionByCustomer[anonCustomerId] = affiliate.affiliateId;
          saveState();
        }
      }
    } catch {
      // Best-effort; do not block redirect.
    }

    // Set attribution cookie/localStorage hint via redirect URL
    const baseUrl = (process.env.APP_URL || 'https://goppokahini.in').trim().replace(/\/+$/, '');
    const storyPath = `/story/${encodeURIComponent(link.storyId)}`;
    const redirectUrl = `${baseUrl}${storyPath}?aff=${encodeURIComponent(shortCode)}`;
    const canonicalStoryUrl = `${baseUrl}/story/${encodeURIComponent(link.storyId)}`;

    // Resolve the story thumbnail to an absolute HTTPS URL for social preview metadata.
    const esc = (v: any) => String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
    let imageUrl = `${baseUrl}/assets/aistudio/Glossy_Red_Infinity_Ribbon_Logo_2028e914.png`;
    const coverArt = (story as any)?.coverArt;
    if (typeof coverArt === 'string' && coverArt.trim()) {
      const trimmed = coverArt.trim();
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        imageUrl = trimmed;
      } else {
        try {
          const fsMod = await import('node:fs');
          const pathMod = await import('node:path');
          const assetsDir = pathMod.join(process.cwd(), 'dist', 'assets');
          if (fsMod.existsSync(assetsDir)) {
            const files = fsMod.readdirSync(assetsDir) as string[];
            const match = files.find((f) => f.startsWith(trimmed) && /\.(jpg|jpeg|png|webp)$/i.test(f));
            if (match) imageUrl = `${baseUrl}/assets/${match}`;
          }
        } catch {
          // Fall back to default image.
        }
        if (imageUrl === `${baseUrl}/assets/aistudio/Glossy_Red_Infinity_Ribbon_Logo_2028e914.png` && trimmed.startsWith('/')) {
          imageUrl = `${baseUrl}${trimmed}`;
        }
      }
    }
    const storyTitle = `${(story as any)?.title || link.storyId} – Goppo Kahini`;
    const rawDesc = `${(story as any)?.subtitle ? (story as any).subtitle + '. ' : ''}${(story as any)?.synopsis || ''}`.trim();
    const descriptionText = rawDesc.length > 158 ? rawDesc.slice(0, 157).trim() + '…' : rawDesc || 'এই গল্পটি শুনুন Goppo Kahini-তে।';

    // Serve a 302 with social-preview metadata in the body so crawlers that do not
    // follow redirects (or read the response body) still obtain the correct preview.
    const html = `<!DOCTYPE html><html lang="bn"><head>` +
      `<meta charset="utf-8" />` +
      `<title>${esc(storyTitle)}</title>` +
      `<meta property="og:type" content="article" />` +
      `<meta property="og:title" content="${esc(storyTitle)}" />` +
      `<meta property="og:description" content="${esc(descriptionText)}" />` +
      `<meta property="og:image" content="${esc(imageUrl)}" />` +
      `<meta property="og:url" content="${esc(canonicalStoryUrl)}" />` +
      `<meta name="twitter:card" content="summary_large_image" />` +
      `<meta name="twitter:title" content="${esc(storyTitle)}" />` +
      `<meta name="twitter:description" content="${esc(descriptionText)}" />` +
      `<meta name="twitter:image" content="${esc(imageUrl)}" />` +
      `<meta http-equiv="refresh" content="0;url=${esc(redirectUrl)}" />` +
      `</head><body>Redirecting to ${esc((story as any)?.title || link.storyId)}…</body></html>`;

    const cookieMaxAge = 30 * 24 * 60 * 60;
    const secureFlag = isProdRuntime() ? '; Secure' : '';
    const cookieValue = `goppo_aff_vid=${encodeURIComponent(visitorId)}; Path=/; Max-Age=${cookieMaxAge}; SameSite=Lax; HttpOnly${secureFlag}`;
    res.status(302)
      .set('Location', redirectUrl)
      .set('Set-Cookie', cookieValue)
      .type('html')
      .send(html.replace('</head>', `<script>try{localStorage.setItem('goppo_aff_vid','${visitorId}');localStorage.setItem('goppo_aff_sc','${shortCode}');}catch(e){}</script></head>`));
  });

  // GET /api/affiliate/dashboard - affiliate dashboard data
  app.get('/api/affiliate/dashboard', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const affiliate = getActiveAffiliate(user);
    if (!affiliate) {
      // Check if suspended/inactive
      const anyAff = Object.values(state.affiliates || {}).find(
        (a) => a.userId === user.id,
      );
      if (anyAff) {
        res.status(403).json({ error: 'Affiliate account is not active.', status: anyAff.status });
        return;
      }
      res.status(403).json({ error: 'Not an affiliate.' });
      return;
    }

    const clearance = await processDueCommissionClearance();
    if (!clearance.ok) {
      res.status(500).json({ error: 'Commission clearance could not be completed. Please try again.' });
      return;
    }

    const commissions = Object.values(state.affiliateCommissions || {}).filter(
      (c) => c.affiliateId === affiliate.affiliateId,
    );
    const withdrawals = Object.values(state.affiliateWithdrawals || {}).filter(
      (w) => w.affiliateId === affiliate.affiliateId,
    );
    const links = Object.values(state.affiliateLinks || {}).filter(
      (l) => l.affiliateId === affiliate.affiliateId,
    );

    const totalEarnings = commissions
      .filter((c) => c.status !== 'reversed')
      .reduce((sum, c) => sum + c.commissionAmount, 0);
    const pendingCommission = commissions
      .filter((c) => c.status === 'pending')
      .reduce((sum, c) => sum + c.commissionAmount, 0);
    const availableBalance = commissions
      .filter((c) => c.status === 'available')
      .reduce((sum, c) => sum + c.commissionAmount, 0);
    const reservedOrPaid = withdrawals
      .filter((w) => w.status === 'pending' || w.status === 'approved' || w.status === 'processing' || w.status === 'paid')
      .reduce((sum, w) => sum + w.amount, 0);

    res.json({
      affiliate,
      stats: {
        totalEarnings,
        pendingCommission,
        availableBalance: Math.max(0, availableBalance - reservedOrPaid),
        successfulSales: commissions.filter((c) => c.status !== 'reversed').length,
        totalClicks: affiliate.totalClicks,
        conversionRate: affiliate.totalClicks > 0
          ? (commissions.length / affiliate.totalClicks) * 100
          : 0,
      },
      commissions: commissions.sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
      ),
      withdrawals: withdrawals
        .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt))
        .map((w) => maskWithdrawalForAffiliate(w)),
      links,
      settings: state.affiliateSettings,
    });
  });

  // POST /api/affiliate/withdraw - request withdrawal
  app.post('/api/affiliate/withdraw', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const affiliate = getActiveAffiliate(user);
    if (!affiliate) {
      res.status(403).json({ error: 'Active affiliate account required.' });
      return;
    }

    const amount = Number(req.body?.amount);
    const payoutMethod: import('./server/affiliateTypes.ts').AffiliatePayoutMethod =
      req.body?.payoutMethod === 'bank_transfer' ? 'bank_transfer' : 'upi';

    if (isNaN(amount) || amount <= 0) {
      res.status(400).json({ error: 'Valid amount is required.' });
      return;
    }

    const clearance = await processDueCommissionClearance();
    if (!clearance.ok) {
      res.status(500).json({ error: 'Commission clearance could not be completed. Please try again.' });
      return;
    }

    // Use authoritative Firestore settings for minimum withdrawal when available.
    let effectiveSettings: any = state.affiliateSettings;
    try {
      const fxSettings = await import('./server/affiliateFirestore.ts');
      const fsSettings = await fxSettings.getAffiliateSettingsFromFirestore();
      if (fsSettings.ok && fsSettings.settings) {
        effectiveSettings = { ...(effectiveSettings || {}), ...fsSettings.settings };
        state.affiliateSettings = { ...(state.affiliateSettings || {}), ...fsSettings.settings } as any;
      } else if (!fsSettings.ok && isProdRuntime()) {
        res.status(500).json({ error: 'Settings database temporarily unavailable. Please try again.' });
        return;
      }
    } catch {
      if (isProdRuntime()) {
        res.status(500).json({ error: 'Settings database temporarily unavailable. Please try again.' });
        return;
      }
    }

    const minWithdrawal = effectiveSettings?.minimumWithdrawalAmount;
    if (minWithdrawal === null || minWithdrawal === undefined || minWithdrawal <= 0) {
      res.status(400).json({ error: 'Minimum withdrawal amount is not configured yet. Please contact support.' });
      return;
    }
    if (amount < minWithdrawal) {
      res.status(400).json({ error: `Minimum withdrawal amount is ${minWithdrawal}.` });
      return;
    }

    // Verify payment details exist
    const rawPaymentDetails = state.affiliatePaymentDetails?.[affiliate.affiliateId];
    if (!rawPaymentDetails) {
      res.status(400).json({ error: 'Please add your payment details before submitting a withdrawal request.' });
      return;
    }

    // Decrypt payment details for use
    const paymentDetails = {
      ...rawPaymentDetails,
      upiId: rawPaymentDetails.upiId ? decryptField(rawPaymentDetails.upiId) : undefined,
      bankDetails: rawPaymentDetails.bankDetails
        ? {
            accountHolderName: rawPaymentDetails.bankDetails.accountHolderName,
            accountNumber: rawPaymentDetails.bankDetails.accountNumber ? decryptField(rawPaymentDetails.bankDetails.accountNumber) : undefined,
            ifscCode: rawPaymentDetails.bankDetails.ifscCode ? decryptField(rawPaymentDetails.bankDetails.ifscCode) : undefined,
            bankName: rawPaymentDetails.bankDetails.bankName,
          }
        : undefined,
    };

    // Verify selected payout method has details
    if (payoutMethod === 'upi' && !paymentDetails.upiId) {
      res.status(400).json({ error: 'Please add your payment details before submitting a withdrawal request.' });
      return;
    }
    if (payoutMethod === 'bank_transfer' && !paymentDetails.bankDetails?.accountNumber) {
      res.status(400).json({ error: 'Please add your payment details before submitting a withdrawal request.' });
      return;
    }

    const now = new Date().toISOString();
    const withdrawalId = `affwd_${crypto.randomBytes(8).toString('hex')}`;
    const withdrawal: import('./server/affiliateTypes.ts').AffiliateWithdrawal = encryptWithdrawalPayoutFields({
      id: withdrawalId,
      affiliateId: affiliate.affiliateId,
      amount,
      currency: 'INR',
      payoutMethod,
      upiId: paymentDetails.upiId,
      bankDetails: paymentDetails.bankDetails,
      status: 'pending',
      requestedAt: now,
      updatedAt: now,
    });

    // Atomic balance reservation + duplicate check in Firestore.
    try {
      const fx = await import('./server/affiliateFirestore.ts');
      const txResult = await fx.createWithdrawalTx({
        withdrawal,
        affiliateId: affiliate.affiliateId,
        amount,
        minWithdrawal,
      });
      if (txResult.ok) {
        state.affiliateWithdrawals = state.affiliateWithdrawals || {};
        state.affiliateWithdrawals[withdrawalId] = withdrawal;
        saveState();
        res.status(201).json({ ok: true, withdrawal: maskWithdrawalForAffiliate(withdrawal) });
        return;
      }
      if (txResult.reason !== 'FIRESTORE_UNAVAILABLE') {
        if (txResult.reason === 'INSUFFICIENT_BALANCE') {
          res.status(400).json({ error: 'Insufficient available balance.' });
          return;
        }
        if (txResult.reason === 'PENDING_WITHDRAWAL_EXISTS') {
          res.status(400).json({ error: 'You already have a pending withdrawal request.' });
          return;
        }
        if (txResult.reason === 'BELOW_MINIMUM') {
          res.status(400).json({ error: `Minimum withdrawal amount is ${minWithdrawal}.` });
          return;
        }
        res.status(500).json({ error: 'Failed to persist withdrawal to database.' });
        return;
      }
      // Production must never silently succeed after a database failure.
      if (fx.isProductionRuntime()) {
        res.status(500).json({ error: 'Failed to persist withdrawal to database.' });
        return;
      }
      // Firestore unavailable in development: fall back to in-memory checks
      const commissions = Object.values(state.affiliateCommissions || {}).filter(
        (c) => c.affiliateId === affiliate.affiliateId && c.status === 'available',
      );
      const withdrawals = Object.values(state.affiliateWithdrawals || {}).filter(
        (w) =>
          w.affiliateId === affiliate.affiliateId &&
          (w.status === 'pending' || w.status === 'approved' || w.status === 'processing' || w.status === 'paid'),
      );
      const availableBalance = commissions.reduce((sum, c) => sum + c.commissionAmount, 0) -
        withdrawals.reduce((sum, w) => sum + w.amount, 0);
      if (amount > availableBalance) {
        res.status(400).json({ error: 'Insufficient available balance.' });
        return;
      }
      if (withdrawals.some((w) => w.status === 'pending')) {
        res.status(400).json({ error: 'You already have a pending withdrawal request.' });
        return;
      }
      state.affiliateWithdrawals = state.affiliateWithdrawals || {};
      state.affiliateWithdrawals[withdrawalId] = withdrawal;
      saveState();
      res.status(201).json({ ok: true, withdrawal: maskWithdrawalForAffiliate(withdrawal) });
      return;
    } catch (err) {
      if (isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist withdrawal to database.' });
        return;
      }
    }
    res.status(201).json({ ok: true, withdrawal: maskWithdrawalForAffiliate(withdrawal) });
  });

  // GET /api/affiliate/payment-details - get own payment details (masked for display)
  app.get('/api/affiliate/payment-details', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const affiliate = getActiveAffiliate(user);
    if (!affiliate) {
      res.status(403).json({ error: 'Active affiliate account required.' });
      return;
    }

    const details = state.affiliatePaymentDetails?.[affiliate.affiliateId];
    if (!details) {
      res.json({ paymentDetails: null });
      return;
    }

    // Decrypt and return masked version for display
    const decryptedUpi = details.upiId ? decryptField(details.upiId) : undefined;
    const decryptedAccount = details.bankDetails?.accountNumber
      ? decryptField(details.bankDetails.accountNumber)
      : undefined;
    const decryptedIfsc = details.bankDetails?.ifscCode
      ? decryptField(details.bankDetails.ifscCode)
      : undefined;

    const maskedDetails = {
      ...details,
      upiId: decryptedUpi ? maskSensitive(decryptedUpi) : undefined,
      bankDetails: details.bankDetails
        ? {
            accountHolderName: details.bankDetails.accountHolderName,
            accountNumber: decryptedAccount ? maskBankAccount(decryptedAccount) : undefined,
            ifscCode: decryptedIfsc,
            bankName: details.bankDetails.bankName,
          }
        : undefined,
    };

    res.json({ paymentDetails: maskedDetails });
  });

  // POST /api/affiliate/payment-details - create or update payment details
  app.post('/api/affiliate/payment-details', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const affiliate = getActiveAffiliate(user);
    if (!affiliate) {
      res.status(403).json({ error: 'Active affiliate account required.' });
      return;
    }

    const payoutMethod: import('./server/affiliateTypes.ts').AffiliatePayoutMethod =
      req.body?.payoutMethod === 'bank_transfer' ? 'bank_transfer' : 'upi';

    // Validate based on payout method
    if (payoutMethod === 'upi') {
      const upiId = typeof req.body?.upiId === 'string' ? req.body.upiId.trim() : '';
      if (!upiId || !/^[\w.\-]+@[\w.\-]+$/.test(upiId)) {
        res.status(400).json({ error: 'Valid UPI ID is required.' });
        return;
      }
    } else {
      const accountHolderName = typeof req.body?.accountHolderName === 'string' ? req.body.accountHolderName.trim() : '';
      const accountNumber = typeof req.body?.accountNumber === 'string' ? req.body.accountNumber.trim() : '';
      const ifscCode = typeof req.body?.ifscCode === 'string' ? req.body.ifscCode.trim() : '';
      const bankName = typeof req.body?.bankName === 'string' ? req.body.bankName.trim() : '';

      if (!accountHolderName) {
        res.status(400).json({ error: 'Account holder name is required.' });
        return;
      }
      if (!accountNumber || !/^\d{9,18}$/.test(accountNumber)) {
        res.status(400).json({ error: 'Valid bank account number is required (9-18 digits).' });
        return;
      }
      if (!ifscCode || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode)) {
        res.status(400).json({ error: 'Valid IFSC code is required.' });
        return;
      }
      if (!bankName) {
        res.status(400).json({ error: 'Bank name is required.' });
        return;
      }
    }

    const now = new Date().toISOString();
    const existingDetails = state.affiliatePaymentDetails?.[affiliate.affiliateId];
    const details: import('./server/affiliateTypes.ts').AffiliatePaymentDetails = {
      affiliateId: affiliate.affiliateId,
      userId: affiliate.userId,
      firebaseUid: affiliate.firebaseUid,
      payoutMethod,
      upiId:
        payoutMethod === 'upi'
          ? encryptField((req.body?.upiId as string).trim())
          : existingDetails?.upiId,
      bankDetails:
        payoutMethod === 'bank_transfer'
          ? {
              accountHolderName: (req.body?.accountHolderName as string).trim(),
              accountNumber: encryptField((req.body?.accountNumber as string).trim()),
              ifscCode: encryptField((req.body?.ifscCode as string).trim()),
              bankName: (req.body?.bankName as string).trim(),
            }
          : existingDetails?.bankDetails,
      createdAt: existingDetails?.createdAt || now,
      updatedAt: now,
      updatedBy: user.id,
    };

    // Persist before changing in-memory state (Firestore is authoritative in production).
    try {
      const m = await import('./server/affiliateFirestore.ts');
      const ok = await m.saveAffiliateDoc('affiliatePaymentDetails', affiliate.affiliateId, details);
      if (!ok && isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist payment details to database.' });
        return;
      }
    } catch {
      if (isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist payment details to database.' });
        return;
      }
    }

    state.affiliatePaymentDetails = state.affiliatePaymentDetails || {};
    state.affiliatePaymentDetails[affiliate.affiliateId] = details;
    saveState();

    res.status(201).json({ ok: true, paymentDetails: maskStoredPaymentDetails(details) });
  });

  // DELETE /api/affiliate/payment-details - clear own details (scope=upi|bank|all, default all)
  app.delete('/api/affiliate/payment-details', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const affiliate = getActiveAffiliate(user);
    if (!affiliate) {
      res.status(403).json({ error: 'Active affiliate account required.' });
      return;
    }

    const scope = req.query?.scope ?? req.body?.scope;
    const result = await clearPaymentDetailsScopeForAffiliate(affiliate.affiliateId, scope);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error || 'Failed to clear payment details.' });
      return;
    }
    res.json({
      ok: true,
      cleared: result.cleared,
      paymentDetails: result.paymentDetails ?? null,
    });
  });

  // Admin: DELETE /api/admin/affiliate/payment-details/:affiliateId - admin clear (scope=upi|bank|all)
  app.delete('/api/admin/affiliate/payment-details/:affiliateId', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || !isAdminUser(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    if (!(await ensureAffiliateStateFresh(res))) return;

    const affiliateId = req.params.affiliateId;
    const exists =
      Boolean(state.affiliates?.[affiliateId]) ||
      Object.values(state.affiliates || {}).some((a) => a.affiliateId === affiliateId);
    if (!exists) {
      res.status(404).json({ error: 'Affiliate not found.' });
      return;
    }
    const scope = req.query?.scope ?? req.body?.scope;
    const result = await clearPaymentDetailsScopeForAffiliate(affiliateId, scope);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error || 'Failed to clear payment details.' });
      return;
    }
    res.json({
      ok: true,
      cleared: result.cleared,
      paymentDetails: result.paymentDetails ?? null,
    });
  });

  // Admin: GET /api/admin/affiliate/payment-details/:affiliateId - admin payout access
  app.get('/api/admin/affiliate/payment-details/:affiliateId', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || !isAdminUser(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const affiliateId = req.params.affiliateId;
    const details = state.affiliatePaymentDetails?.[affiliateId];
    if (!details) {
      res.status(404).json({ error: 'Payment details not found.' });
      return;
    }

    // Admin gets full details for payout processing (decrypted)
    const decryptedDetails = {
      ...details,
      upiId: details.upiId ? decryptField(details.upiId) : undefined,
      bankDetails: details.bankDetails
        ? {
            accountHolderName: details.bankDetails.accountHolderName,
            accountNumber: details.bankDetails.accountNumber ? decryptField(details.bankDetails.accountNumber) : undefined,
            ifscCode: details.bankDetails.ifscCode ? decryptField(details.bankDetails.ifscCode) : undefined,
            bankName: details.bankDetails.bankName,
          }
        : undefined,
    };
    res.json({ paymentDetails: decryptedDetails });
  });

  // Admin: list all affiliate applications
  app.get('/api/admin/affiliate/applications', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || !isAdminUser(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const applications = Object.values(state.affiliateApplications || {}).sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
    res.json({ applications });
  });

  // Admin: approve/reject/suspend affiliate application
  app.post('/api/admin/affiliate/applications/:id/review', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || !isAdminUser(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const appId = req.params.id;
    const application = state.affiliateApplications?.[appId];
    if (!application) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    const action = req.body?.action;
    const now = new Date().toISOString();
    const applicationPatch: Record<string, any> = {};
    let createdAffiliate: import('./server/affiliateTypes.ts').Affiliate | undefined;
    let affiliateTarget: import('./server/affiliateTypes.ts').Affiliate | undefined;
    let affiliatePatch: Record<string, any> | undefined;

    if (action === 'approve') {
      if (application.status === 'approved') {
        res.status(409).json({ error: 'Application is already approved.' });
        return;
      }
      applicationPatch.status = 'approved';
      applicationPatch.reviewedBy = user.id;
      applicationPatch.reviewedAt = now;
      applicationPatch.updatedAt = now;

      const affiliateId = `AFF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      createdAffiliate = {
        affiliateId,
        userId: application.userId,
        firebaseUid: application.firebaseUid,
        displayName: application.displayName,
        email: application.email,
        phone: application.phone,
        preferredLanguage: application.preferredLanguage,
        socialDetails: application.socialDetails,
        status: 'active',
        applicationId: appId,
        commissionRate: state.affiliateSettings?.commissionRate || 15,
        createdAt: now,
        updatedAt: now,
        approvedBy: user.id,
        approvedAt: now,
        totalClicks: 0,
        totalSales: 0,
        totalCommissionEarned: 0,
        totalCommissionPending: 0,
        totalCommissionAvailable: 0,
        totalWithdrawn: 0,
      };
    } else if (action === 'reject') {
      applicationPatch.status = 'rejected';
      applicationPatch.reviewedBy = user.id;
      applicationPatch.reviewedAt = now;
      applicationPatch.updatedAt = now;
      applicationPatch.rejectionReason =
        typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    } else if (action === 'suspend') {
      applicationPatch.status = 'suspended';
      applicationPatch.reviewedBy = user.id;
      applicationPatch.reviewedAt = now;
      applicationPatch.updatedAt = now;
      affiliateTarget = Object.values(state.affiliates || {}).find(
        (a) => a.applicationId === appId,
      );
      if (affiliateTarget) {
        affiliatePatch = {
          status: 'suspended',
          suspendedAt: now,
          suspendedBy: user.id,
          updatedAt: now,
        };
      }
    } else if (action === 'reactivate') {
      applicationPatch.status = 'approved';
      applicationPatch.updatedAt = now;
      affiliateTarget = Object.values(state.affiliates || {}).find(
        (a) => a.applicationId === appId,
      );
      if (affiliateTarget) {
        affiliatePatch = {
          status: 'active',
          reactivatedAt: now,
          reactivatedBy: user.id,
          updatedAt: now,
        };
      }
    } else if (action === 'under_review') {
      applicationPatch.status = 'under_review';
      applicationPatch.updatedAt = now;
    } else {
      res.status(400).json({ error: 'Invalid action.' });
      return;
    }

    const applyReviewLocally = () => {
      Object.assign(application, applicationPatch);
      if (createdAffiliate) {
        state.affiliates = state.affiliates || {};
        state.affiliates[createdAffiliate.affiliateId] = createdAffiliate;
      }
      if (affiliateTarget && affiliatePatch) Object.assign(affiliateTarget, affiliatePatch);
      saveState();
    };

    const affiliateWrites: Array<{ affiliateId: string; data: any; createOnly?: boolean }> = [];
    if (createdAffiliate) {
      affiliateWrites.push({
        affiliateId: createdAffiliate.affiliateId,
        data: createdAffiliate,
        createOnly: true,
      });
    }
    if (affiliateTarget && affiliatePatch) {
      affiliateWrites.push({
        affiliateId: affiliateTarget.affiliateId,
        data: { ...affiliateTarget, ...affiliatePatch },
      });
    }

    // Transactional state transition in Firestore (prevents duplicate approval).
    try {
      const m = await import('./server/affiliateFirestore.ts');
      const result = await m.reviewAffiliateApplicationTx({
        applicationId: appId,
        applicationPatch,
        affiliateWrites,
        action,
      });
      if (result.ok) {
        applyReviewLocally();
        res.json({ ok: true, application });
        return;
      }
      if (result.reason === 'NOT_FOUND') {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      if (result.reason === 'ALREADY_APPROVED' || result.reason === 'AFFILIATE_ALREADY_EXISTS') {
        res.status(409).json({ error: 'Application is already approved.' });
        return;
      }
      if (m.isProductionRuntime()) {
        res.status(500).json({ error: 'Failed to persist review to database.' });
        return;
      }
    } catch {
      if (isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist review to database.' });
        return;
      }
    }

    // Development/test fallback when Firestore is unavailable.
    applyReviewLocally();
    res.json({ ok: true, application });
  });

  // Admin: list all affiliates
  app.get('/api/admin/affiliate/affiliates', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || !isAdminUser(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const affiliates = Object.values(state.affiliates || {});
    res.json({ affiliates });
  });

  // Admin: list all affiliate links (story-wise stats)
  app.get('/api/admin/affiliate/links', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || !isAdminUser(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const links = Object.values(state.affiliateLinks || {}).map((l) => ({
      ...l,
      storyTitle: state.stories.find((s) => s.id === l.storyId)?.title || l.storyId,
    }));
    res.json({ links });
  });

  // Admin: list all withdrawals
  app.get('/api/admin/affiliate/withdrawals', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || !isAdminUser(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const withdrawals = Object.values(state.affiliateWithdrawals || {})
      .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt))
      .map((w) => decryptStoredWithdrawal(w));
    res.json({ withdrawals });
  });

  // Admin: review withdrawal
  app.post('/api/admin/affiliate/withdrawals/:id/review', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || !isAdminUser(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const wdId = req.params.id;
    const withdrawal = state.affiliateWithdrawals?.[wdId];
    if (!withdrawal) {
      res.status(404).json({ error: 'Withdrawal not found.' });
      return;
    }

    const action = req.body?.action;
    if (action !== 'approve' && action !== 'reject' && action !== 'paid') {
      res.status(400).json({ error: 'Invalid action.' });
      return;
    }
    const now = new Date().toISOString();
    const patch: Record<string, any> = { updatedAt: now };
    if (action === 'approve') {
      patch.status = 'approved';
      patch.reviewedBy = user.id;
      patch.reviewedAt = now;
    } else if (action === 'reject') {
      patch.status = 'rejected';
      patch.reviewedBy = user.id;
      patch.reviewedAt = now;
      patch.rejectionReason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    } else if (action === 'paid') {
      patch.status = 'paid';
      patch.paidAt = now;
      patch.paidBy = user.id;
      patch.paymentReference = typeof req.body?.paymentReference === 'string' ? req.body.paymentReference : undefined;
    }

    // Atomic status transition in Firestore (prevents double-approval/payout)
    try {
      const fx = await import('./server/affiliateFirestore.ts');
      const txResult = await fx.reviewWithdrawalTx({
        withdrawalId: withdrawal.id,
        action,
        patch,
      });
      if (txResult.ok) {
        Object.assign(withdrawal, patch);
        saveState();
        res.json({ ok: true, withdrawal: decryptStoredWithdrawal(withdrawal) });
        return;
      }
      if (txResult.reason !== 'FIRESTORE_UNAVAILABLE') {
        if (txResult.reason === 'NOT_FOUND') {
          res.status(404).json({ error: 'Withdrawal not found.' });
          return;
        }
        if (txResult.reason?.startsWith('INVALID_TRANSITION')) {
          res.status(409).json({ error: 'Withdrawal is not in a valid state for this action.' });
          return;
        }
        res.status(500).json({ error: 'Failed to persist withdrawal review to database.' });
        return;
      }
      // Production must never silently succeed after a database failure.
      if (fx.isProductionRuntime()) {
        res.status(500).json({ error: 'Failed to persist withdrawal review to database.' });
        return;
      }
      // Firestore unavailable in development: fall back to in-memory transition
      const allowed =
        (action === 'approve' && withdrawal.status === 'pending') ||
        (action === 'reject' && withdrawal.status === 'pending') ||
        (action === 'paid' && withdrawal.status === 'approved');
      if (!allowed) {
        res.status(409).json({ error: 'Withdrawal is not in a valid state for this action.' });
        return;
      }
      Object.assign(withdrawal, patch);
      saveState();
      res.json({ ok: true, withdrawal: decryptStoredWithdrawal(withdrawal) });
      return;
    } catch (err) {
      if (isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist withdrawal review to database.' });
        return;
      }
    }
    Object.assign(withdrawal, patch);
    saveState();
    res.json({ ok: true, withdrawal: decryptStoredWithdrawal(withdrawal) });
  });

  // Admin: update affiliate settings
  app.post('/api/admin/affiliate/settings', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || !isAdminUser(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const settings: any = {
      commissionRate: 15,
      minimumWithdrawalAmount: null,
      commissionClearanceDays: null,
      attributionStorageStrategy: 'server_session',
      selfReferralPrevention: true,
      ...(state.affiliateSettings || {}),
    };

    if (typeof req.body?.commissionRate === 'number') {
      settings.commissionRate = Math.max(0, Math.min(100, req.body.commissionRate));
    }
    if (req.body?.minimumWithdrawalAmount === null) {
      settings.minimumWithdrawalAmount = null;
    } else if (typeof req.body?.minimumWithdrawalAmount === 'number') {
      settings.minimumWithdrawalAmount = Math.max(0, req.body.minimumWithdrawalAmount);
    }
    if (req.body?.commissionClearanceDays === null) {
      settings.commissionClearanceDays = null;
    } else if (typeof req.body?.commissionClearanceDays === 'number' && Number.isFinite(req.body.commissionClearanceDays)) {
      settings.commissionClearanceDays = Math.max(0, Math.floor(req.body.commissionClearanceDays));
    }
    if (typeof req.body?.selfReferralPrevention === 'boolean') {
      settings.selfReferralPrevention = req.body.selfReferralPrevention;
    }
    settings.updatedBy = user.id;
    settings.updatedAt = new Date().toISOString();

    // Persist before changing in-memory state (Firestore is authoritative in production).
    try {
      const m = await import('./server/affiliateFirestore.ts');
      const ok = await m.saveAffiliateDoc('affiliateSettings', 'default', settings);
      if (!ok && isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist settings to database.' });
        return;
      }
    } catch {
      if (isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist settings to database.' });
        return;
      }
    }
    state.affiliateSettings = settings;
    saveState();
    res.json({ ok: true, settings });
  });

  // POST /api/affiliate/attribute - record referral attribution for a customer
  app.post('/api/affiliate/attribute', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const shortCode = typeof req.body?.shortCode === 'string' ? req.body.shortCode.trim() : '';
    if (!shortCode) {
      res.status(400).json({ error: 'Short code is required.' });
      return;
    }

    const linkId = state.affiliateShortCodeIndex?.[shortCode];
    if (!linkId) {
      res.status(404).json({ error: 'Referral link not found.' });
      return;
    }

    const link = state.affiliateLinks?.[linkId];
    if (!link || link.status !== 'active') {
      res.status(400).json({ error: 'Referral link is inactive.' });
      return;
    }

    const affiliate = Object.values(state.affiliates || {}).find(
      (a) => a.affiliateId === link.affiliateId,
    );
    if (!affiliate || affiliate.status !== 'active') {
      res.status(400).json({ error: 'Affiliate is inactive.' });
      return;
    }

    const customerId = user.firebaseUid || user.id;

    // Self-referral prevention
    if (state.affiliateSettings?.selfReferralPrevention !== false) {
      if (affiliate.userId === user.id || affiliate.firebaseUid === customerId) {
        res.status(400).json({ error: 'Self-referral is not allowed.' });
        return;
      }
    }

    // First valid attribution wins - don't overwrite existing
    if (state.affiliateAttributionByCustomer?.[customerId]) {
      res.json({ ok: true, alreadyAttributed: true });
      return;
    }

    const now = new Date().toISOString();
    const attrId = `affattr_${crypto.randomBytes(8).toString('hex')}`;
    const expiryDays = state.affiliateSettings?.attributionExpiryDays;
    const expiresAt = expiryDays && expiryDays > 0
      ? new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString()
      : undefined;
    const attribution: import('./server/affiliateTypes.ts').AffiliateAttribution = {
      id: attrId,
      customerId,
      firebaseUid: user.firebaseUid,
      affiliateId: affiliate.affiliateId,
      shortCode,
      storyId: link.storyId,
      attributedAt: now,
      expiresAt,
      isActive: true,
    };

    // Atomic first-valid-attribution-wins transaction in production.
    try {
      const m = await import('./server/affiliateFirestore.ts');
      const txResult = await m.createAttributionTx({
        customerId,
        affiliateId: affiliate.affiliateId,
        attribution,
      });
      if (txResult.ok && txResult.created) {
        state.affiliateAttributions = state.affiliateAttributions || {};
        state.affiliateAttributions[attrId] = attribution;
        state.affiliateAttributionByCustomer = state.affiliateAttributionByCustomer || {};
        state.affiliateAttributionByCustomer[customerId] = affiliate.affiliateId;
        saveState();
        res.json({ ok: true, attributed: true });
        return;
      }
      if (txResult.ok && !txResult.created) {
        res.json({ ok: true, alreadyAttributed: true });
        return;
      }
      if (m.isProductionRuntime()) {
        res.status(500).json({ error: 'Failed to persist attribution to database.' });
        return;
      }
    } catch {
      if (isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist attribution to database.' });
        return;
      }
    }

    // Development/test fallback when Firestore is unavailable.
    state.affiliateAttributions = state.affiliateAttributions || {};
    state.affiliateAttributions[attrId] = attribution;
    state.affiliateAttributionByCustomer = state.affiliateAttributionByCustomer || {};
    state.affiliateAttributionByCustomer[customerId] = affiliate.affiliateId;
    saveState();
    res.json({ ok: true, attributed: true });
  });

  // POST /api/affiliate/attribute/migrate - migrate anonymous attribution to a logged-in customer
  app.post('/api/affiliate/attribute/migrate', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const visitorId = typeof req.body?.visitorId === 'string' ? req.body.visitorId.trim() : '';
    if (!visitorId || !/^[a-f0-9]{16}$/i.test(visitorId)) {
      res.status(400).json({ error: 'Invalid visitor id.' });
      return;
    }

    const customerId = user.firebaseUid || user.id;

    if (state.affiliateAttributionByCustomer?.[customerId]) {
      res.json({ ok: true, alreadyAttributed: true });
      return;
    }

    const anonCustomerId = `anon_${visitorId}`;
    const anonAffiliateId = state.affiliateAttributionByCustomer?.[anonCustomerId];
    if (!anonAffiliateId) {
      res.json({ ok: true, migrated: false });
      return;
    }

    const anonRecord = Object.values(state.affiliateAttributions || {}).find(
      (a: any) => a.customerId === anonCustomerId && a.isActive,
    );
    if (!anonRecord) {
      res.json({ ok: true, migrated: false });
      return;
    }

    if (anonRecord.expiresAt && new Date(anonRecord.expiresAt).getTime() < Date.now()) {
      res.json({ ok: true, migrated: false, reason: 'expired' });
      return;
    }

    const affiliate = Object.values(state.affiliates || {}).find(
      (a: any) => a.affiliateId === anonAffiliateId,
    );
    if (!affiliate || affiliate.status !== 'active') {
      res.json({ ok: true, migrated: false, reason: 'inactive_affiliate' });
      return;
    }

    if (state.affiliateSettings?.selfReferralPrevention !== false) {
      if (affiliate.userId === user.id || affiliate.firebaseUid === customerId) {
        res.json({ ok: true, migrated: false, reason: 'self_referral' });
        return;
      }
    }

    const now = new Date().toISOString();
    const attrId = `affattr_${crypto.randomBytes(8).toString('hex')}`;
    const attribution: import('./server/affiliateTypes.ts').AffiliateAttribution = {
      id: attrId,
      customerId,
      firebaseUid: user.firebaseUid,
      affiliateId: affiliate.affiliateId,
      shortCode: anonRecord.shortCode,
      storyId: anonRecord.storyId,
      attributedAt: now,
      expiresAt: anonRecord.expiresAt,
      isActive: true,
    };

    try {
      const m = await import('./server/affiliateFirestore.ts');
      const txResult = await m.createAttributionTx({
        customerId,
        affiliateId: affiliate.affiliateId,
        attribution,
      });
      if (txResult.ok && txResult.created) {
        state.affiliateAttributions = state.affiliateAttributions || {};
        state.affiliateAttributions[attrId] = attribution;
        if (anonRecord.id && state.affiliateAttributions[anonRecord.id]) {
          state.affiliateAttributions[anonRecord.id].isActive = false;
          try {
            await m.saveAffiliateDoc('affiliateAttributions', anonRecord.id, {
              ...state.affiliateAttributions[anonRecord.id],
              isActive: false,
            });
          } catch {
            // Best-effort.
          }
        }
        state.affiliateAttributionByCustomer = state.affiliateAttributionByCustomer || {};
        state.affiliateAttributionByCustomer[customerId] = affiliate.affiliateId;
        saveState();
        res.json({ ok: true, migrated: true });
        return;
      }
      if (txResult.ok && !txResult.created) {
        res.json({ ok: true, alreadyAttributed: true });
        return;
      }
      if (m.isProductionRuntime()) {
        res.status(500).json({ error: 'Failed to persist attribution to database.' });
        return;
      }
    } catch {
      if (isProdRuntime()) {
        res.status(500).json({ error: 'Failed to persist attribution to database.' });
        return;
      }
    }

    state.affiliateAttributions = state.affiliateAttributions || {};
    state.affiliateAttributions[attrId] = attribution;
    if (anonRecord.id && state.affiliateAttributions[anonRecord.id]) {
      state.affiliateAttributions[anonRecord.id].isActive = false;
    }
    state.affiliateAttributionByCustomer = state.affiliateAttributionByCustomer || {};
    state.affiliateAttributionByCustomer[customerId] = affiliate.affiliateId;
    saveState();
    res.json({ ok: true, migrated: true });
  });

  // GET /api/affiliate/attribution - check if current user has attribution
  app.get('/api/affiliate/attribution', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const customerId = user.firebaseUid || user.id;
    const affiliateId = state.affiliateAttributionByCustomer?.[customerId];
    const attrRecord = affiliateId
      ? Object.values(state.affiliateAttributions || {}).find(
          (a: any) => a.customerId === customerId && a.isActive,
        )
      : null;
    const expired = Boolean(attrRecord?.expiresAt && new Date(attrRecord.expiresAt).getTime() < Date.now());
    const affiliate = affiliateId && !expired
      ? Object.values(state.affiliates || {}).find((a) => a.affiliateId === affiliateId)
      : null;

    res.json({
      hasAttribution: Boolean(affiliateId) && !expired,
      affiliateId: affiliateId || null,
      affiliateName: affiliate?.displayName || null,
    });
  });

  // Admin: affiliate commissions list
  app.get('/api/admin/affiliate/commissions', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || !isAdminUser(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

    if (!(await ensureAffiliateStateFresh(res))) return;

    const clearance = await processDueCommissionClearance();
    if (!clearance.ok) {
      res.status(500).json({ error: 'Commission clearance could not be completed. Please try again.' });
      return;
    }

    const commissions = Object.values(state.affiliateCommissions || {})
      .map((c) => ({
        ...c,
        storyTitle: state.stories.find((s) => s.id === c.storyId)?.title || c.storyId,
      }))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    res.json({ commissions });
  });

  // Admin: manually clear one pending commission to available (audited, idempotent)
  app.post('/api/admin/affiliate/commissions/:id/clear', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || !isAdminUser(user)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    if (!(await ensureAffiliateStateFresh(res))) return;

    const commissionId = req.params.id;
    const nowIso = new Date().toISOString();
    try {
      const fx = await import('./server/affiliateFirestore.ts');
      const result = await fx.clearCommissionTx({
        commissionId,
        clearedBy: user.id,
        manual: true,
        now: nowIso,
      });
      if (result.ok && result.cleared) {
        applyCommissionClearedToState(commissionId, nowIso, user.id, 'Manual admin clearance');
        res.json({ ok: true, commission: state.affiliateCommissions?.[commissionId] || result.commission });
        return;
      }
      if (result.ok) {
        res.status(409).json({ error: 'Commission was not cleared.' });
        return;
      }
      if (result.reason === 'NOT_FOUND') {
        res.status(404).json({ error: 'Commission not found.' });
        return;
      }
      if (result.reason?.startsWith('INVALID_TRANSITION') || result.reason === 'COMMISSION_REVERSED') {
        res.status(409).json({ error: 'Commission cannot be cleared in its current state.' });
        return;
      }
      if (result.reason === 'FIRESTORE_UNAVAILABLE' && !isProdRuntime()) {
        const fallback = clearCommissionInMemory(commissionId, user.id, true);
        if (!fallback.ok) {
          res.status(fallback.status || 409).json({ error: fallback.error || 'Commission cannot be cleared.' });
          return;
        }
        res.json({ ok: true, commission: fallback.commission });
        return;
      }
      res.status(500).json({ error: 'Failed to clear commission. Please try again.' });
      return;
    } catch {
      if (!isProdRuntime()) {
        const fallback = clearCommissionInMemory(commissionId, user.id, true);
        if (!fallback.ok) {
          res.status(fallback.status || 409).json({ error: fallback.error || 'Commission cannot be cleared.' });
          return;
        }
        res.json({ ok: true, commission: fallback.commission });
        return;
      }
      res.status(500).json({ error: 'Failed to clear commission. Please try again.' });
      return;
    }
  });

  app.post('/api/cashfree/webhook', handlePaymentWebhook);
  app.post('/api/orders/webhook', handlePaymentWebhook);

  app.post('/api/orders/:orderId/sandbox-verify', async (req: Request, res: Response) => {
    if (!SANDBOX_PAYMENT_ALLOWED) {
      res.status(403).json({
        verified: false,
        reason: 'SANDBOX_DISABLED',
        error: 'Sandbox payment verification is strictly disabled in production and live environments.',
      });
      return;
    }

    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const order = state.orders.find((o) => o.orderId === req.params.orderId && o.userId === user.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (order.status === 'VERIFIED') {
      res.json({
        verified: true,
        alreadyVerified: true,
        order,
        user,
        orders: state.orders.filter((o) => o.userId === user.id),
      });
      return;
    }

    migrateAnonymousAttribution(req.headers?.cookie, user);
    await grantVerifiedOrderEntitlement(order, user, { isSandbox: true });
    res.json({
      verified: true,
      order,
      user,
      orders: state.orders.filter((o) => o.userId === user.id),
    });
  });

  // ---------------------------------------------------------------------------
  // SERVER-AUTHORITATIVE FULL-LISTEN TRACKING (MAX 2 FULL LISTENS PER ₹9 TICKET)
  // ---------------------------------------------------------------------------
  app.post('/api/stories/:storyId/complete-listen', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required to record story completion.' });
      return;
    }

    const story = state.stories.find((s) => s.id === req.params.storyId);
    if (!story) {
      res.status(404).json({ error: 'Story not found.' });
      return;
    }

    const requestedEpId =
      typeof req.body?.episodeId === 'string' ? req.body.episodeId.trim() : '';
    const requestedEpisode = requestedEpId
      ? story.episodes.find((ep) => ep.id === requestedEpId)
      : story.episodes.length === 1
        ? story.episodes[0]
        : undefined;

    const hasPermanentCashfreeUnlock = state.orders.some(
      (o) =>
        o.userId === user.id &&
        o.itemType === 'story_ticket' &&
        o.storyId === story.id &&
        o.status === 'VERIFIED' &&
        o.gatewayProvider === 'cashfree' &&
        !o.isSandboxVerification,
    );

    // Free content, free preview episodes, verified Cashfree permanent unlocks, and Admin/Staff previews do not expire
    if (
      story.ticketPriceInr <= 0 ||
      Boolean(requestedEpisode?.isFree) ||
      hasPermanentCashfreeUnlock ||
      user.role === 'admin' ||
      hasStaffPermission(user, 'manage_stories')
    ) {
      res.json({
        ok: true,
        listenCompleted: false,
        unlimited: true,
        accessExpired: false,
        remainingListens: null,
        totalListensUsed: 0,
        user,
      });
      return;
    }

    ensureUserEntitlements(user);
    const hasNPass =
      user.membership.status === 'ACTIVE' &&
      (story.accessPolicy === 'npass_included' || story.accessPolicy === 'both');

    const ent = user.storyEntitlements?.[story.id];
    if (!ent || ent.remainingListens <= 0) {
      if (hasNPass) {
        res.json({
          ok: true,
          listenCompleted: false,
          unlimited: true,
          accessExpired: false,
          remainingListens: null,
          totalListensUsed: ent?.totalListensUsed ?? 0,
          user,
        });
        return;
      }
      res.status(403).json({
        error: `এই ₹${story.ticketPriceInr} টিকিটে সর্বোচ্চ ২ বার পূর্ণ শোনা সম্পন্ন হয়েছে। ৩য় বার শুনতে অনুগ্রহ করে পুনরায় পেমেন্ট করুন।`,
        accessExpired: true,
        remainingListens: 0,
        totalListensUsed: ent?.totalListensUsed ?? 0,
        user,
      });
      return;
    }

    const targetEpisode = requestedEpisode;

    if (!targetEpisode && story.episodes.length > 0) {
      res.status(400).json({ error: 'Valid episodeId is required for story completion.' });
      return;
    }

    const nowIso = new Date().toISOString();
    if (targetEpisode && !ent.completedEpisodeIdsInCycle.includes(targetEpisode.id)) {
      ent.completedEpisodeIdsInCycle.push(targetEpisode.id);
    }

    const paidEpisodes = story.episodes.filter((ep) => !ep.isFree);
    const episodesForCycle = paidEpisodes.length > 0 ? paidEpisodes : story.episodes;
    const allEpisodesDone =
      episodesForCycle.length === 0 ||
      episodesForCycle.every((ep) => ent.completedEpisodeIdsInCycle.includes(ep.id));

    let listenCompleted = false;
    if (allEpisodesDone) {
      ent.remainingListens = Math.max(0, ent.remainingListens - 1);
      ent.totalListensUsed += 1;
      ent.completedEpisodeIdsInCycle = [];
      ent.lastCompletedAt = nowIso;
      listenCompleted = true;
    }
    ent.updatedAt = nowIso;

    ensureUserEntitlements(user);

    const accessExpired = ent.remainingListens <= 0;
    if (accessExpired && state.progressByUser[user.id]) {
      state.progressByUser[user.id] = state.progressByUser[user.id].filter(
        (p) => !(p.storyId === story.id && !p.isTrailer),
      );
    }

    saveState();
    void syncEntitlementToFirestoreRest(user, ent);
    res.json({
      ok: true,
      listenCompleted,
      accessExpired,
      remainingListens: ent.remainingListens,
      totalListensUsed: ent.totalListensUsed,
      completedEpisodesInCycle: ent.completedEpisodeIdsInCycle.length,
      totalEpisodes: story.episodes.length,
      user,
      progress: state.progressByUser[user.id] || [],
    });
  });

  // ---------------------------------------------------------------------------
  // MEDIA PLAYBACK AUTHORIZATION (SHORT-LIVED SIGNED STREAM URLS)
  // ---------------------------------------------------------------------------
  app.post('/api/media/authorize', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    const storyId = typeof req.body?.storyId === 'string' ? req.body.storyId.trim() : '';
    const episodeId = typeof req.body?.episodeId === 'string' ? req.body.episodeId.trim() : '';
    const requestedFileName =
      typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';
    const isTrailer = Boolean(req.body?.isTrailer);
    const mediaKind = req.body?.mediaKind === 'video' ? 'video' : 'audio';

    // Staff preview authorization for newly uploaded files not yet saved to a story
    if (!storyId && requestedFileName) {
      if (!user || (!hasStaffPermission(user, 'manage_media') && !hasStaffPermission(user, 'manage_stories'))) {
        res.status(user ? 403 : 401).json({ error: 'Authorized staff credentials required.' });
        return;
      }
      const safe = resolveSafeUploadPath(UPLOADS_DIR, requestedFileName);
      if (!safe) {
        res.status(400).json({ error: 'Invalid media filename.' });
        return;
      }
      const mt = createSignedMediaToken(
        MEDIA_SIGNING_SECRET,
        { fn: safe.fileName, uid: user.id },
        7200,
      );
      res.json({ streamUrl: `/api/uploads/${safe.fileName}?mt=${encodeURIComponent(mt)}` });
      return;
    }

    // Always refresh authoritative episode data & isFree flag from Firestore before media playback authorization.
    // Fail closed if Firestore is unavailable so stale cached isFree flags can never grant unauthorized access.
    const storyLookup = await lookupAuthoritativeStory(
      storyId,
      extractBearerToken(req),
    );
    if (storyLookup.status === 'unavailable') {
      res.status(503).json({
        error: 'Unable to verify latest episode authorization status.',
        reason: 'AUTHZ_REFRESH_UNAVAILABLE',
      });
      return;
    }
    if (storyLookup.status === 'not_found') {
      res.status(404).json({ error: 'Story not found.' });
      return;
    }
    const story = storyLookup.story;
    if (!options.skipCloudHydration || options.firestoreStoryFetcherOverride) {
      upsertStoryInLocalCache(story);
    }

    const isAuthorizedStaff =
      user?.role === 'admin' ||
      hasStaffPermission(user, 'manage_stories') ||
      hasStaffPermission(user, 'manage_media');

    if (story.publicationStatus !== 'published' && !isAuthorizedStaff) {
      res.status(403).json({ error: 'Draft content requires staff authorization.' });
      return;
    }

    if (isTrailer) {
      const rawTrailer = mediaKind === 'video' ? story.trailerVideoUrl : story.trailerAudioUrl;
      if (rawTrailer) {
        const clean = stripMediaTokenQuery(rawTrailer) || rawTrailer;
        const fn = extractUploadedFilenameFromUrl(clean);
        if (fn) {
          const mt = createSignedMediaToken(
            MEDIA_SIGNING_SECRET,
            { fn, sid: story.id, eid: 'trailer', uid: user?.id || 'guest' },
            7200,
          );
          res.json({ streamUrl: `/api/uploads/${fn}?mt=${encodeURIComponent(mt)}` });
          return;
        }
        res.json({ streamUrl: clean });
        return;
      }
      res.json({ streamUrl: `/api/audio/${encodeURIComponent(story.id)}/trailer/trailer.wav` });
      return;
    }

    const ep = episodeId ? story.episodes.find((e) => e.id === episodeId) : story.episodes[0];
    if (!ep) {
      res.status(404).json({ error: 'Episode not found.' });
      return;
    }

    const isFree = story.ticketPriceInr <= 0 || Boolean(ep.isFree);
    if (!isFree && !isAuthorizedStaff) {
      if (!user) {
        res.status(401).json({ error: 'Authentication required for premium media.' });
        return;
      }
      if (!userHasStoryAccess(user, story)) {
        res.status(403).json({ error: 'Verified ticket or eligible active N-Pass required.' });
        return;
      }
    }

    const rawUrl = mediaKind === 'video' ? ep.videoUrl : ep.audioUrl;
    if (rawUrl) {
      const clean = stripMediaTokenQuery(rawUrl) || rawUrl;
      const fn = extractUploadedFilenameFromUrl(clean);
      if (fn) {
        const mt = createSignedMediaToken(
          MEDIA_SIGNING_SECRET,
          { fn, sid: story.id, eid: ep.id, uid: user?.id || 'guest' },
          7200,
        );
        res.json({ streamUrl: `/api/uploads/${fn}?mt=${encodeURIComponent(mt)}` });
        return;
      }
      res.json({ streamUrl: clean });
      return;
    }

    if (mediaKind === 'video') {
      res.status(404).json({ error: 'Video stream not attached to this episode.' });
      return;
    }

    const mt = createSignedMediaToken(
      MEDIA_SIGNING_SECRET,
      { sid: story.id, eid: ep.id, uid: user?.id || 'guest' },
      7200,
    );
    res.json({
      streamUrl: `/api/audio/${encodeURIComponent(story.id)}/episode/${encodeURIComponent(
        ep.id,
      )}.wav?mt=${encodeURIComponent(mt)}`,
    });
  });

  // ---------------------------------------------------------------------------
  // PROTECTED AUDIO STREAMING WITH RANGE SUPPORT (TRAILERS + ENTITLED EPISODES)
  // ---------------------------------------------------------------------------
  app.get('/api/audio/:storyId/:trackType/:trackId.wav', async (req: Request, res: Response) => {
    const { storyId, trackType, trackId } = req.params;
    const story = state.stories.find((s) => s.id === storyId);
    if (!story) {
      res.status(404).send('Story not found');
      return;
    }

    let audioKey = story.trailerAudioKey;
    let durationSeconds = story.trailerDurationSeconds || 40;

    if (trackType === 'episode') {
      const ep = story.episodes.find((e) => e.id === trackId);
      if (!ep) {
        res.status(404).send('Episode not found');
        return;
      }
      const isFree =
        story.publicationStatus === 'published' &&
        (story.ticketPriceInr <= 0 || Boolean(ep.isFree));
      const mtQuery = typeof req.query.mt === 'string' ? req.query.mt.trim() : '';
      const verifiedMt = mtQuery ? verifySignedMediaToken(MEDIA_SIGNING_SECRET, mtQuery) : null;
      const validSignedToken = Boolean(
        verifiedMt && verifiedMt.sid === story.id && verifiedMt.eid === trackId,
      );

      if (!isFree && !validSignedToken) {
        const user = await resolveAuthenticatedUser(req);
        const isAuthorizedStaff =
          user?.role === 'admin' || hasStaffPermission(user, 'manage_stories');
        if (!user) {
          res.status(401).json({
            error: 'Authentication required to stream this episode.',
          });
          return;
        }
        if (!isAuthorizedStaff && !userHasStoryAccess(user, story)) {
          res.status(403).json({
            error: 'Verified ticket or eligible active membership is required to stream this episode.',
          });
          return;
        }
      }

      audioKey = ep.audioKey;
      durationSeconds = ep.durationSeconds || 75;
    }

    const cacheKey = `${audioKey}_${durationSeconds}`;
    let wavBuffer = audioBufferCache.get(cacheKey);
    if (!wavBuffer) {
      wavBuffer = synthesizeAtmosphericWav(audioKey, durationSeconds);
      audioBufferCache.set(cacheKey, wavBuffer);
    }

    if (req.query.download !== undefined || req.query.dl !== undefined) {
      res.status(403).json({ error: 'Direct downloading of protected audio streams is disabled.' });
      return;
    }
    if ((req.get('sec-fetch-dest') || '').toLowerCase() === 'document') {
      res.status(403).json({ error: 'Audio streaming is permitted only within the official player.' });
      return;
    }

    const totalLength = wavBuffer.length;
    const range = req.headers.range;

    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, no-store');

    if (range) {
      const match = /bytes=(\d+)-(\d*)/.exec(range);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? Math.min(totalLength - 1, parseInt(match[2], 10)) : totalLength - 1;
        if (start < totalLength && start <= end) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${totalLength}`);
          res.setHeader('Content-Length', String(end - start + 1));
          res.end(wavBuffer.subarray(start, end + 1));
          return;
        }
      }
    }

    res.status(200);
    res.setHeader('Content-Length', String(totalLength));
    res.end(wavBuffer);
  });

  // ---------------------------------------------------------------------------
  // AUTHORIZED RBAC ADMIN & EDITOR STUDIO ENDPOINTS (STRICT SERVER VERIFICATION)
  // ---------------------------------------------------------------------------

  app.get('/api/admin/overview', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!hasAnyStaffAccess(user)) {
      res.status(403).json({ error: 'Authorized Admin or Editor credentials required.' });
      return;
    }

    const isOwnerAdmin = user?.role === 'admin';
    res.json({
      stories: sortStoriesNewestFirst(state.stories),
      categories: computeCategories(),
      orders: isOwnerAdmin ? state.orders : [],
      users: isOwnerAdmin ? Object.values(state.users) : [],
      editors: isOwnerAdmin ? Object.values(state.editors || {}) : [],
      nPassPriceInr: isOwnerAdmin
        ? state.nPassMonthlyPriceInr || NPASS_MONTHLY_PRICE_INR
        : undefined,
      adSettings: normalizeAdSettings(state.adSettings, 'published'),
      adDraftSettings: normalizeAdSettings(
        state.adDraftSettings || state.adSettings,
        'draft',
      ),
    });
  });

  // Owner/Admin Only: List, Add/Update, or Revoke Editor Permissions
  app.get('/api/admin/editors', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Owner/Administrator role required to manage editors.' });
      return;
    }
    res.json({ editors: Object.values(state.editors || {}) });
  });

  app.post('/api/admin/editors', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Owner/Administrator role required to manage editors.' });
      return;
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const uid = typeof req.body?.uid === 'string' ? req.body.uid.trim() : undefined;
    const permissions = sanitizeEditorPermissions(req.body?.permissions);

    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Valid editor email address is required.' });
      return;
    }
    if (permissions.length === 0) {
      res.status(400).json({ error: 'At least one content permission must be granted.' });
      return;
    }
    if (email === user.email.toLowerCase()) {
      res.status(400).json({ error: 'Owner/Admin cannot be downgraded to an Editor.' });
      return;
    }

    state.editors = state.editors || {};
    const existing = state.editors[email];
    const nowIso = new Date().toISOString();

    state.editors[email] = {
      uid: uid || existing?.uid,
      email,
      name: name || existing?.name || email.split('@')[0],
      permissions,
      grantedBy: user.firebaseUid || user.id,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    // Sync cached user profile immediately if already registered
    for (const u of Object.values(state.users)) {
      if (u.email.toLowerCase() === email && u.role !== 'admin') {
        u.role = 'editor';
        u.permissions = permissions;
        if (name) u.name = name;
      }
    }

    saveState();
    void syncEditorToFirestoreRest(state.editors[email], extractBearerToken(req));
    res.json({ editors: Object.values(state.editors) });
  });

  app.delete('/api/admin/editors/:email', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Owner/Administrator role required to revoke editors.' });
      return;
    }

    const email = decodeURIComponent(req.params.email || '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Editor email is required.' });
      return;
    }

    let deletedUid: string | undefined;
    if (state.editors && state.editors[email]) {
      deletedUid = state.editors[email].uid;
      delete state.editors[email];
    }

    for (const u of Object.values(state.users)) {
      if (u.email.toLowerCase() === email && u.role === 'editor') {
        u.role = 'listener';
        u.permissions = undefined;
      }
    }

    saveState();
    if (deletedUid) {
      void deleteEditorFromFirestoreRest(deletedUid, extractBearerToken(req));
    }
    res.json({ editors: Object.values(state.editors || {}) });
  });

  // Upload custom audio, video, or image files (Requires manage_media + MIME/magic-byte/size/overwrite protections)
  app.post('/api/admin/upload-media', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasStaffPermission(user, 'manage_media')) {
      res.status(403).json({ error: 'Permission required: manage_media.' });
      return;
    }

    const { fileData, fileName, mediaType, mimeType, accessTier: rawTier } = req.body || {};
    if (!fileData || typeof fileData !== 'string') {
      res.status(400).json({ error: 'File data is required.' });
      return;
    }

    try {
      let buffer: Buffer;
      let parsedMime = typeof mimeType === 'string' ? mimeType : '';

      if (fileData.startsWith('data:')) {
        const matches = fileData.match(/^data:([A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+)(?:;[A-Za-z0-9=_-]+)*;base64,(.+)$/);
        if (!matches || !matches[2]) {
          res.status(400).json({ error: 'Invalid data URI media payload.' });
          return;
        }
        parsedMime = matches[1].toLowerCase();
        buffer = Buffer.from(matches[2], 'base64');
      } else {
        buffer = Buffer.from(fileData, 'base64');
      }

      if (!buffer || buffer.length === 0) {
        res.status(400).json({ error: 'Uploaded media payload is empty.' });
        return;
      }

      const specResult = resolveExtensionSpec(
        typeof fileName === 'string' ? fileName : undefined,
        parsedMime,
        typeof mediaType === 'string' ? mediaType : undefined,
      );
      if (!specResult) {
        res.status(400).json({ error: 'Unsupported or disallowed file extension / MIME type.' });
        return;
      }

      const { spec, resolvedExt } = specResult;
      if (buffer.length > spec.maxBytes) {
        res.status(413).json({
          error: `File exceeds maximum allowed size (${Math.round(spec.maxBytes / (1024 * 1024))} MB).`,
        });
        return;
      }

      if (!verifyMediaMagicBytes(buffer.subarray(0, 64), resolvedExt)) {
        res.status(400).json({
          error: 'File signature mismatch: content does not match declared media format.',
        });
        return;
      }

      const accessTier: MediaTier =
        spec.kind === 'image' ? 'free' : rawTier === 'premium' ? 'premium' : 'free';
      const safeName = createUniqueUploadFilename(
        typeof fileName === 'string' ? fileName : undefined,
        resolvedExt,
        accessTier,
      );
      const resolved = resolveSafeUploadPath(UPLOADS_DIR, safeName);
      if (!resolved) {
        res.status(400).json({ error: 'Generated filename rejected by path policy.' });
        return;
      }

      // Atomic create (O_EXCL): never overwrites existing files
      fs.writeFileSync(resolved.targetPath, buffer, { flag: 'wx' });

      const gcsObjectPath = await mirrorUploadToGcsIfAvailable({
        filePath: resolved.targetPath,
        fileName: resolved.fileName,
        accessTier,
        folder: spec.folder,
        mimeType: spec.mime,
      });

      mediaManifest[resolved.fileName] = {
        fileName: resolved.fileName,
        accessTier,
        folder: spec.folder,
        mediaType: spec.kind,
        mimeType: spec.mime,
        sizeBytes: buffer.length,
        uploadedByUid: user.firebaseUid || user.id,
        gcsObjectPath,
        createdAt: new Date().toISOString(),
      };
      saveMediaManifest();

      const canonicalUrl = `/api/uploads/${resolved.fileName}`;
      const previewToken = createSignedMediaToken(
        MEDIA_SIGNING_SECRET,
        { fn: resolved.fileName, uid: user.id },
        7200,
      );
      res.json({
        url: canonicalUrl,
        previewUrl: `${canonicalUrl}?mt=${encodeURIComponent(previewToken)}`,
        fileName: resolved.fileName,
        accessTier,
        sizeBytes: buffer.length,
        mediaType: spec.kind,
      });
    } catch {
      res.status(500).json({ error: 'Failed to process and store media file.' });
    }
  });

  // Chunked Resumable Upload Protocol (Supports up to 150MB audio/video cleanly with progress %)
  app.post('/api/admin/upload-media/init', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasStaffPermission(user, 'manage_media')) {
      res.status(403).json({ error: 'Permission required: manage_media.' });
      return;
    }

    const { fileName, fileSize, mediaType, mimeType, accessTier: rawTier } = req.body || {};
    const sizeNum = Number(fileSize);
    if (!fileName || typeof fileName !== 'string' || !Number.isFinite(sizeNum) || sizeNum <= 0) {
      res.status(400).json({ error: 'Valid fileName and positive fileSize are required.' });
      return;
    }

    const specResult = resolveExtensionSpec(
      fileName,
      typeof mimeType === 'string' ? mimeType : '',
      typeof mediaType === 'string' ? mediaType : undefined,
    );
    if (!specResult) {
      res.status(400).json({ error: 'Unsupported or disallowed file type.' });
      return;
    }

    const { spec, resolvedExt } = specResult;
    if (sizeNum > spec.maxBytes) {
      res.status(413).json({
        error: `File exceeds maximum allowed size (${Math.round(spec.maxBytes / (1024 * 1024))} MB).`,
      });
      return;
    }

    pruneExpiredUploadSessions();
    const userActiveSessions = Array.from(uploadSessions.values()).filter(
      (s) => s.userId === user.id,
    ).length;
    if (
      userActiveSessions >= MAX_UPLOAD_SESSIONS_PER_USER ||
      uploadSessions.size >= MAX_TOTAL_UPLOAD_SESSIONS
    ) {
      res.status(429).json({
        error: 'Too many concurrent upload sessions in progress. Please wait and retry.',
      });
      return;
    }

    const accessTier: MediaTier =
      spec.kind === 'image' ? 'free' : rawTier === 'premium' ? 'premium' : 'free';
    const uploadId = crypto.randomBytes(16).toString('hex');
    const tempPath = path.join(CHUNK_STAGING_DIR, `${uploadId}.part`);

    uploadSessions.set(uploadId, {
      uploadId,
      userId: user.id,
      originalName: fileName,
      mediaType: spec.kind,
      folder: spec.folder,
      mimeType: spec.mime,
      resolvedExt,
      accessTier,
      expectedSize: sizeNum,
      maxBytes: spec.maxBytes,
      tempPath,
      bytesWritten: 0,
      createdAt: Date.now(),
    });

    res.json({ uploadId, chunkSize: 4 * 1024 * 1024 });
  });

  app.put(
    '/api/admin/upload-media/chunk/:uploadId',
    express.raw({ type: 'application/octet-stream', limit: '8mb' }),
    async (req: Request, res: Response) => {
      const user = await resolveAuthenticatedUser(req);
      if (!user || !hasStaffPermission(user, 'manage_media')) {
        res.status(user ? 403 : 401).json({ error: 'Permission required: manage_media.' });
        return;
      }

      pruneExpiredUploadSessions();
      const session = uploadSessions.get(req.params.uploadId);
      if (!session || session.userId !== user.id) {
        res.status(404).json({ error: 'Upload session not found or expired.' });
        return;
      }

      const chunk = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (chunk.length === 0) {
        res.status(400).json({ error: 'Empty upload chunk.' });
        return;
      }
      if (session.bytesWritten + chunk.length > session.maxBytes || session.bytesWritten + chunk.length > session.expectedSize) {
        uploadSessions.delete(session.uploadId);
        fs.rmSync(session.tempPath, { force: true });
        res.status(413).json({ error: 'Uploaded data exceeded declared or allowed file size.' });
        return;
      }

      fs.appendFileSync(session.tempPath, chunk);
      session.bytesWritten += chunk.length;
      res.json({ bytesWritten: session.bytesWritten, expectedSize: session.expectedSize });
    },
  );

  app.post('/api/admin/upload-media/complete/:uploadId', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || !hasStaffPermission(user, 'manage_media')) {
      res.status(user ? 403 : 401).json({ error: 'Permission required: manage_media.' });
      return;
    }

    const session = uploadSessions.get(req.params.uploadId);
    if (!session || session.userId !== user.id) {
      res.status(404).json({ error: 'Upload session not found.' });
      return;
    }
    uploadSessions.delete(session.uploadId);

    try {
      if (!fs.existsSync(session.tempPath) || session.bytesWritten !== session.expectedSize) {
        fs.rmSync(session.tempPath, { force: true });
        res.status(400).json({ error: 'Incomplete upload stream.' });
        return;
      }

      const fd = fs.openSync(session.tempPath, 'r');
      const head = Buffer.alloc(64);
      const bytesRead = fs.readSync(fd, head, 0, 64, 0);
      fs.closeSync(fd);

      if (!verifyMediaMagicBytes(head.subarray(0, bytesRead), session.resolvedExt)) {
        fs.rmSync(session.tempPath, { force: true });
        res.status(400).json({
          error: 'File signature mismatch: content does not match declared media format.',
        });
        return;
      }

      const safeName = createUniqueUploadFilename(
        session.originalName,
        session.resolvedExt,
        session.accessTier,
      );
      const resolved = resolveSafeUploadPath(UPLOADS_DIR, safeName);
      if (!resolved || fs.existsSync(resolved.targetPath)) {
        fs.rmSync(session.tempPath, { force: true });
        res.status(409).json({ error: 'Target upload collision or unsafe filename.' });
        return;
      }

      fs.renameSync(session.tempPath, resolved.targetPath);

      const gcsObjectPath = await mirrorUploadToGcsIfAvailable({
        filePath: resolved.targetPath,
        fileName: resolved.fileName,
        accessTier: session.accessTier,
        folder: session.folder,
        mimeType: session.mimeType,
      });

      mediaManifest[resolved.fileName] = {
        fileName: resolved.fileName,
        accessTier: session.accessTier,
        folder: session.folder,
        mediaType: session.mediaType,
        mimeType: session.mimeType,
        sizeBytes: session.bytesWritten,
        uploadedByUid: user.firebaseUid || user.id,
        gcsObjectPath,
        createdAt: new Date().toISOString(),
      };
      saveMediaManifest();

      const canonicalUrl = `/api/uploads/${resolved.fileName}`;
      const previewToken = createSignedMediaToken(
        MEDIA_SIGNING_SECRET,
        { fn: resolved.fileName, uid: user.id },
        7200,
      );
      res.json({
        url: canonicalUrl,
        previewUrl: `${canonicalUrl}?mt=${encodeURIComponent(previewToken)}`,
        fileName: resolved.fileName,
        accessTier: session.accessTier,
        sizeBytes: session.bytesWritten,
        mediaType: session.mediaType,
      });
    } catch {
      fs.rmSync(session.tempPath, { force: true });
      res.status(500).json({ error: 'Failed to finalize uploaded media file.' });
    }
  });

  // Automatic Bengali-to-Hindi story translation (Requires translate_stories)
  app.post('/api/admin/translate', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!hasStaffPermission(user, 'translate_stories')) {
      res.status(403).json({ error: 'Permission required: translate_stories.' });
      return;
    }

    const { title, subtitle, genre, synopsis, episodes } = req.body || {};

    const dictionary: Record<string, string> = {
      'রহস্য-রোমাঞ্চ': 'रहस्य-रोमांच',
      'ভৌতিক': 'अलौकिक / हॉरर',
      'গোয়েন্দা': 'जासूसी रहस्य',
      'লোকজ থ্রিলার': 'लोककथा थ्रिलर',
      'মনস্তাত্ত্বিক থ্রিলার': 'मनोवैज्ञानिक थ्रिलर',
      'অতিপ্রাকৃতিক থ্রিলার': 'अलौकिक थ्रिलर',
      'ডার্ক ফ্যান্টাসি': 'डार्क फैंटेसी',
      'লোকজ অ্যানিমেশন': 'लोकज एनीमेशन',
      'অ্যানিমেশন থ্রিলার': 'एनीमेशन थ्रिलर',
      'ঐতিহাসিক রহস্য': 'ऐतिहासिक रहस्य',
      'সিনেমাটিক ফিল্ম': 'सिनेमैटिक फिल्म',
      'নাটকীয় ফিল্ম': 'नाटकीय फिल्म',
      'কুয়াশার ডাক': 'कोहरे की पुकार',
      'নীল পদ্মের রহস্য': 'नील कमल का रहस्य',
      'অভিশপ্ত জমিদার বাড়ি': 'शापित हवेली की दास्तान',
      'শালবনের শেষ প্রহরী': 'साल के जंगल का आखिरी पहरेदार',
      'বনবিবির অরণ্য গাথা': 'वनदेवी की अरण्य गाथा',
      'পর্ব ১: সূচনা': 'अध्याय 1: आरंभ',
      'পর্ব ১': 'अध्याय 1',
      'পর্ব ২': 'अध्याय 2',
      'পর্ব ৩': 'अध्याय 3',
      'পর্ব ৪': 'अध्याय 4',
      'পর্ব ৫': 'अध्याय 5',
    };

    const simpleTranslate = (text: string): string => {
      if (!text) return '';
      let out = text;
      for (const [k, v] of Object.entries(dictionary)) {
        out = out.replace(new RegExp(k, 'g'), v);
      }
      out = out
        .replace(/পর্ব\s*([০-৯0-9]+)/g, 'अध्याय $1')
        .replace(/১/g, '1')
        .replace(/২/g, '2')
        .replace(/৩/g, '3')
        .replace(/৪/g, '4')
        .replace(/৫/g, '5')
        .replace(/৬/g, '6')
        .replace(/৭/g, '7')
        .replace(/৮/g, '8')
        .replace(/৯/g, '9')
        .replace(/০/g, '0');
      return out;
    };

    if (process.env.GEMINI_API_KEY) {
      try {
        const { GoogleGenAI } = await import('@google/genai');
        const ai = new GoogleGenAI();
        const prompt = `You are an expert bilingual Bengali-to-Hindi literary translator for 'Goppo Kahini', a premium audio storytelling and video entertainment platform.
Translate the following Bengali story metadata into evocative, cinematic Hindi (Devanagari script):
Title: ${title || ''}
Subtitle: ${subtitle || ''}
Genre: ${genre || ''}
Synopsis: ${synopsis || ''}
Episodes: ${JSON.stringify(episodes || [])}

Respond with strictly valid JSON in this exact structure:
{
  "title": "Hindi translated title",
  "subtitle": "Hindi translated subtitle",
  "genre": "Hindi translated genre",
  "synopsis": "Hindi translated synopsis",
  "episodes": [
    { "title": "Hindi episode title", "synopsis": "Hindi episode synopsis" }
  ]
}`;

        const response = await ai.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: prompt,
        });

        const rawText = response.text || '';
        const cleaned = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleaned);

        res.json({
          success: true,
          source: 'gemini-3.8-flash',
          translation: {
            title: parsed.title || simpleTranslate(title),
            subtitle: parsed.subtitle || simpleTranslate(subtitle),
            genre: parsed.genre || simpleTranslate(genre),
            synopsis: parsed.synopsis || simpleTranslate(synopsis),
            episodes: Array.isArray(parsed.episodes)
              ? parsed.episodes
              : (episodes || []).map((ep: { title: string; synopsis?: string }) => ({
                  title: simpleTranslate(ep.title),
                  synopsis: simpleTranslate(ep.synopsis || ''),
                })),
          },
        });
        return;
      } catch {
        // Fall back gracefully to built-in dictionary
      }
    }

    const fallbackEpisodes = (episodes || []).map((ep: { title: string; synopsis?: string }) => ({
      title: simpleTranslate(ep.title) || `अध्याय ${ep.title.replace(/[^0-9]/g, '') || '1'}`,
      synopsis: simpleTranslate(ep.synopsis || ''),
    }));

    res.json({
      success: true,
      source: 'offline-dictionary',
      translation: {
        title: dictionary[title] || `${simpleTranslate(title)} (हिंदी रूपांतरण)`,
        subtitle: simpleTranslate(subtitle) || 'एक रहस्यमयी और रोमांचक दास्तान',
        genre: dictionary[genre] || 'रहस्य-रोमांच',
        synopsis: simpleTranslate(synopsis) || synopsis,
        episodes: fallbackEpisodes,
      },
    });
  });

  // Serve stored uploads with path traversal protection, MIME hardening, and premium entitlement control
  app.get('/api/uploads/:fileName', async (req: Request, res: Response) => {
    const resolved = resolveSafeUploadPath(UPLOADS_DIR, req.params.fileName || '');
    if (!resolved) {
      res.status(400).json({ error: 'Invalid media filename or unsafe path.' });
      return;
    }

    const { fileName, targetPath } = resolved;
    const accessInfo = isUploadFilePubliclyAccessible(fileName);

    if (!accessInfo.isPublicFree) {
      const mtQuery = typeof req.query.mt === 'string' ? req.query.mt.trim() : '';
      const verifiedMt = mtQuery ? verifySignedMediaToken(MEDIA_SIGNING_SECRET, mtQuery) : null;
      const validSignedToken = Boolean(verifiedMt && verifiedMt.fn === fileName);

      if (!validSignedToken) {
        const user = await resolveAuthenticatedUser(req);
        if (!user) {
          res.status(401).json({ error: 'Authentication required to access protected media.' });
          return;
        }
        const isStaff =
          user.role === 'admin' ||
          hasStaffPermission(user, 'manage_stories') ||
          hasStaffPermission(user, 'manage_media');

        const hasEntitledStory =
          !accessInfo.isDraftOnly &&
          accessInfo.owningStories.some((s) => userHasStoryAccess(user, s));

        if (!isStaff && !hasEntitledStory) {
          res.status(403).json({
            error: 'Verified ticket, eligible N-Pass, or authorized staff access required.',
          });
          return;
        }
      }
    }

    if (req.query.download !== undefined || req.query.dl !== undefined) {
      res.status(403).json({ error: 'Direct file downloads are disabled.' });
      return;
    }

    const manifest = mediaManifest[fileName];
    const ext = path.extname(fileName).slice(1).toLowerCase();
    const specResult = resolveExtensionSpec(fileName, manifest?.mimeType, manifest?.mediaType);
    const safeMime = manifest?.mimeType || specResult?.spec.mime || 'application/octet-stream';
    const isAudioOrVideo = specResult?.spec.kind === 'audio' || specResult?.spec.kind === 'video';

    if (isAudioOrVideo && (req.get('sec-fetch-dest') || '').toLowerCase() === 'document') {
      res.status(403).json({
        error: 'Direct browser tab downloads are disabled. Stream inside goppokahini.in.',
      });
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader(
      'Cross-Origin-Resource-Policy',
      isAudioOrVideo ? 'same-origin' : 'cross-origin',
    );
    res.setHeader(
      'Cache-Control',
      accessInfo.isPublicFree && !isAudioOrVideo ? 'public, max-age=86400' : 'private, no-store',
    );
    res.setHeader('Accept-Ranges', 'bytes');

    if (fs.existsSync(targetPath)) {
      res.setHeader('Content-Type', safeMime);
      res.sendFile(targetPath);
      return;
    }

    const gcsCandidates: string[] = [];
    if (manifest?.gcsObjectPath) {
      gcsCandidates.push(manifest.gcsObjectPath);
    } else if (specResult) {
      gcsCandidates.push(`stories/${accessInfo.inferredTier}/${specResult.spec.folder}/${fileName}`);
      const altTier = accessInfo.inferredTier === 'premium' ? 'free' : 'premium';
      gcsCandidates.push(`stories/${altTier}/${specResult.spec.folder}/${fileName}`);
    }

    for (const candidateObj of gcsCandidates) {
      const gcsRes = await fetchFromGcsFallback(candidateObj, req.headers.range);
      if (gcsRes) {
        res.status(gcsRes.status);
        res.setHeader('Content-Type', safeMime);
        if (gcsRes.contentRange) res.setHeader('Content-Range', gcsRes.contentRange);
        if (gcsRes.contentLength) res.setHeader('Content-Length', gcsRes.contentLength);
        res.end(gcsRes.body);
        return;
      }
    }

    res.status(404).send(`Uploaded media (${ext || 'unknown'}) not found.`);
  });

  app.put('/api/admin/categories', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!hasStaffPermission(user, 'manage_categories')) {
      res.status(403).json({ error: 'Permission required: manage_categories.' });
      return;
    }
    const categoryId = req.body?.categoryId as ContentCategory;
    const enabled = Boolean(req.body?.enabled);
    if (!['audio', 'animation', 'films'].includes(categoryId)) {
      res.status(400).json({ error: 'Invalid category.' });
      return;
    }
    state.categoryToggles[categoryId] = enabled;
    saveState();
    void syncCategoryToFirestoreRest(
      categoryId,
      enabled,
      user?.firebaseUid || user?.id || 'admin',
      extractBearerToken(req),
    );
    res.json({ categories: computeCategories() });
  });

  app.post('/api/admin/stories', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!hasStaffPermission(user, 'manage_stories')) {
      res.status(403).json({ error: 'Permission required: manage_stories.' });
      return;
    }
    const body = req.body as Partial<StoryItem>;
    if (!body?.title || !body?.language || !body?.genre) {
      res.status(400).json({ error: 'Language, title, and genre are required.' });
      return;
    }

    const rawId = body.id && typeof body.id === 'string' ? body.id.trim() : '';
    const id =
      (rawId.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/^_+/, '').slice(0, 128)) ||
      `${body.language === 'hi' ? 'hi' : 'bn'}-${crypto.randomBytes(4).toString('hex')}`;

    const accessPolicy: AccessPolicy =
      body.accessPolicy === 'ticket_only' || body.accessPolicy === 'npass_included'
        ? body.accessPolicy
        : 'both';

    const canSetHero = hasStaffPermission(user, 'manage_hero');
    const existingStory = state.stories.find((s) => s.id === id);
    const desiredHero = canSetHero
      ? Boolean(body.isFeaturedHero)
      : Boolean(existingStory?.isFeaturedHero);

    const nowIso = new Date().toISOString();
    const clampedPrice =
      body.ticketPriceInr === 0
        ? 0
        : Math.min(50000, Math.max(1, Number(body.ticketPriceInr) || DEFAULT_TICKET_PRICE_INR));
    const safeCollections =
      Array.isArray(body.collections) && body.collections.length > 0
        ? body.collections.filter((c) => typeof c === 'string' && c.length > 0).slice(0, 10)
        : existingStory?.collections || ['new'];

    const newStory: StoryItem = {
      id,
      language: body.language === 'hi' ? 'hi' : 'bn',
      category:
        body.category === 'animation' || body.category === 'films'
          ? body.category
          : 'audio',
      collections: safeCollections as StoryItem['collections'],
      isFeaturedHero: desiredHero,
      updatedAt: nowIso,
      title: body.title.trim().slice(0, 200),
      subtitle: (body.subtitle?.trim() || '').slice(0, 300),
      synopsis: (body.synopsis?.trim() || '').slice(0, 3000),
      writer: (body.writer?.trim() || 'Goppo Kahini Studio').slice(0, 120),
      narrator: (body.narrator?.trim() || 'Goppo Kahini Ensemble').slice(0, 120),
      genre: body.genre.trim().slice(0, 100),
      coverArt: (body.coverArt?.trim() || (body.language === 'hi' ? 'hi_cover_haveli' : 'bn_cover_salbon')).slice(0, 1000),
      heroArt: (body.heroArt?.trim() || body.coverArt?.trim() || (body.language === 'hi' ? 'hi_hero_ghat' : 'bn_hero_zamindar')).slice(0, 1000),
      mediaType:
        body.mediaType ||
        (body.category === 'animation' || body.category === 'films' ? 'video' : 'audio'),
      trailerTitle: (body.trailerTitle?.trim() || `Trailer — ${body.title.trim()}`).slice(0, 220),
      trailerDurationLabel: (body.trailerDurationLabel || '00:45').slice(0, 20),
      trailerDurationSeconds: Math.min(36000, Math.max(0, Number(body.trailerDurationSeconds) || 40)),
      trailerAudioKey: `${id}_trailer`.slice(0, 140),
      trailerAudioUrl: stripMediaTokenQuery(body.trailerAudioUrl)?.slice(0, 1000),
      trailerVideoUrl: stripMediaTokenQuery(body.trailerVideoUrl)?.slice(0, 1000),
      totalDurationLabel: (body.totalDurationLabel || '20m').slice(0, 30),
      ticketPriceInr: clampedPrice,
      accessPolicy,
      publicationStatus: body.publicationStatus === 'draft' ? 'draft' : 'published',
      releaseYear: Math.min(2100, Math.max(1900, Number(body.releaseYear) || 2026)),
      episodes:
        Array.isArray(body.episodes) && body.episodes.length > 0
          ? body.episodes.slice(0, 100).map((ep, index) => ({
              id: (ep.id || `${id}-ep-${index + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
              number: index + 1,
              title: (ep.title || `Episode ${index + 1}`).slice(0, 200),
              durationLabel: (ep.durationLabel || '14:00').slice(0, 20),
              durationSeconds: Math.min(86400, Math.max(1, Number(ep.durationSeconds) || 75)),
              audioKey: (ep.audioKey || `${id}_ep_${index + 1}`).slice(0, 140),
              audioUrl: stripMediaTokenQuery(ep.audioUrl)?.slice(0, 1000),
              videoUrl: stripMediaTokenQuery(ep.videoUrl)?.slice(0, 1000),
              ...(typeof ep.storagePath === 'string' && ep.storagePath.trim()
                ? { storagePath: ep.storagePath.trim().slice(0, 500) }
                : {}),
              mediaType:
                ep.mediaType ||
                (body.category === 'animation' || body.category === 'films' ? 'video' : 'audio'),
              synopsis: (ep.synopsis || '').slice(0, 1000),
              ...(ep.isFree ? { isFree: true } : {}),
            }))
          : [
              {
                id: `${id}-ep-1`,
                number: 1,
                title: body.language === 'hi' ? 'अध्याय 1' : 'পর্ব ১',
                durationLabel: '15:00',
                durationSeconds: 75,
                audioKey: `${id}_ep_1`,
                synopsis: (body.synopsis?.trim() || '').slice(0, 1000),
              },
            ],
    };

    if (newStory.isFeaturedHero) {
      for (const s of state.stories) {
        if (s.language === newStory.language) {
          s.isFeaturedHero = false;
        }
      }
    }

    const existingIdx = state.stories.findIndex((s) => s.id === id);
    if (existingIdx >= 0) {
      state.stories[existingIdx] = newStory;
    } else {
      state.stories.unshift(newStory);
    }

    if (Array.isArray(state.deletedStoryIds) && state.deletedStoryIds.includes(id)) {
      state.deletedStoryIds = state.deletedStoryIds.filter((sid) => sid !== id);
    }
    state.stories = sortStoriesNewestFirst(state.stories);
    saveState();
    const firestoreSynced = await syncStoryToFirestoreRest(newStory, extractBearerToken(req));
    res.json({
      savedStoryId: id,
      firestoreSynced,
      stories: sanitizeStoriesForViewer(state.stories, user),
      categories: computeCategories(),
    });
  });

  // Bulk delete stories (Owner/Admin for published stories; manage_stories for drafts)
  app.post('/api/admin/stories/bulk-delete', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!hasStaffPermission(user, 'manage_stories')) {
      res.status(403).json({ error: 'Permission required: manage_stories.' });
      return;
    }
    const rawIds: unknown[] = Array.isArray(req.body?.storyIds) ? req.body.storyIds : [];
    const requestedIds = Array.from(
      new Set(
        rawIds
          .map((id) => (typeof id === 'string' ? id.trim() : ''))
          .filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id)),
      ),
    );
    if (requestedIds.length === 0) {
      res.status(400).json({ error: 'No valid story IDs provided.' });
      return;
    }
    const targetStories = state.stories.filter((s) => requestedIds.includes(s.id));
    if (targetStories.some((s) => s.publicationStatus === 'published') && user?.role !== 'admin') {
      res.status(403).json({
        error: 'Only Owner/Administrator can permanently delete published stories.',
      });
      return;
    }

    saveStateBackup(`pre-bulk-delete-${requestedIds.length}`);
    const removeSet = new Set(requestedIds);
    state.stories = state.stories.filter((s) => !removeSet.has(s.id));
    state.deletedStoryIds = Array.from(
      new Set([...(state.deletedStoryIds || []), ...requestedIds]),
    );
    saveState();

    const bearer = extractBearerToken(req);
    const results = await Promise.all(
      requestedIds.map((sid) => deleteStoryFromFirestoreRest(sid, bearer)),
    );
    const firestoreDeletedCount = results.filter(Boolean).length;

    res.json({
      stories: sortStoriesNewestFirst(state.stories),
      categories: computeCategories(),
      deletedCount: targetStories.length,
      firestoreDeletedCount,
    });
  });

  // Delete story (Drafts: Admin or manage_stories Editor; Published stories: Owner/Admin ONLY)
  app.delete('/api/admin/stories/:id', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!hasStaffPermission(user, 'manage_stories')) {
      res.status(403).json({ error: 'Permission required: manage_stories.' });
      return;
    }
    const storyId = (req.params.id || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(storyId)) {
      res.status(400).json({ error: 'Invalid story ID.' });
      return;
    }
    const targetStory = state.stories.find((s) => s.id === storyId);
    if (!targetStory) {
      res.status(404).json({ error: 'Story not found.' });
      return;
    }
    if (targetStory.publicationStatus === 'published' && user?.role !== 'admin') {
      res.status(403).json({
        error: 'Only Owner/Administrator can permanently delete published stories. Unpublish to draft first.',
      });
      return;
    }
    saveStateBackup(`pre-delete-${storyId}`);
    state.stories = state.stories.filter((s) => s.id !== storyId);
    state.deletedStoryIds = Array.from(new Set([...(state.deletedStoryIds || []), storyId]));
    saveState();
    const firestoreDeleted = await deleteStoryFromFirestoreRest(storyId, extractBearerToken(req));
    res.json({
      stories: sortStoriesNewestFirst(state.stories),
      categories: computeCategories(),
      firestoreDeleted,
    });
  });

  // Update platform settings (OWNER / ADMIN ONLY)
  app.put('/api/admin/settings', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Owner/Administrator role required to change platform settings.' });
      return;
    }
    const nPassPrice = Number(req.body?.nPassMonthlyPriceInr);
    if (nPassPrice && nPassPrice > 0) {
      state.nPassMonthlyPriceInr = nPassPrice;
    }
    if (req.body?.paymentGateway && typeof req.body.paymentGateway === 'object') {
      const pg = req.body.paymentGateway;
      const prev = runtimeGatewayConfig;
      const nextProvider: 'cashfree' | 'razorpay' | 'sandbox' =
        pg.provider === 'razorpay' || pg.provider === 'sandbox' ? pg.provider : 'cashfree';
      runtimeGatewayConfig = {
        provider: nextProvider,
        enabled: pg.enabled !== false,
        keyId: typeof pg.keyId === 'string' ? pg.keyId.trim() : prev?.keyId || '',
        keySecret:
          typeof pg.keySecret === 'string' && pg.keySecret.trim()
            ? pg.keySecret.trim()
            : prev?.keySecret || '',
        webhookSecret:
          typeof pg.webhookSecret === 'string' ? pg.webhookSecret.trim() : prev?.webhookSecret || '',
      };
    }
    saveState();
    const effectiveCfg = resolveGatewayConfig();
    res.json({
      nPassMonthlyPriceInr: state.nPassMonthlyPriceInr || NPASS_MONTHLY_PRICE_INR,
      categories: computeCategories(),
      paymentGatewayConfigured: Boolean(effectiveCfg.enabled && effectiveCfg.keyId && effectiveCfg.keySecret),
      paymentGatewayProvider: effectiveCfg.provider,
    });
  });

  // Export full catalog state (OWNER / ADMIN ONLY)
  app.get('/api/admin/export', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Owner/Administrator role required to export data.' });
      return;
    }
    res.json({
      exportedAt: new Date().toISOString(),
      stories: state.stories,
      categories: computeCategories(),
      orders: state.orders,
      users: Object.values(state.users),
      editors: Object.values(state.editors || {}),
      nPassMonthlyPriceInr: state.nPassMonthlyPriceInr || NPASS_MONTHLY_PRICE_INR,
    });
  });

  // Import catalog state from backup (OWNER / ADMIN ONLY, validated non-empty + automatic pre-import backup)
  app.post('/api/admin/import', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Owner/Administrator role required to import catalog.' });
      return;
    }
    const importedStories = req.body?.stories;
    if (!Array.isArray(importedStories) || importedStories.length === 0) {
      res.status(400).json({ error: 'Import rejected: stories must be a non-empty array.' });
      return;
    }
    const allValid = importedStories.every(
      (s: unknown) =>
        Boolean(s) &&
        typeof s === 'object' &&
        typeof (s as StoryItem).id === 'string' &&
        /^[a-zA-Z0-9_-]{1,128}$/.test((s as StoryItem).id) &&
        typeof (s as StoryItem).title === 'string' &&
        (s as StoryItem).title.trim().length > 0 &&
        ((s as StoryItem).language === 'bn' || (s as StoryItem).language === 'hi') &&
        Array.isArray((s as StoryItem).episodes),
    );
    if (!allValid) {
      res.status(400).json({
        error: 'Import rejected: one or more story entries failed schema validation.',
      });
      return;
    }

    saveStateBackup('pre-import');
    state.stories = sortStoriesNewestFirst(importedStories as StoryItem[]);
    saveState();
    res.json({
      stories: state.stories,
      categories: computeCategories(),
    });
  });

  // ---------------------------------------------------------------------------
  // WEB PUSH / FIREBASE CLOUD MESSAGING (FCM) ROUTES
  // ---------------------------------------------------------------------------
  app.post('/api/notifications/token', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required to register notification token.' });
      return;
    }

    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (token.length < 10 || token.length > 512) {
      res.status(400).json({ error: 'Invalid FCM registration token.' });
      return;
    }

    const rawPlatform = req.body?.platform;
    const platform: 'web' | 'android' | 'ios' =
      rawPlatform === 'android' || rawPlatform === 'ios' ? rawPlatform : 'web';
    const language: Language = req.body?.language === 'hi' ? 'hi' : 'bn';
    const targetUid = (user.firebaseUid || user.id).trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
      res.status(400).json({ error: 'Invalid user identifier.' });
      return;
    }

    const saved = await fcmService.registerUserToken({
      uid: targetUid,
      token,
      platform,
      language,
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
    });

    res.json({
      ok: true,
      uid: targetUid,
      tokenId: saved.tokenId,
      firestoreSynced: saved.firestoreSynced,
    });
  });

  app.delete('/api/notifications/token', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (token.length < 10 || token.length > 512) {
      res.status(400).json({ error: 'Invalid FCM registration token.' });
      return;
    }
    const targetUid = (user.firebaseUid || user.id).trim();
    await fcmService.unregisterUserToken(targetUid, token);
    res.json({ ok: true });
  });

  app.get('/api/admin/notifications/tokens', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Owner/Administrator role required.' });
      return;
    }
    const tokens = await fcmService.listTokenSummaries();
    res.json({
      totalTokens: tokens.length,
      tokens,
    });
  });

  app.post('/api/admin/notifications/send', async (req: Request, res: Response) => {
    const user = await resolveAuthenticatedUser(req);
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Owner/Administrator role required to send push notifications.' });
      return;
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    if (!title || !body) {
      res.status(400).json({ error: 'Both notification title and body are required.' });
      return;
    }

    const notificationKey =
      typeof req.body?.notificationKey === 'string' ? req.body.notificationKey.trim().slice(0, 200) : '';
    const forceNotify = req.body?.forceNotify === true;

    // Duplicate-notification prevention: skip if this exact publish event was
    // already notified (unless the caller explicitly forces a re-send).
    if (notificationKey && !forceNotify && (state.notifiedNotificationKeys || []).includes(notificationKey)) {
      res.json({
        skipped: true,
        reason: 'already_notified',
        notificationKey,
        targetCount: 0,
        sentCount: 0,
        failureCount: 0,
        removedInvalidTokens: 0,
        usedLiveAdminSdk: false,
        warnings: ['Notification already sent for this publish event.'],
        results: [],
      });
      return;
    }

    try {
      const rawLang = req.body?.targetLanguage;
      const targetLanguage: 'all' | Language =
        rawLang === 'bn' || rawLang === 'hi' ? rawLang : 'all';

      const result = await fcmService.sendPushNotification({
        title,
        body,
        targetUid: typeof req.body?.targetUid === 'string' ? req.body.targetUid : undefined,
        targetEmail: typeof req.body?.targetEmail === 'string' ? req.body.targetEmail : undefined,
        targetToken: typeof req.body?.targetToken === 'string' ? req.body.targetToken : undefined,
        targetLanguage,
        link: typeof req.body?.link === 'string' ? req.body.link : '/',
        imageUrl: typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : undefined,
        storyId: typeof req.body?.storyId === 'string' ? req.body.storyId : undefined,
      });

      // Record the notification key only after a (at least partially) successful
      // send, so a fully-failed or token-less attempt does not permanently block
      // a legitimate retry.
      const atLeastPartialSuccess =
        result.sentCount > 0 || (result.targetCount > 0 && result.failureCount < result.targetCount);
      if (notificationKey && atLeastPartialSuccess) {
        state.notifiedNotificationKeys = state.notifiedNotificationKeys || [];
        if (!state.notifiedNotificationKeys.includes(notificationKey)) {
          state.notifiedNotificationKeys.push(notificationKey);
          // Keep the list bounded.
          if (state.notifiedNotificationKeys.length > 5000) {
            state.notifiedNotificationKeys = state.notifiedNotificationKeys.slice(-5000);
          }
          saveState();
        }
      }

      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send push notification.';
      res.status(502).json({ error: msg });
    }
  });

  // ---------------------------------------------------------------------------
  // SEO: ROBOTS.TXT & DYNAMIC SITEMAP.XML
  // ---------------------------------------------------------------------------
  const resolvePublicBaseUrl = (req: Request): string => {
    const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (envUrl) return envUrl;
    const protoHeader = req.headers['x-forwarded-proto'];
    const proto = Array.isArray(protoHeader)
      ? protoHeader[0]
      : protoHeader?.split(',')[0]?.trim() || req.protocol || 'https';
    const host = req.get('host') || 'goppokahini.in';
    return `${proto}://${host}`;
  };

  const escapeXml = (str: string): string =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  app.get('/robots.txt', (req: Request, res: Response) => {
    const baseUrl = resolvePublicBaseUrl(req);
    res.type('text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.send(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${baseUrl}/sitemap.xml\n`);
  });

  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const baseUrl = resolvePublicBaseUrl(req);
    const publishedStories = state.stories.filter(
      (s) => s.publicationStatus === 'published',
    );
    const today = new Date().toISOString().slice(0, 10);

    const urlEntries = [
      `  <url>\n    <loc>${escapeXml(`${baseUrl}/`)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>`,
      ...SECTION_AND_INFO_SEO_SPECS.map(
        (spec) =>
          `  <url>\n    <loc>${escapeXml(`${baseUrl}${spec.path}`)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${spec.changefreq}</changefreq>\n    <priority>${spec.priority}</priority>\n  </url>`,
      ),
      ...publishedStories.map((story) => {
        const lastMod = (story.updatedAt || today).slice(0, 10);
        const storyUrl = `${baseUrl}${getStoryPath(story)}`;
        return `  <url>\n    <loc>${escapeXml(storyUrl)}</loc>\n    <lastmod>${escapeXml(lastMod)}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`;
      }),
      ...publishedStories.flatMap((story) => {
        const lastMod = (story.updatedAt || today).slice(0, 10);
        return (story.episodes || []).map((ep) => {
          const epUrl = `${baseUrl}${getEpisodePath(ep)}`;
          return `  <url>\n    <loc>${escapeXml(epUrl)}</loc>\n    <lastmod>${escapeXml(lastMod)}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`;
        });
      }),
    ];

    res.type('application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlEntries.join('\n')}\n</urlset>\n`,
    );
  });

  return { app, state, DATA_DIR, UPLOADS_DIR, IS_PRODUCTION, SANDBOX_PAYMENT_ALLOWED };
}

export async function startServer() {
  const PORT = Number(process.env.PORT || 3000);
  const { app, state } = createGoppoApp();

  // Resolve payment encryption key before accepting requests (fail closed in production).
  try {
    const { initAffiliateEncryptionKey } = await import('./server/affiliateFirestore.ts');
    await initAffiliateEncryptionKey();
  } catch (err) {
    console.error('[Server] Affiliate encryption key initialization failed:', err);
    throw err;
  }

  // Load affiliate state from Firestore (authoritative in production)
  // This runs before the server starts listening to ensure data is available
  try {
    const { loadAffiliateStateFromFirestore } = await import('./server/affiliateFirestore.ts');
    const firestoreState = await loadAffiliateStateFromFirestore();
    if (firestoreState) {
      state.affiliateApplications = firestoreState.affiliateApplications || state.affiliateApplications;
      state.affiliates = firestoreState.affiliates || state.affiliates;
      state.affiliateLinks = firestoreState.affiliateLinks || state.affiliateLinks;
      state.affiliateClicks = Array.isArray(firestoreState.affiliateClicks) ? firestoreState.affiliateClicks : state.affiliateClicks;
      state.affiliateAttributions = firestoreState.affiliateAttributions || state.affiliateAttributions;
      state.affiliateCommissions = firestoreState.affiliateCommissions || state.affiliateCommissions;
      state.affiliateWithdrawals = firestoreState.affiliateWithdrawals || state.affiliateWithdrawals;
      state.affiliatePaymentDetails = firestoreState.affiliatePaymentDetails || state.affiliatePaymentDetails;
      if (firestoreState.affiliateSettings) state.affiliateSettings = firestoreState.affiliateSettings;
      state.affiliateShortCodeIndex = firestoreState.affiliateShortCodeIndex || state.affiliateShortCodeIndex;
      state.affiliateAttributionByCustomer = firestoreState.affiliateAttributionByCustomer || state.affiliateAttributionByCustomer;
      console.log('[Server] Affiliate state loaded from Firestore (authoritative)');
    } else {
      console.log('[Server] Firestore unavailable for affiliate state; using disk state (dev fallback)');
    }
  } catch (err) {
    console.error('[Server] Failed to load affiliate state from Firestore:', err);
    console.log('[Server] Falling back to disk state');
  }

  const distPath = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distPath);

  const httpServer = http.createServer(app);

  if (isProd) {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Goppo Kahini platform running at http://0.0.0.0:${PORT}`);
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href &&
  process.env.GOPPO_NO_AUTOSTART !== 'true'
) {
  void startServer();
}
