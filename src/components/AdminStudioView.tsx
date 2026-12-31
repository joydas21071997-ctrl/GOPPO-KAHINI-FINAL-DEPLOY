import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Database,
  Download,
  Edit3,
  ExternalLink,
  Film,
  Flame,
  Key,
  Languages,
  Mic,
  MicOff,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  Sparkles,
  Star,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Upload,
  Video,
  Volume2,
  Wand2,
  X,
  Globe,
  Megaphone,
  Laptop,
  Smartphone,
  Send,
  Eye,
  Bell,
  FileText,
  RotateCcw,
  AlertTriangle,
  Cloud,
  Loader2,
} from 'lucide-react';
import {
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  auth,
  db,
  getFirebasePublicMeta,
  googleProvider,
  isFirebaseConfigured,
  isFirebaseStorageConfigured,
  requestAndGenerateFcmToken,
  uploadMediaFileToFirebaseStorage,
} from '../firebase';
import { collection, getDocs, doc, getDoc } from 'firebase/firestore';
import {
  deleteEditorFromFirestore,
  deleteStoryFromFirestore,
  ensureBootstrappedAdminDoc,
  fetchDraftAdsFromFirestore,
  fetchFirestoreDiagnostics,
  fetchPublishedAdsFromFirestore,
  formatFirebaseAuthError,
  hydrateClientUserFromFirestore,
  isEmbeddedIframe,
  publishAdSettingsToFirestore,
  saveAdDraftToFirestore,
  saveFcmTokenToFirestore,
  syncCategoryToFirestore,
  syncEditorToFirestore,
  syncFullCatalogToFirestore,
  syncPaymentGatewaySettingToFirestore,
  syncStoryToFirestore,
  syncUserAccountToFirestore,
} from '../services/firestoreService';
import type {
  AccessPolicy,
  AdminPermission,
  AdPageKey,
  AdSettings,
  AdSlotKey,
  AdTypeKey,
  CategoryConfig,
  ContentCategory,
  EditorGrant,
  Episode,
  Language,
  OrderRecord,
  PublicationStatus,
  StoryItem,
  UserProfile,
} from '../types/content';
import { createDefaultAdSettings, normalizeAdSettings } from '../utils/adConfig';
import { getStoryPath } from '../utils/routes';
import { INITIAL_STORIES } from '../../server/catalogSeed';
import { ArtworkImage } from './ArtworkImage';
import { AdminAffiliatePanel } from './AdminAffiliatePanel';

const DEMO_STORY_IDS = new Set(INITIAL_STORIES.map((s) => s.id));
const LOCAL_STORY_DRAFT_KEY = 'goppo_admin_story_draft_v1';

interface LocalStoryDraftBackup {
  savedAt: number;
  language: Language;
  category: ContentCategory;
  mediaType: 'audio' | 'video';
  title: string;
  subtitle: string;
  genre: string;
  synopsis: string;
  writer: string;
  narrator: string;
  coverArt: string;
  customArtworkUrl: string | null;
  duration: string;
  price: number;
  accessPolicy: AccessPolicy;
  isFeaturedHero: boolean;
  trailerAudioUrl: string;
  trailerVideoUrl: string;
  episodes: Array<{
    id: string;
    title: string;
    durationLabel: string;
    audioUrl?: string;
    videoUrl?: string;
    storagePath?: string;
    mediaType?: 'audio' | 'video';
    isFree?: boolean;
    synopsis: string;
  }>;
}

const EDITOR_PERMISSION_LABELS: Array<{
  key: AdminPermission;
  label: string;
  desc: string;
}> = [
  {
    key: 'manage_stories',
    label: 'গল্প তৈরি ও এডিট',
    desc: 'নতুন গল্প প্রকাশ, সম্পাদনা ও মুছে ফেলার অনুমতি',
  },
  {
    key: 'manage_media',
    label: 'অডিও/ভিডিও আপলোড',
    desc: 'অডিও, ভিডিও, পোস্টার এবং ভয়েস রেকর্ডিং আপলোড',
  },
  {
    key: 'manage_hero',
    label: 'হোমপেজ হিরো ("চলছে")',
    desc: 'প্রথম পেজের প্রধান ব্যানারে গল্প পরিবর্তন',
  },
  {
    key: 'translate_stories',
    label: 'হিন্দি অনুবাদ (AI)',
    desc: '১-ক্লিকে বাংলা থেকে হিন্দিতে অনুবাদ টুল ব্যবহার',
  },
  {
    key: 'manage_categories',
    label: 'ক্যাটাগরি দৃশ্যমানতা',
    desc: 'অডিও, অ্যানিমেশন ও ফিল্ম ক্যাটাগরি টগল করা',
  },
];

interface AdminStudioViewProps {
  authToken: string | null;
  user: UserProfile | null;
  categories: CategoryConfig[];
  nPassPriceInr?: number;
  language?: Language;
  onChangeLanguage?: (lang: Language) => void;
  adSettings?: AdSettings;
  onAdSettingsUpdated?: (settings: AdSettings) => void;
  onCatalogUpdated: (payload: {
    stories: StoryItem[];
    categories: CategoryConfig[];
  }) => void;
  onAdminLoginSuccess?: (payload: {
    token: string;
    user: UserProfile;
    stories: StoryItem[];
    categories: CategoryConfig[];
  }) => void;
  onAdminLogout?: () => void;
  onSwitchToLiveSite?: () => void;
}

const ARTWORK_PRESETS = [
  { key: 'bn_hero_zamindar', label: 'Bengali Zamindar Mansion (16:9 / Cover)' },
  { key: 'bn_cover_salbon', label: 'Bengali Sal Forest Lantern (3:4)' },
  { key: 'bn_cover_mandir', label: 'Bengali Terracotta Temple (3:4)' },
  { key: 'bn_cover_nouka', label: 'Bengali Foggy River Boat (3:4)' },
  { key: 'hi_hero_ghat', label: 'Hindi Banaras River Ghat (16:9 / Cover)' },
  { key: 'hi_cover_haveli', label: 'Hindi Sandstone Haveli (3:4)' },
  { key: 'hi_cover_train', label: 'Hindi Hill Station Night Train (3:4)' },
  { key: 'hi_cover_deodar', label: 'Hindi Deodar Forest Bungalow (3:4)' },
];

export const AdminStudioView: React.FC<AdminStudioViewProps> = ({
  authToken,
  user,
  categories,
  nPassPriceInr = 9,
  language = 'bn',
  onChangeLanguage,
  adSettings,
  onAdSettingsUpdated,
  onCatalogUpdated,
  onAdminLoginSuccess,
  onAdminLogout,
  onSwitchToLiveSite,
}) => {
  // Tabs: 'catalog' | 'create_edit' | 'audio_recorder' | 'platform_settings' | 'ad_management' | 'firebase_hub' | 'users_orders' | 'editors_rbac' | 'affiliate_management'
  const [activeTab, setActiveTab] = useState<
    | 'catalog'
    | 'create_edit'
    | 'audio_recorder'
    | 'platform_settings'
    | 'ad_management'
    | 'firebase_hub'
    | 'users_orders'
    | 'editors_rbac'
    | 'affiliate_management'
  >('catalog');

  const [adConfig, setAdConfig] = useState<AdSettings>(() =>
    adSettings
      ? normalizeAdSettings({ ...adSettings, status: 'draft' }, 'draft')
      : createDefaultAdSettings('draft'),
  );
  const [publishedAdSnapshot, setPublishedAdSnapshot] = useState<AdSettings>(() =>
    adSettings
      ? normalizeAdSettings(adSettings, 'published')
      : createDefaultAdSettings('published'),
  );
  const [adFirestoreLiveStatus, setAdFirestoreLiveStatus] = useState<
    'checking' | 'synced' | 'missing' | 'error'
  >('checking');
  const [selectedAdTypeTab, setSelectedAdTypeTab] = useState<AdTypeKey>('banner_320x50');

  useEffect(() => {
    if (adSettings) {
      const normalizedPublished = normalizeAdSettings(adSettings, 'published');
      setPublishedAdSnapshot(normalizedPublished);
    }
  }, [adSettings]);

  const [stories, setStories] = useState<StoryItem[]>([]);
  const [allOrders, setAllOrders] = useState<OrderRecord[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allEditors, setAllEditors] = useState<EditorGrant[]>([]);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Filter state for catalog view
  const [filterLang, setFilterLang] = useState<'all' | 'bn' | 'hi'>('all');
  const [filterCategory, setFilterCategory] = useState<'all' | ContentCategory>('all');
  const [filterPubStatus, setFilterPubStatus] = useState<'all' | 'published' | 'draft'>('all');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');

  // Firebase Auth Gate state (Strictly empty initial values — zero hardcoded credentials)
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Editor RBAC Management State (Owner/Admin only)
  const [editorEmailInput, setEditorEmailInput] = useState('');
  const [editorNameInput, setEditorNameInput] = useState('');
  const [editorUidInput, setEditorUidInput] = useState('');
  const [editorPermSelection, setEditorPermSelection] = useState<AdminPermission[]>([
    'manage_stories',
    'manage_media',
  ]);

  // Story Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formLanguage, setFormLanguage] = useState<Language>('bn');
  const [formCategory, setFormCategory] = useState<ContentCategory>('audio');
  const [formMediaType, setFormMediaType] = useState<'audio' | 'video'>('audio');
  const [formTitle, setFormTitle] = useState('');
  const [formSubtitle, setFormSubtitle] = useState('');
  const [formGenre, setFormGenre] = useState('');
  const [formSynopsis, setFormSynopsis] = useState('');
  const [formWriter, setFormWriter] = useState('');
  const [formNarrator, setFormNarrator] = useState('');
  const [formCoverArt, setFormCoverArt] = useState('bn_cover_salbon');
  const [customArtworkUrl, setCustomArtworkUrl] = useState<string | null>(null);
  const [formDuration, setFormDuration] = useState('25m');
  const [formPrice, setFormPrice] = useState(9);
  const [formAccessPolicy, setFormAccessPolicy] = useState<AccessPolicy>('ticket_only');
  const [formPubStatus, setFormPubStatus] = useState<PublicationStatus>('published');
  const [formIsFeaturedHero, setFormIsFeaturedHero] = useState<boolean>(false);
  const [trailerAudioUrl, setTrailerAudioUrl] = useState<string>('');
  const [trailerVideoUrl, setTrailerVideoUrl] = useState<string>('');
  const [isTranslating, setIsTranslating] = useState<boolean>(false);
  const [episodes, setEpisodes] = useState<
    Array<{
      id: string;
      title: string;
      durationLabel: string;
      audioUrl?: string;
      videoUrl?: string;
      storagePath?: string;
      mediaType?: 'audio' | 'video';
      isFree?: boolean;
      synopsis: string;
    }>
  >([{ id: 'ep-1', title: 'পর্ব ১: সূচনা', durationLabel: '14:30', isFree: true, synopsis: '' }]);

  // Payment Gateway (Cashfree / Razorpay) Config State
  const [pgProvider, setPgProvider] = useState<'cashfree' | 'razorpay' | 'sandbox'>('cashfree');
  const [pgKeyId, setPgKeyId] = useState('');
  const [pgKeySecret, setPgKeySecret] = useState('');
  const [pgWebhookSecret, setPgWebhookSecret] = useState('');
  const [pgEnabled, setPgEnabled] = useState(true);

  const handleSavePaymentGateway = async () => {
    const fbUser = auth?.currentUser;
    if (!fbUser) {
      setStatusBanner('সেশন পাওয়া যায়নি। অনুগ্রহ করে Google-এ সাইন ইন করুন।');
      return;
    }
    setBusy(true);
    try {
      await syncPaymentGatewaySettingToFirestore({
        provider: pgProvider,
        enabled: pgEnabled,
        keyId: pgKeyId,
        keySecret: pgKeySecret,
        webhookSecret: pgWebhookSecret,
      });
      const idToken = await fbUser.getIdToken().catch(() => '');
      if (idToken) {
        await fetch('/api/admin/settings', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            paymentGateway: {
              provider: pgProvider,
              enabled: pgEnabled,
              keyId: pgKeyId.trim(),
              keySecret: pgKeySecret.trim(),
              webhookSecret: pgWebhookSecret.trim(),
            },
          }),
        }).catch(() => null);
      }
      setStatusBanner('পেমেন্ট গেটওয়ে (Cashfree / Razorpay) এপিআই সফলভাবে সংরক্ষিত ও সক্রিয় হয়েছে!');
    } catch (err) {
      console.error('Payment gateway direct save error:', err);
      setStatusBanner(`ত্রুটি: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  // Audio Recorder State (in-browser recording)
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [recorderTarget, setRecorderTarget] = useState<'trailer' | number>('trailer');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const storyFormRef = useRef<HTMLFormElement | null>(null);
  const [pendingLocalDraft, setPendingLocalDraft] = useState<LocalStoryDraftBackup | null>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_STORY_DRAFT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as LocalStoryDraftBackup;
      if (!parsed || typeof parsed !== 'object') return null;
      return parsed;
    } catch {
      return null;
    }
  });
  const [localDraftSavedAt, setLocalDraftSavedAt] = useState<number | null>(null);

  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [activeUpload, setActiveUpload] = useState<{
    target: string;
    label: string;
    fileName: string;
    progress: number;
    phase: string;
  } | null>(null);
  const [uploadTargetNotes, setUploadTargetNotes] = useState<
    Record<string, { ok: boolean; warning?: string; text: string }>
  >({});
  const [firestoreDiag, setFirestoreDiag] = useState<{
    checked: boolean;
    connected: boolean;
    message: string;
    storiesCount: number;
    categoriesCount: number;
    adminDocPresent: boolean;
  } | null>(null);
  const [rulesCopied, setRulesCopied] = useState(false);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [pushTitle, setPushTitle] = useState('নতুন গল্প প্রকাশিত হয়েছে — Goppo Kahini');
  const [pushBody, setPushBody] = useState('আমাদের নতুন অডিও গল্পটি এখনই শুনুন।');
  const [pushTargetEmail, setPushTargetEmail] = useState('');
  const [pushTargetUid, setPushTargetUid] = useState('');
  const [pushLink, setPushLink] = useState('/');
  const [pushImageUrl, setPushImageUrl] = useState('');
  const [pushStoryId, setPushStoryId] = useState('');
  const [pushSelectedStoryId, setPushSelectedStoryId] = useState('');
  const [pushTargetLanguage, setPushTargetLanguage] = useState<'all' | 'bn' | 'hi'>('all');
  const [notifySubscribersOnPublish, setNotifySubscribersOnPublish] = useState<boolean>(true);
  const [publishNotifyTargetLang, setPublishNotifyTargetLang] = useState<'all' | 'bn' | 'hi'>('all');
  const [pushTokenSummary, setPushTokenSummary] = useState<
    Array<{ uid: string; tokenId: string; tokenPreview: string; platform: string; language?: Language; updatedAt: string }>
  >([]);
  const [pushDispatchResult, setPushDispatchResult] = useState<string | null>(null);

  const getFreshAuthToken = async (): Promise<string | null> => {
    if (auth?.currentUser) {
      const fresh = await auth.currentUser.getIdToken().catch(() => null);
      if (fresh) return fresh;
    }
    return authToken;
  };

  const resolveAdminPreviewUrl = (rawUrl?: string): string | undefined => {
    if (!rawUrl) return undefined;
    const clean = rawUrl.split('?')[0];
    return previewUrls[clean] || rawUrl;
  };

  useEffect(() => {
    if (!authToken && !auth?.currentUser) return;
    const urlsToAuthorize = [
      customArtworkUrl || '',
      trailerAudioUrl,
      trailerVideoUrl,
      ...episodes.flatMap((ep) => [ep.audioUrl || '', ep.videoUrl || '']),
    ]
      .filter((u) => typeof u === 'string' && u.startsWith('/api/uploads/') && !u.includes('mt='))
      .map((u) => u.split('?')[0]);

    const missing = Array.from(new Set(urlsToAuthorize)).filter((u) => !previewUrls[u]);
    if (missing.length === 0) return;

    let cancelled = false;
    void (async () => {
      const activeToken = await getFreshAuthToken();
      if (!activeToken || cancelled) return;
      for (const cleanUrl of missing) {
        const fileName = cleanUrl.slice('/api/uploads/'.length);
        if (!fileName) continue;
        void fetch('/api/media/authorize', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeToken}`,
          },
          body: JSON.stringify({ fileName }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (!cancelled && data?.streamUrl) {
              setPreviewUrls((prev) => ({ ...prev, [cleanUrl]: data.streamUrl }));
            }
          })
          .catch(() => {});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authToken, customArtworkUrl, trailerAudioUrl, trailerVideoUrl, episodes]);

  // Live Firebase Config Metadata
  const firebaseMeta = getFirebasePublicMeta();

  const isOwnerAdmin = user?.role === 'admin';
  const isAuthorizedStaff =
    user?.role === 'admin' ||
    (user?.role === 'editor' && (user.permissions?.length || 0) > 0);

  const hasPermission = (perm: AdminPermission): boolean => {
    if (!user) return false;
    if (user.role === 'admin') return true;
    if (user.role === 'editor') {
      return Boolean(user.permissions?.includes(perm));
    }
    return false;
  };

  // Synchronize registered customers and orders directly from Firestore
  const syncCustomersAndOrdersFromFirestore = async (): Promise<{
    userCount: number;
    orderCount: number;
  } | null> => {
    if (!db || !isOwnerAdmin) return null;
    try {
      const usersSnap = await getDocs(collection(db, 'users'));
      const firestoreUsers: UserProfile[] = [];

      for (const userDoc of usersSnap.docs) {
        const uData = userDoc.data();
        const uid = userDoc.id;

        // Try reading private info doc for verified email
        let email = '';
        try {
          const privateSnap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
          if (privateSnap.exists()) {
            email = (privateSnap.data().email as string) || '';
          }
        } catch {
          // Rule or network fallback
        }

        // Try reading entitlements for purchased story IDs
        const purchasedStoryIds: string[] = [];
        try {
          const entSnap = await getDocs(collection(db, 'users', uid, 'entitlements'));
          entSnap.forEach((ed) => {
            if (ed.id) purchasedStoryIds.push(ed.id);
          });
        } catch {
          // Rule or network fallback
        }

        const role =
          uData.role === 'admin'
            ? 'admin'
            : uData.role === 'editor'
            ? 'editor'
            : 'listener';

        firestoreUsers.push({
          id: uid,
          firebaseUid: uid,
          name: (uData.name as string) || (email ? email.split('@')[0] : 'Goppo Kahini Listener'),
          email: email || `${uData.name || 'user'}@firebase`,
          role,
          preferredLanguage: (uData.preferredLanguage === 'hi' ? 'hi' : uData.preferredLanguage === 'en' ? 'en' : 'bn') as Language,
          purchasedStoryIds,
          storyEntitlements: {},
          membership: {
            planId: 'npass_monthly_9',
            priceInr: 9,
            status: 'INACTIVE',
          },
        });
      }

      // Query orders from Firestore
      const firestoreOrders: OrderRecord[] = [];
      try {
        const ordersSnap = await getDocs(collection(db, 'orders'));
        ordersSnap.forEach((oDoc) => {
          const oData = oDoc.data();
          firestoreOrders.push({
            orderId: oDoc.id,
            userId: (oData.userId as string) || '',
            itemType: (oData.itemType as any) || 'story_ticket',
            storyId: oData.storyId as string | undefined,
            itemTitle: (oData.itemTitle as string) || 'অডিও কাহিনী টিকিট',
            language: (oData.language as Language) || 'bn',
            amountInr: Number(oData.amountInr) || 9,
            paymentMethod: (oData.paymentMethod as any) || 'upi',
            status: (oData.status as any) || 'VERIFIED',
            createdAt:
              oData.createdAt && typeof (oData.createdAt as any).toDate === 'function'
                ? (oData.createdAt as any).toDate().toISOString()
                : String(oData.createdAt || new Date().toISOString()),
          });
        });
      } catch {
        // Orders collection empty or fallback
      }

      // Merge Firestore users with current allUsers state
      if (firestoreUsers.length > 0) {
        setAllUsers((prevUsers) => {
          const map = new Map<string, UserProfile>();
          for (const u of prevUsers) {
            map.set(u.firebaseUid || u.id, u);
          }
          for (const fu of firestoreUsers) {
            const key = fu.firebaseUid || fu.id;
            const existing = map.get(key);
            if (existing) {
              map.set(key, {
                ...existing,
                name: fu.name || existing.name,
                email: fu.email || existing.email,
                purchasedStoryIds: Array.from(
                  new Set([...existing.purchasedStoryIds, ...fu.purchasedStoryIds]),
                ),
              });
            } else {
              map.set(key, fu);
            }
          }
          return Array.from(map.values());
        });
      }

      // Merge orders
      if (firestoreOrders.length > 0) {
        setAllOrders((prevOrders) => {
          const orderMap = new Map<string, OrderRecord>();
          for (const o of prevOrders) {
            orderMap.set(o.orderId, o);
          }
          for (const fo of firestoreOrders) {
            orderMap.set(fo.orderId, fo);
          }
          return Array.from(orderMap.values());
        });
      }

      return {
        userCount: firestoreUsers.length,
        orderCount: firestoreOrders.length,
      };
    } catch {
      return null;
    }
  };

  const handleManualSyncCustomers = async () => {
    setBusy(true);
    setStatusBanner('ফায়ারবেস ডেটাবেস থেকে কাস্টমার ও অর্ডার সিঙ্ক হচ্ছে...');
    try {
      const res = await syncCustomersAndOrdersFromFirestore();
      if (res && res.userCount > 0) {
        setStatusBanner(
          `সফল! ফায়ারবেস থেকে ${res.userCount} জন কাস্টমার ও ${res.orderCount}টি অর্ডার সিঙ্ক সম্পন্ন হয়েছে।`,
        );
      } else {
        setStatusBanner('ফায়ারবেস ডেটাবেস সিঙ্ক সম্পন্ন হয়েছে।');
      }
    } catch (err) {
      setStatusBanner(err instanceof Error ? `সিঙ্ক ব্যর্থ: ${err.message}` : 'সিঙ্ক ব্যর্থ হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  // Load catalog overview & synchronize latest Ad Settings (merging Express + Firestore)
  const fetchOverview = async (token = authToken) => {
    let apiPublished: AdSettings | null = null;
    let apiDraft: AdSettings | null = null;
    let loadedFromServer = false;

    try {
      const res = await fetch('/api/admin/overview', {
        cache: 'no-store',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = await res.json();
        loadedFromServer = true;
        setStories(data.stories || []);
        setAllOrders(data.orders || []);
        setAllUsers(data.users || []);
        setAllEditors(data.editors || []);
        if (data.adSettings) {
          apiPublished = normalizeAdSettings(data.adSettings, 'published');
        }
        if (data.adDraftSettings || data.adSettings) {
          apiDraft = normalizeAdSettings(data.adDraftSettings || data.adSettings, 'draft');
        }
      }
    } catch {
      // Static hosting or offline fallback below
    }

    if (db) {
      try {
        if (!loadedFromServer) {
          const storiesSnap = await getDocs(collection(db, 'stories'));
          const loadedStories: StoryItem[] = [];
          storiesSnap.forEach((d) => loadedStories.push(d.data() as StoryItem));
          if (loadedStories.length > 0) {
            setStories(loadedStories);
          } else {
            const catsSnapCheck = await getDocs(collection(db, 'categories')).catch(() => null);
            if (catsSnapCheck && !catsSnapCheck.empty) {
              setStories([]);
            }
          }

          const editorsSnap = await getDocs(collection(db, 'editors'));
          const loadedEditors: EditorGrant[] = [];
          editorsSnap.forEach((d) => loadedEditors.push(d.data() as EditorGrant));
          setAllEditors(loadedEditors);
        }

        if (isOwnerAdmin) {
          try {
            const settingsSnap = await getDoc(doc(db, 'settings', 'platform'));
            const pg = settingsSnap.exists() ? settingsSnap.data()?.paymentGateway : null;
            if (pg && typeof pg === 'object') {
              if (pg.provider === 'cashfree' || pg.provider === 'razorpay' || pg.provider === 'sandbox') {
                setPgProvider(pg.provider);
              }
              if (typeof pg.enabled === 'boolean') setPgEnabled(pg.enabled);
              if (typeof pg.keyId === 'string') setPgKeyId(pg.keyId);
              if (typeof pg.keySecret === 'string') setPgKeySecret(pg.keySecret);
              if (typeof pg.webhookSecret === 'string') setPgWebhookSecret(pg.webhookSecret);
            }
          } catch {
            // Ignore when settings doc does not exist yet
          }
          await syncCustomersAndOrdersFromFirestore();
        }

        const [draftFromFs, pubFromFs] = await Promise.all([
          fetchDraftAdsFromFirestore(),
          fetchPublishedAdsFromFirestore(),
        ]);

        if (pubFromFs) {
          setAdFirestoreLiveStatus('synced');
        } else {
          setAdFirestoreLiveStatus('missing');
        }

        const fsPubTime = pubFromFs?.publishedAt ? Date.parse(pubFromFs.publishedAt) : 0;
        const apiPubTime = apiPublished?.publishedAt ? Date.parse(apiPublished.publishedAt) : 0;
        const chosenPublished =
          pubFromFs && (!apiPublished || fsPubTime >= apiPubTime || pubFromFs.version >= apiPublished.version)
            ? pubFromFs
            : apiPublished;

        if (chosenPublished) {
          setPublishedAdSnapshot(chosenPublished);
        }

        const fsDraftTime = draftFromFs?.updatedAt ? Date.parse(draftFromFs.updatedAt) : 0;
        const apiDraftTime = apiDraft?.updatedAt ? Date.parse(apiDraft.updatedAt) : 0;
        const chosenDraft =
          draftFromFs && (!apiDraft || fsDraftTime >= apiDraftTime || draftFromFs.version >= apiDraft.version)
            ? draftFromFs
            : apiDraft || (chosenPublished ? normalizeAdSettings({ ...chosenPublished, status: 'draft' }, 'draft') : null);

        if (chosenDraft) {
          setAdConfig(chosenDraft);
        }
        return;
      } catch {
        setAdFirestoreLiveStatus('error');
      }
    }

    if (apiPublished) setPublishedAdSnapshot(apiPublished);
    if (apiDraft) setAdConfig(apiDraft);
  };

  const handleSaveAdDraft = async () => {
    setBusy(true);
    try {
      let savedDraft = normalizeAdSettings(
        { ...adConfig, status: 'draft', updatedAt: new Date().toISOString() },
        'draft',
      );
      let serverSyncedFirestore = false;

      if (authToken) {
        try {
          const res = await fetch('/api/admin/ads/draft', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify(savedDraft),
          });
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.includes('application/json')) {
            const data = await res.json();
            if (data.draftSettings) {
              savedDraft = normalizeAdSettings(data.draftSettings, 'draft');
            }
            serverSyncedFirestore = Boolean(data.firestoreSynced);
          }
        } catch {
          // Static fallback continues to Firestore
        }
      }

      if (isFirebaseConfigured && db && !serverSyncedFirestore) {
        savedDraft = await saveAdDraftToFirestore(savedDraft);
      }

      setAdConfig(savedDraft);
      setStatusBanner(
        'বিজ্ঞাপনের খসড়া (Draft) নিরাপদে সংরক্ষিত হয়েছে! লাইভ করতে "প্রকাশ করুন" বাটনে ক্লিক করুন।',
      );
    } catch (err) {
      setStatusBanner(
        err instanceof Error
          ? `খসড়া সংরক্ষণ ত্রুটি: ${err.message.slice(0, 160)}`
          : 'খসড়া সংরক্ষণ করতে ত্রুটি হয়েছে।',
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePublishAds = async (overrideConfig?: AdSettings) => {
    setBusy(true);
    try {
      const targetConfig = normalizeAdSettings(overrideConfig || adConfig, 'published');
      let nextPublished: AdSettings = {
        ...targetConfig,
        status: 'published',
        version: Math.max(1, (publishedAdSnapshot.version || 0) + 1),
        publishedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      let serverSyncedFirestore = false;

      if (authToken) {
        try {
          const res = await fetch('/api/admin/ads/publish', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              ...targetConfig,
              version: Math.max(publishedAdSnapshot.version || 0, targetConfig.version || 0),
            }),
          });
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.includes('application/json')) {
            const data = await res.json();
            if (data.adSettings) {
              nextPublished = normalizeAdSettings(data.adSettings, 'published');
            }
            serverSyncedFirestore = Boolean(data.firestoreSynced);
          }
        } catch {
          // Continue with Firestore publish
        }
      }

      if (isFirebaseConfigured && db) {
        if (!serverSyncedFirestore) {
          nextPublished = await publishAdSettingsToFirestore({
            ...nextPublished,
            version: Math.max(publishedAdSnapshot.version || 0, targetConfig.version || 0),
          });
        }
        const verifiedRemote = await fetchPublishedAdsFromFirestore();
        if (verifiedRemote) {
          nextPublished = verifiedRemote;
          setAdFirestoreLiveStatus('synced');
        } else {
          setAdFirestoreLiveStatus('missing');
          throw new Error('Firestore-এ প্রকাশনা যাচাই করা যায়নি। অনুগ্রহ করে পুনরায় লগইন করে চেষ্টা করুন।');
        }
      }

      try {
        localStorage.setItem('goppo_kahini_ads', JSON.stringify(nextPublished));
      } catch {}

      setPublishedAdSnapshot(nextPublished);
      setAdConfig(normalizeAdSettings({ ...nextPublished, status: 'draft' }, 'draft'));
      if (onAdSettingsUpdated) {
        onAdSettingsUpdated(nextPublished);
      }
      setStatusBanner(
        nextPublished.enabled
          ? `বিজ্ঞাপন সেটিংস (v${nextPublished.version}) সফলভাবে Firestore ও ওয়েবসাইট/PWA-তে লাইভ হয়েছে!`
          : `সমস্ত বিজ্ঞাপন ওয়েবসাইট ও PWA থেকে বন্ধ (Disable) করে প্রকাশ করা হয়েছে (v${nextPublished.version})।`,
      );
    } catch (err) {
      setStatusBanner(
        err instanceof Error
          ? `বিজ্ঞাপন প্রকাশ করতে ত্রুটি: ${err.message.slice(0, 180)}`
          : 'বিজ্ঞাপন প্রকাশ করতে ত্রুটি হয়েছে।',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAds = async (e: React.FormEvent) => {
    e.preventDefault();
    await handlePublishAds();
  };

  useEffect(() => {
    if (authToken && isAuthorizedStaff) {
      fetchOverview();
    }
  }, [authToken, user]);

  // Flash banner clear timer (keep errors/warnings visible longer so scrolled users don't miss them)
  useEffect(() => {
    if (statusBanner) {
      const isErrorOrWarning = /(ত্রুটি|ব্যর্থ|সতর্কতা|পারমিশন|নেটওয়ার্ক|সমস্যা)/.test(statusBanner);
      const timer = setTimeout(() => setStatusBanner(null), isErrorOrWarning ? 12000 : 7000);
      return () => clearTimeout(timer);
    }
  }, [statusBanner]);

  const exchangeFirebaseTokenForStudio = async (idToken: string) => {
    let verifiedUser: UserProfile | null = null;

    try {
      const authRes = await fetch('/api/auth/firebase', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({}),
      });
      const ct = authRes.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const authData = await authRes.json();
        if (!authRes.ok) {
          setAuthError(authData.error || 'প্রমাণীকরণ ব্যর্থ হয়েছে।');
          return;
        }
        verifiedUser = authData.user as UserProfile;
      }
    } catch {
      // Fall through to direct Firestore verification
    }

    if (!verifiedUser && auth?.currentUser) {
      const hydrated = await hydrateClientUserFromFirestore(auth.currentUser, 'bn');
      verifiedUser = hydrated.user;
    }

    if (!verifiedUser) {
      setAuthError('প্রমাণীকরণ ব্যর্থ হয়েছে।');
      return;
    }

    const isStaff =
      verifiedUser.role === 'admin' ||
      (verifiedUser.role === 'editor' && (verifiedUser.permissions?.length || 0) > 0);

    if (!isStaff) {
      setAuthError(
        'এই অ্যাকাউন্টটি অ্যাডমিন বা এডিটর হিসেবে অনুমোদিত নয়। অনুগ্রহ করে অনুমোদিত Owner/Admin অথবা Editor অ্যাকাউন্ট দিয়ে সাইন ইন করুন।',
      );
      return;
    }

    await fetchOverview(idToken);

    if (onAdminLoginSuccess) {
      onAdminLoginSuccess({
        token: idToken,
        user: verifiedUser,
        stories: stories,
        categories: categories,
      });
    }
    setStatusBanner(
      verifiedUser.role === 'admin'
        ? 'Firebase ভেরিফাইড Owner/Admin সেশন সক্রিয় হয়েছে!'
        : 'Firebase ভেরিফাইড Editor সেশন সক্রিয় হয়েছে!',
    );
  };

  const handleFirebaseGoogleLogin = async () => {
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      setAuthError('Firebase সংযোগ বর্তমানে ডিসেবেল করা আছে। নতুন Firebase প্রোজেক্ট যুক্ত করার পর সাইন-ইন চালু হবে।');
      return;
    }
    setAuthError(null);
    setAuthNotice(null);
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await ensureBootstrappedAdminDoc(cred.user);
      await syncUserAccountToFirestore(cred.user, 'bn').catch(() => {});
      const idToken = await cred.user.getIdToken(true);
      await exchangeFirebaseTokenForStudio(idToken);
    } catch (err) {
      const formatted = formatFirebaseAuthError(err, 'bn');
      if (formatted.isCancelled) {
        setAuthError(null);
      } else if (formatted.code === 'auth/popup-blocked' && !isEmbeddedIframe()) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setAuthError(formatFirebaseAuthError(redirectErr, 'bn').message);
        }
      } else {
        setAuthError(formatted.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAdminPasswordReset = async () => {
    if (!isFirebaseConfigured || !auth) return;
    setAuthError(null);
    setAuthNotice(null);
    const trimmed = authEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setAuthError('পাসওয়ার্ড রিসেট করতে উপরে আপনার অনুমোদিত ইমেইল লিখুন।');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, trimmed);
      setAuthNotice('পাসওয়ার্ড রিসেট করার লিংক আপনার ইমেইলে পাঠানো হয়েছে।');
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err, 'bn').message);
    } finally {
      setBusy(false);
    }
  };

  const handleFirebaseEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFirebaseConfigured || !auth) {
      setAuthError('Firebase সংযোগ বর্তমানে ডিসেবেল করা আছে। নতুন Firebase প্রোজেক্ট যুক্ত করার পর সাইন-ইন চালু হবে।');
      return;
    }
    setAuthError(null);
    setAuthNotice(null);
    if (!authEmail.trim() || !authPassword) {
      setAuthError('বৈধ ইমেইল এবং পাসওয়ার্ড উভয়ই দিন।');
      return;
    }
    setBusy(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, authEmail.trim(), authPassword);
      await ensureBootstrappedAdminDoc(cred.user);
      await syncUserAccountToFirestore(cred.user, 'bn').catch(() => {});
      const idToken = await cred.user.getIdToken(true);
      setAuthPassword('');
      await exchangeFirebaseTokenForStudio(idToken);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err, 'bn').message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEditorGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !isOwnerAdmin) return;
    setBusy(true);
    try {
      const res = await fetch('/api/admin/editors', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          email: editorEmailInput.trim(),
          name: editorNameInput.trim(),
          uid: editorUidInput.trim() || undefined,
          permissions: editorPermSelection,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner(data.error || 'এডিটর অনুমোদন সংরক্ষণ ব্যর্থ হয়েছে।');
        return;
      }
      setAllEditors(data.editors || []);
      const savedGrant = (data.editors || []).find(
        (ed: EditorGrant) => ed.email.toLowerCase() === editorEmailInput.trim().toLowerCase(),
      );
      if (savedGrant?.uid) {
        void syncEditorToFirestore(savedGrant).catch(() => {});
      }
      setEditorEmailInput('');
      setEditorNameInput('');
      setEditorUidInput('');
      setStatusBanner('এডিটর ও অনুমতি সফলভাবে আপডেট করা হয়েছে!');
    } catch {
      setStatusBanner('এডিটর অনুমোদন সংরক্ষণে ত্রুটি হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeEditor = async (email: string) => {
    if (!authToken || !isOwnerAdmin) return;
    if (!window.confirm(`আপনি কি নিশ্চিতভাবে "${email}"-এর এডিটর অনুমতি বাতিল করতে চান?`)) {
      return;
    }
    const existingGrant = allEditors.find((ed) => ed.email.toLowerCase() === email.toLowerCase());
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/editors/${encodeURIComponent(email)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (res.ok) {
        setAllEditors(data.editors || []);
        if (existingGrant?.uid) {
          void deleteEditorFromFirestore(existingGrant.uid).catch(() => {});
        }
        setStatusBanner('এডিটর অ্যাক্সেস সফলভাবে বাতিল করা হয়েছে।');
      }
    } catch {
      setStatusBanner('অ্যাক্সেস বাতিল করতে সমস্যা হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  // Load story into form for editing
  const loadIntoForm = (s: StoryItem) => {
    setEditingId(s.id);
    setFormLanguage(s.language);
    setFormCategory(s.category);
    setFormMediaType(s.mediaType || (s.category === 'animation' || s.category === 'films' ? 'video' : 'audio'));
    setFormTitle(s.title);
    setFormSubtitle(s.subtitle || '');
    setFormGenre(s.genre);
    setFormSynopsis(s.synopsis);
    setFormWriter(s.writer);
    setFormNarrator(s.narrator);
    setFormCoverArt(s.coverArt);
    setCustomArtworkUrl(s.coverArt.startsWith('/api/') || s.coverArt.startsWith('http') ? s.coverArt : null);
    setFormDuration(s.totalDurationLabel);
    setFormPrice(s.ticketPriceInr);
    setFormAccessPolicy(s.accessPolicy);
    setFormPubStatus(s.publicationStatus);
    setNotifySubscribersOnPublish(s.publicationStatus !== 'published');
    setPublishNotifyTargetLang('all');
    setFormIsFeaturedHero(Boolean(s.isFeaturedHero));
    setTrailerAudioUrl(s.trailerAudioUrl || '');
    setTrailerVideoUrl(s.trailerVideoUrl || '');
    setEpisodes(
      s.episodes.map((ep, idx) => ({
        id: ep.id,
        title: ep.title,
        durationLabel: ep.durationLabel,
        audioUrl: ep.audioUrl,
        videoUrl: ep.videoUrl,
        storagePath: ep.storagePath,
        mediaType: ep.mediaType || (s.category === 'animation' || s.category === 'films' ? 'video' : 'audio'),
        isFree: idx === 0 || Boolean(ep.isFree),
        synopsis: ep.synopsis || '',
      })),
    );
    setUploadTargetNotes({});
    setActiveTab('create_edit');
  };

  const clearLocalStoryDraft = () => {
    try {
      localStorage.removeItem(LOCAL_STORY_DRAFT_KEY);
    } catch {
      // ignore storage quota/privacy errors
    }
    setPendingLocalDraft(null);
    setLocalDraftSavedAt(null);
  };

  const restoreLocalStoryDraft = () => {
    if (!pendingLocalDraft) return;
    setEditingId(null);
    setFormLanguage(pendingLocalDraft.language || 'bn');
    setFormCategory(pendingLocalDraft.category || 'audio');
    setFormMediaType(pendingLocalDraft.mediaType || 'audio');
    setFormTitle(pendingLocalDraft.title || '');
    setFormSubtitle(pendingLocalDraft.subtitle || '');
    setFormGenre(pendingLocalDraft.genre || '');
    setFormSynopsis(pendingLocalDraft.synopsis || '');
    setFormWriter(pendingLocalDraft.writer || '');
    setFormNarrator(pendingLocalDraft.narrator || '');
    setFormCoverArt(pendingLocalDraft.coverArt || 'bn_cover_salbon');
    setCustomArtworkUrl(pendingLocalDraft.customArtworkUrl || null);
    setFormDuration(pendingLocalDraft.duration || '25m');
    setFormPrice(typeof pendingLocalDraft.price === 'number' ? pendingLocalDraft.price : 9);
    setFormAccessPolicy(pendingLocalDraft.accessPolicy || 'ticket_only');
    setFormPubStatus('draft');
    setFormIsFeaturedHero(Boolean(pendingLocalDraft.isFeaturedHero));
    setTrailerAudioUrl(pendingLocalDraft.trailerAudioUrl || '');
    setTrailerVideoUrl(pendingLocalDraft.trailerVideoUrl || '');
    if (Array.isArray(pendingLocalDraft.episodes) && pendingLocalDraft.episodes.length > 0) {
      setEpisodes(pendingLocalDraft.episodes);
    }
    setPendingLocalDraft(null);
    setStatusBanner('আগের অসম্পূর্ণ ড্রাফট সফলভাবে পুনরুদ্ধার করা হয়েছে। এখন কাজ চালিয়ে যেতে বা সেভ করতে পারেন।');
  };

  // Auto-backup unsaved new story fields to localStorage so unexpected interruptions never lose work
  useEffect(() => {
    if (editingId || pendingLocalDraft) return;
    const hasMeaningfulInput = Boolean(
      formTitle.trim() ||
        formSubtitle.trim() ||
        formGenre.trim() ||
        formSynopsis.trim() ||
        formWriter.trim() ||
        formNarrator.trim() ||
        trailerAudioUrl.trim() ||
        trailerVideoUrl.trim() ||
        customArtworkUrl ||
        episodes.some((ep) => ep.audioUrl || ep.videoUrl || ep.synopsis.trim()),
    );
    if (!hasMeaningfulInput) return;

    const timer = window.setTimeout(() => {
      try {
        const now = Date.now();
        const payload: LocalStoryDraftBackup = {
          savedAt: now,
          language: formLanguage,
          category: formCategory,
          mediaType: formMediaType,
          title: formTitle,
          subtitle: formSubtitle,
          genre: formGenre,
          synopsis: formSynopsis,
          writer: formWriter,
          narrator: formNarrator,
          coverArt: formCoverArt,
          customArtworkUrl,
          duration: formDuration,
          price: formPrice,
          accessPolicy: formAccessPolicy,
          isFeaturedHero: formIsFeaturedHero,
          trailerAudioUrl,
          trailerVideoUrl,
          episodes,
        };
        localStorage.setItem(LOCAL_STORY_DRAFT_KEY, JSON.stringify(payload));
        setLocalDraftSavedAt(now);
      } catch {
        // ignore storage quota errors
      }
    }, 600);

    return () => window.clearTimeout(timer);
  }, [
    editingId,
    pendingLocalDraft,
    formLanguage,
    formCategory,
    formMediaType,
    formTitle,
    formSubtitle,
    formGenre,
    formSynopsis,
    formWriter,
    formNarrator,
    formCoverArt,
    customArtworkUrl,
    formDuration,
    formPrice,
    formAccessPolicy,
    formIsFeaturedHero,
    trailerAudioUrl,
    trailerVideoUrl,
    episodes,
  ]);

  // Reset form to blank new story
  const resetForm = (clearBackup = true) => {
    if (clearBackup) {
      clearLocalStoryDraft();
    }
    setEditingId(null);
    setFormTitle('');
    setFormSubtitle('');
    setFormGenre('');
    setFormSynopsis('');
    setFormWriter('');
    setFormNarrator('');
    setFormPrice(9);
    setFormAccessPolicy('ticket_only');
    setFormPubStatus('published');
    setNotifySubscribersOnPublish(true);
    setPublishNotifyTargetLang('all');
    setFormIsFeaturedHero(false);
    setTrailerAudioUrl('');
    setTrailerVideoUrl('');
    setCustomArtworkUrl(null);
    setUploadTargetNotes({});
    const initialMediaType = formCategory === 'animation' || formCategory === 'films' ? 'video' : 'audio';
    setFormMediaType(initialMediaType);
    setEpisodes([
      {
        id: 'ep-1',
        title: formLanguage === 'bn' ? 'পর্ব ১: সূচনা' : 'अध्याय 1: आरंभ',
        durationLabel: '14:30',
        synopsis: '',
        mediaType: initialMediaType,
        isFree: true,
      },
    ]);
  };

  // 1-Click Auto Translate to Hindi via Gemini & Intelligent Literary Dictionary
  const handleTranslateToHindi = async () => {
    if (!formTitle && !formGenre && !formSynopsis) {
      setStatusBanner('প্রথমে অন্তত একটি শিরোনাম বা বিবরণ লিখুন যা রূপান্তর করতে চান।');
      return;
    }
    setIsTranslating(true);
    setStatusBanner('✨ স্বয়ংক্রিয় হিন্দিতে রূপান্তর চলছে...');
    try {
      const res = await fetch('/api/admin/translate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken || ''}`,
        },
        body: JSON.stringify({
          title: formTitle,
          subtitle: formSubtitle,
          genre: formGenre,
          synopsis: formSynopsis,
          episodes: episodes.map((e) => ({ title: e.title, synopsis: e.synopsis })),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const tr = data.translation;
        if (tr) {
          setFormLanguage('hi');
          if (tr.title) setFormTitle(tr.title);
          if (tr.subtitle) setFormSubtitle(tr.subtitle);
          if (tr.genre) setFormGenre(tr.genre);
          if (tr.synopsis) setFormSynopsis(tr.synopsis);
          if (Array.isArray(tr.episodes) && tr.episodes.length > 0) {
            setEpisodes((prev) =>
              prev.map((ep, idx) => ({
                ...ep,
                title: tr.episodes[idx]?.title || `अध्याय ${idx + 1}`,
                synopsis: tr.episodes[idx]?.synopsis || ep.synopsis,
              })),
            );
          }
          if (formCoverArt.startsWith('bn_')) {
            setFormCoverArt(formCategory === 'animation' ? 'hi_cover_train' : 'hi_cover_haveli');
          }
          setStatusBanner('✨ সফলভাবে সম্পূর্ণ গল্পটি অটোমেটিক হিন্দিতে কনভার্ট করা হয়েছে!');
        }
      } else {
        setStatusBanner('অনুবাদ সম্পন্ন হতে সমস্যা হয়েছে।');
      }
    } catch {
      setStatusBanner('অনুবাদ সার্ভারে সংযোগ করা যায়নি।');
    } finally {
      setIsTranslating(false);
    }
  };

  // Load standard Hindi story template
  const handleLoadHindiPreset = (type: 'banaras' | 'animation_film') => {
    setFormLanguage('hi');
    if (type === 'animation_film') {
      setFormCategory('animation');
      setFormMediaType('video');
      setFormTitle('कालचक्र की दास्तान (एनीमेशन)');
      setFormSubtitle('बनारस की रहस्यमयी गलियों में 2D डार्क-फोक एनीमेशन');
      setFormGenre('लोकज एनीमेशन थ्रिलर');
      setFormSynopsis('अस्सी घाट की गहराइयों में छुपी एक प्राचीन घड़ी और समय के चक्र में उलझे एक मूर्तिकार की सिनेमाई एनीमेशन गाथा।');
      setFormWriter('विक्रम आदित्य');
      setFormNarrator('अनुपम खेर दल');
      setFormCoverArt('hi_cover_train');
      setTrailerVideoUrl('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4');
      setEpisodes([
        {
          id: 'ep-1',
          title: 'अध्याय 1: रहस्यमयी घड़ी',
          durationLabel: '12:40',
          synopsis: 'रात के तीसरे पहर अचानक प्राचीन घड़ी की सुइयां उल्टी चलने लगती हैं।',
          mediaType: 'video',
          isFree: true,
          videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
        },
      ]);
    } else {
      setFormCategory('audio');
      setFormMediaType('audio');
      setFormTitle('पुरानी हवेली की दास्तान');
      setFormSubtitle('देवदार के जंगलों में सुनसान हवेली का अनसुना राज');
      setFormGenre('अलौकिक / हॉरर थ्रिलर');
      setFormSynopsis('शिमला के पास 1880 में बनी एक वीरान हवेली जहां हर अमावस्या को पियानो की धुन अपने आप बजने लगती है।');
      setFormWriter('रोहित मल्होत्रा');
      setFormNarrator('सुधीर पांडे');
      setFormCoverArt('hi_cover_haveli');
      setEpisodes([
        {
          id: 'ep-1',
          title: 'अध्याय 1: सुनसान राह',
          durationLabel: '15:20',
          synopsis: 'पहली बर्फबारी में हवेली का भारी लोहे का फाटक अपने आप खुल जाता है।',
          mediaType: 'audio',
          isFree: true,
        },
      ]);
    }
    setStatusBanner('হিন্দি স্টোরি টেমপ্লেট সফলভাবে লোড করা হয়েছে!');
  };

  const submitStoryWithStatus = async (targetStatus: PublicationStatus) => {
    const user = auth?.currentUser;
    if (!user) {
      setStatusBanner('সংরক্ষণ করতে অনুগ্রহ করে আগে স্টুডিওতে Google-এ সাইন ইন করুন।');
      return;
    }

    const nowTimeLabel = new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
    const effectiveTitle =
      formTitle.trim() ||
      (targetStatus === 'draft'
        ? formLanguage === 'hi'
          ? `अधूरी कहानी (ड्राफ्ट ${nowTimeLabel})`
          : `অসম্পূর্ণ গল্প (ড্রাফট ${nowTimeLabel})`
        : '');
    const effectiveGenre =
      formGenre.trim() ||
      (targetStatus === 'draft' ? (formLanguage === 'hi' ? 'ड्राफ्ट' : 'ড্রাফট') : '');

    if (!effectiveTitle || !effectiveGenre) {
      setStatusBanner('প্রকাশ করার আগে গল্পের শিরোনাম এবং ধরন/ক্যাটাগরি লিখুন।');
      return;
    }

    if (targetStatus === 'draft') {
      if (!formTitle.trim()) setFormTitle(effectiveTitle);
      if (!formGenre.trim()) setFormGenre(effectiveGenre);
      setFormPubStatus('draft');
    }

    setBusy(true);

    const storyId = editingId || `story_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const parsedEpisodes = episodes.map((ep, idx) => ({
      id: ep.id || `${storyId}-ep-${idx + 1}`,
      number: idx + 1,
      title: ep.title.trim() || `Episode ${idx + 1}`,
      durationLabel: ep.durationLabel.trim() || '14:00',
      durationSeconds: 75,
      audioKey: `${storyId}_ep_${idx + 1}`,
      audioUrl: ep.audioUrl?.trim() || undefined,
      videoUrl: ep.videoUrl?.trim() || undefined,
      storagePath: ep.storagePath?.trim() || undefined,
      mediaType: ep.mediaType || formMediaType,
      ...(idx === 0 || ep.isFree ? { isFree: true } : {}),
      synopsis: ep.synopsis.trim() || formSynopsis.slice(0, 140),
    }));

    const finalCoverArt = customArtworkUrl || formCoverArt;

    const newStoryItem: StoryItem = {
      id: storyId,
      language: formLanguage,
      category: formCategory,
      mediaType: formMediaType,
      collections: ['new'],
      isFeaturedHero: targetStatus === 'draft' ? false : formIsFeaturedHero,
      updatedAt: new Date().toISOString(),
      title: effectiveTitle,
      subtitle: formSubtitle.trim(),
      synopsis: formSynopsis.trim(),
      writer: formWriter.trim() || 'Goppo Kahini Studio',
      narrator: formNarrator.trim() || 'Goppo Kahini Ensemble',
      genre: effectiveGenre,
      coverArt: finalCoverArt,
      heroArt: finalCoverArt,
      trailerTitle: formLanguage === 'hi' ? `ट्रेलर — ${effectiveTitle}` : `ট্রেলার — ${effectiveTitle}`,
      trailerDurationLabel: '00:45',
      trailerDurationSeconds: 40,
      trailerAudioKey: `${storyId}_trailer`,
      trailerAudioUrl: trailerAudioUrl.trim() || undefined,
      trailerVideoUrl: trailerVideoUrl.trim() || undefined,
      totalDurationLabel: formDuration.trim() || '20m',
      ticketPriceInr: formPrice,
      accessPolicy: formAccessPolicy,
      publicationStatus: targetStatus,
      releaseYear: 2026,
      episodes: parsedEpisodes,
    };

    try {
      await syncStoryToFirestore(newStoryItem);

      const updatedStories = stories.some((s) => s.id === storyId)
        ? stories.map((s) => (s.id === storyId ? newStoryItem : s))
        : [newStoryItem, ...stories];

      setStories(updatedStories);
      onCatalogUpdated({ stories: updatedStories, categories });

      clearLocalStoryDraft();

      if (targetStatus === 'draft') {
        setEditingId(storyId);
        setFormPubStatus('draft');
        setStatusBanner('গল্প ও পর্বসমূহ ড্রাফট হিসেবে সরাসরি Firestore-এ সংরক্ষিত হয়েছে!');
      } else {
        let publishBanner = 'গল্প ও সব পর্ব সফলভাবে সরাসরি Firestore-এ প্রকাশিত হয়েছে!';
        const previousStory = stories.find((s) => s.id === storyId);
        const previousEpisodeIds = new Set((previousStory?.episodes || []).map((ep) => ep.id));
        const newEpisodes = parsedEpisodes.filter((ep) => !previousEpisodeIds.has(ep.id));
        if (notifySubscribersOnPublish && isOwnerAdmin) {
          const freshToken = await getFreshAuthToken();
          if (freshToken) {
            try {
              const storyPath = getStoryPath(newStoryItem);
              const resolvedHttpsCover =
                finalCoverArt.startsWith('https://')
                  ? finalCoverArt
                  : typeof window !== 'undefined' &&
                      window.location.origin.startsWith('https://') &&
                      finalCoverArt.startsWith('/')
                    ? `${window.location.origin}${finalCoverArt}`
                    : undefined;
              const notifTitle =
                newStoryItem.language === 'hi'
                  ? `नई कहानी: ${effectiveTitle}`
                  : `নতুন গল্প: ${effectiveTitle}`;
              const notifBody =
                newStoryItem.language === 'hi'
                  ? `${newStoryItem.writer} • ${effectiveGenre}${newStoryItem.subtitle ? ` — ${newStoryItem.subtitle}` : ' — अभी सुनें Goppo Kahini पर!'}`
                  : `${newStoryItem.writer} • ${effectiveGenre}${newStoryItem.subtitle ? ` — ${newStoryItem.subtitle}` : ' — এখনই শুনুন Goppo Kahini-তে!'}`;

              const notifRes = await fetch('/api/admin/notifications/send', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${freshToken}`,
                },
                body: JSON.stringify({
                  title: notifTitle,
                  body: notifBody,
                  link: storyPath,
                  imageUrl: resolvedHttpsCover,
                  storyId,
                  targetLanguage: publishNotifyTargetLang,
                  notificationKey: `story:${storyId}:${newStoryItem.updatedAt || Date.now()}`,
                }),
              });
              const notifContentType = notifRes.headers.get('content-type') || '';
              if (notifContentType.includes('application/json')) {
                const notifData = await notifRes.json();
                if (notifRes.ok) {
                  if (notifData.targetCount > 0) {
                    publishBanner += ` (পুশ নোটিফিকেশন: ${notifData.sentCount}/${notifData.targetCount}টি ডিভাইসে পাঠানো হয়েছে)`;
                  } else {
                    publishBanner += ' (নোটিফিকেশন পাঠানোর মতো কোনো সাবস্ক্রাইবার টোকেন এখনো পাওয়া যায়নি)';
                  }
                } else {
                  publishBanner += ` (পুশ সতর্কতা: ${notifData.error || 'পাঠানো যায়নি'})`;
                }
              }
            } catch {
              publishBanner += ' (গল্প প্রকাশিত হয়েছে, তবে পুশ সার্ভারে সংযোগ করা যায়নি)';
            }
          }
        }
        // Episode-level notification for newly added episodes on an already-published story.
        if (newEpisodes.length > 0 && isOwnerAdmin && !notifySubscribersOnPublish) {
          const freshToken = await getFreshAuthToken();
          if (freshToken) {
            try {
              const storyPath = getStoryPath(newStoryItem);
              const resolvedHttpsCover =
                finalCoverArt.startsWith('https://')
                  ? finalCoverArt
                  : typeof window !== 'undefined' &&
                      window.location.origin.startsWith('https://') &&
                      finalCoverArt.startsWith('/')
                    ? `${window.location.origin}${finalCoverArt}`
                    : undefined;
              const newEp = newEpisodes[0];
              const notifTitle =
                newStoryItem.language === 'hi'
                  ? `नया एपिसोड: ${newEp.title} — ${effectiveTitle}`
                  : `নতুন পর্ব: ${newEp.title} — ${effectiveTitle}`;
              const notifBody =
                newStoryItem.language === 'hi'
                  ? `${newStoryItem.writer} • ${effectiveGenre} — अभी सुनें Goppo Kahini पर!`
                  : `${newStoryItem.writer} • ${effectiveGenre} — এখনই শুনুন Goppo Kahini-তে!`;
              const notifRes = await fetch('/api/admin/notifications/send', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${freshToken}`,
                },
                body: JSON.stringify({
                  title: notifTitle,
                  body: notifBody,
                  link: storyPath,
                  imageUrl: resolvedHttpsCover,
                  storyId,
                  targetLanguage: publishNotifyTargetLang,
                  notificationKey: `episode:${storyId}:${newEp.id}`,
                }),
              });
              const notifContentType = notifRes.headers.get('content-type') || '';
              if (notifContentType.includes('application/json')) {
                const notifData = await notifRes.json();
                if (notifRes.ok) {
                  if (notifData.skipped) {
                    publishBanner += ' (এই পর্বের নোটিফিকেশন আগেই পাঠানো হয়েছে)';
                  } else if (notifData.targetCount > 0) {
                    publishBanner += ` (পর্ব নোটিফিকেশন: ${notifData.sentCount}/${notifData.targetCount}টি ডিভাইসে পাঠানো হয়েছে)`;
                  } else {
                    publishBanner += ' (পর্ব নোটিফিকেশনের জন্য কোনো সাবস্ক্রাইবার টোকেন নেই)';
                  }
                } else {
                  publishBanner += ` (পর্ব নোটিফিকেশন সতর্কতা: ${notifData.error || 'পাঠানো যায়নি'})`;
                }
              }
            } catch {
              publishBanner += ' (পর্ব প্রকাশিত হয়েছে, তবে পুশ সার্ভারে সংযোগ করা যায়নি)';
            }
          }
        }
        setStatusBanner(publishBanner);
        resetForm();
        setActiveTab('catalog');
      }
    } catch (err) {
      console.error('Direct Firestore story save error:', err);
      setStatusBanner(`Firestore সংরক্ষণ ত্রুটি: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  // Form Enter submit respects current formPubStatus
  const handleSaveStory = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitStoryWithStatus(formPubStatus);
  };

  // Delete story (Server + Disk + Firestore + Frontend)
  const handleDeleteStory = async (storyId: string) => {
    const activeToken =
      (auth?.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null) ||
      authToken;
    if (!activeToken) {
      setStatusBanner('গল্প মুছতে অনুগ্রহ করে পুনরায় অ্যাডমিন অ্যাকাউন্ট দিয়ে সাইন ইন করুন।');
      return;
    }
    if (!window.confirm('আপনি কি নিশ্চিত যে এই গল্পটি স্থায়ীভাবে মুছে ফেলতে চান?')) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/stories/${encodeURIComponent(storyId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const data = await res.json();
        if (res.ok) {
          setStories(data.stories);
          onCatalogUpdated({ stories: data.stories, categories: data.categories });
          if (!data.firestoreDeleted) {
            await deleteStoryFromFirestore(storyId).catch(() => {});
          }
          setStatusBanner('গল্পটি সার্ভার ও Firestore থেকে স্থায়ীভাবে মুছে ফেলা হয়েছে।');
        } else {
          setStatusBanner(data.error || 'গল্পটি মুছে ফেলা সম্ভব হয়নি।');
        }
      } else {
        // Static hosting fallback: delete directly in Firestore
        await deleteStoryFromFirestore(storyId);
        const remaining = stories.filter((s) => s.id !== storyId);
        setStories(remaining);
        onCatalogUpdated({ stories: remaining, categories });
        setStatusBanner('গল্পটি Firestore থেকে স্থায়ীভাবে মুছে ফেলা হয়েছে।');
      }
    } catch {
      try {
        await deleteStoryFromFirestore(storyId);
        const remaining = stories.filter((s) => s.id !== storyId);
        setStories(remaining);
        onCatalogUpdated({ stories: remaining, categories });
        setStatusBanner('গল্পটি Firestore থেকে স্থায়ীভাবে মুছে ফেলা হয়েছে।');
      } catch {
        setStatusBanner('গল্প মুছে ফেলা সম্ভব হয়নি।');
      }
    } finally {
      setBusy(false);
    }
  };

  // Bulk delete all remaining seed/demo stories (Owner/Admin only)
  const handleBulkDeleteDemoStories = async () => {
    if (!isOwnerAdmin) return;
    const demoTargets = stories.filter((s) => DEMO_STORY_IDS.has(s.id));
    if (demoTargets.length === 0) return;
    if (
      !window.confirm(
        `আপনি কি নিশ্চিত যে সব ${demoTargets.length}টি ডেমো গল্প স্থায়ীভাবে মুছে ফেলতে চান? এরপর থেকে এগুলো আর দেখা যাবে না।`,
      )
    ) {
      return;
    }
    const activeToken =
      (auth?.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null) ||
      authToken;
    if (!activeToken) {
      setStatusBanner('পুনরায় অ্যাডমিন অ্যাকাউন্ট দিয়ে সাইন ইন করুন।');
      return;
    }

    setBusy(true);
    const demoIds = demoTargets.map((s) => s.id);
    try {
      const res = await fetch('/api/admin/stories/bulk-delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({ storyIds: demoIds }),
      });
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const data = await res.json();
        if (res.ok) {
          setStories(data.stories);
          onCatalogUpdated({ stories: data.stories, categories: data.categories });
          if ((data.firestoreDeletedCount || 0) < demoIds.length) {
            for (let i = 0; i < demoIds.length; i += 5) {
              await Promise.all(
                demoIds.slice(i, i + 5).map((sid) => deleteStoryFromFirestore(sid).catch(() => {})),
              );
            }
          }
          setStatusBanner(`সব ${demoIds.length}টি ডেমো গল্প স্থায়ীভাবে মুছে ফেলা হয়েছে!`);
        } else {
          setStatusBanner(data.error || 'ডেমো গল্পগুলো মুছতে সমস্যা হয়েছে।');
        }
      } else {
        for (let i = 0; i < demoIds.length; i += 5) {
          await Promise.all(demoIds.slice(i, i + 5).map((sid) => deleteStoryFromFirestore(sid)));
        }
        const idSet = new Set(demoIds);
        const remaining = stories.filter((s) => !idSet.has(s.id));
        setStories(remaining);
        onCatalogUpdated({ stories: remaining, categories });
        setStatusBanner(`সব ${demoIds.length}টি ডেমো গল্প Firestore থেকে মুছে ফেলা হয়েছে!`);
      }
    } catch {
      setStatusBanner('ডেমো গল্পগুলো মুছতে নেটওয়ার্ক সমস্যা হয়েছে।');
    } finally {
      setBusy(false);
    }
  };

  // Set story as featured hero in top box (Requires manage_hero)
  const handleSetHeroStory = async (storyId: string) => {
    if (!hasPermission('manage_hero')) {
      setStatusBanner('হিরো বক্স পরিবর্তন করার অনুমতি নেই।');
      return;
    }
    const targetStory = stories.find((s) => s.id === storyId);
    if (!targetStory) return;

    const applyDirectFirestoreHero = async () => {
      const nextStories = stories.map((s) =>
        s.language === targetStory.language
          ? { ...s, isFeaturedHero: s.id === storyId }
          : s,
      );
      const changed = nextStories.filter(
        (s) =>
          s.language === targetStory.language &&
          (s.id === storyId || s.isFeaturedHero !== stories.find((old) => old.id === s.id)?.isFeaturedHero),
      );
      for (const st of changed) {
        await syncStoryToFirestore(st);
      }
      setStories(nextStories);
      onCatalogUpdated({ stories: nextStories, categories });
      setStatusBanner('নির্বাচিত গল্পটি এখন ফ্রন্ট এন্ডের শীর্ষ হিরো বক্সে লাইভ চলছে!');
    };

    try {
      if (authToken) {
        const res = await fetch('/api/hero-selection', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ storyId }),
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const data = await res.json();
          setStories(data.stories);
          onCatalogUpdated({ stories: data.stories, categories });
          const heroStory = (data.stories as StoryItem[]).find((s) => s.id === storyId);
          if (heroStory) {
            const sameLang = (data.stories as StoryItem[]).filter(
              (s) => s.language === heroStory.language,
            );
            for (const st of sameLang) {
              void syncStoryToFirestore(st).catch(() => {});
            }
          }
          setStatusBanner('নির্বাচিত গল্পটি এখন ফ্রন্ট এন্ডের শীর্ষ হিরো বক্সে লাইভ চলছে!');
          return;
        }
        if (ct.includes('application/json')) {
          const data = await res.json().catch(() => ({}));
          setStatusBanner(data.error || 'হিরো গল্প নির্ধারণে অনুমতি নেই।');
          return;
        }
      }
      await applyDirectFirestoreHero();
    } catch {
      try {
        await applyDirectFirestoreHero();
      } catch {
        setStatusBanner('হিরো গল্প নির্ধারণে ত্রুটি হয়েছে।');
      }
    }
  };

  // Toggle Category visibility
  const handleToggleCategory = async (categoryId: ContentCategory, nextEnabled: boolean) => {
    const applyDirectFirestoreCategory = async () => {
      await syncCategoryToFirestore(categoryId, nextEnabled);
      const nextCats = categories.map((c) =>
        c.id === categoryId ? { ...c, enabledByAdmin: nextEnabled } : c,
      );
      onCatalogUpdated({ stories, categories: nextCats });
      setStatusBanner(`ক্যাটাগরি "${categoryId}" আপডেট করা হয়েছে।`);
    };

    try {
      if (authToken) {
        const res = await fetch('/api/admin/categories', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ categoryId, enabled: nextEnabled }),
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const data = await res.json();
          onCatalogUpdated({ stories, categories: data.categories });
          void syncCategoryToFirestore(categoryId, nextEnabled).catch(() => {});
          setStatusBanner(`ক্যাটাগরি "${categoryId}" আপডেট করা হয়েছে।`);
          return;
        }
      }
      await applyDirectFirestoreCategory();
    } catch {
      try {
        await applyDirectFirestoreCategory();
      } catch {
        setStatusBanner('ক্যাটাগরি আপডেট ব্যর্থ হয়েছে।');
      }
    }
  };

  const formatFirebaseStorageFailure = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    if (raw.includes('storage/unauthorized')) {
      return 'Firebase Storage অনুমতি পায়নি (storage.rules বা ইমেল যাচাই করুন)';
    }
    if (raw.includes('FIREBASE_STORAGE_TIMEOUT')) {
      return 'Firebase Storage বাকেটে সংযোগ হতে সময় বেশি লাগছে (বাকেট তৈরি বা CORS চেক করুন)';
    }
    if (raw.includes('storage/object-not-found') || raw.includes('storage/bucket-not-found')) {
      return 'Firebase Storage বাকেট পাওয়া যায়নি';
    }
    return raw ? raw.slice(0, 120) : 'Firebase Storage-এ সিঙ্ক হয়নি';
  };

  // Upload Media Helper:
  // - Free assets (artwork/trailers) try Firebase Storage (/stories/free/...) first with server fallback.
  // - Episode media (audio/video) uploads to hardened backend vault (/api/uploads/prem_...) AND mirrors directly
  //   from the verified Admin session into protected Firebase Storage (/stories/premium/...) without public tokens.
  const uploadMediaWithFirebaseFallback = async (
    file: File,
    folder: 'audio' | 'video' | 'artwork',
    mediaType: 'audio' | 'video' | 'image',
    accessTier: 'free' | 'premium' = 'free',
    targetKey = 'artwork',
    targetLabel = 'মিডিয়া ফাইল',
  ): Promise<{
    url: string;
    storagePath?: string;
    viaCloudBucket: boolean;
    firebaseWarning?: string;
  }> => {
    const activeToken = await getFreshAuthToken();
    if (!activeToken) {
      throw new Error('অ্যাডমিন সেশন পাওয়া যায়নি। অনুগ্রহ করে পুনরায় স্টুডিওতে সাইন ইন করুন।');
    }

    const updateProgressUi = (pct: number, phase: string) => {
      const clamped = Math.min(100, Math.max(0, Math.round(pct)));
      setUploadProgress(clamped);
      setActiveUpload({
        target: targetKey,
        label: targetLabel,
        fileName: file.name,
        progress: clamped,
        phase,
      });
    };

    const canUseClientFirebaseStorage = Boolean(
      isFirebaseStorageConfigured && auth?.currentUser
    );
    let firebaseWarning: string | undefined;

    // 1. Direct Firebase Storage Client SDK upload (bucket: goppo-kahini.firebasestorage.app)
    if (canUseClientFirebaseStorage) {
      try {
        updateProgressUi(5, 'Firebase Storage (goppo-kahini.firebasestorage.app)-এ আপলোড হচ্ছে...');
        const uploaded = await uploadMediaFileToFirebaseStorage(
          file,
          folder,
          (pct) => updateProgressUi(Math.max(5, pct), 'Firebase Storage-এ আপলোড হচ্ছে...'),
          accessTier,
        );
        return {
          url: uploaded.url,
          storagePath: uploaded.storagePath,
          viaCloudBucket: true,
        };
      } catch (err) {
        firebaseWarning = formatFirebaseStorageFailure(err);
      }
    }

    // 2. Chunked Upload to Hardened Server Vault (all episode media + fallback for free media)
    updateProgressUi(2, 'সুরক্ষিত সার্ভারে আপলোড শুরু হচ্ছে...');
    const initRes = await fetch('/api/admin/upload-media/init', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeToken}`,
      },
      body: JSON.stringify({
        fileName: file.name,
        fileSize: file.size,
        mediaType,
        mimeType: file.type || '',
        accessTier,
      }),
    });
    const initData = await initRes.json().catch(() => ({}));
    if (!initRes.ok || !initData.uploadId) {
      throw new Error(initData.error || `Upload initialization failed (${initRes.status})`);
    }

    const uploadId: string = initData.uploadId;
    const chunkSize: number = Number(initData.chunkSize) || 4 * 1024 * 1024;
    let offset = 0;
    const serverMaxPct = accessTier === 'premium' && canUseClientFirebaseStorage ? 70 : 95;

    while (offset < file.size) {
      const end = Math.min(file.size, offset + chunkSize);
      const slice = file.slice(offset, end);
      const chunkRes = await fetch(`/api/admin/upload-media/chunk/${encodeURIComponent(uploadId)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
          Authorization: `Bearer ${activeToken}`,
        },
        body: slice,
      });
      if (!chunkRes.ok) {
        const chunkErr = await chunkRes.json().catch(() => ({}));
        throw new Error(chunkErr.error || `Chunk upload failed (${chunkRes.status})`);
      }
      offset = end;
      const pct = Math.max(
        5,
        Math.round((offset / Math.max(1, file.size)) * serverMaxPct),
      );
      updateProgressUi(pct, 'সুরক্ষিত সার্ভারে ফাইল পাঠানো হচ্ছে...');
    }

    updateProgressUi(serverMaxPct, 'ফাইল যাচাই ও সংরক্ষণ হচ্ছে...');
    const completeRes = await fetch(`/api/admin/upload-media/complete/${encodeURIComponent(uploadId)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${activeToken}`,
      },
    });
    const completeData = await completeRes.json().catch(() => ({}));
    if (!completeRes.ok || !completeData.url) {
      throw new Error(completeData.error || `Upload finalization failed (${completeRes.status})`);
    }
    if (completeData.previewUrl) {
      setPreviewUrls((prev) => ({ ...prev, [completeData.url]: completeData.previewUrl }));
    }

    // 3. For episodes (premium vault): ALSO upload directly from authenticated Admin session
    //    into Firebase Storage /stories/premium/{folder}/{fileName} (private read: Owner/Admin only).
    let cloudStoragePath: string | undefined;
    let viaCloudBucket = false;
    if (accessTier === 'premium' && canUseClientFirebaseStorage) {
      try {
        updateProgressUi(72, 'Firebase Storage-এ পর্ব সিঙ্ক হচ্ছে...');
        const fbRes = await uploadMediaFileToFirebaseStorage(
          file,
          folder,
          (pct) =>
            updateProgressUi(
              72 + Math.round((pct / 100) * 28),
              'Firebase Storage-এ পর্ব সিঙ্ক হচ্ছে...',
            ),
          'premium',
          typeof completeData.fileName === 'string' ? completeData.fileName : undefined,
        );
        cloudStoragePath = fbRes.storagePath;
        viaCloudBucket = true;
      } catch (err) {
        firebaseWarning = formatFirebaseStorageFailure(err);
      }
    } else if (accessTier === 'premium' && !canUseClientFirebaseStorage) {
      firebaseWarning = 'Firebase Storage সিঙ্কের জন্য Google অ্যাডমিন সাইন-ইন প্রয়োজন';
    }

    updateProgressUi(100, 'আপলোড সম্পন্ন!');
    return {
      url: completeData.url as string,
      storagePath: cloudStoragePath,
      viaCloudBucket,
      firebaseWarning,
    };
  };

  // Upload Audio File
  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: 'trailer' | number) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    const activeToken = await getFreshAuthToken();
    if (!activeToken) {
      inputEl.value = '';
      setStatusBanner('অডিও আপলোড করতে অনুগ্রহ করে আগে স্টুডিওতে সাইন ইন করুন।');
      return;
    }
    // Trailers, Episode #1, free stories (₹0), and explicitly marked free episodes upload to /stories/free/... so listeners can stream directly
    const isFreeMediaTarget =
      target === 'trailer' ||
      formPrice <= 0 ||
      (typeof target === 'number' && (target === 0 || Boolean(episodes[target]?.isFree)));
    const accessTier: 'free' | 'premium' = isFreeMediaTarget ? 'free' : 'premium';
    const targetKey = target === 'trailer' ? 'trailer-audio' : `ep-${target}-audio`;
    const targetLabel = target === 'trailer' ? 'ফ্রি ট্রেলার অডিও' : `পর্ব #${target + 1} অডিও`;

    setBusy(true);
    setUploadTargetNotes((prev) => {
      const next = { ...prev };
      delete next[targetKey];
      return next;
    });
    setStatusBanner(`${targetLabel} ("${file.name}") আপলোড হচ্ছে...`);

    try {
      const { url, storagePath, viaCloudBucket, firebaseWarning } =
        await uploadMediaWithFirebaseFallback(
          file,
          'audio',
          'audio',
          accessTier,
          targetKey,
          targetLabel,
        );
      if (target === 'trailer') {
        setTrailerAudioUrl(url);
      } else {
        setEpisodes((prev) =>
          prev.map((ep, idx) =>
            idx === target
              ? {
                  ...ep,
                  audioUrl: url,
                  ...(storagePath ? { storagePath } : {}),
                }
              : ep,
          ),
        );
      }

      const noteText = viaCloudBucket
        ? accessTier === 'premium'
          ? `✓ "${file.name}" সুরক্ষিত ভল্ট ও Firebase Storage-এ আপলোড হয়েছে!`
          : `✓ "${file.name}" Firebase Storage বাকেটে আপলোড হয়েছে!`
        : firebaseWarning
          ? `✓ "${file.name}" সার্ভারে আপলোড হয়েছে (সতর্কতা: ${firebaseWarning})`
          : `✓ "${file.name}" সার্ভারে আপলোড হয়েছে!`;

      setUploadTargetNotes((prev) => ({
        ...prev,
        [targetKey]: { ok: true, warning: firebaseWarning, text: noteText },
      }));
      setStatusBanner(noteText);
    } catch (err) {
      const reason = err instanceof Error ? err.message : '';
      const errText = reason ? `অডিও আপলোড ব্যর্থ: ${reason}` : 'অডিও ফাইল আপলোড করতে সমস্যা হয়েছে।';
      setUploadTargetNotes((prev) => ({
        ...prev,
        [targetKey]: { ok: false, warning: errText, text: errText },
      }));
      setStatusBanner(errText);
    } finally {
      inputEl.value = '';
      setUploadProgress(null);
      setActiveUpload(null);
      setBusy(false);
    }
  };

  // Upload Custom Artwork Poster
  const handleArtworkFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    const activeToken = await getFreshAuthToken();
    if (!activeToken) {
      inputEl.value = '';
      setStatusBanner('থাম্বনেল বা পোস্টার আপলোড করতে অনুগ্রহ করে আগে স্টুডিওতে সাইন ইন করুন।');
      return;
    }
    const targetKey = 'artwork';
    const targetLabel = 'কভার থাম্বনেল ছবি';
    setBusy(true);
    setUploadTargetNotes((prev) => {
      const next = { ...prev };
      delete next[targetKey];
      return next;
    });
    setStatusBanner(`পোস্টার "${file.name}" আপলোড হচ্ছে...`);

    try {
      const { url, viaCloudBucket, firebaseWarning } = await uploadMediaWithFirebaseFallback(
        file,
        'artwork',
        'image',
        'free',
        targetKey,
        targetLabel,
      );
      setCustomArtworkUrl(url);
      const noteText = viaCloudBucket
        ? `✓ পোস্টার "${file.name}" Firebase Storage বাকেটে আপলোড হয়েছে!`
        : firebaseWarning
          ? `✓ পোস্টার "${file.name}" সার্ভারে আপলোড হয়েছে (সতর্কতা: ${firebaseWarning})`
          : `✓ পোস্টার "${file.name}" সার্ভার স্টোরেজে আপলোড হয়েছে!`;
      setUploadTargetNotes((prev) => ({
        ...prev,
        [targetKey]: { ok: true, warning: firebaseWarning, text: noteText },
      }));
      setStatusBanner(noteText);
    } catch (err) {
      const reason = err instanceof Error ? err.message : '';
      const errText = reason ? `ছবি আপলোড ব্যর্থ: ${reason}` : 'ছবি আপলোড করতে সমস্যা হয়েছে।';
      setUploadTargetNotes((prev) => ({
        ...prev,
        [targetKey]: { ok: false, warning: errText, text: errText },
      }));
      setStatusBanner(errText);
    } finally {
      inputEl.value = '';
      setUploadProgress(null);
      setActiveUpload(null);
      setBusy(false);
    }
  };

  // Upload Video File (.mp4, .webm, .mov)
  const handleVideoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: 'trailer' | number) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    const activeToken = await getFreshAuthToken();
    if (!activeToken) {
      inputEl.value = '';
      setStatusBanner('ভিডিও আপলোড করতে অনুগ্রহ করে আগে স্টুডিওতে সাইন ইন করুন।');
      return;
    }
    // Trailers, Episode #1, free stories (₹0), and explicitly marked free episodes upload to /stories/free/... so listeners can stream directly
    const isFreeMediaTarget =
      target === 'trailer' ||
      formPrice <= 0 ||
      (typeof target === 'number' && (target === 0 || Boolean(episodes[target]?.isFree)));
    const accessTier: 'free' | 'premium' = isFreeMediaTarget ? 'free' : 'premium';
    const targetKey = target === 'trailer' ? 'trailer-video' : `ep-${target}-video`;
    const targetLabel = target === 'trailer' ? 'ফ্রি ট্রেলার ভিডিও' : `পর্ব #${target + 1} ভিডিও`;

    setBusy(true);
    setUploadTargetNotes((prev) => {
      const next = { ...prev };
      delete next[targetKey];
      return next;
    });
    setStatusBanner(`${targetLabel} ("${file.name}") আপলোড হচ্ছে... অনুগ্রহ করে অপেক্ষা করুন।`);

    try {
      const { url, storagePath, viaCloudBucket, firebaseWarning } =
        await uploadMediaWithFirebaseFallback(
          file,
          'video',
          'video',
          accessTier,
          targetKey,
          targetLabel,
        );
      if (target === 'trailer') {
        setTrailerVideoUrl(url);
      } else {
        setEpisodes((prev) =>
          prev.map((ep, idx) =>
            idx === target
              ? {
                  ...ep,
                  videoUrl: url,
                  mediaType: 'video',
                  ...(storagePath ? { storagePath } : {}),
                }
              : ep,
          ),
        );
      }
      const noteText = viaCloudBucket
        ? accessTier === 'premium'
          ? `✓ "${file.name}" সুরক্ষিত ভল্ট ও Firebase Storage-এ আপলোড হয়েছে!`
          : `✓ "${file.name}" Firebase Storage বাকেটে আপলোড হয়েছে!`
        : firebaseWarning
          ? `✓ "${file.name}" সার্ভারে আপলোড হয়েছে (সতর্কতা: ${firebaseWarning})`
          : `✓ "${file.name}" সার্ভারে আপলোড হয়েছে!`;

      setUploadTargetNotes((prev) => ({
        ...prev,
        [targetKey]: { ok: true, warning: firebaseWarning, text: noteText },
      }));
      setStatusBanner(noteText);
    } catch (err) {
      const reason = err instanceof Error ? err.message : '';
      const errText = reason ? `ভিডিও আপলোড ব্যর্থ: ${reason}` : 'ভিডিও আপলোডে সমস্যা হয়েছে।';
      setUploadTargetNotes((prev) => ({
        ...prev,
        [targetKey]: { ok: false, warning: errText, text: errText },
      }));
      setStatusBanner(errText);
    } finally {
      inputEl.value = '';
      setUploadProgress(null);
      setActiveUpload(null);
      setBusy(false);
    }
  };

  // Live in-browser audio recording
  const startRecording = async (target: 'trailer' | number) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const audioUrl = URL.createObjectURL(audioBlob);
        setRecordedAudioUrl(audioUrl);
        setRecorderTarget(target);
        const isFreeRecTarget =
          target === 'trailer' ||
          formPrice <= 0 ||
          (typeof target === 'number' && (target === 0 || Boolean(episodes[target]?.isFree)));
        const recTier: 'free' | 'premium' = isFreeRecTarget ? 'free' : 'premium';

        // Upload recorded blob to backend
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64Data = reader.result as string;
          const activeToken = await getFreshAuthToken();
          if (activeToken) {
            const res = await fetch('/api/admin/upload-media', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${activeToken}`,
              },
              body: JSON.stringify({
                fileData: base64Data,
                fileName: `voice_record_${Date.now()}.webm`,
                mediaType: 'audio',
                accessTier: recTier,
              }),
            });
            const data = await res.json();
            if (res.ok && data.url) {
              if (data.previewUrl) {
                setPreviewUrls((prev) => ({ ...prev, [data.url]: data.previewUrl }));
              }
              if (target === 'trailer') {
                setTrailerAudioUrl(data.url);
              } else {
                setEpisodes((prev) =>
                  prev.map((ep, idx) => (idx === target ? { ...ep, audioUrl: data.url } : ep)),
                );
              }
              setStatusBanner('রেকর্ড করা ভয়েস অডিও সফলভাবে যুক্ত হয়েছে!');
            }
          }
        };
        reader.readAsDataURL(audioBlob);

        // Stop all audio tracks
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerIntervalRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      alert('মাইক্রোফোন অ্যাক্সেস করতে সমস্যা হচ্ছে। অনুগ্রহ করে ব্রাউজারে মাইক্রোফোন অনুমতি দিন।');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    }
  };

  // Export JSON Catalog
  const handleExportJson = async () => {
    if (!authToken) return;
    try {
      const res = await fetch('/api/admin/export', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `goppo-kahini-catalog-backup-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusBanner('সম্পূর্ণ ক্যাটালগ ব্যাকআপ ডাউনলোড সম্পন্ন হয়েছে!');
    } catch {
      setStatusBanner('ব্যাকআপ ডাউনলোডে ত্রুটি।');
    }
  };

  const demoStoriesInCatalog = stories.filter((s) => DEMO_STORY_IDS.has(s.id));
  const draftStoriesCount = stories.filter((s) => s.publicationStatus === 'draft').length;

  // Filtered stories
  const filteredStories = stories.filter((s) => {
    if (filterLang !== 'all' && s.language !== filterLang) return false;
    if (filterCategory !== 'all' && s.category !== filterCategory) return false;
    if (filterPubStatus !== 'all' && s.publicationStatus !== filterPubStatus) return false;
    if (catalogSearch.trim()) {
      const q = catalogSearch.toLowerCase();
      return (
        s.title.toLowerCase().includes(q) ||
        s.writer.toLowerCase().includes(q) ||
        s.narrator.toLowerCase().includes(q) ||
        s.genre.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Unauthorized / Signed-out Gate: Real Firebase Authentication Only (Zero hardcoded credentials or bypasses)
  if (!isAuthorizedStaff) {
    return (
      <div className="py-12 max-w-lg mx-auto px-4">
        <div className="rounded-2xl bg-gradient-to-b from-[#18131B] via-[#100D14] to-[#0A090C] border border-white/[0.08] p-6 sm:p-8 space-y-6 shadow-2xl shadow-black/80">
          <div className="text-center space-y-2">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-red-500/20 to-transparent border border-red-500/30 text-[#EF4444] mb-1">
              <Shield className="h-6 w-6" />
            </div>
            <h1 className="font-editorial text-2xl font-bold text-[#F5F2EB]">
              Goppo Kahini · সুরক্ষিত স্টুডিও লগইন
            </h1>
            <p className="text-xs sm:text-sm text-[#A69E95]">
              প্রশাসনিক স্টুডিও অ্যাক্সেস করতে অনুমোদিত Owner/Admin অথবা Editor Firebase অ্যাকাউন্ট দিয়ে সাইন ইন করুন।
            </p>
          </div>

          {user && !isAuthorizedStaff && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-2">
              <p className="font-semibold">
                বর্তমান অ্যাকাউন্ট ({user.email}) অনুমোদিত স্টাফ নয়।
              </p>
              <button
                type="button"
                onClick={async () => {
                  if (auth) {
                    await signOut(auth).catch(() => {});
                  }
                  if (onAdminLogout) onAdminLogout();
                }}
                className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white font-semibold cursor-pointer"
              >
                অন্য অ্যাকাউন্টে লগইন করতে সাইন আউট করুন
              </button>
            </div>
          )}

          {!isFirebaseConfigured && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-1.5">
              <p className="font-bold text-amber-300">Firebase সংযোগ বর্তমানে ডিসেবেল করা রয়েছে</p>
              <p>
                পূর্বের Firebase প্রোজেক্ট সংযোগ বিচ্ছিন্ন করা হয়েছে। আপনার নতুন Firebase প্রোজেক্ট কানেক্ট করার পর অ্যাডমিন ও এডিটর লগইন পুনরায় সক্রিয় হবে।
              </p>
            </div>
          )}

          {authNotice && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 text-center">
              {authNotice}
            </div>
          )}

          {authError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 text-center">
              {authError}
            </div>
          )}

          <button
            type="button"
            disabled={busy || !isFirebaseConfigured}
            onClick={handleFirebaseGoogleLogin}
            className="w-full py-3 px-4 rounded-xl bg-white hover:bg-gray-50 text-gray-900 border border-gray-200 font-semibold text-sm transition-all shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-3"
          >
            <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.19v3.15C3.17 21.3 7.23 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.19C.43 8.12 0 9.87 0 12s.43 3.88 1.19 5.42l4.09-3.15z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.23 0 3.17 2.7 1.19 6.58l4.09 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
              />
            </svg>
            <span>{busy ? 'যাচাই হচ্ছে...' : 'Google দিয়ে সাইন ইন করুন'}</span>
          </button>

          <div className="flex items-center gap-3 text-[11px] text-[#7D7670]">
            <div className="h-px flex-1 bg-white/[0.08]" />
            <span>অথবা ইমেইল ও পাসওয়ার্ড</span>
            <div className="h-px flex-1 bg-white/[0.08]" />
          </div>

          <form onSubmit={handleFirebaseEmailLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#A69E95]">অনুমোদিত ইমেইল</label>
              <input
                type="email"
                required
                autoComplete="username"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="name@domain.com"
                className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-[#A69E95]">পাসওয়ার্ড</label>
                <button
                  type="button"
                  disabled={busy || !isFirebaseConfigured}
                  onClick={handleAdminPasswordReset}
                  className="text-[11px] font-medium text-red-400 hover:text-red-300 cursor-pointer disabled:opacity-50"
                >
                  পাসওয়ার্ড ভুলে গেছেন?
                </button>
              </div>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
              />
            </div>

            <button
              type="submit"
              disabled={busy || !isFirebaseConfigured}
              className="w-full py-3 px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-[#F5F2EB] transition-colors cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Key className="h-3.5 w-3.5 text-red-400" />
              <span>{busy ? 'যাচাই হচ্ছে...' : 'ইমেইল ও পাসওয়ার্ড দিয়ে প্রবেশ করুন'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  const availableTabs: Array<{
    id: typeof activeTab;
    label: string;
    count?: number;
  }> = [
    ...(hasPermission('manage_stories') || hasPermission('manage_hero')
      ? [{ id: 'catalog' as const, label: '📚 কন্টেন্ট তালিকা ও পরিচালনা', count: stories.length }]
      : []),
    ...(hasPermission('manage_stories')
      ? [{ id: 'create_edit' as const, label: editingId ? '✏️ গল্প সম্পাদনা' : '✍️ নতুন গল্প যোগ করুন' }]
      : []),
    ...(hasPermission('manage_media')
      ? [{ id: 'audio_recorder' as const, label: '🎙️ ভয়েস রেকর্ডার ও অডিও আপলোড' }]
      : []),
    ...(isOwnerAdmin || hasPermission('manage_categories')
      ? [{ id: 'platform_settings' as const, label: '⚙️ ক্যাটাগরি ও প্ল্যাটফর্ম সেটিংস' }]
      : []),
    ...(isOwnerAdmin
      ? [
          { id: 'ad_management' as const, label: '📢 বিজ্ঞাপন ও স্লট সেটিংস' },
          { id: 'editors_rbac' as const, label: `👑 এডিটর ও রোল (${allEditors.length})` },
          { id: 'firebase_hub' as const, label: '🔥 ফায়ারবেস ব্যাকএন্ড হাব' },
          { id: 'users_orders' as const, label: `👥 কাস্টমার ডেটা ও অর্ডার (${allUsers.length})` },
          {
            id: 'affiliate_management' as const,
            label: language === 'hi' ? 'एफिलिएट प्रबंधन (Demo)' : 'অ্যাফিলিয়েট ম্যানেজমেন্ট (Demo)',
          },
        ]
      : []),
  ];

  const effectiveTab = availableTabs.some((t) => t.id === activeTab)
    ? activeTab
    : availableTabs[0]?.id || 'catalog';

  return (
    <div className="space-y-6 pb-16">
      {/* Top Banner / Breadcrumb Bar */}
      <div className="rounded-2xl bg-gradient-to-b from-[#18131B] via-[#120F16] to-[#0A090C] border border-white/[0.08] p-5 sm:p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-500/20 border border-red-500/30 text-[11px] font-semibold text-red-300">
              <Shield className="h-3 w-3" />
              {isOwnerAdmin ? 'Owner / Admin স্টুডিও' : 'Editor স্টুডিও (সীমিত অনুমতি)'}
            </span>
            <span className="text-xs text-[#A69E95] font-mono-num">{user?.email}</span>
          </div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#F5F2EB]">
            Goppo Kahini · কন্টেন্ট ও অডিও ম্যানেজমেন্ট
          </h1>
          <p className="text-xs sm:text-sm text-[#A69E95]">
            {isOwnerAdmin
              ? 'অডিও গল্প, লাইভ রেকর্ডিং, অ্যানিমেশন, ফিল্ম, এডিটর অনুমতি, কাস্টমার ডেটা ও সিস্টেম নিয়ন্ত্রণ কেন্দ্র।'
              : 'আপনার অনুমোদিত কন্টেন্ট, অডিও ও হিরো নির্বাচন পরিচালনা করুন।'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onSwitchToLiveSite && (
            <button
              type="button"
              onClick={onSwitchToLiveSite}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-[#F5F2EB] cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5 text-red-400" />
              <span>লাইভ সাইট দেখুন</span>
            </button>
          )}

          {isOwnerAdmin && (
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-[#F5F2EB] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-red-400" />
              <span>ব্যাকআপ ডাউনলোড</span>
            </button>
          )}

          {onAdminLogout && (
            <button
              type="button"
              onClick={onAdminLogout}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-xs font-semibold text-red-300 cursor-pointer"
            >
              লগআউট
            </button>
          )}
        </div>
      </div>

      {statusBanner && (
        <div className="px-4 py-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs sm:text-sm text-red-200 flex items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#EF4444] shrink-0" />
            <span>{statusBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-red-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main RBAC Tab Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 border-b border-white/[0.06]">
        {availableTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 ${
              effectiveTab === tab.id
                ? 'bg-gradient-to-r from-red-500/20 via-red-500/10 to-transparent border border-red-500/35 text-red-400 shadow-sm'
                : 'bg-white/[0.02] hover:bg-white/[0.06] text-[#A69E95] hover:text-[#F5F2EB] border border-white/[0.04]'
            }`}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && (
              <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded-full bg-white/[0.08] text-white/80">
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* STUDIO OVERVIEW DASHBOARD KPI STRIP */}
      {(() => {
        const totalStoriesCount = stories.length;
        const publishedStoriesCount = stories.filter((s) => s.publicationStatus === 'published').length;
        const draftStoriesCount = totalStoriesCount - publishedStoriesCount;
        const totalEpisodesCount = stories.reduce((sum, s) => sum + (s.episodes?.length || 0), 0);
        const verifiedOrdersList = allOrders.filter((o) => o.status === 'VERIFIED');
        const pendingOrdersCount = allOrders.filter((o) => o.status === 'PENDING').length;
        const failedOrdersCount = allOrders.filter((o) => o.status === 'FAILED').length;
        const verifiedRevenueInr = verifiedOrdersList.reduce((sum, o) => sum + (o.amountInr || 0), 0);
        const recentVerifiedOrders = [...verifiedOrdersList]
          .sort((a, b) => Date.parse(b.verifiedAt || b.createdAt) - Date.parse(a.verifiedAt || a.createdAt))
          .slice(0, 5);

        return (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3">
              <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.07]">
                <p className="text-[11px] text-[#A69E95]">মোট গল্প</p>
                <p className="font-mono-num text-xl font-bold text-[#F5F2EB] mt-0.5">{totalStoriesCount}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-emerald-500/20">
                <p className="text-[11px] text-[#A69E95]">পাবলিশড গল্প</p>
                <p className="font-mono-num text-xl font-bold text-emerald-400 mt-0.5">{publishedStoriesCount}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-amber-500/20">
                <p className="text-[11px] text-[#A69E95]">ড্রাফট গল্প</p>
                <p className="font-mono-num text-xl font-bold text-amber-300 mt-0.5">{draftStoriesCount}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.07]">
                <p className="text-[11px] text-[#A69E95]">মোট পর্ব (Episodes)</p>
                <p className="font-mono-num text-xl font-bold text-[#F5F2EB] mt-0.5">{totalEpisodesCount}</p>
              </div>
              {isOwnerAdmin && (
                <>
                  <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.07]">
                    <p className="text-[11px] text-[#A69E95]">মোট নিবন্ধিত ইউজার</p>
                    <p className="font-mono-num text-xl font-bold text-[#F5F2EB] mt-0.5">{allUsers.length}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-emerald-500/20">
                    <p className="text-[11px] text-[#A69E95]">মোট যাচাইকৃত বিক্রি</p>
                    <p className="font-mono-num text-xl font-bold text-emerald-400 mt-0.5">{verifiedOrdersList.length}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-red-500/25">
                    <p className="text-[11px] text-[#A69E95]">যাচাইকৃত মোট আয়</p>
                    <p className="font-mono-num text-xl font-bold text-[#EF4444] mt-0.5">₹{verifiedRevenueInr}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-amber-500/20">
                    <p className="text-[11px] text-[#A69E95]">পেন্ডিং পেমেন্ট</p>
                    <p className="font-mono-num text-xl font-bold text-amber-300 mt-0.5">{pendingOrdersCount}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-red-500/20">
                    <p className="text-[11px] text-[#A69E95]">ব্যর্থ পেমেন্ট</p>
                    <p className="font-mono-num text-xl font-bold text-red-400 mt-0.5">{failedOrdersCount}</p>
                  </div>
                </>
              )}
            </div>

            {isOwnerAdmin && recentVerifiedOrders.length > 0 && effectiveTab === 'catalog' && (
              <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#F5F2EB]">সাম্প্রতিক যাচাইকৃত ক্রয় (Recent Purchases)</p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('users_orders')}
                    className="text-[11px] font-semibold text-red-400 hover:text-red-300 cursor-pointer"
                  >
                    সব দেখুন →
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {recentVerifiedOrders.map((ord) => (
                    <div
                      key={ord.orderId}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0E0C12] border border-white/[0.05] text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#F5F2EB] truncate">{ord.itemTitle}</p>
                        <p className="font-mono text-[10px] text-[#A69E95] truncate">{ord.orderId}</p>
                      </div>
                      <span className="font-mono-num font-bold text-emerald-400 shrink-0">₹{ord.amountInr}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB 1: STORY CATALOG LIST & MANAGEMENT */}
      {effectiveTab === 'catalog' && (
        <div className="space-y-5">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#A69E95]">ভাষা:</span>
              {(['all', 'bn', 'hi'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setFilterLang(l)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    filterLang === l
                      ? 'bg-[#EF4444] text-white'
                      : 'bg-white/[0.04] text-[#A69E95] hover:text-[#F5F2EB]'
                  }`}
                >
                  {l === 'all' ? 'সব' : l === 'bn' ? 'বাংলা' : 'हिंदी'}
                </button>
              ))}

              <span className="text-xs text-[#A69E95] ml-2">বিভাগ:</span>
              {(['all', 'audio', 'animation', 'films'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setFilterCategory(c)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    filterCategory === c
                      ? 'bg-[#EF4444] text-white'
                      : 'bg-white/[0.04] text-[#A69E95] hover:text-[#F5F2EB]'
                  }`}
                >
                  {c === 'all'
                    ? 'সব'
                    : c === 'audio'
                    ? 'অডিও গল্প'
                    : c === 'animation'
                    ? 'অ্যানিমেশন'
                    : 'ফিল্ম'}
                </button>
              ))}

              <span className="text-xs text-[#A69E95] ml-2">অবস্থা:</span>
              {(['all', 'published', 'draft'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilterPubStatus(st)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    filterPubStatus === st
                      ? st === 'draft'
                        ? 'bg-amber-500 text-black'
                        : 'bg-[#EF4444] text-white'
                      : st === 'draft' && draftStoriesCount > 0
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25'
                      : 'bg-white/[0.04] text-[#A69E95] hover:text-[#F5F2EB]'
                  }`}
                >
                  {st === 'all'
                    ? 'সব'
                    : st === 'published'
                    ? 'লাইভ'
                    : `ড্রাফট (${draftStoriesCount})`}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div className="relative flex-1 min-w-[180px] sm:w-56">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A69E95]" />
                <input
                  type="text"
                  placeholder="গল্প বা লেখক খুঁজুন..."
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#0B090E] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                />
              </div>

              {isOwnerAdmin && demoStoriesInCatalog.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleBulkDeleteDemoStories}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>সব ডেমো গল্প মুছুন ({demoStoriesInCatalog.length})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  resetForm(false);
                  setActiveTab('create_edit');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white text-xs font-semibold shrink-0 cursor-pointer shadow-md shadow-red-950/30"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>নতুন গল্প</span>
              </button>
            </div>
          </div>

          {/* Empty state when all demo stories are deleted or search matches none */}
          {filteredStories.length === 0 && (
            <div className="p-8 rounded-2xl bg-white/[0.02] border border-white/[0.06] text-center space-y-3">
              <p className="text-sm text-[#A69E95]">
                {stories.length === 0
                  ? 'ক্যাটালগে এখনো কোনো গল্প নেই। এখন “নতুন গল্প” বাটনে ক্লিক করে আপনার প্রথম মৌলিক গল্প আপলোড করুন।'
                  : 'ফিল্টার বা সার্চের সাথে মেলে এমন কোনো গল্প পাওয়া যায়নি।'}
              </p>
              {stories.length === 0 && hasPermission('manage_stories') && (
                <button
                  type="button"
                  onClick={() => {
                    resetForm(false);
                    setActiveTab('create_edit');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>নতুন গল্প আপলোড করুন</span>
                </button>
              )}
            </div>
          )}

          {/* Stories List */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredStories.map((story) => (
              <div
                key={story.id}
                className="p-4 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0E0C12] border border-white/[0.06] flex gap-4 hover:border-red-500/30 transition-all shadow-md"
              >
                <div className="w-20 aspect-[3/4] rounded-xl overflow-hidden shrink-0 border border-white/[0.08] bg-[#0A090C] relative">
                  <ArtworkImage
                    srcKeyOrUrl={story.coverArt}
                    alt={story.title}
                    className="h-full w-full object-cover"
                  />
                  {story.isFeaturedHero && (
                    <span className="absolute top-1 right-1 h-5 w-5 rounded-full bg-[#EF4444] flex items-center justify-center text-white shadow-md">
                      <Star className="h-3 w-3 fill-current" />
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-white/[0.06] text-[#A69E95]">
                        {story.language === 'bn' ? 'বাংলা' : 'हिंदी'} · {story.category}
                      </span>
                      {story.publicationStatus === 'draft' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/35">
                          ড্রাফট (অপ্রকাশিত)
                        </span>
                      )}
                      {story.isFeaturedHero && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/30">
                          হিরো বক্সে লাইভ
                        </span>
                      )}
                      <span className="text-[10px] text-red-400 font-mono-num font-bold">
                        ₹{story.ticketPriceInr}
                      </span>
                    </div>

                    <h3 className="font-editorial text-base font-bold text-[#F5F2EB] truncate">
                      {story.title}
                    </h3>
                    <p className="text-xs text-[#A69E95] truncate">
                      {story.genre} · {story.episodes.length} পর্ব · {story.totalDurationLabel}
                    </p>
                    <p className="text-xs text-[#7D7670] truncate">
                      কথক: {story.narrator} · লেখক: {story.writer}
                    </p>
                  </div>

                  {/* Actions Bar (Permission-gated UI + Server Enforced) */}
                  <div className="pt-2 flex flex-wrap items-center gap-2">
                    {hasPermission('manage_hero') && (
                      <button
                        type="button"
                        onClick={() => handleSetHeroStory(story.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          story.isFeaturedHero
                            ? 'bg-[#EF4444] text-white shadow-sm'
                            : 'bg-white/[0.04] hover:bg-white/[0.08] text-[#A69E95] hover:text-[#F5F2EB] border border-white/[0.06]'
                        }`}
                      >
                        <Star className="h-3 w-3" />
                        <span>{story.isFeaturedHero ? 'হিরো বক্সে সেট' : 'হিরো বক্সে নিন'}</span>
                      </button>
                    )}

                    {hasPermission('manage_stories') && (
                      <>
                        <button
                          type="button"
                          onClick={() => loadIntoForm(story)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-xs font-semibold text-red-400 cursor-pointer"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>{story.publicationStatus === 'draft' ? 'এডিট ও প্রকাশ' : 'এডিট'}</span>
                        </button>

                        {(isOwnerAdmin || story.publicationStatus === 'draft') && (
                          <button
                            type="button"
                            onClick={() => handleDeleteStory(story.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-xs font-semibold text-red-400 hover:text-red-300 border border-red-500/20 cursor-pointer ml-auto"
                            title="মুছে ফেলুন"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: CREATE / EDIT STORY WITH AUDIO UPLOAD & RECORDING */}
      {effectiveTab === 'create_edit' && hasPermission('manage_stories') && (
        <form ref={storyFormRef} onSubmit={handleSaveStory} className="space-y-6">
          <div className="p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-6">
            {activeUpload && (
              <div className="sticky top-3 z-30 p-3.5 rounded-xl bg-[#181016]/95 backdrop-blur-md border border-red-500/50 shadow-2xl shadow-red-950/50 space-y-2">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Loader2 className="h-4 w-4 text-[#EF4444] animate-spin shrink-0" />
                    <span className="font-bold text-[#F5F2EB] shrink-0">{activeUpload.label}:</span>
                    <span className="text-[#D5CCC3] truncate font-mono">{activeUpload.fileName}</span>
                  </div>
                  <span className="font-mono-num font-bold text-red-300 shrink-0">
                    {activeUpload.progress}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#DC2626] via-[#EF4444] to-amber-400 transition-all duration-200"
                    style={{ width: `${Math.max(4, activeUpload.progress)}%` }}
                  />
                </div>
                <p className="text-[11px] text-amber-200/90">{activeUpload.phase}</p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-editorial text-xl font-bold text-[#F5F2EB]">
                    {editingId ? `গল্প সম্পাদনা: ${formTitle || editingId}` : 'নতুন কন্টেন্ট প্রকাশ ও অডিও আপলোড'}
                  </h2>
                  {formPubStatus === 'draft' && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/35 text-[11px] font-bold text-amber-300">
                      ড্রাফট মোড
                    </span>
                  )}
                  {!editingId && localDraftSavedAt && (
                    <span className="text-[11px] text-amber-300/80">
                      · অটো-ব্যাকআপ সেভড ({new Date(localDraftSavedAt).toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' })})
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#A69E95]">
                  কাজের মাঝে ব্যস্ত হয়ে পড়লে যেকোনো সময় উপরে বা নিচে “ড্রাফট সেভ করুন” বাটনে ক্লিক করে রেখে যেতে পারবেন।
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void submitStoryWithStatus('draft')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-bold text-amber-200 cursor-pointer disabled:opacity-50"
                >
                  <FileText className="h-3.5 w-3.5 text-amber-300" />
                  <span>{busy ? 'সেভ হচ্ছে...' : 'ড্রাফট সেভ করুন'}</span>
                </button>

                {editingId && (
                  <button
                    type="button"
                    onClick={() => resetForm(true)}
                    className="px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-red-400 cursor-pointer"
                  >
                    + নতুন গল্প তৈরি করুন
                  </button>
                )}
              </div>
            </div>

            {!editingId && pendingLocalDraft && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                    <RotateCcw className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                    <span>আগে শুরু করা একটি অসম্পূর্ণ গল্পের অটো-ব্যাকআপ পাওয়া গেছে</span>
                  </p>
                  <p className="text-[11px] text-amber-100/80">
                    {pendingLocalDraft.title?.trim()
                      ? `শিরোনাম: "${pendingLocalDraft.title}"`
                      : 'শিরোনামহীন খসড়া'} · সংরক্ষিত সময়:{' '}
                    {new Date(pendingLocalDraft.savedAt).toLocaleString('bn-BD')}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={restoreLocalStoryDraft}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold cursor-pointer"
                  >
                    পুনরুদ্ধার করুন
                  </button>
                  <button
                    type="button"
                    onClick={clearLocalStoryDraft}
                    className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-[#F5F2EB] cursor-pointer"
                  >
                    মুছে ফেলুন
                  </button>
                </div>
              </div>
            )}

            {/* Language Selection & 1-Click Auto Hindi Conversion */}
            <div className="space-y-3 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#F5F2EB]">ভাষা নির্বাচন ও অটো-কনভার্ট (Language & Conversion)</label>
                  <p className="text-[11px] text-[#A69E95]">
                    হিন্দি নির্বাচন করলে ১-ক্লিকে বাংলা গল্পকে সম্পূর্ণ স্বয়ংক্রিয় সিনেম্যাটিক হিন্দিতে রূপান্তর করতে পারেন।
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFormLanguage('bn');
                      if (formCoverArt.startsWith('hi_')) setFormCoverArt('bn_cover_salbon');
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-all ${
                      formLanguage === 'bn'
                        ? 'bg-[#EF4444] border-[#EF4444] text-white shadow-md'
                        : 'bg-white/[0.02] border-white/[0.08] text-[#A69E95] hover:text-white'
                    }`}
                  >
                    বাংলা (Bengali)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFormLanguage('hi');
                      if (formCoverArt.startsWith('bn_')) setFormCoverArt('hi_cover_haveli');
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-all ${
                      formLanguage === 'hi'
                        ? 'bg-[#EF4444] border-[#EF4444] text-white shadow-md'
                        : 'bg-white/[0.02] border-white/[0.08] text-[#A69E95] hover:text-white'
                    }`}
                  >
                    हिंदी (Hindi)
                  </button>
                </div>
              </div>

              {/* Hindi Auto-Conversion & Template Bar */}
              <div className="pt-2 flex flex-wrap items-center gap-2 border-t border-white/[0.04]">
                {hasPermission('translate_stories') && (
                  <button
                    type="button"
                    disabled={isTranslating}
                    onClick={handleTranslateToHindi}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-red-600/30 to-red-500/20 hover:from-red-600/40 hover:to-red-500/30 border border-red-500/40 text-xs font-semibold text-red-200 cursor-pointer shadow-sm transition-all disabled:opacity-50"
                    title="বর্তমান বাংলা গল্পটিকে সম্পূর্ণ নির্ভুল ও সিনেম্যাটিক হিন্দিতে অনুবাদ করে ফর্ম পূরণ করবে"
                  >
                    {isTranslating ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-red-400" />
                    ) : (
                      <Wand2 className="h-3.5 w-3.5 text-red-400" />
                    )}
                    <span>{isTranslating ? 'হিন্দিতে অনুবাদ হচ্ছে...' : '✨ স্বয়ংক্রিয় হিন্দিতে রূপান্তর করুন (Auto Translate to Hindi)'}</span>
                  </button>
                )}

                <div className="flex items-center gap-1.5 ml-auto">
                  <span className="text-[11px] text-[#7D7670]">হিন্দি টেমপ্লেট:</span>
                  <button
                    type="button"
                    onClick={() => handleLoadHindiPreset('banaras')}
                    className="px-2.5 py-1 rounded bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-[#A69E95] hover:text-[#F5F2EB] border border-white/[0.06] cursor-pointer"
                  >
                    🏰 हवेली थ्रिलर
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadHindiPreset('animation_film')}
                    className="px-2.5 py-1 rounded bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-red-400 hover:text-red-300 border border-red-500/20 cursor-pointer"
                  >
                    🎬 कालचक्र एनीमेशन
                  </button>
                </div>
              </div>
            </div>

            {/* Core Categories & Media Type (Audio vs Video) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">মূল বিভাগ (3 Core Categories)</label>
                <select
                  value={formCategory}
                  onChange={(e) => {
                    const nextCat = e.target.value as ContentCategory;
                    setFormCategory(nextCat);
                    if (nextCat === 'animation' || nextCat === 'films') {
                      setFormMediaType('video');
                    } else {
                      setFormMediaType('audio');
                    }
                  }}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                >
                  <option value="audio">অডিও গল্প (Audio Stories - Newest Updates First)</option>
                  <option value="animation">অ্যানিমেশন (Animation - Video & Audio)</option>
                  <option value="films">ফিল্ম (Films - Video & Audio)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">
                  মিডিয়া মোড (Media Content Type)
                </label>
                <div className="flex items-center gap-2 h-11">
                  <button
                    type="button"
                    onClick={() => setFormMediaType('video')}
                    className={`flex-1 h-full rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      formMediaType === 'video'
                        ? 'bg-red-500/20 border-[#EF4444] text-red-300 shadow-md'
                        : 'bg-white/[0.02] border-white/[0.08] text-[#A69E95] hover:text-[#F5F2EB]'
                    }`}
                  >
                    <Video className="h-3.5 w-3.5 text-[#EF4444]" />
                    <span>ভিডিও কন্টেন্ট (.mp4 / .webm)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormMediaType('audio')}
                    className={`flex-1 h-full rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      formMediaType === 'audio'
                        ? 'bg-red-500/20 border-[#EF4444] text-red-300 shadow-md'
                        : 'bg-white/[0.02] border-white/[0.08] text-[#A69E95] hover:text-[#F5F2EB]'
                    }`}
                  >
                    <Music className="h-3.5 w-3.5 text-[#EF4444]" />
                    <span>অডিও MP3 / WAV</span>
                  </button>
                </div>
              </div>

              {(formCategory === 'animation' || formCategory === 'films') && (
                <div className="sm:col-span-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-300 flex items-center gap-2">
                  <Film className="h-4 w-4 text-[#EF4444] shrink-0" />
                  <span>
                    <strong>{formCategory === 'animation' ? 'অ্যানিমেশন' : 'ফিল্ম'} মোড সক্রিয়:</strong> আপনি ভিডিও ফাইল (.mp4 / .webm / .mov) সরাসরি আপলোড করতে পারবেন এবং ওয়েবসাইটে ফুল ভিডিও প্লেয়ার সক্রিয় হবে।
                  </span>
                </div>
              )}
            </div>

            {/* Titles & Genre */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-xs font-semibold text-[#F5F2EB]">
                  {formLanguage === 'hi' ? 'कहानी का शीर्षक (Title) *' : 'গল্পের শিরোনাম (Title) *'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    formLanguage === 'hi'
                      ? 'जैसे: पुरानी हवेली की दास्तान, कालचक्र की रहस्यमयी घड़ी...'
                      : 'যেমন: কুয়াশার ডাক, নীল পদ্মের রহস্য...'
                  }
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">
                  {formLanguage === 'hi' ? 'विधा / जॉनर (Genre) *' : 'জনরা / ধরন (Genre) *'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    formLanguage === 'hi'
                      ? 'जैसे: रहस्य-रोमांच, अलौकिक / हॉरर, जासूसी...'
                      : 'যেমন: রহস্য-রোমাঞ্চ, ভৌতিক, গোয়েন্দা...'
                  }
                  value={formGenre}
                  onChange={(e) => setFormGenre(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">
                  {formLanguage === 'hi' ? 'उपशीर्षक (Subtitle)' : 'উপশিরোনাম (Subtitle)'}
                </label>
                <input
                  type="text"
                  placeholder={
                    formLanguage === 'hi'
                      ? 'जैसे: देवदार के जंगलों में सुनसान हवेली का अनसुना राज'
                      : 'যেমন: একটি অতিপ্রাকৃতিক গা ছমছমে রহস্য কাহিনী'
                  }
                  value={formSubtitle}
                  onChange={(e) => setFormSubtitle(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#F5F2EB]">
                    {formLanguage === 'hi' ? 'लेखक (Writer)' : 'লেখক (Writer)'}
                  </label>
                  <input
                    type="text"
                    value={formWriter}
                    onChange={(e) => setFormWriter(e.target.value)}
                    placeholder={formLanguage === 'hi' ? 'लेखक का नाम' : 'লেখকের নাম'}
                    className="w-full h-11 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#F5F2EB]">
                    {formLanguage === 'hi' ? 'कथावाचक (Narrator)' : 'কণ্ঠশিল্পী (Narrator)'}
                  </label>
                  <input
                    type="text"
                    value={formNarrator}
                    onChange={(e) => setFormNarrator(e.target.value)}
                    placeholder={formLanguage === 'hi' ? 'कथावाचक का नाम' : 'কথকের নাম'}
                    className="w-full h-11 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                  />
                </div>
              </div>
            </div>

            {/* Synopsis */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#F5F2EB]">
                {formLanguage === 'hi' ? 'सारांश (Synopsis)' : 'সারসংক্ষেপ (Synopsis)'}
              </label>
              <textarea
                rows={3}
                placeholder={
                  formLanguage === 'hi'
                    ? 'कहानी का मुख्य कथानक और रोमांचक विवरण लिखें...'
                    : 'গল্পের মূল প্লট ও আকর্ষণীয় বর্ণনা লিখুন...'
                }
                value={formSynopsis}
                onChange={(e) => setFormSynopsis(e.target.value)}
                className="w-full p-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
              />
            </div>

            {/* Pricing, Access Policy & Hero Feature */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">টিকিট মূল্য (₹ Inr)</label>
                <input
                  type="number"
                  min={0}
                  value={formPrice}
                  onChange={(e) => setFormPrice(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-10 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm font-mono-num text-[#EF4444] font-bold focus:outline-none focus:border-[#EF4444]"
                />
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {[
                    { price: 0, label: '₹0 (ফ্রি)' },
                    { price: 5, label: '₹5' },
                    { price: 7, label: '₹7' },
                    { price: 9, label: '₹9' },
                  ].map((opt) => (
                    <button
                      key={opt.price}
                      type="button"
                      onClick={() => setFormPrice(opt.price)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono-num font-semibold border transition-colors cursor-pointer ${
                        formPrice === opt.price
                          ? 'bg-[#EF4444]/20 border-[#EF4444] text-[#F5F2EB]'
                          : 'bg-white/[0.03] border-white/[0.08] text-[#A69E95] hover:text-[#F5F2EB]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">অ্যাক্সেস পলিসি</label>
                <select
                  value={formAccessPolicy}
                  onChange={(e) => setFormAccessPolicy(e.target.value as AccessPolicy)}
                  className="w-full h-10 px-2 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                >
                  <option value="ticket_only">পর্ব ১ ফ্রি · বাকি পর্বের জন্য টিকিট</option>
                  <option value="both">গল্পের একক টিকিট (পর্ব ১ ফ্রি)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">প্রকাশ অবস্থা</label>
                <select
                  value={formPubStatus}
                  onChange={(e) => setFormPubStatus(e.target.value as PublicationStatus)}
                  className="w-full h-10 px-2 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                >
                  <option value="published">লাইভ প্রকাশিত (Published)</option>
                  <option value="draft">ড্রাফট (Unpublished Draft)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">মোট সময়কাল</label>
                <input
                  type="text"
                  placeholder="যেমন: 28m, 1h 15m"
                  value={formDuration}
                  onChange={(e) => setFormDuration(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                />
              </div>

              {hasPermission('manage_hero') && (
                <div className="sm:col-span-4 pt-2">
                  <div className={`p-4 rounded-xl border flex items-center justify-between gap-4 ${formIsFeaturedHero ? 'bg-red-950/30 border-red-500/50' : 'bg-white/[0.03] border-white/[0.08]'}`}>
                    <div>
                      <h4 className="text-sm font-bold text-[#F5F2EB]">হোমপেজ হিরো বক্স (চলছে)</h4>
                      <p className="text-xs text-[#A69E95]">এটি অন করলে এই গল্পটি সবার প্রথমে হোমপেজের বড় ব্যানার বা "চলছে" সেকশনে দেখা যাবে।</p>
                    </div>
                    <label className="inline-flex items-center cursor-pointer relative">
                      <input
                        type="checkbox"
                        checked={formIsFeaturedHero}
                        onChange={(e) => setFormIsFeaturedHero(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-11 h-6 bg-white/[0.1] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#EF4444]"></div>
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Artwork Cover Section */}
            <div className="space-y-3 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-[#F5F2EB]">কভার পোস্টার / আর্টওয়ার্ক</label>
                <label
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium ${
                    activeUpload
                      ? 'bg-white/[0.03] border-white/[0.06] text-[#8C847C] cursor-not-allowed pointer-events-none'
                      : 'bg-white/[0.06] hover:bg-white/[0.1] border-white/[0.08] text-[#F5F2EB] cursor-pointer'
                  }`}
                >
                  {activeUpload?.target === 'artwork' ? (
                    <Loader2 className="h-3.5 w-3.5 text-red-400 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5 text-red-400" />
                  )}
                  <span>
                    {activeUpload?.target === 'artwork'
                      ? `আপলোড হচ্ছে (${activeUpload.progress}%)`
                      : 'নিজের ছবি আপলোড করুন'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={Boolean(activeUpload)}
                    onChange={handleArtworkFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {activeUpload?.target === 'artwork' && (
                <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/35 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-red-200">
                    <span className="truncate">{activeUpload.phase} ({activeUpload.fileName})</span>
                    <span className="font-mono-num font-bold shrink-0">{activeUpload.progress}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-black/50 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#EF4444] to-amber-400 transition-all duration-200"
                      style={{ width: `${Math.max(4, activeUpload.progress)}%` }}
                    />
                  </div>
                </div>
              )}

              {uploadTargetNotes.artwork && activeUpload?.target !== 'artwork' && (
                <div
                  className={`px-3 py-2 rounded-lg text-[11px] flex items-center gap-1.5 border ${
                    uploadTargetNotes.artwork.ok
                      ? uploadTargetNotes.artwork.warning
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-red-500/15 border-red-500/35 text-red-200'
                  }`}
                >
                  {uploadTargetNotes.artwork.warning ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{uploadTargetNotes.artwork.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <select
                  value={formCoverArt}
                  onChange={(e) => {
                    setFormCoverArt(e.target.value);
                    setCustomArtworkUrl(null);
                  }}
                  className="w-full h-11 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                >
                  {ARTWORK_PRESETS.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-3">
                  <div className="h-14 w-12 rounded-lg overflow-hidden border border-white/[0.08] bg-[#0A090C] shrink-0">
                    <ArtworkImage
                      srcKeyOrUrl={
                        resolveAdminPreviewUrl(customArtworkUrl || formCoverArt) ||
                        customArtworkUrl ||
                        formCoverArt
                      }
                      alt="Preview"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <span className="text-xs text-[#A69E95]">
                    {customArtworkUrl ? 'কাস্টম আপলোড করা পোস্টার সক্রিয় রয়েছে' : 'প্রিসেট ছবি নির্বাচিত রয়েছে'}
                  </span>
                </div>
              </div>
            </div>

            {/* Trailer Media Section: Video & Audio Options */}
            <div className="p-4 rounded-xl bg-gradient-to-b from-[#1C1217] to-[#120B0E] border border-red-500/25 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-editorial text-sm font-bold text-[#F5F2EB] flex items-center gap-2">
                    {formMediaType === 'video' ? (
                      <Video className="h-4 w-4 text-[#EF4444]" />
                    ) : (
                      <Music className="h-4 w-4 text-[#EF4444]" />
                    )}
                    {formMediaType === 'video' ? 'ফ্রি ট্রেলার ভিডিও ফাইল / লিঙ্ক' : 'ফ্রি ট্রেলার অডিও ফাইল / লাইভ ভয়েস রেকর্ড'}
                  </h3>
                  <p className="text-xs text-[#A69E95]">
                    {formMediaType === 'video'
                      ? 'শ্রোতা/দর্শকরা এই ট্রেলার ভিডিওটি সম্পূর্ণ ফ্রিতে দেখতে পারবেন।'
                      : 'শ্রোতারা কেনার আগে এই ট্রেলার অডিওটি সম্পূর্ণ ফ্রিতে শুনতে পারবেন।'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Video Upload for Trailer */}
                  <label
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                      activeUpload
                        ? 'bg-white/[0.03] border-white/[0.06] text-[#8C847C] cursor-not-allowed pointer-events-none'
                        : 'bg-red-500/20 hover:bg-red-500/30 border-red-500/40 text-red-300 cursor-pointer'
                    }`}
                  >
                    {activeUpload?.target === 'trailer-video' ? (
                      <Loader2 className="h-3.5 w-3.5 text-red-400 animate-spin" />
                    ) : (
                      <Video className="h-3.5 w-3.5 text-red-400" />
                    )}
                    <span>
                      {activeUpload?.target === 'trailer-video'
                        ? `আপলোড হচ্ছে (${activeUpload.progress}%)`
                        : 'ভিডিও ফাইল আপলোড (.mp4 / .webm)'}
                    </span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,video/*"
                      disabled={Boolean(activeUpload)}
                      onChange={(e) => handleVideoFileUpload(e, 'trailer')}
                      className="hidden"
                    />
                  </label>

                  {/* Audio Upload for Trailer */}
                  <label
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
                      activeUpload
                        ? 'bg-white/[0.03] border-white/[0.06] text-[#8C847C] cursor-not-allowed pointer-events-none'
                        : 'bg-white/[0.06] hover:bg-white/[0.1] border-white/[0.08] text-[#F5F2EB] cursor-pointer'
                    }`}
                  >
                    {activeUpload?.target === 'trailer-audio' ? (
                      <Loader2 className="h-3.5 w-3.5 text-red-400 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5 text-red-400" />
                    )}
                    <span>
                      {activeUpload?.target === 'trailer-audio'
                        ? `আপলোড (${activeUpload.progress}%)`
                        : 'অডিও (.mp3)'}
                    </span>
                    <input
                      type="file"
                      accept="audio/*"
                      disabled={Boolean(activeUpload)}
                      onChange={(e) => handleAudioFileUpload(e, 'trailer')}
                      className="hidden"
                    />
                  </label>

                  {/* Mic Record Button */}
                  {!isRecording ? (
                    <button
                      type="button"
                      onClick={() => startRecording('trailer')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-red-300 cursor-pointer"
                    >
                      <Mic className="h-3.5 w-3.5 text-red-400" />
                      <span>ভয়েস রেকর্ড</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold animate-pulse cursor-pointer"
                    >
                      <MicOff className="h-3.5 w-3.5" />
                      <span>রেকর্ডিং থামান ({recordingSeconds}s)</span>
                    </button>
                  )}
                </div>
              </div>

              {(activeUpload?.target === 'trailer-video' || activeUpload?.target === 'trailer-audio') && (
                <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/35 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-red-200">
                    <span className="truncate">{activeUpload.phase} ({activeUpload.fileName})</span>
                    <span className="font-mono-num font-bold shrink-0">{activeUpload.progress}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-black/50 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#EF4444] to-amber-400 transition-all duration-200"
                      style={{ width: `${Math.max(4, activeUpload.progress)}%` }}
                    />
                  </div>
                </div>
              )}

              {(uploadTargetNotes['trailer-video'] || uploadTargetNotes['trailer-audio']) &&
                activeUpload?.target !== 'trailer-video' &&
                activeUpload?.target !== 'trailer-audio' && (() => {
                  const note = uploadTargetNotes['trailer-video'] || uploadTargetNotes['trailer-audio'];
                  return (
                    <div
                      className={`px-3 py-2 rounded-lg text-[11px] flex items-center gap-1.5 border ${
                        note.ok
                          ? note.warning
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                            : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-red-500/15 border-red-500/35 text-red-200'
                      }`}
                    >
                      {note.warning ? (
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>{note.text}</span>
                    </div>
                  );
                })()}

              {/* Direct Video URL Input for Trailer */}
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#A69E95]">
                  সরাসরি ট্রেলার ভিডিও লিঙ্ক / MP4 URL (ঐচ্ছিক):
                </label>
                <input
                  type="text"
                  placeholder="যেমন: https://.../trailer.mp4 বা /api/uploads/video.mp4"
                  value={trailerVideoUrl}
                  onChange={(e) => setTrailerVideoUrl(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-[#09080B] border border-white/[0.08] text-xs font-mono text-red-300 focus:outline-none focus:border-[#EF4444]"
                />
              </div>

              {/* Live Video Preview for Trailer */}
              {trailerVideoUrl && (
                <div className="p-3 rounded-lg bg-black/60 border border-red-500/30 space-y-2">
                  <div className="flex items-center justify-between text-xs text-red-300">
                    <span className="font-semibold flex items-center gap-1.5">
                      <Video className="h-3.5 w-3.5" />
                      ট্রেলার ভিডিও প্রিভিউ
                    </span>
                    <button
                      type="button"
                      onClick={() => setTrailerVideoUrl('')}
                      className="text-red-400 hover:text-white text-[11px]"
                    >
                      ভিডিও সরান
                    </button>
                  </div>
                  <video
                    controls
                    controlsList="nodownload"
                    disablePictureInPicture
                    playsInline
                    src={resolveAdminPreviewUrl(trailerVideoUrl)}
                    className="w-full max-h-56 rounded-lg bg-black border border-white/[0.06] object-contain"
                  />
                </div>
              )}

              {/* Audio Preview for Trailer */}
              {trailerAudioUrl && (
                <div className="p-3 rounded-lg bg-black/40 border border-red-500/20 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Volume2 className="h-4 w-4 text-red-400 shrink-0" />
                    <span className="font-mono text-red-300 truncate">{trailerAudioUrl}</span>
                  </div>
                  <audio controls controlsList="nodownload" src={resolveAdminPreviewUrl(trailerAudioUrl)} className="h-7 w-48 shrink-0" />
                </div>
              )}
            </div>

            {/* Dynamic Episodes Editor: Video & Audio Controls */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-editorial text-sm font-bold text-[#F5F2EB]">
                    {formLanguage === 'hi' ? 'कहानी के अध्याय (Episodes List)' : 'গল্পের পর্বসমূহ (Episodes List)'} — {episodes.length}
                  </h3>
                  <p className="text-xs text-[#A69E95]">
                    {formMediaType === 'video'
                      ? 'প্রতিটি পর্বের জন্য ভিডিও/অডিও এবং কোন পর্ব ফ্রি বা পেইড থাকবে তা নির্ধারণ করুন।'
                      : 'প্রতিটি পর্বের অডিও যুক্ত করুন এবং কোন পর্ব ফ্রি প্রিভিউ ও কোনটি পেইড থাকবে তা সিলেক্ট করুন।'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {formPrice > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setEpisodes((prev) =>
                            prev.map((ep, idx) => ({ ...ep, isFree: idx === 0 })),
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 cursor-pointer"
                      >
                        শুধু পর্ব ১ ফ্রি (বাকি পেইড)
                      </button>
                      {episodes.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEpisodes((prev) =>
                              prev.map((ep, idx) => ({ ...ep, isFree: idx < 2 })),
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 cursor-pointer"
                        >
                          প্রথম ২টি ফ্রি
                        </button>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setEpisodes((prev) => [
                        ...prev,
                        {
                          id: `ep-${prev.length + 1}`,
                          title: formLanguage === 'hi' ? `अध्याय ${prev.length + 1}` : `পর্ব ${prev.length + 1}`,
                          durationLabel: '15:00',
                          synopsis: '',
                          mediaType: formMediaType,
                          isFree: false,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-red-400 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>+ নতুন পর্ব যোগ করুন</span>
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {episodes.map((ep, idx) => (
                  <div
                    key={ep.id}
                    className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.05]">
                      <span className="text-xs font-mono-num font-bold text-red-400">
                        পর্ব #{idx + 1}
                      </span>
                      <div className="flex items-center gap-2">
                        {formPrice <= 0 ? (
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300">
                            ✓ সম্পূর্ণ ফ্রি গল্প
                          </span>
                        ) : idx === 0 ? (
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-[11px] font-semibold text-emerald-300">
                            ✓ পর্ব ১ সম্পূর্ণ ফ্রি (সব শ্রোতার জন্য)
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setEpisodes((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, isFree: !item.isFree } : item,
                                ),
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                              ep.isFree
                                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                                : 'bg-amber-500/15 border-amber-500/35 text-amber-200 hover:bg-amber-500/25'
                            }`}
                          >
                            {ep.isFree
                              ? '✓ ফ্রি পর্ব (Free Preview)'
                              : `🔒 পেইড (₹${formPrice} টিকিটে আনলক হবে)`}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                      <div className="sm:col-span-1 text-xs font-mono-num font-bold text-red-400 hidden sm:block">
                        #{idx + 1}
                      </div>

                      <div className="sm:col-span-6">
                        <input
                          type="text"
                          placeholder={formLanguage === 'hi' ? 'अध्याय का शीर्षक...' : 'পর্বের নাম...'}
                          value={ep.title}
                          onChange={(e) =>
                            setEpisodes((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item)),
                            )
                          }
                          className="w-full h-9 px-3 rounded-lg bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <input
                          type="text"
                          placeholder="সময়কাল (14:30)"
                          value={ep.durationLabel}
                          onChange={(e) =>
                            setEpisodes((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, durationLabel: e.target.value } : item,
                              ),
                            )
                          }
                          className="w-full h-9 px-2.5 rounded-lg bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                        />
                      </div>

                      <div className="sm:col-span-3 flex items-center gap-1.5 justify-end">
                        {/* Video upload button for episode */}
                        <label
                          className={`p-1.5 rounded-lg text-xs border ${
                            activeUpload
                              ? 'bg-white/[0.03] text-[#8C847C] border-white/[0.06] cursor-not-allowed pointer-events-none'
                              : 'bg-red-500/10 hover:bg-red-500/20 text-red-400 border-red-500/20 cursor-pointer'
                          }`}
                          title="পর্বের ভিডিও ফাইল আপলোড (.mp4 / .webm)"
                        >
                          {activeUpload?.target === `ep-${idx}-video` ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Video className="h-4 w-4" />
                          )}
                          <input
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime,video/*"
                            disabled={Boolean(activeUpload)}
                            onChange={(e) => handleVideoFileUpload(e, idx)}
                            className="hidden"
                          />
                        </label>

                        {/* Audio file upload for episode */}
                        <label
                          className={`p-1.5 rounded-lg text-xs ${
                            activeUpload
                              ? 'bg-white/[0.03] text-[#8C847C] cursor-not-allowed pointer-events-none'
                              : 'bg-white/[0.04] hover:bg-white/[0.08] text-red-400 cursor-pointer'
                          }`}
                          title="অডিও ফাইল আপলোড"
                        >
                          {activeUpload?.target === `ep-${idx}-audio` ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Upload className="h-4 w-4" />
                          )}
                          <input
                            type="file"
                            accept="audio/*"
                            disabled={Boolean(activeUpload)}
                            onChange={(e) => handleAudioFileUpload(e, idx)}
                            className="hidden"
                          />
                        </label>

                        {/* Mic record for episode */}
                        <button
                          type="button"
                          onClick={() => (!isRecording ? startRecording(idx) : stopRecording())}
                          className={`p-1.5 rounded-lg text-xs cursor-pointer ${
                            isRecording && recorderTarget === idx
                              ? 'bg-red-600 text-white animate-pulse'
                              : 'bg-white/[0.04] hover:bg-white/[0.08] text-red-400'
                          }`}
                          title="ভয়েস রেকর্ড করুন"
                        >
                          <Mic className="h-4 w-4" />
                        </button>

                        {episodes.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setEpisodes((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 rounded-lg text-xs text-red-400 hover:bg-red-500/10 cursor-pointer"
                            title="মুছে ফেলুন"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Optional Episode Video URL / File Upload */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center pt-1 border-t border-white/[0.04]">
                      <span className="sm:col-span-3 text-[11px] font-semibold text-red-400 flex items-center gap-1">
                        <Video className="h-3.5 w-3.5" />
                        <span>ভিডিও ফাইল বা লিঙ্ক:</span>
                      </span>
                      <div className="sm:col-span-9 flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="https://.../episode.mp4 বা সরাসরি ভিডিও আপলোড করুন"
                          value={ep.videoUrl || ''}
                          onChange={(e) =>
                            setEpisodes((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, videoUrl: e.target.value, mediaType: e.target.value ? 'video' : item.mediaType } : item,
                              ),
                            )
                          }
                          className="w-full h-8 px-2.5 rounded-lg bg-[#09080B] border border-white/[0.08] text-xs font-mono text-red-300 focus:outline-none focus:border-[#EF4444]"
                        />
                        <label
                          className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold shrink-0 flex items-center gap-1 ${
                            activeUpload
                              ? 'bg-white/[0.03] border-white/[0.06] text-[#8C847C] cursor-not-allowed pointer-events-none'
                              : 'bg-red-600/30 hover:bg-red-600/50 border-red-500/40 text-red-200 cursor-pointer'
                          }`}
                        >
                          {activeUpload?.target === `ep-${idx}-video` ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Upload className="h-3 w-3" />
                          )}
                          <span>
                            {activeUpload?.target === `ep-${idx}-video`
                              ? `${activeUpload.progress}%`
                              : 'আপলোড (.mp4)'}
                          </span>
                          <input
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime,video/*"
                            disabled={Boolean(activeUpload)}
                            onChange={(e) => handleVideoFileUpload(e, idx)}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    {/* Optional Episode Audio URL / File Upload */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <span className="sm:col-span-3 text-[11px] font-semibold text-[#A69E95] flex items-center gap-1">
                        <Music className="h-3.5 w-3.5" />
                        <span>অডিও ফাইল বা লিঙ্ক:</span>
                      </span>
                      <div className="sm:col-span-9 flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="https://.../audio.mp3 বা অডিও আপলোড করুন"
                          value={ep.audioUrl || ''}
                          onChange={(e) =>
                            setEpisodes((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, audioUrl: e.target.value } : item,
                              ),
                            )
                          }
                          className="w-full h-8 px-2.5 rounded-lg bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                        />
                        <label
                          className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold shrink-0 flex items-center gap-1 ${
                            activeUpload
                              ? 'bg-white/[0.03] border-white/[0.06] text-[#8C847C] cursor-not-allowed pointer-events-none'
                              : 'bg-white/[0.06] hover:bg-white/[0.1] border-white/[0.08] text-[#F5F2EB] cursor-pointer'
                          }`}
                        >
                          {activeUpload?.target === `ep-${idx}-audio` ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Upload className="h-3 w-3" />
                          )}
                          <span>
                            {activeUpload?.target === `ep-${idx}-audio`
                              ? `${activeUpload.progress}%`
                              : 'আপলোড (.mp3)'}
                          </span>
                          <input
                            type="file"
                            accept="audio/*"
                            disabled={Boolean(activeUpload)}
                            onChange={(e) => handleAudioFileUpload(e, idx)}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    {(activeUpload?.target === `ep-${idx}-audio` ||
                      activeUpload?.target === `ep-${idx}-video`) && (
                      <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/35 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-red-200">
                          <span className="truncate flex items-center gap-1.5">
                            <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                            <span>{activeUpload.phase} ({activeUpload.fileName})</span>
                          </span>
                          <span className="font-mono-num font-bold shrink-0">{activeUpload.progress}%</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-black/50 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#EF4444] to-amber-400 transition-all duration-200"
                            style={{ width: `${Math.max(4, activeUpload.progress)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {(() => {
                      const epNote =
                        uploadTargetNotes[`ep-${idx}-video`] || uploadTargetNotes[`ep-${idx}-audio`];
                      const isUploadingThisEp =
                        activeUpload?.target === `ep-${idx}-audio` ||
                        activeUpload?.target === `ep-${idx}-video`;
                      if (epNote && !isUploadingThisEp) {
                        return (
                          <div
                            className={`px-3 py-1.5 rounded-lg text-[11px] flex items-center gap-1.5 border ${
                              epNote.ok
                                ? epNote.warning
                                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                : 'bg-red-500/15 border-red-500/35 text-red-200'
                            }`}
                          >
                            {epNote.warning ? (
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>{epNote.text}</span>
                          </div>
                        );
                      }
                      if (ep.storagePath) {
                        return (
                          <div className="px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/25 text-[10px] text-emerald-300 flex items-center gap-1.5">
                            <Cloud className="h-3 w-3 shrink-0" />
                            <span className="truncate font-mono">
                              Firebase Storage-এ সংরক্ষিত: {ep.storagePath}
                            </span>
                          </div>
                        );
                      }
                      return null;
                    })()}

                    {/* Previews */}
                    {ep.videoUrl && (
                      <div className="p-2.5 rounded-lg bg-black/50 border border-red-500/30 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-red-300">
                          <span className="font-semibold flex items-center gap-1">
                            <Video className="h-3.5 w-3.5" />
                            পর্ব #{idx + 1} ভিডিও সক্রিয় রয়েছে
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setEpisodes((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, videoUrl: undefined } : item)),
                              )
                            }
                            className="text-red-400 hover:text-white text-[10px]"
                          >
                            সরান
                          </button>
                        </div>
                        <video controls controlsList="nodownload" disablePictureInPicture playsInline src={resolveAdminPreviewUrl(ep.videoUrl)} className="w-full max-h-44 rounded bg-black object-contain" />
                      </div>
                    )}

                    {ep.audioUrl && (
                      <div className="p-2.5 rounded bg-black/40 border border-white/[0.06] flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <Music className="h-4 w-4 text-red-400 shrink-0" />
                          <span className="font-mono text-red-300 truncate">{ep.audioUrl}</span>
                        </div>
                        <audio controls controlsList="nodownload" src={resolveAdminPreviewUrl(ep.audioUrl)} className="h-6 w-44 shrink-0" />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {statusBanner && (
              <div className="px-4 py-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#EF4444] shrink-0" />
                  <span>{statusBanner}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusBanner(null)}
                  className="text-red-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {isOwnerAdmin && (
              <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={notifySubscribersOnPublish}
                    onChange={(e) => setNotifySubscribersOnPublish(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#0B090E] text-[#EF4444] accent-[#EF4444] cursor-pointer shrink-0"
                  />
                  <span className="text-xs text-[#F5F2EB] leading-relaxed">
                    <span className="font-semibold block">
                      প্রকাশ করার সাথে সাথে নতুন গল্পের পুশ নোটিফিকেশন পাঠান
                    </span>
                    <span className="text-[11px] text-[#A69E95]">
                      যারা নোটিফিকেশনে অনুমতি দিয়েছেন, তাদের কাছে এই গল্পের সরাসরি লিংকসহ অ্যালার্ট পৌঁছে যাবে।
                    </span>
                  </span>
                </label>

                {notifySubscribersOnPublish && (
                  <select
                    value={publishNotifyTargetLang}
                    onChange={(e) => setPublishNotifyTargetLang(e.target.value as 'all' | 'bn' | 'hi')}
                    aria-label="Notification Target Language"
                    className="h-9 px-3 rounded-lg bg-black/40 border border-white/[0.12] text-xs font-semibold text-[#F5F2EB] shrink-0"
                  >
                    <option value="all" className="bg-[#1F0B0B]">সব সাবস্ক্রাইবার (All)</option>
                    <option value="bn" className="bg-[#1F0B0B]">শুধু বাংলা শ্রোতা (BN)</option>
                    <option value="hi" className="bg-[#1F0B0B]">শুধু হিন্দি শ্রোতা (HI)</option>
                  </select>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch gap-3 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void submitStoryWithStatus('draft')}
                className="sm:w-1/3 py-4 px-5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-bold text-sm transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <FileText className="h-4 w-4 text-amber-300" />
                <span>{busy ? 'অপেক্ষা করুন...' : 'ড্রাফট হিসেবে সেভ করুন'}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (storyFormRef.current && !storyFormRef.current.reportValidity()) {
                    return;
                  }
                  void submitStoryWithStatus('published');
                }}
                className="sm:flex-1 py-4 px-6 rounded-xl bg-gradient-to-r from-[#DC2626] via-[#EF4444] to-[#B91C1C] hover:brightness-110 text-white font-bold text-sm transition-all shadow-xl shadow-red-950/40 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <Save className="h-4 w-4" />
                <span>
                  {editingId
                    ? formPubStatus === 'draft'
                      ? 'এখনই লাইভ প্রকাশ করুন (Publish)'
                      : 'পরিবর্তন সংরক্ষণ করুন'
                    : 'নতুন গল্প প্রকাশ করুন (সবার প্রথমে যুক্ত হবে)'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 3: STANDALONE LIVE AUDIO RECORDER LAB */}
      {effectiveTab === 'audio_recorder' && hasPermission('manage_media') && (
        <div className="p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-6">
          <div>
            <h2 className="font-editorial text-xl font-bold text-[#F5F2EB] flex items-center gap-2">
              <Mic className="h-5 w-5 text-[#EF4444]" />
              লাইভ স্টোরি ভয়েস রেকর্ডার ল্যাব
            </h2>
            <p className="text-xs text-[#A69E95]">
              এখানে সরাসরি মাইক্রোফোনে গল্প বা ট্রেলার রেকর্ড করে শুনুন এবং যেকোনো গল্পে অডিও হিসেবে যুক্ত করুন।
            </p>
          </div>

          <div className="p-8 rounded-2xl bg-gradient-to-b from-[#1C1216] to-[#120B0E] border border-red-500/25 flex flex-col items-center justify-center text-center space-y-5">
            <div
              className={`h-24 w-24 rounded-full flex items-center justify-center border-2 transition-all ${
                isRecording
                  ? 'border-red-500 bg-red-500/20 shadow-lg shadow-red-500/40 animate-pulse'
                  : 'border-white/10 bg-white/[0.03]'
              }`}
            >
              <Mic className={`h-10 w-10 ${isRecording ? 'text-red-400' : 'text-[#A69E95]'}`} />
            </div>

            <div className="space-y-1">
              <p className="font-mono-num text-3xl font-bold text-[#F5F2EB]">
                {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:
                {String(recordingSeconds % 60).padStart(2, '0')}
              </p>
              <p className="text-xs text-[#A69E95]">
                {isRecording ? 'ভয়েস রেকর্ড হচ্ছে... স্পষ্ট করে বলুন' : 'রেকর্ডিং শুরু করতে নিচের বোতামে চাপুন'}
              </p>
            </div>

            <div className="flex items-center gap-3">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={() => startRecording('trailer')}
                  className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white font-bold text-sm cursor-pointer shadow-lg shadow-red-950/40 flex items-center gap-2"
                >
                  <Mic className="h-4 w-4" />
                  <span>রেকর্ডিং শুরু করুন</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="px-6 py-3 rounded-xl bg-white text-[#09080B] font-bold text-sm cursor-pointer shadow-lg animate-pulse flex items-center gap-2"
                >
                  <MicOff className="h-4 w-4" />
                  <span>রেকর্ডিং থামান ও সেভ করুন</span>
                </button>
              )}
            </div>

            {recordedAudioUrl && (
              <div className="w-full max-w-md pt-4 border-t border-white/[0.08] space-y-2">
                <p className="text-xs font-semibold text-red-400">সর্বশেষ রেকর্ড করা ট্র্যাক প্রিভিউ:</p>
                <audio controls src={recordedAudioUrl} className="w-full" />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: PLATFORM CATEGORIES & OWNER-ONLY SETTINGS */}
      {effectiveTab === 'platform_settings' && (isOwnerAdmin || hasPermission('manage_categories')) && (
        <div className="space-y-6">
          {/* Categories Toggle Card */}
          {hasPermission('manage_categories') && (
            <div className="p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-4">
              <h2 className="font-editorial text-lg font-bold text-[#F5F2EB]">
                ৩টি মূল ক্যাটাগরি দৃশ্যমানতা (Core Categories Visibility)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-4 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#F5F2EB] capitalize">
                        {cat.id === 'audio'
                          ? 'অডিও গল্প'
                          : cat.id === 'animation'
                          ? 'অ্যানিমেশন'
                          : 'ফিল্ম'}
                      </p>
                      <p className="font-mono-num text-xs text-[#A69E95]">
                        বাংলা: {cat.publishedCountBn} · हिंदी: {cat.publishedCountHi}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleCategory(cat.id, !cat.enabledByAdmin)}
                      className="text-[#EF4444] cursor-pointer"
                    >
                      {cat.enabledByAdmin ? (
                        <ToggleRight className="h-8 w-8" />
                      ) : (
                        <ToggleLeft className="h-8 w-8 text-[#8C847C]" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Payment Gateway (Cashfree / Razorpay) Configuration Card */}
          {isOwnerAdmin && (
            <div className="p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-editorial text-lg font-bold text-[#F5F2EB]">
                    পেমেন্ট গেটওয়ে এপিআই কনফিগারেশন (Cashfree / Razorpay)
                  </h2>
                  <p className="text-xs text-[#A69E95]">
                    আপনার ক্যাশফ্রি বা রেজরপে (Cashfree / Razorpay) API Key, Secret এবং Webhook এখানে পেস্ট করুন।
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPgEnabled(!pgEnabled)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    pgEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                      : 'bg-red-500/15 text-red-300 border-red-500/30'
                  }`}
                >
                  {pgEnabled ? 'পেমেন্ট গেটওয়ে চালিত (ON)' : 'পেমেন্ট গেটওয়ে বন্ধ (OFF)'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#A69E95]">গেটসওয়ে প্রোভাইডার</label>
                  <select
                    value={pgProvider}
                    onChange={(e: any) => setPgProvider(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                  >
                    <option value="cashfree">Cashfree Payments (ক্যাশফ্রি)</option>
                    <option value="razorpay">Razorpay (রেজরপে)</option>
                    <option value="sandbox">Test Sandbox / Manual</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#A69E95]">
                    {pgProvider === 'cashfree' ? 'Cashfree App ID (Client ID)' : 'App ID / Key ID'}
                  </label>
                  <input
                    type="text"
                    value={pgKeyId}
                    onChange={(e) => setPgKeyId(e.target.value)}
                    placeholder={
                      pgProvider === 'cashfree'
                        ? 'Cashfree App ID / Client ID এখানে দিন'
                        : 'যেমন: rzp_live_...'
                    }
                    className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm font-mono text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-semibold text-[#A69E95]">
                    {pgProvider === 'cashfree' ? 'Cashfree Secret Key (Client Secret)' : 'Secret Key (এপিআই সিক্রেট)'}
                  </label>
                  <input
                    type="password"
                    value={pgKeySecret}
                    onChange={(e) => setPgKeySecret(e.target.value)}
                    placeholder={
                      pgProvider === 'cashfree'
                        ? 'আপনার Cashfree Secret Key (cfsk_ma_prod_... / cfsk_ma_test_...)'
                        : 'আপনার সিক্রেট কি এখানে পেস্ট করুন'
                    }
                    className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm font-mono text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-semibold text-[#A69E95]">Webhook Secret (ঐচ্ছিক)</label>
                  <input
                    type="password"
                    value={pgWebhookSecret}
                    onChange={(e) => setPgWebhookSecret(e.target.value)}
                    placeholder="ওয়েবহুক সিক্রেট এখানে পেস্ট করুন"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm font-mono text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSavePaymentGateway}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white font-semibold text-xs cursor-pointer shadow-md shadow-red-950/30"
                >
                  পেমেন্ট সেটিংস সংরক্ষণ করুন
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: AD MONETIZATION & SLOTS SETTINGS */}
      {effectiveTab === 'ad_management' && isOwnerAdmin && (
          <form onSubmit={handleSaveAds} className="space-y-6">
            {/* Header + Draft/Published Status Card */}
            <div className="p-6 rounded-2xl bg-gradient-to-b from-[#18131B] via-[#120F16] to-[#0A090C] border border-white/[0.08] shadow-xl space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-[#EF4444]">
                      <Megaphone className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-editorial text-xl font-bold text-[#F5F2EB]">
                        বিজ্ঞাপন ব্যবস্থাপনা স্টুডিও (Web + PWA Live Sync)
                      </h2>
                      <p className="text-xs text-[#A69E95]">
                        খসড়া সংরক্ষণ (Draft) ও লাইভ প্রকাশ (Publish) · ডেস্কটপ, মোবাইল ও PWA-তে তাৎক্ষণিক আপডেট
                      </p>
                    </div>
                  </div>
                </div>

                {/* Master Switch + Quick Kill Switch */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#0B090E] border border-white/[0.08]">
                    <span className="text-xs font-medium text-[#F5F2EB]">সিস্টেম স্ট্যাটাস:</span>
                    <button
                      type="button"
                      onClick={() => setAdConfig((prev) => ({ ...prev, enabled: !prev.enabled }))}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        adConfig.enabled
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : 'bg-red-500/15 text-red-300 border border-red-500/30'
                      }`}
                    >
                      {adConfig.enabled ? (
                        <>
                          <ToggleRight className="h-4 w-4 text-emerald-400" />
                          <span>বিজ্ঞাপন চালু (ON)</span>
                        </>
                      ) : (
                        <>
                          <ToggleLeft className="h-4 w-4 text-red-400" />
                          <span>বিজ্ঞাপন বন্ধ (OFF)</span>
                        </>
                      )}
                    </button>
                  </div>

                  {publishedAdSnapshot.enabled && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const offState = { ...adConfig, enabled: false };
                        setAdConfig(offState);
                        void handlePublishAds(offState);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-red-600/20 hover:bg-red-600/35 border border-red-500/35 text-xs font-semibold text-red-200 cursor-pointer transition-all"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>এখনই সব বিজ্ঞাপন বন্ধ করুন</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Draft vs Published Live Status Strip */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div className="p-3.5 rounded-xl bg-[#0B090E] border border-white/[0.08] flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="text-[11px] uppercase tracking-wider text-[#A69E95]">
                      Published Live (ওয়েবসাইট + PWA)
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold ${
                          publishedAdSnapshot.enabled ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {publishedAdSnapshot.enabled
                          ? `লাইভ চলছে (v${publishedAdSnapshot.version || 1})`
                          : `বর্তমানে বন্ধ আছে (v${publishedAdSnapshot.version || 1})`}
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                          adFirestoreLiveStatus === 'synced'
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                            : adFirestoreLiveStatus === 'missing'
                            ? 'bg-red-500/15 text-red-300 border border-red-500/30'
                            : 'bg-white/10 text-[#C8BFB5]'
                        }`}
                      >
                        {adFirestoreLiveStatus === 'synced'
                          ? 'Firestore সিঙ্ক ✓'
                          : adFirestoreLiveStatus === 'missing'
                          ? 'Firestore-এ এখনো প্রকাশিত হয়নি — এখনই Publish করুন'
                          : 'যাচাই হচ্ছে...'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono-num text-[#9E968F]">
                      {publishedAdSnapshot.publishedAt
                        ? new Date(publishedAdSnapshot.publishedAt).toLocaleString('bn-BD')
                        : 'অপ্রকাশিত'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void fetchOverview()}
                      className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[#C8BFB5] cursor-pointer"
                      title="Firestore থেকে সর্বশেষ বিজ্ঞাপন সেটিংস রিফ্রেশ করুন"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-500/[0.07] border border-emerald-500/20 flex items-start gap-2.5">
                  <Shield className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                  <p className="text-xs text-emerald-200/90 leading-relaxed">
                    <span className="font-semibold text-emerald-300">Ad-Free গ্রাহক সুরক্ষা:</span> ₹৯ টিকিট ক্রেতা ও অ্যাক্টিভ মেম্বারদের জন্য সাইট সম্পূর্ণ বিজ্ঞাপনমুক্ত থাকবে।
                  </p>
                </div>
              </div>
            </div>

            {/* Device + Page + Slot Targeting Controls */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* 1. Device Targeting */}
              <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-3">
                <h3 className="text-sm font-bold text-[#F5F2EB] flex items-center gap-2">
                  <Laptop className="h-4 w-4 text-[#EF4444]" />
                  <span>ডিভাইস নিয়ন্ত্রণ (Desktop / Mobile)</span>
                </h3>
                <p className="text-[11px] text-[#A69E95]">
                  কম্পিউটার এবং মোবাইল/PWA-র জন্য বিজ্ঞাপন চালু বা বন্ধ করুন:
                </p>
                <div className="space-y-2">
                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07] cursor-pointer">
                    <span className="flex items-center gap-2 text-xs font-medium text-[#F5F2EB]">
                      <Laptop className="h-4 w-4 text-blue-400" />
                      <span>কম্পিউটার / ডেস্কটপ (Desktop)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={adConfig.devices?.desktop ?? true}
                      onChange={(e) =>
                        setAdConfig((prev) => ({
                          ...prev,
                          devices: { ...prev.devices, desktop: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 accent-[#EF4444] cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07] cursor-pointer">
                    <span className="flex items-center gap-2 text-xs font-medium text-[#F5F2EB]">
                      <Smartphone className="h-4 w-4 text-emerald-400" />
                      <span>মোবাইল ব্রাউজার ও PWA (Mobile)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={adConfig.devices?.mobile ?? true}
                      onChange={(e) =>
                        setAdConfig((prev) => ({
                          ...prev,
                          devices: { ...prev.devices, mobile: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 accent-[#EF4444] cursor-pointer"
                    />
                  </label>
                </div>
              </div>

              {/* 2. Page Controls */}
              <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-3">
                <h3 className="text-sm font-bold text-[#F5F2EB] flex items-center gap-2">
                  <Eye className="h-4 w-4 text-[#EF4444]" />
                  <span>পৃষ্ঠা নিয়ন্ত্রণ (Page Selection)</span>
                </h3>
                <p className="text-[11px] text-[#A69E95]">
                  কোন কোন পৃষ্ঠায় বিজ্ঞাপন দেখানো হবে নির্বাচন করুন:
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {(
                    [
                      { key: 'home', label: 'হোমপেজ (Homepage)' },
                      { key: 'catalog', label: 'গল্পের তালিকা / ক্যাটালগ পৃষ্ঠা' },
                      { key: 'story_details', label: 'গল্পের বিবরণ ও ট্রেলার পৃষ্ঠা' },
                      { key: 'player', label: 'অডিও / ভিডিও প্লেয়ার' },
                    ] as const
                  ).map((pg) => (
                    <label
                      key={pg.key}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.07] cursor-pointer"
                    >
                      <span className="text-xs font-medium text-[#F5F2EB]">{pg.label}</span>
                      <input
                        type="checkbox"
                        checked={adConfig.pages?.[pg.key as AdPageKey] ?? true}
                        onChange={(e) =>
                          setAdConfig((prev) => ({
                            ...prev,
                            pages: { ...prev.pages, [pg.key]: e.target.checked },
                          }))
                        }
                        className="h-4 w-4 accent-[#EF4444] cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* 3. Slot Controls */}
              <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-3">
                <h3 className="text-sm font-bold text-[#F5F2EB] flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#EF4444]" />
                  <span>অবস্থান ও স্লট (Banner Positions)</span>
                </h3>
                <p className="text-[11px] text-[#A69E95]">
                  ৩২০x৫০ ও নেটিভ ব্যানার কোন অবস্থানে দেখাবে:
                </p>
                <div className="grid grid-cols-1 gap-1.5 max-h-44 overflow-y-auto pr-1">
                  {(
                    [
                      { key: 'home_top', label: 'হোমপেজ ১ — উপরের অংশ (Hero-র নিচে)' },
                      { key: 'home_middle', label: 'হোমপেজ ২ — মাঝের অংশ (র‍্যাকের মাঝে)' },
                      { key: 'home_bottom', label: 'হোমপেজ ৩ — নিচের অংশ (ফুটারের আগে)' },
                      { key: 'catalog_inline', label: 'গল্পের তালিকা পৃষ্ঠার মধ্যে' },
                      { key: 'story_details_top', label: 'গল্পের বিবরণ — ট্রেলারের ঠিক নিচে' },
                      { key: 'story_details_bottom', label: 'গল্পের বিবরণ — এপিসোডের পাশে/নিচে' },
                      { key: 'player_banner', label: 'ট্রেলার ও ফ্রি প্লেয়ার ব্যানার' },
                    ] as const
                  ).map((sl) => (
                    <label
                      key={sl.key}
                      className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.06] cursor-pointer"
                    >
                      <span className="text-[11px] font-medium text-[#F5F2EB]">{sl.label}</span>
                      <input
                        type="checkbox"
                        checked={adConfig.slots?.[sl.key as AdSlotKey] ?? true}
                        onChange={(e) =>
                          setAdConfig((prev) => ({
                            ...prev,
                            slots: { ...prev.slots, [sl.key]: e.target.checked },
                          }))
                        }
                        className="h-3.5 w-3.5 accent-[#EF4444] cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>

            {/* Ad Format Selector Tabs */}
            <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                <h3 className="font-editorial text-lg font-bold text-[#F5F2EB]">
                  বিজ্ঞাপনের ধরন নির্বাচন ও কোড যুক্ত / পরিবর্তন / মুছুন
                </h3>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'banner_320x50', label: 'ব্যানার 320×50' },
                      { id: 'native_ad', label: 'নেটিভ বিজ্ঞাপন (Native)' },
                      { id: 'social_bar', label: 'সোশ্যাল বার' },
                      { id: 'banner_160x300', label: 'ব্যানার 160×300' },
                      { id: 'popunder', label: 'পপএন্ডার' },
                      { id: 'smartlink', label: 'স্মার্টলিঙ্ক' },
                    ] as const
                  ).map((tab) => {
                    const isActive = selectedAdTypeTab === tab.id;
                    const typeEnabled = adConfig.enabledTypes?.[tab.id]?.enabled ?? true;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSelectedAdTypeTab(tab.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          isActive
                            ? 'bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white shadow-md'
                            : 'bg-white/[0.04] hover:bg-white/[0.08] text-[#C8BFB5] border border-white/[0.08]'
                        }`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            typeEnabled ? 'bg-emerald-400' : 'bg-gray-500'
                          }`}
                        />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Per-Format Device & Enable Controls + Code Editor */}
              {(() => {
                const ctrl = adConfig.enabledTypes[selectedAdTypeTab] || {
                  enabled: true,
                  desktop: true,
                  mobile: true,
                };
                const updateFormatCtrl = (patch: Partial<typeof ctrl>) => {
                  setAdConfig((prev) => ({
                    ...prev,
                    enabledTypes: {
                      ...prev.enabledTypes,
                      [selectedAdTypeTab]: { ...ctrl, ...patch },
                    },
                  }));
                };

                return (
                  <div className="space-y-4">
                    {/* Controls Bar for Selected Ad Type */}
                    <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0B090E] border border-white/[0.08]">
                      <div className="flex flex-wrap items-center gap-4">
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#F5F2EB] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ctrl.enabled}
                            onChange={(e) => updateFormatCtrl({ enabled: e.target.checked })}
                            className="h-4 w-4 accent-emerald-500 cursor-pointer"
                          />
                          <span>এই বিজ্ঞাপন ধরনটি চালু রাখুন</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs text-[#C8BFB5] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ctrl.desktop}
                            onChange={(e) => updateFormatCtrl({ desktop: e.target.checked })}
                            className="h-4 w-4 accent-[#EF4444] cursor-pointer"
                          />
                          <Laptop className="h-3.5 w-3.5 text-blue-400" />
                          <span>কম্পিউটার</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs text-[#C8BFB5] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ctrl.mobile}
                            onChange={(e) => updateFormatCtrl({ mobile: e.target.checked })}
                            className="h-4 w-4 accent-[#EF4444] cursor-pointer"
                          />
                          <Smartphone className="h-3.5 w-3.5 text-emerald-400" />
                          <span>মোবাইল / PWA</span>
                        </label>
                      </div>
                    </div>

                    {/* BANNER 320x50 */}
                    {selectedAdTypeTab === 'banner_320x50' && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">
                              ব্যানার ৩২০×৫০ কোড (মোবাইল ও সার্বজনীন)
                            </label>
                            {adConfig.banner320x50Code && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAdConfig((prev) => ({ ...prev, banner320x50Code: '' }))
                                }
                                className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>কোড মুছুন</span>
                              </button>
                            )}
                          </div>
                          <textarea
                            rows={5}
                            value={adConfig.banner320x50Code || ''}
                            onChange={(e) =>
                              setAdConfig((prev) => ({ ...prev, banner320x50Code: e.target.value }))
                            }
                            placeholder="<script>...</script> — হোমপেজের ৩টি স্থানে, গল্পের পেজে ও ট্রেলার প্লেয়ারে দেখাবে"
                            className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]"
                          />
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">
                              কম্পিউটারের জন্য আলাদা ব্যানার কোড (ঐচ্ছিক)
                            </label>
                            {adConfig.banner320x50DesktopCode && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAdConfig((prev) => ({
                                    ...prev,
                                    banner320x50DesktopCode: '',
                                  }))
                                }
                                className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>কোড মুছুন</span>
                              </button>
                            )}
                          </div>
                          <textarea
                            rows={5}
                            value={adConfig.banner320x50DesktopCode || ''}
                            onChange={(e) =>
                              setAdConfig((prev) => ({
                                ...prev,
                                banner320x50DesktopCode: e.target.value,
                              }))
                            }
                            placeholder="খালি রাখলে কম্পিউটারেও উপরের ৩২০×৫০ ব্যানারটি দেখাবে; ভিন্ন কোড দিতে চাইলে এখানে পেস্ট করুন"
                            className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]"
                          />
                        </div>
                      </div>
                    )}

                    {/* NATIVE AD */}
                    {selectedAdTypeTab === 'native_ad' && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">
                              নেটিভ বিজ্ঞাপন কোড (ডেস্কটপ ও সার্বজনীন)
                            </label>
                            {adConfig.nativeAdCode && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAdConfig((prev) => ({ ...prev, nativeAdCode: '' }))
                                }
                                className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>কোড মুছুন</span>
                              </button>
                            )}
                          </div>
                          <textarea
                            rows={5}
                            value={adConfig.nativeAdCode || ''}
                            onChange={(e) =>
                              setAdConfig((prev) => ({ ...prev, nativeAdCode: e.target.value }))
                            }
                            placeholder="<script async src='...'></script><div id='container-...'></div>"
                            className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]"
                          />
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">
                              মোবাইল / PWA নেটিভ কোড (ঐচ্ছিক)
                            </label>
                            {adConfig.nativeAdMobileCode && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAdConfig((prev) => ({ ...prev, nativeAdMobileCode: '' }))
                                }
                                className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>কোড মুছুন</span>
                              </button>
                            )}
                          </div>
                          <textarea
                            rows={5}
                            value={adConfig.nativeAdMobileCode || ''}
                            onChange={(e) =>
                              setAdConfig((prev) => ({
                                ...prev,
                                nativeAdMobileCode: e.target.value,
                              }))
                            }
                            placeholder="খালি রাখলে মোবাইলেও উপরের নেটিভ কোডটি ব্যবহার হবে"
                            className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]"
                          />
                        </div>
                      </div>
                    )}

                    {/* SOCIAL BAR */}
                    {selectedAdTypeTab === 'social_bar' && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">
                              সোশ্যাল বার স্ক্রিপ্ট (সার্বজনীন / ডেস্কটপ)
                            </label>
                            {adConfig.socialBarScript && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAdConfig((prev) => ({ ...prev, socialBarScript: '' }))
                                }
                                className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>কোড মুছুন</span>
                              </button>
                            )}
                          </div>
                          <textarea
                            rows={5}
                            value={adConfig.socialBarScript || ''}
                            onChange={(e) =>
                              setAdConfig((prev) => ({ ...prev, socialBarScript: e.target.value }))
                            }
                            placeholder="<script type='text/javascript' src='//...social-bar.js'></script>"
                            className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]"
                          />
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">
                              মোবাইল / PWA সোশ্যাল বার স্ক্রিপ্ট (ঐচ্ছিক)
                            </label>
                            {adConfig.socialBarMobileScript && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAdConfig((prev) => ({ ...prev, socialBarMobileScript: '' }))
                                }
                                className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>কোড মুছুন</span>
                              </button>
                            )}
                          </div>
                          <textarea
                            rows={5}
                            value={adConfig.socialBarMobileScript || ''}
                            onChange={(e) =>
                              setAdConfig((prev) => ({
                                ...prev,
                                socialBarMobileScript: e.target.value,
                              }))
                            }
                            placeholder="খালি রাখলে মোবাইল ও PWA-তেও উপরের সোশ্যাল বার স্ক্রিপ্ট ব্যবহার হবে"
                            className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]"
                          />
                        </div>
                      </div>
                    )}

                    {/* BANNER 160x300 */}
                    {selectedAdTypeTab === 'banner_160x300' && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-[#F5F2EB]">
                            ব্যানার ১৬০×৩০০ কোড (Vertical Skyscraper)
                          </label>
                          {adConfig.banner160x300Code && (
                            <button
                              type="button"
                              onClick={() =>
                                setAdConfig((prev) => ({ ...prev, banner160x300Code: '' }))
                              }
                              className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>কোড মুছুন</span>
                            </button>
                          )}
                        </div>
                        <textarea
                          rows={5}
                          value={adConfig.banner160x300Code || ''}
                          onChange={(e) =>
                            setAdConfig((prev) => ({ ...prev, banner160x300Code: e.target.value }))
                          }
                          placeholder="<!-- 160x300 Vertical Banner Code -->"
                          className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]"
                        />
                      </div>
                    )}

                    {/* POPUNDER */}
                    {selectedAdTypeTab === 'popunder' && (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">
                              পপএন্ডার স্ক্রিপ্ট (সার্বজনীন / ডেস্কটপ)
                            </label>
                            {adConfig.popunderScript && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAdConfig((prev) => ({ ...prev, popunderScript: '' }))
                                }
                                className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>কোড মুছুন</span>
                              </button>
                            )}
                          </div>
                          <textarea
                            rows={5}
                            value={adConfig.popunderScript || ''}
                            onChange={(e) =>
                              setAdConfig((prev) => ({ ...prev, popunderScript: e.target.value }))
                            }
                            placeholder="<script type='text/javascript' src='//...popunder.js'></script>"
                            className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]"
                          />
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">
                              মোবাইল পপএন্ডার স্ক্রিপ্ট (ঐচ্ছিক)
                            </label>
                            {adConfig.popunderMobileScript && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAdConfig((prev) => ({ ...prev, popunderMobileScript: '' }))
                                }
                                className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>কোড মুছুন</span>
                              </button>
                            )}
                          </div>
                          <textarea
                            rows={5}
                            value={adConfig.popunderMobileScript || ''}
                            onChange={(e) =>
                              setAdConfig((prev) => ({
                                ...prev,
                                popunderMobileScript: e.target.value,
                              }))
                            }
                            placeholder="খালি রাখলে মোবাইলেও উপরের পপএন্ডার স্ক্রিপ্ট চলবে"
                            className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]"
                          />
                        </div>
                      </div>
                    )}

                    {/* SMARTLINK */}
                    {selectedAdTypeTab === 'smartlink' && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-[#F5F2EB]">
                            স্মার্টলিঙ্ক / ডাইরেক্ট অফার URL
                          </label>
                          {adConfig.smartlinkUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setAdConfig((prev) => ({ ...prev, smartlinkUrl: '' }))
                              }
                              className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>লিংক মুছুন</span>
                            </button>
                          )}
                        </div>
                        <input
                          type="url"
                          value={adConfig.smartlinkUrl || ''}
                          onChange={(e) =>
                            setAdConfig((prev) => ({ ...prev, smartlinkUrl: e.target.value }))
                          }
                          placeholder="https://..."
                          className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]"
                        />
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Dual Action Bar: Save Draft vs Publish Live */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#120F16] border border-white/[0.08]">
              <p className="text-xs text-[#A69E95]">
                প্রথমে <strong className="text-[#F5F2EB]">খসড়া সংরক্ষণ</strong> করে পরীক্ষা করতে পারেন, অথবা সরাসরি <strong className="text-red-400">বিজ্ঞাপন প্রকাশ</strong> করে সব ডিভাইসে লাইভ করুন।
              </p>
              <div className="flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveAdDraft}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-[#F5F2EB] font-semibold text-xs sm:text-sm cursor-pointer transition-all disabled:opacity-50"
                >
                  <Save className="h-4 w-4 text-amber-400" />
                  <span>খসড়া সংরক্ষণ (Save Draft)</span>
                </button>

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white font-semibold text-xs sm:text-sm cursor-pointer shadow-lg shadow-red-950/40 hover:brightness-110 transition-all disabled:opacity-50"
                >
                  {busy ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      <span>প্রকাশ হচ্ছে...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      <span>বিজ্ঞাপন প্রকাশ করুন (Publish Live)</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}

      {/* TAB: OWNER/ADMIN ONLY EDITOR & RBAC PERMISSION MANAGEMENT */}
      {effectiveTab === 'editors_rbac' && isOwnerAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveEditorGrant}
            className="lg:col-span-5 p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-4"
          >
            <div className="space-y-1 border-b border-white/[0.06] pb-3">
              <h2 className="font-editorial text-lg font-bold text-[#F5F2EB] flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#EF4444]" />
                <span>নতুন এডিটর যোগ বা অনুমতি পরিবর্তন</span>
              </h2>
              <p className="text-xs text-[#A69E95]">
                এডিটররা কেবল আপনার নির্ধারিত কন্টেন্ট অনুমতি পাবেন — সেটিংস, পেমেন্ট বা ইউজার ডেটায় কোনো স্বয়ংক্রিয় অ্যাক্সেস থাকবে না।
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#A69E95]">এডিটরের ইমেইল *</label>
              <input
                type="email"
                required
                value={editorEmailInput}
                onChange={(e) => setEditorEmailInput(e.target.value)}
                placeholder="editor@domain.com"
                className="w-full h-10 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#A69E95]">নাম</label>
                <input
                  type="text"
                  value={editorNameInput}
                  onChange={(e) => setEditorNameInput(e.target.value)}
                  placeholder="এডিটরের নাম"
                  className="w-full h-10 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#A69E95]">Firebase UID (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={editorUidInput}
                  onChange={(e) => setEditorUidInput(e.target.value)}
                  placeholder="প্রথম লগইনে অটো-সিঙ্ক"
                  className="w-full h-10 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="block text-xs font-semibold text-[#F5F2EB]">
                নির্দিষ্ট এডিটর অনুমতি (Explicit Permissions)
              </label>
              <div className="space-y-2">
                {EDITOR_PERMISSION_LABELS.map((perm) => {
                  const checked = editorPermSelection.includes(perm.key);
                  return (
                    <label
                      key={perm.key}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                        checked
                          ? 'bg-red-500/10 border-red-500/35'
                          : 'bg-white/[0.02] border-white/[0.06]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setEditorPermSelection((prev) => Array.from(new Set([...prev, perm.key])));
                          } else {
                            setEditorPermSelection((prev) => prev.filter((p) => p !== perm.key));
                          }
                        }}
                        className="mt-0.5 accent-[#EF4444] cursor-pointer"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#F5F2EB]">{perm.label}</p>
                        <p className="text-[11px] text-[#9E968F]">{perm.desc}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={busy || editorPermSelection.length === 0}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              এডিটর অ্যাক্সেস সংরক্ষণ করুন
            </button>
          </form>

          <div className="lg:col-span-7 p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-4">
            <h2 className="font-editorial text-lg font-bold text-[#F5F2EB] border-b border-white/[0.06] pb-3">
              সক্রিয় এডিটর তালিকা ({allEditors.length})
            </h2>
            {allEditors.length === 0 ? (
              <p className="text-xs text-[#A69E95] py-8 text-center">
                এখনো কোনো এডিটর যুক্ত করা হয়নি। বাম পাশের ফর্ম ব্যবহার করে অনুমোদিত এডিটর যোগ করুন।
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {allEditors.map((ed) => (
                  <div key={ed.email} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[#F5F2EB] truncate">{ed.name}</span>
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-semibold text-amber-300">
                          EDITOR
                        </span>
                      </div>
                      <p className="text-xs font-mono text-[#C8BFB5] truncate">{ed.email}</p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {ed.permissions.map((p) => (
                          <span
                            key={p}
                            className="px-2 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-[10px] font-mono text-red-300"
                          >
                            {p}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditorEmailInput(ed.email);
                          setEditorNameInput(ed.name);
                          setEditorUidInput(ed.uid || '');
                          setEditorPermSelection(ed.permissions);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-semibold text-[#F5F2EB] cursor-pointer"
                      >
                        এডিট
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRevokeEditor(ed.email)}
                        className="px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-xs font-semibold text-red-300 cursor-pointer"
                      >
                        বাতিল
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: FIREBASE BACKEND INTEGRATION HUB (OWNER / ADMIN ONLY) */}
      {effectiveTab === 'firebase_hub' && isOwnerAdmin && (
        <div className="p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.06] pb-4">
            <div>
              <h2 className="font-editorial text-xl font-bold text-[#F5F2EB] flex items-center gap-2">
                <Flame className="h-5 w-5 text-[#EF4444]" />
                ফায়ারবেস ব্যাকএন্ড ইন্টিগ্রেশন হাব (Auth + Firestore + Storage)
              </h2>
              <p className="text-xs text-[#A69E95]">
                প্রোজেক্ট: {firebaseMeta.projectId} · রিয়েল-টাইম ডেটাবেস, অথেন্টিকেশন এবং মিডিয়া বাকেট সিঙ্ক সেন্টার
              </p>
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-xs font-semibold text-emerald-300">
              <Database className="h-3.5 w-3.5" />
              {firebaseMeta.configured ? 'Firebase সংযুক্ত' : 'অসংযুক্ত'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
              <span className="text-xs text-[#A69E95]">Firebase Authentication</span>
              <p className="font-mono text-sm font-bold text-emerald-400">Google + Staff RBAC সক্রিয়</p>
              <p className="text-[11px] text-[#7D7670] truncate">Auth Domain: {firebaseMeta.authDomain}</p>
              <p className="text-[11px] text-[#9E968F] truncate">
                UID: {auth?.currentUser?.uid || user?.firebaseUid || 'সাইন-ইন করা'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
              <span className="text-xs text-[#A69E95]">Firestore Database</span>
              <p className="font-mono text-sm font-bold text-[#F5F2EB] truncate">{firebaseMeta.projectId}</p>
              <p className="text-[11px] text-[#7D7670] truncate">DB: {firebaseMeta.databaseId}</p>
              <p className="text-[11px] text-red-300">
                কালেকশন: stories · categories · users · orders · editors · admins · settings
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
              <span className="text-xs text-[#A69E95]">Firebase Cloud Storage Bucket</span>
              <p className="font-mono text-sm font-bold text-amber-300 truncate">
                {firebaseMeta.storageBucket || 'অনির্ধারিত'}
              </p>
              <p className="text-[11px] text-[#9E968F]">
                SDK যুক্ত আছে (অডিও, ভিডিও, পোস্টার সরাসরি বাকেটে আপলোড হবে; বাকেট তৈরির আগে সার্ভার ফলব্যাক চালু আছে)
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
              <span className="text-xs text-[#A69E95]">Google Analytics (GA4)</span>
              <p className="font-mono text-sm font-bold text-cyan-400">
                {firebaseMeta.measurementId ? 'সক্রিয় ও সংযুক্ত' : 'অসংযুক্ত'}
              </p>
              <p className="text-[11px] text-[#7D7670] font-mono truncate">
                ID: {firebaseMeta.measurementId || 'অনুপস্থিত'}
              </p>
              <p className="text-[11px] text-emerald-300">
                রিয়েলটাইম ভিজিটর ট্র্যাকিং ও অডিয়েন্স অ্যানালিটিক্স লাইভ
              </p>
            </div>
          </div>

          {/* Live Firestore Diagnostics & Full Catalog Sync */}
          <div className="p-5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-editorial text-sm font-bold text-[#F5F2EB]">
                  লাইভ Firestore কানেক্টিভিটি ও ক্যাটালগ সিঙ্ক
                </h3>
                <p className="text-xs text-[#A69E95]">
                  সব গল্প ({stories.length}টি), ক্যাটাগরি, এবং প্ল্যাটফর্ম সেটিংস এক ক্লিকে Firestore-এ পুশ করুন এবং কানেকশন যাচাই করুন।
                </p>
              </div>
              {uploadProgress !== null && (
                <span className="font-mono text-xs px-2.5 py-1 rounded bg-red-500/20 text-red-300">
                  আপলোড: {uploadProgress}%
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const diag = await fetchFirestoreDiagnostics();
                    setFirestoreDiag({ checked: true, ...diag });
                    setStatusBanner(diag.message);
                  } catch {
                    setStatusBanner('Firestore সংযোগ যাচাইয়ে ত্রুটি হয়েছে (Security Rules বা নেটওয়ার্ক পরীক্ষা করুন)।');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.12] text-xs font-semibold text-[#F5F2EB] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
                <span>Firestore সংযোগ পরীক্ষা করুন</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setStatusBanner('Firestore-এ সম্পূর্ণ ক্যাটালগ সিঙ্ক হচ্ছে...');
                  try {
                    const result = await syncFullCatalogToFirestore(
                      stories,
                      categories,
                      nPassPriceInr,
                    );
                    const diag = await fetchFirestoreDiagnostics().catch(() => null);
                    if (diag) setFirestoreDiag({ checked: true, ...diag });
                    setStatusBanner(
                      `সফল! ${result.syncedStories}টি গল্প এবং ${result.syncedCategories}টি ক্যাটাগরি Firestore-এ সিঙ্ক হয়েছে।`,
                    );
                  } catch (err) {
                    setStatusBanner(
                      err instanceof Error
                        ? `Firestore সিঙ্ক ব্যর্থ হয়েছে: ${err.message}`
                        : 'Firestore সিঙ্ক ব্যর্থ হয়েছে।',
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white text-xs font-semibold cursor-pointer shadow-md shadow-red-950/30 disabled:opacity-50"
              >
                <Database className="h-4 w-4" />
                <span>সব গল্প ও ক্যাটাগরি Firestore-এ সিঙ্ক করুন</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleManualSyncCustomers}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.12] text-xs font-semibold text-[#F5F2EB] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-cyan-400 ${busy ? 'animate-spin' : ''}`} />
                <span>কাস্টমার ও অর্ডার সিঙ্ক করুন ({allUsers.length})</span>
              </button>

              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-[#F5F2EB] cursor-pointer"
              >
                <Download className="h-4 w-4 text-red-400" />
                <span>JSON ব্যাকআপ ডাউনলোড</span>
              </button>

              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-[#F5F2EB] cursor-pointer">
                <Upload className="h-4 w-4 text-red-400" />
                <span>JSON ইমপোর্ট</span>
                <input
                  type="file"
                  accept=".json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file || !authToken) return;
                    const text = await file.text();
                    try {
                      const parsed = JSON.parse(text);
                      const res = await fetch('/api/admin/import', {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          Authorization: `Bearer ${authToken}`,
                        },
                        body: JSON.stringify(parsed),
                      });
                      if (res.ok) {
                        const data = await res.json();
                        setStories(data.stories);
                        onCatalogUpdated({ stories: data.stories, categories: data.categories });
                        setStatusBanner('ব্যাকআপ ডেটা সফলভাবে ইমপোর্ট সম্পন্ন হয়েছে!');
                      }
                    } catch {
                      setStatusBanner('JSON ফাইল ইমপোর্ট ব্যর্থ হয়েছে।');
                    }
                  }}
                  className="hidden"
                />
              </label>
            </div>

            {firestoreDiag && (
              <div className="p-3.5 rounded-xl bg-[#0B090E] border border-white/[0.08] grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-[#8C847C]">স্ট্যাটাস:</span>{' '}
                  <span className={firestoreDiag.connected ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                    {firestoreDiag.connected ? 'Online' : 'Offline'}
                  </span>
                </div>
                <div>
                  <span className="text-[#8C847C]">Firestore গল্প:</span>{' '}
                  <span className="font-mono font-bold text-[#F5F2EB]">{firestoreDiag.storiesCount}</span>
                </div>
                <div>
                  <span className="text-[#8C847C]">ক্যাটাগরি:</span>{' '}
                  <span className="font-mono font-bold text-[#F5F2EB]">{firestoreDiag.categoriesCount}</span>
                </div>
                <div>
                  <span className="text-[#8C847C]">Admin Doc:</span>{' '}
                  <span className="font-mono font-semibold text-emerald-400">
                    {firestoreDiag.adminDocPresent ? 'Verified' : 'Bootstrapped'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Web Push Notifications (FCM + Cloud Run Firebase Admin SDK) */}
          <div className="p-5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-editorial text-sm font-bold text-[#F5F2EB] flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[#EF4444]" />
                  Web Push নোটিফিকেশন (FCM + Firebase Admin SDK)
                </h3>
                <p className="text-xs text-[#A69E95]">
                  VAPID Key স্ট্যাটাস:{' '}
                  <span className={firebaseMeta.vapidConfigured ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                    {firebaseMeta.vapidConfigured ? 'যুক্ত (VITE_FIREBASE_VAPID_KEY)' : 'অনির্ধারিত'}
                  </span>{' '}
                  · নতুন গল্প প্রকাশের সাথে সাথে বা ম্যানুয়ালি যেকোনো গল্পের নোটিফিকেশন পাঠান।
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await requestAndGenerateFcmToken();
                      if (res.token && auth?.currentUser?.uid) {
                        await saveFcmTokenToFirestore(auth.currentUser.uid, res.token, 'bn').catch(() => {});
                        const freshToken = await getFreshAuthToken();
                        if (freshToken) {
                          await fetch('/api/notifications/token', {
                            method: 'POST',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${freshToken}`,
                            },
                            body: JSON.stringify({ token: res.token, platform: 'web', language: 'bn' }),
                          }).catch(() => {});
                        }
                        setPushTargetUid(auth.currentUser.uid);
                        setPushDispatchResult(`বর্তমান ব্রাউজার টোকেন সংরক্ষিত হয়েছে (UID: ${auth.currentUser.uid})।`);
                      } else if (res.error === 'VAPID_KEY_NOT_CONFIGURED') {
                        setPushDispatchResult(
                          'ব্রাউজার অনুমতি পাওয়া গেছে, কিন্তু পুশ টোকেন তৈরির জন্য এনভায়রনমেন্টে VITE_FIREBASE_VAPID_KEY সেট করা নেই।',
                        );
                      } else {
                        setPushDispatchResult(`টোকেন তৈরি হয়নি: ${res.error || res.permission}`);
                      }
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-[#F5F2EB] cursor-pointer disabled:opacity-50"
                >
                  <Bell className="h-3.5 w-3.5 text-amber-300" />
                  <span>এই ব্রাউজার রেজিস্টার করুন</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const freshToken = await getFreshAuthToken();
                    if (!freshToken) {
                      setPushDispatchResult('অনুগ্রহ করে আগে সাইন ইন করুন।');
                      return;
                    }
                    setBusy(true);
                    try {
                      const resp = await fetch('/api/admin/notifications/tokens', {
                        headers: { Authorization: `Bearer ${freshToken}` },
                      });
                      const data = await resp.json();
                      if (resp.ok) {
                        setPushTokenSummary(Array.isArray(data.tokens) ? data.tokens : []);
                        setPushDispatchResult(`মোট ${data.totalTokens || 0}টি রেজিস্টার্ড ডিভাইস টোকেন পাওয়া গেছে।`);
                      } else {
                        setPushDispatchResult(data.error || 'টোকেন তালিকা লোড করা যায়নি।');
                      }
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-[#D1C5C5] cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>সাবস্ক্রাইবার দেখুন</span>
                </button>
              </div>
            </div>

            {!firebaseMeta.vapidConfigured && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  ব্যাকগ্রাউন্ড ওয়েব পুশ টোকেন জেনারেট করতে Firebase Console → Project Settings → Cloud Messaging → Web Push certificates থেকে পাওয়া key-টি <code className="font-mono text-amber-100">VITE_FIREBASE_VAPID_KEY</code> হিসেবে সেট করুন।
                </span>
              </div>
            )}

            {/* Published Story Auto-Fill Selector for New Story Notification */}
            <div className="p-3 rounded-xl bg-black/30 border border-white/[0.08] space-y-2 text-xs">
              <label className="text-[#D1C5C5] font-semibold block">
                প্রকাশিত গল্প থেকে অটো-ফিল করুন (New Story Notification Preset)
              </label>
              <select
                value={pushSelectedStoryId}
                onChange={(e) => {
                  const sid = e.target.value;
                  setPushSelectedStoryId(sid);
                  const chosen = stories.find((st) => st.id === sid);
                  if (!chosen) {
                    setPushStoryId('');
                    return;
                  }
                  setPushStoryId(chosen.id);
                  setPushTitle(
                    chosen.language === 'hi'
                      ? `नई कहानी: ${chosen.title}`
                      : `নতুন গল্প: ${chosen.title}`,
                  );
                  setPushBody(
                    chosen.language === 'hi'
                      ? `${chosen.writer} • ${chosen.genre}${chosen.subtitle ? ` — ${chosen.subtitle}` : ' — अभी सुनें!'}`
                      : `${chosen.writer} • ${chosen.genre}${chosen.subtitle ? ` — ${chosen.subtitle}` : ' — এখনই শুনুন!'}`,
                  );
                  setPushLink(getStoryPath(chosen));
                  setPushTargetLanguage(chosen.language === 'hi' ? 'hi' : 'bn');
                  setPushImageUrl(
                    chosen.coverArt?.startsWith('https://')
                      ? chosen.coverArt
                      : typeof window !== 'undefined' &&
                          window.location.origin.startsWith('https://') &&
                          chosen.coverArt?.startsWith('/')
                        ? `${window.location.origin}${chosen.coverArt}`
                        : '',
                  );
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#0B090E] border border-white/[0.12] text-[#F5F2EB]"
              >
                <option value="">-- যেকোনো প্রকাশিত গল্প সিলেক্ট করুন (ঐচ্ছিক) --</option>
                {stories
                  .filter((st) => st.publicationStatus === 'published')
                  .map((st) => (
                    <option key={st.id} value={st.id}>
                      [{st.language.toUpperCase()}] {st.title} — {st.writer}
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <label className="text-[#A69E95] block">টেস্ট অ্যাকাউন্ট Email (ঐচ্ছিক)</label>
                <input
                  type="email"
                  value={pushTargetEmail}
                  onChange={(e) => setPushTargetEmail(e.target.value)}
                  placeholder="testuser@example.com"
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[#A69E95] block">অথবা User UID (ফাঁকা রাখলে সব ইউজার)</label>
                <input
                  type="text"
                  value={pushTargetUid}
                  onChange={(e) => setPushTargetUid(e.target.value)}
                  placeholder="Firebase Auth UID"
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[#A69E95] block">নোটিফিকেশন শিরোনাম (Title)</label>
                <input
                  type="text"
                  value={pushTitle}
                  onChange={(e) => setPushTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[#A69E95] block">লিংক পাথ (Link Path)</label>
                <input
                  type="text"
                  value={pushLink}
                  onChange={(e) => setPushLink(e.target.value)}
                  placeholder="/story/..."
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB] font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[#A69E95] block">লক্ষ্য ভাষা (Audience Language)</label>
                <select
                  value={pushTargetLanguage}
                  onChange={(e) => setPushTargetLanguage(e.target.value as 'all' | 'bn' | 'hi')}
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB]"
                >
                  <option value="all" className="bg-[#1F0B0B]">সব সাবস্ক্রাইবার (All)</option>
                  <option value="bn" className="bg-[#1F0B0B]">শুধু বাংলা সাবস্ক্রাইবার (BN)</option>
                  <option value="hi" className="bg-[#1F0B0B]">শুধু হিন্দি সাবস্ক্রাইবার (HI)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[#A69E95] block">পোস্টার ছবি HTTPS URL (ঐচ্ছিক)</label>
                <input
                  type="url"
                  value={pushImageUrl}
                  onChange={(e) => setPushImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB] font-mono"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[#A69E95] block">বার্তা (Message Body)</label>
                <input
                  type="text"
                  value={pushBody}
                  onChange={(e) => setPushBody(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const freshToken = await getFreshAuthToken();
                  if (!freshToken) {
                    setPushDispatchResult('অনুগ্রহ করে আগে সাইন ইন করুন।');
                    return;
                  }
                  setBusy(true);
                  setPushDispatchResult(null);
                  try {
                    const resp = await fetch('/api/admin/notifications/send', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${freshToken}`,
                      },
                      body: JSON.stringify({
                        title: pushTitle,
                        body: pushBody,
                        targetEmail: pushTargetEmail.trim() || undefined,
                        targetUid: pushTargetUid.trim() || undefined,
                        targetLanguage: pushTargetLanguage,
                        link: pushLink.trim() || '/',
                        imageUrl: pushImageUrl.trim() || undefined,
                        storyId: pushStoryId.trim() || undefined,
                      }),
                    });
                    const data = await resp.json();
                    if (resp.ok) {
                      setPushDispatchResult(
                        `ফলাফল: টার্গেট ${data.targetCount}, সফল ${data.sentCount}, ব্যর্থ ${data.failureCount}${(data.warnings && data.warnings.length) ? ` (${data.warnings.join('; ')})` : ''}`,
                      );
                    } else {
                      setPushDispatchResult(data.error || 'পুশ নোটিফিকেশন পাঠানো যায়নি।');
                    }
                  } catch {
                    setPushDispatchResult('ব্যাকএন্ড সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white text-xs font-semibold cursor-pointer shadow-md disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Push Notification পাঠান (Firebase Admin)</span>
              </button>
              {pushDispatchResult && (
                <span className="text-xs text-emerald-300">{pushDispatchResult}</span>
              )}
            </div>

            {pushTokenSummary.length > 0 && (
              <div className="p-3 rounded-xl bg-black/30 border border-white/[0.06] space-y-1.5 text-[11px] max-h-40 overflow-y-auto">
                {pushTokenSummary.map((item) => (
                  <div
                    key={item.tokenId}
                    className="flex flex-wrap items-center justify-between gap-2 text-[#D1C5C5] border-b border-white/[0.04] pb-1 last:border-b-0 last:pb-0"
                  >
                    <button
                      type="button"
                      onClick={() => setPushTargetUid(item.uid)}
                      className="font-mono text-amber-300 hover:underline cursor-pointer"
                    >
                      UID: {item.uid}
                    </button>
                    <span className="font-mono text-[#8C847C]">{item.tokenPreview}</span>
                    <span className="text-[#8C847C]">
                      {item.platform}{item.language ? ` · ${item.language.toUpperCase()}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bucket Creation & Custom Domain Launch Checklist */}
          <div className="p-5 rounded-xl bg-gradient-to-b from-[#1A1318] to-[#100C10] border border-amber-500/25 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-editorial text-sm font-bold text-amber-300">
                Storage বাকেট ও কাস্টম ডোমেইন লঞ্চ চেকলিস্ট
              </h3>
              <button
                type="button"
                onClick={async () => {
                  const snippet = `rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    function isVerifiedEmail() { return request.auth != null && request.auth.token.email_verified == true; }
    function isOwnerOrAdmin() {
      return isVerifiedEmail() && (
        (request.auth.token.email is string && request.auth.token.email.lower() == 'joydas.21071997@gmail.com') ||
        request.auth.token.role in ['owner', 'admin'] || request.auth.token.admin == true
      );
    }
    function isAuthorizedMediaEditor() {
      return isVerifiedEmail() && request.auth.token.role == 'editor' &&
        (request.auth.token.manage_media == true || (request.auth.token.permissions is list && 'manage_media' in request.auth.token.permissions));
    }
    function isValidMedia(folder, fileName) {
      return request.resource != null && request.resource.size > 0 && (
        (folder == 'artwork' && fileName.matches('^.+\\\\.([jJ][pP][eE]?[gG]|[pP][nN][gG]|[wW][eE][bB][pP])$') && request.resource.size <= 10 * 1024 * 1024 && request.resource.contentType.matches('^image/(jpeg|jpg|pjpeg|png|webp)$')) ||
        (folder == 'audio' && fileName.matches('^.+\\\\.([mM][pP]3|[wW][aA][vV]|[oO][gG][gG]|[mM]4[aA]|[wW][eE][bB][mM])$') && request.resource.size <= 150 * 1024 * 1024 && request.resource.contentType.matches('^audio/(mpeg|mp3|x-mpeg|x-mpeg-3|mpeg3|wav|x-wav|wave|ogg|mp4|x-m4a|m4a|aac|webm)$')) ||
        (folder == 'video' && fileName.matches('^.+\\\\.([mM][pP]4|[wW][eE][bB][mM]|[mM][oO][vV]|[mM][kK][vV])$') && request.resource.size <= 150 * 1024 * 1024 && request.resource.contentType.matches('^video/(mp4|webm|quicktime|x-matroska|mpeg)$'))
      );
    }
    match /stories/premium/{folder}/{fileName} {
      allow read, update, delete: if isOwnerOrAdmin();
      allow create: if (isOwnerOrAdmin() || isAuthorizedMediaEditor()) && folder in ['audio', 'video'] && isValidMedia(folder, fileName);
    }
    match /stories/free/{folder}/{fileName} {
      allow read: if folder in ['audio', 'video', 'artwork'];
      allow create: if (isOwnerOrAdmin() || isAuthorizedMediaEditor()) && folder in ['audio', 'video', 'artwork'] && isValidMedia(folder, fileName);
      allow update, delete: if isOwnerOrAdmin();
    }
    match /stories/{folder}/{fileName} {
      allow read: if folder in ['audio', 'video', 'artwork'];
      allow create: if (isOwnerOrAdmin() || isAuthorizedMediaEditor()) && folder in ['audio', 'video', 'artwork'] && isValidMedia(folder, fileName);
      allow update, delete: if isOwnerOrAdmin();
    }
    match /{allPaths=**} { allow read, write: if false; }
  }
}`;
                  await navigator.clipboard?.writeText(snippet).catch(() => {});
                  setRulesCopied(true);
                  setTimeout(() => setRulesCopied(false), 3000);
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 font-semibold cursor-pointer"
              >
                {rulesCopied ? 'Storage Rules কপি হয়েছে ✓' : 'storage.rules কপি করুন'}
              </button>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-[#D5CCC3] leading-relaxed">
              <li>
                <strong>Storage বাকেট তৈরি:</strong> Firebase Console → Storage → <em>Get Started</em>-এ গিয়ে{' '}
                <code className="font-mono text-amber-200">{firebaseMeta.storageBucket}</code> বাকেট চালু করে Rules ট্যাবে উপরের <code className="font-mono">storage.rules</code> পেস্ট করুন।
              </li>
              <li>
                <strong>কাস্টম ডোমেইন অনুমোদন:</strong> আপনার ডোমেইন যুক্ত করার পর Firebase Console → Authentication → Settings →{' '}
                <em>Authorized domains</em>-এ ডোমেইনটি যোগ করুন যাতে সব ব্রাউজারে Google লগইন কাজ করে।
              </li>
              <li>
                <strong>সার্ভার এনভায়রনমেন্ট:</strong> প্রোডাকশন হোস্টিং-এ{' '}
                <code className="font-mono text-emerald-300">OWNER_ADMIN_EMAILS</code> এবং <code className="font-mono text-emerald-300">GEMINI_API_KEY</code> সেট রাখুন।
              </li>
            </ol>
          </div>
        </div>
      )}

      {/* TAB 6: CUSTOMER DATA & ORDER RECORDS (OWNER / ADMIN ONLY) */}
      {effectiveTab === 'users_orders' && isOwnerAdmin && (() => {
        const listenerUsers = allUsers.filter((u) => u.role !== 'admin');
        const verifiedOrders = allOrders.filter((o) => o.status === 'VERIFIED');
        const totalRevenue = verifiedOrders.reduce((sum, o) => sum + (o.amountInr || 0), 0);

        const q = customerSearch.trim().toLowerCase();
        const filteredUsers = allUsers.filter((u) => {
          if (!q) return true;
          return (
            u.name.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            u.id.toLowerCase().includes(q)
          );
        });

        const handleExportCustomersCsv = () => {
          const header = ['Customer ID', 'Name', 'Email', 'Role', 'Language', 'Purchased Stories', 'Verified Orders', 'Total Spent INR'];
          const rows = allUsers.map((u) => {
            const userVerifiedOrders = verifiedOrders.filter((o) => o.userId === u.id);
            const spent = userVerifiedOrders.reduce((sum, o) => sum + (o.amountInr || 0), 0);
            const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
            return [
              esc(u.id),
              esc(u.name),
              esc(u.email),
              esc(u.role),
              esc(u.preferredLanguage === 'hi' ? 'Hindi' : 'Bengali'),
              esc(u.purchasedStoryIds.length),
              esc(userVerifiedOrders.length),
              esc(spent),
            ].join(',');
          });
          const csv = [header.join(','), ...rows].join('\n');
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `goppo-kahini-customers-${Date.now()}.csv`;
          a.click();
          URL.revokeObjectURL(url);
          setStatusBanner('কাস্টমার ডেটা CSV ফাইল ডাউনলোড সম্পন্ন হয়েছে!');
        };

        return (
          <div className="space-y-6">
            {/* Customer Analytics KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="p-4 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-1">
                <span className="text-xs text-[#A69E95]">মোট কাস্টমার / শ্রোতা</span>
                <p className="font-mono-num text-2xl font-bold text-[#F5F2EB]">{listenerUsers.length}</p>
              </div>
              <div className="p-4 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-1">
                <span className="text-xs text-[#A69E95]">সকল নিবন্ধিত অ্যাকাউন্ট</span>
                <p className="font-mono-num text-2xl font-bold text-[#F5F2EB]">{allUsers.length}</p>
              </div>
              <div className="p-4 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-1">
                <span className="text-xs text-[#A69E95]">সফল টিকিট অর্ডার</span>
                <p className="font-mono-num text-2xl font-bold text-emerald-400">{verifiedOrders.length}</p>
              </div>
              <div className="p-4 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-1">
                <span className="text-xs text-[#A69E95]">মোট যাচাইকৃত আয়</span>
                <p className="font-mono-num text-2xl font-bold text-[#EF4444]">₹{totalRevenue}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Registered Customer Directory */}
              <div className="lg:col-span-7 p-5 sm:p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
                  <div>
                    <h2 className="font-editorial text-lg font-bold text-[#F5F2EB]">
                      নিবন্ধিত কাস্টমার ডেটাবেস ({filteredUsers.length})
                    </h2>
                    <p className="text-xs text-[#A69E95]">
                      গ্রাহকের নাম, ইমেইল, ভাষা, কেনা গল্প ও খরচের সম্পূর্ণ তথ্য
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleManualSyncCustomers}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-[#F5F2EB] cursor-pointer disabled:opacity-50"
                      title="ফায়ারবেস ডেটাবেস থেকে সব কাস্টমার ও অর্ডার সিঙ্ক করুন"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 text-emerald-400 ${busy ? 'animate-spin' : ''}`} />
                      <span>ফায়ারবেস থেকে সিঙ্ক</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCustomersCsv}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-[#F5F2EB] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5 text-[#EF4444]" />
                      <span>CSV এক্সপোর্ট</span>
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A69E95]" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="কাস্টমারের নাম বা ইমেইল দিয়ে খুঁজুন..."
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#0B090E] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                  />
                </div>

                <div className="divide-y divide-white/[0.05] max-h-[420px] overflow-y-auto pr-1 text-xs">
                  {filteredUsers.length === 0 ? (
                    <p className="text-xs text-[#A69E95] py-6 text-center">
                      কোনো কাস্টমার তথ্য পাওয়া যায়নি।
                    </p>
                  ) : (
                    filteredUsers.map((u) => {
                      const userOrders = allOrders.filter((o) => o.userId === u.id);
                      const userSpent = userOrders
                        .filter((o) => o.status === 'VERIFIED')
                        .reduce((sum, o) => sum + (o.amountInr || 0), 0);
                      const purchasedTitles = u.purchasedStoryIds
                        .map((sid) => stories.find((s) => s.id === sid)?.title || sid)
                        .slice(0, 3);

                      return (
                        <div key={u.id} className="py-3.5 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-bold text-sm text-[#F5F2EB] truncate">{u.name}</span>
                              <span className="text-[10px] px-2 py-0.5 rounded bg-white/[0.06] text-[#D1C5C5] font-mono">
                                {u.preferredLanguage === 'hi' ? 'हिंदी' : 'বাংলা'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono-num text-xs font-semibold text-emerald-400">
                                ₹{userSpent}
                              </span>
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded font-mono ${
                                  u.role === 'admin'
                                    ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                                    : 'bg-white/[0.06] text-[#A69E95]'
                                }`}
                              >
                                {u.role}
                              </span>
                            </div>
                          </div>
                          <p className="text-[#C8BFB5] font-mono">{u.email}</p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#9E968F]">
                            <span>কেনা টিকিট: {u.purchasedStoryIds.length}</span>
                            <span>·</span>
                            <span>মোট অর্ডার: {userOrders.length}</span>
                            <span>·</span>
                            <span className="font-mono text-[#7D7670]">ID: {u.id}</span>
                          </div>
                          {purchasedTitles.length > 0 && (
                            <p className="text-[11px] text-red-300/90 truncate">
                              গল্প: {purchasedTitles.join(', ')}
                              {u.purchasedStoryIds.length > 3 ? ` (+${u.purchasedStoryIds.length - 3})` : ''}
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Order & Ticket Transactions */}
              <div className="lg:col-span-5 p-5 sm:p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-4">
                <h2 className="font-editorial text-lg font-bold text-[#F5F2EB] border-b border-white/[0.06] pb-3">
                  অর্ডার ও টিকিট লেনদেন হিস্ট্রি ({allOrders.length})
                </h2>
                <div className="divide-y divide-white/[0.04] max-h-[460px] overflow-y-auto pr-1">
                  {allOrders.length === 0 ? (
                    <p className="text-xs text-[#A69E95] py-6 text-center">
                      এখনো কোনো টিকিট বিক্রির রেকর্ড নেই।
                    </p>
                  ) : (
                    allOrders.map((ord) => {
                      const buyer = allUsers.find((u) => u.id === ord.userId);
                      return (
                        <div key={ord.orderId} className="py-3 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-bold text-[#F5F2EB] truncate">{ord.itemTitle}</p>
                            {buyer && (
                              <p className="text-[11px] text-[#C8BFB5] truncate">
                                {buyer.name} ({buyer.email})
                              </p>
                            )}
                            <p className="font-mono text-[11px] text-[#A69E95]">
                              {ord.orderId} · {new Date(ord.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono font-bold text-red-400">₹{ord.amountInr}</p>
                            <span
                              className={`text-[10px] font-bold ${
                                ord.status === 'VERIFIED'
                                  ? 'text-emerald-400'
                                  : ord.status === 'FAILED'
                                  ? 'text-red-400'
                                  : 'text-[#A69E95]'
                              }`}
                            >
                              {ord.status}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {effectiveTab === 'affiliate_management' && isOwnerAdmin && (
        <AdminAffiliatePanel language={language} onChangeLanguage={onChangeLanguage} authToken={authToken} />
      )}
    </div>
  );
};
