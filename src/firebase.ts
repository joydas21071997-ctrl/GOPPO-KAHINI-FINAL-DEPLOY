import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import {
  getDownloadURL,
  getStorage,
  ref,
  uploadBytesResumable,
  type FirebaseStorage,
} from 'firebase/storage';

import {
  deleteToken,
  getMessaging,
  getToken,
  isSupported as isMessagingSupported,
  onMessage,
  type Messaging,
  type MessagePayload,
} from 'firebase/messaging';
import {
  getAnalytics,
  isSupported as isAnalyticsSupported,
  logEvent,
  type Analytics,
} from 'firebase/analytics';

interface FirebaseClientConfig {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
  vapidKey?: string;
}

const configModules = import.meta.glob('../firebase-applet-config.json', {
  eager: true,
}) as Record<string, { default?: FirebaseClientConfig } | FirebaseClientConfig>;

const rawModule = configModules['../firebase-applet-config.json'];
const firebaseConfig: FirebaseClientConfig =
  rawModule && 'default' in rawModule && rawModule.default
    ? rawModule.default
    : ((rawModule as FirebaseClientConfig) || {});

export const isFirebaseConfigured = Boolean(
  firebaseConfig.projectId &&
    firebaseConfig.apiKey &&
    firebaseConfig.appId &&
    firebaseConfig.projectId !== 'remixed-project-id',
);

let app: FirebaseApp | null = null;
let db: Firestore | null = null;
let auth: Auth | null = null;
let storage: FirebaseStorage | null = null;
let googleProvider: GoogleAuthProvider | null = null;
let analytics: Analytics | null = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  db = firebaseConfig.firestoreDatabaseId
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
  auth = getAuth(app);
  if (typeof window !== 'undefined') {
    void setPersistence(auth, browserLocalPersistence).catch(() => {});
  }
  storage = firebaseConfig.storageBucket ? getStorage(app) : null;
  if (storage) {
    storage.maxUploadRetryTime = 8000;
    storage.maxOperationRetryTime = 8000;
  }
  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });
}

export const isFirebaseStorageConfigured = Boolean(
  isFirebaseConfigured && firebaseConfig.storageBucket && storage,
);

export const FIREBASE_VAPID_KEY = (
  import.meta.env.VITE_FIREBASE_VAPID_KEY ||
  firebaseConfig.vapidKey ||
  ''
).trim();

export const FIREBASE_MEASUREMENT_ID = (
  import.meta.env.VITE_GA_MEASUREMENT_ID ||
  firebaseConfig.measurementId ||
  ''
).trim();

if (typeof window !== 'undefined' && isFirebaseConfigured && app && FIREBASE_MEASUREMENT_ID) {
  void isAnalyticsSupported()
    .then((supported) => {
      if (supported && app) {
        analytics = getAnalytics(app);
      }
    })
    .catch(() => {});
}

export { app, db, auth, storage, googleProvider, analytics };

export function logAnalyticsCustomEvent(
  eventName: string,
  eventParams?: Record<string, unknown>,
) {
  if (typeof window !== 'undefined') {
    const w = window as unknown as { gtag?: (...args: unknown[]) => void };
    if (typeof w.gtag === 'function') {
      w.gtag('event', eventName, eventParams);
    }
    if (analytics) {
      try {
        logEvent(analytics, eventName, eventParams);
      } catch {}
    }
  }
}

export function getFirebasePublicMeta() {
  return {
    configured: isFirebaseConfigured,
    storageConfigured: isFirebaseStorageConfigured,
    vapidConfigured: Boolean(FIREBASE_VAPID_KEY),
    measurementId: FIREBASE_MEASUREMENT_ID,
    projectId: firebaseConfig.projectId || '',
    databaseId: firebaseConfig.firestoreDatabaseId || '',
    authDomain: firebaseConfig.authDomain || '',
    storageBucket: firebaseConfig.storageBucket || '',
  };
}

let cachedMessaging: Messaging | null = null;
let cachedMessagingSwReg: ServiceWorkerRegistration | null = null;

async function getFcmServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  if (cachedMessagingSwReg) {
    return cachedMessagingSwReg;
  }
  try {
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/firebase-cloud-messaging-push-scope',
    });
    if (registration.installing) {
      await new Promise<void>((resolve) => {
        const worker = registration.installing;
        if (!worker) {
          resolve();
          return;
        }
        worker.addEventListener('statechange', () => {
          if (worker.state === 'activated' || worker.state === 'redundant') {
            resolve();
          }
        });
        setTimeout(resolve, 2500);
      });
    }
    cachedMessagingSwReg = registration;
    return registration;
  } catch (err) {
    cachedMessagingSwReg = null;
    throw err;
  }
}

export async function getFcmMessagingInstance(): Promise<Messaging | null> {
  if (typeof window === 'undefined' || !isFirebaseConfigured || !app) {
    return null;
  }
  if (cachedMessaging) return cachedMessaging;
  const supported = await isMessagingSupported().catch(() => false);
  if (!supported) return null;
  cachedMessaging = getMessaging(app);
  return cachedMessaging;
}

export async function getExistingFcmTokenIfGranted(): Promise<string | null> {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    Notification.permission !== 'granted' ||
    !FIREBASE_VAPID_KEY
  ) {
    return null;
  }
  const messaging = await getFcmMessagingInstance();
  if (!messaging) return null;
  const serviceWorkerRegistration = await getFcmServiceWorkerRegistration().catch(() => null);
  try {
    const token = await getToken(messaging, {
      vapidKey: FIREBASE_VAPID_KEY,
      ...(serviceWorkerRegistration ? { serviceWorkerRegistration } : {}),
    });
    return token || null;
  } catch {
    return null;
  }
}

export async function requestAndGenerateFcmToken(): Promise<{
  token: string | null;
  permission: NotificationPermission;
  error?: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { token: null, permission: 'denied', error: 'BROWSER_NOTIFICATIONS_UNSUPPORTED' };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') {
    return { token: null, permission, error: 'NOTIFICATION_PERMISSION_DENIED' };
  }

  if (!FIREBASE_VAPID_KEY) {
    return { token: null, permission, error: 'VAPID_KEY_NOT_CONFIGURED' };
  }

  const messaging = await getFcmMessagingInstance();
  if (!messaging) {
    return { token: null, permission, error: 'FCM_UNSUPPORTED_IN_BROWSER' };
  }

  try {
    const serviceWorkerRegistration = await getFcmServiceWorkerRegistration();
    const token = await getToken(messaging, {
      vapidKey: FIREBASE_VAPID_KEY,
      ...(serviceWorkerRegistration ? { serviceWorkerRegistration } : {}),
    });
    if (!token) {
      return { token: null, permission, error: 'FCM_TOKEN_EMPTY' };
    }
    return { token, permission };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { token: null, permission, error: msg || 'FCM_TOKEN_GENERATION_FAILED' };
  }
}

export async function subscribeForegroundPushMessages(
  handler: (payload: MessagePayload) => void,
): Promise<() => void> {
  const messaging = await getFcmMessagingInstance();
  if (!messaging) return () => {};
  return onMessage(messaging, handler);
}

export async function unsubscribeFcmTokenFromBrowser(): Promise<boolean> {
  try {
    const messaging = await getFcmMessagingInstance();
    if (!messaging) return false;
    return await deleteToken(messaging);
  } catch {
    return false;
  }
}

export function getBrowserNotificationState(): {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  vapidConfigured: boolean;
} {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      supported: false,
      permission: 'unsupported',
      vapidConfigured: Boolean(FIREBASE_VAPID_KEY),
    };
  }
  return {
    supported: true,
    permission: Notification.permission,
    vapidConfigured: Boolean(FIREBASE_VAPID_KEY),
  };
}

function inferStorageContentType(
  file: File,
  folder: 'audio' | 'video' | 'artwork',
  ext: string,
): string {
  const raw = (file.type || '').trim().toLowerCase().split(';')[0].trim();
  if (raw === 'image/jpg' || raw === 'image/pjpeg') return 'image/jpeg';
  if (raw === 'audio/mp3' || raw === 'audio/x-mpeg' || raw === 'audio/x-mpeg-3' || raw === 'audio/mpeg3') {
    return 'audio/mpeg';
  }
  if (raw === 'audio/x-m4a' || raw === 'audio/m4a') return 'audio/mp4';
  if (raw === 'audio/wave') return 'audio/wav';
  if (raw && raw !== 'application/octet-stream') return raw;

  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'mp3':
      return 'audio/mpeg';
    case 'wav':
      return 'audio/wav';
    case 'ogg':
      return 'audio/ogg';
    case 'm4a':
      return 'audio/mp4';
    case 'aac':
      return 'audio/aac';
    case 'webm':
      return folder === 'audio' ? 'audio/webm' : 'video/webm';
    case 'mp4':
      return 'video/mp4';
    case 'mov':
      return 'video/quicktime';
    case 'mkv':
      return 'video/x-matroska';
    default:
      return folder === 'artwork' ? 'image/jpeg' : folder === 'video' ? 'video/mp4' : 'audio/mpeg';
  }
}

export async function uploadMediaFileToFirebaseStorage(
  file: File,
  folder: 'audio' | 'video' | 'artwork',
  onProgress?: (pct: number) => void,
  accessTier: 'free' | 'premium' = 'free',
  preferredFileName?: string,
): Promise<{ url: string; storagePath: string }> {
  if (!storage || !isFirebaseStorageConfigured) {
    throw new Error('FIREBASE_STORAGE_NOT_CONFIGURED');
  }

  const resolvedTier: 'free' | 'premium' = folder === 'artwork' ? 'free' : accessTier;
  const extMatch = /\.([a-zA-Z0-9]+)$/.exec(preferredFileName || file.name);
  const ext = extMatch ? extMatch[1].toLowerCase() : folder === 'video' ? 'mp4' : folder === 'artwork' ? 'jpg' : 'mp3';
  const cleanPreferred = preferredFileName
    ? preferredFileName.replace(/[^a-zA-Z0-9_.-]/g, '_')
    : '';
  const safeFileName =
    cleanPreferred && cleanPreferred.includes('.')
      ? cleanPreferred
      : `${resolvedTier === 'premium' ? 'prem_' : ''}${
          file.name
            .replace(/\.[^.]+$/, '')
            .replace(/[^a-zA-Z0-9_-]/g, '_')
            .replace(/^_+/, '')
            .slice(0, 60) || 'media'
        }_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const storagePath = `stories/${resolvedTier}/${folder}/${safeFileName}`;
  const storageRef = ref(storage, storagePath);
  const normalizedMime = inferStorageContentType(file, folder, ext);

  return new Promise((resolve, reject) => {
    let settled = false;
    let lastBytes = 0;
    const uploadTask = uploadBytesResumable(storageRef, file, {
      contentType: normalizedMime,
      cacheControl: resolvedTier === 'free' ? 'public, max-age=31536000' : 'private, no-store',
    });

    const stallTimer = window.setTimeout(() => {
      if (!settled && lastBytes === 0) {
        settled = true;
        try {
          uploadTask.cancel();
        } catch {
          // ignore cancel errors
        }
        reject(new Error('FIREBASE_STORAGE_TIMEOUT'));
      }
    }, 10000);

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.bytesTransferred > lastBytes) {
          lastBytes = snapshot.bytesTransferred;
        }
        if (snapshot.totalBytes > 0 && onProgress) {
          onProgress(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
        }
      },
      (error) => {
        window.clearTimeout(stallTimer);
        if (!settled) {
          settled = true;
          reject(error);
        }
      },
      async () => {
        window.clearTimeout(stallTimer);
        if (settled) return;
        settled = true;
        try {
          const url = await getDownloadURL(uploadTask.snapshot.ref);
          resolve({ url, storagePath });
        } catch (err) {
          reject(err);
        }
      },
    );
  });
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<{
  connected: boolean;
  message: string;
}> {
  if (!db) {
    return { connected: false, message: 'Firebase Firestore configured নয়।' };
  }
  try {
    await getDocFromServer(doc(db, 'categories', 'audio'));
    return { connected: true, message: 'Firestore সার্ভারের সাথে সরাসরি সংযুক্ত' };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline') || msg.includes('unavailable')) {
      console.error('Please check your Firebase configuration.');
      return { connected: false, message: 'Firestore অফলাইন বা সংযোগ পাওয়া যাচ্ছে না।' };
    }
    return {
      connected: true,
      message: 'Firestore সার্ভার সচল আছে (নিরাপত্তা নীতি সক্রিয়)।',
    };
  }
}

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'categories', 'audio'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (isFirebaseConfigured && typeof window !== 'undefined') {
  void testConnection();
}
