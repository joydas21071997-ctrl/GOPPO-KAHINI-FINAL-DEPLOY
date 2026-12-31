import React, { useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, Database, Download, Edit3, ExternalLink, Film, Flame, Key, Languages, Mic, MicOff, Music, Pause, Play, Plus, RefreshCw, Save, Search, Shield, Sparkles, Star, ToggleLeft, ToggleRight, Trash2, Upload, Video, Volume2, Wand2, X, Globe, Megaphone, Laptop, Smartphone, Send, Eye, Bell, FileText, RotateCcw, AlertTriangle, Cloud, Loader2 } from 'lucide-react';
import { sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signInWithRedirect, signOut } from 'firebase/auth';
import { auth, db, getFirebasePublicMeta, googleProvider, isFirebaseConfigured, isFirebaseStorageConfigured, requestAndGenerateFcmToken, uploadMediaFileToFirebaseStorage } from '../firebase';
import { collection, getDocs, doc, getDoc } from 'firebase/firestore';
import { deleteEditorFromFirestore, deleteStoryFromFirestore, ensureBootstrappedAdminDoc, fetchDraftAdsFromFirestore, fetchFirestoreDiagnostics, fetchPublishedAdsFromFirestore, formatFirebaseAuthError, hydrateClientUserFromFirestore, isEmbeddedIframe, publishAdSettingsToFirestore, saveAdDraftToFirestore, saveFcmTokenToFirestore, syncCategoryToFirestore, syncEditorToFirestore, syncFullCatalogToFirestore, syncPaymentGatewaySettingToFirestore, syncStoryToFirestore, syncUserAccountToFirestore } from '../services/firestoreService';
import type { AccessPolicy, AdminPermission, AdPageKey, AdSettings, AdSlotKey, AdTypeKey, CategoryConfig, ContentCategory, EditorGrant, Episode, Language, OrderRecord, PublicationStatus, StoryItem, UserProfile } from '../types/content';
import { createDefaultAdSettings, normalizeAdSettings } from '../utils/adConfig';
import { getStoryPath } from '../utils/routes';
import { INITIAL_STORIES } from '../../server/catalogSeed';
import { ArtworkImage } from './ArtworkImage';
import { AdminAffiliatePanel } from './AdminAffiliatePanel';
const DEMO_STORY_IDS = new Set(INITIAL_STORIES.map(s => s.id));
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
const getEditorPermissionLabels = (language: 'bn' | 'hi' | 'en'): Array<{
  key: AdminPermission;
  label: string;
  desc: string;
}> => [{
  key: 'manage_stories',
  label: "\u0997\u09B2\u09CD\u09AA \u09A4\u09C8\u09B0\u09BF \u0993 \u098F\u09A1\u09BF\u099F",
  desc: "\u09A8\u09A4\u09C1\u09A8 \u0997\u09B2\u09CD\u09AA \u09AA\u09CD\u09B0\u0995\u09BE\u09B6, \u09B8\u09AE\u09CD\u09AA\u09BE\u09A6\u09A8\u09BE \u0993 \u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09BE\u09B0 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF"
}, {
  key: 'manage_media',
  label: "\u0985\u09A1\u09BF\u0993/\u09AD\u09BF\u09A1\u09BF\u0993 \u0986\u09AA\u09B2\u09CB\u09A1",
  desc: "\u0985\u09A1\u09BF\u0993, \u09AD\u09BF\u09A1\u09BF\u0993, \u09AA\u09CB\u09B8\u09CD\u099F\u09BE\u09B0 \u098F\u09AC\u0982 \u09AD\u09DF\u09C7\u09B8 \u09B0\u09C7\u0995\u09B0\u09CD\u09A1\u09BF\u0982 \u0986\u09AA\u09B2\u09CB\u09A1"
}, {
  key: 'manage_hero',
  label: language === "en" ? "Homepage Hero (\"In Progress\")" : "\u09B9\u09CB\u09AE\u09AA\u09C7\u099C \u09B9\u09BF\u09B0\u09CB (\"\u099A\u09B2\u099B\u09C7\")",
  desc: "\u09AA\u09CD\u09B0\u09A5\u09AE \u09AA\u09C7\u099C\u09C7\u09B0 \u09AA\u09CD\u09B0\u09A7\u09BE\u09A8 \u09AC\u09CD\u09AF\u09BE\u09A8\u09BE\u09B0\u09C7 \u0997\u09B2\u09CD\u09AA \u09AA\u09B0\u09BF\u09AC\u09B0\u09CD\u09A4\u09A8"
}, {
  key: 'translate_stories',
  label: "\u09B9\u09BF\u09A8\u09CD\u09A6\u09BF \u0985\u09A8\u09C1\u09AC\u09BE\u09A6 (AI)",
  desc: "\u09E7-\u0995\u09CD\u09B2\u09BF\u0995\u09C7 \u09AC\u09BE\u0982\u09B2\u09BE \u09A5\u09C7\u0995\u09C7 \u09B9\u09BF\u09A8\u09CD\u09A6\u09BF\u09A4\u09C7 \u0985\u09A8\u09C1\u09AC\u09BE\u09A6 \u099F\u09C1\u09B2 \u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0"
}, {
  key: 'manage_categories',
  label: "\u0995\u09CD\u09AF\u09BE\u099F\u09BE\u0997\u09B0\u09BF \u09A6\u09C3\u09B6\u09CD\u09AF\u09AE\u09BE\u09A8\u09A4\u09BE",
  desc: "\u0985\u09A1\u09BF\u0993, \u0985\u09CD\u09AF\u09BE\u09A8\u09BF\u09AE\u09C7\u09B6\u09A8 \u0993 \u09AB\u09BF\u09B2\u09CD\u09AE \u0995\u09CD\u09AF\u09BE\u099F\u09BE\u0997\u09B0\u09BF \u099F\u0997\u09B2 \u0995\u09B0\u09BE"
}];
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
const ARTWORK_PRESETS = [{
  key: 'bn_hero_zamindar',
  label: 'Bengali Zamindar Mansion (16:9 / Cover)'
}, {
  key: 'bn_cover_salbon',
  label: 'Bengali Sal Forest Lantern (3:4)'
}, {
  key: 'bn_cover_mandir',
  label: 'Bengali Terracotta Temple (3:4)'
}, {
  key: 'bn_cover_nouka',
  label: 'Bengali Foggy River Boat (3:4)'
}, {
  key: 'hi_hero_ghat',
  label: 'Hindi Banaras River Ghat (16:9 / Cover)'
}, {
  key: 'hi_cover_haveli',
  label: 'Hindi Sandstone Haveli (3:4)'
}, {
  key: 'hi_cover_train',
  label: 'Hindi Hill Station Night Train (3:4)'
}, {
  key: 'hi_cover_deodar',
  label: 'Hindi Deodar Forest Bungalow (3:4)'
}];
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
  onSwitchToLiveSite
}) => {
  // Tabs: 'catalog' | 'create_edit' | 'audio_recorder' | 'platform_settings' | 'ad_management' | 'firebase_hub' | 'users_orders' | 'editors_rbac' | 'affiliate_management'
  const [activeTab, setActiveTab] = useState<'catalog' | 'create_edit' | 'audio_recorder' | 'platform_settings' | 'ad_management' | 'firebase_hub' | 'users_orders' | 'editors_rbac' | 'affiliate_management'>('catalog');
  const [adConfig, setAdConfig] = useState<AdSettings>(() => adSettings ? normalizeAdSettings({
    ...adSettings,
    status: 'draft'
  }, 'draft') : createDefaultAdSettings('draft'));
  const [publishedAdSnapshot, setPublishedAdSnapshot] = useState<AdSettings>(() => adSettings ? normalizeAdSettings(adSettings, 'published') : createDefaultAdSettings('published'));
  const [adFirestoreLiveStatus, setAdFirestoreLiveStatus] = useState<'checking' | 'synced' | 'missing' | 'error'>('checking');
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
  const [editorPermSelection, setEditorPermSelection] = useState<AdminPermission[]>(['manage_stories', 'manage_media']);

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
  const [episodes, setEpisodes] = useState<Array<{
    id: string;
    title: string;
    durationLabel: string;
    audioUrl?: string;
    videoUrl?: string;
    storagePath?: string;
    mediaType?: 'audio' | 'video';
    isFree?: boolean;
    synopsis: string;
  }>>([{
    id: 'ep-1',
    title: "\u09AA\u09B0\u09CD\u09AC \u09E7: \u09B8\u09C2\u099A\u09A8\u09BE",
    durationLabel: '14:30',
    isFree: true,
    synopsis: ''
  }]);

  // Payment Gateway (Cashfree / Razorpay) Config State
  const [pgProvider, setPgProvider] = useState<'cashfree' | 'razorpay' | 'sandbox'>('cashfree');
  const [pgKeyId, setPgKeyId] = useState('');
  const [pgKeySecret, setPgKeySecret] = useState('');
  const [pgWebhookSecret, setPgWebhookSecret] = useState('');
  const [pgEnabled, setPgEnabled] = useState(true);
  const handleSavePaymentGateway = async () => {
    const fbUser = auth?.currentUser;
    if (!fbUser) {
      setStatusBanner("\u09B8\u09C7\u09B6\u09A8 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 Google-\u098F \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964");
      return;
    }
    setBusy(true);
    try {
      await syncPaymentGatewaySettingToFirestore({
        provider: pgProvider,
        enabled: pgEnabled,
        keyId: pgKeyId,
        keySecret: pgKeySecret,
        webhookSecret: pgWebhookSecret
      });
      const idToken = await fbUser.getIdToken().catch(() => '');
      if (idToken) {
        await fetch('/api/admin/settings', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`
          },
          body: JSON.stringify({
            paymentGateway: {
              provider: pgProvider,
              enabled: pgEnabled,
              keyId: pgKeyId.trim(),
              keySecret: pgKeySecret.trim(),
              webhookSecret: pgWebhookSecret.trim()
            }
          })
        }).catch(() => null);
      }
      setStatusBanner("\u09AA\u09C7\u09AE\u09C7\u09A8\u09CD\u099F \u0997\u09C7\u099F\u0993\u09AF\u09BC\u09C7 (Cashfree / Razorpay) \u098F\u09AA\u09BF\u0986\u0987 \u09B8\u09AB\u09B2\u09AD\u09BE\u09AC\u09C7 \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09BF\u09A4 \u0993 \u09B8\u0995\u09CD\u09B0\u09BF\u09DF \u09B9\u09DF\u09C7\u099B\u09C7!");
    } catch (err) {
      console.error('Payment gateway direct save error:', err);
      setStatusBanner(language === 'en' ? `Error: ${err instanceof Error ? err.message : String(err)}` : `ত্রুটি: ${err instanceof Error ? err.message : String(err)}`);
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
  const [uploadTargetNotes, setUploadTargetNotes] = useState<Record<string, {
    ok: boolean;
    warning?: string;
    text: string;
  }>>({});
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
  const [pushTitle, setPushTitle] = useState("\u09A8\u09A4\u09C1\u09A8 \u0997\u09B2\u09CD\u09AA \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4 \u09B9\u09AF\u09BC\u09C7\u099B\u09C7 \u2014 Goppo Kahini");
  const [pushBody, setPushBody] = useState("\u0986\u09AE\u09BE\u09A6\u09C7\u09B0 \u09A8\u09A4\u09C1\u09A8 \u0985\u09A1\u09BF\u0993 \u0997\u09B2\u09CD\u09AA\u099F\u09BF \u098F\u0996\u09A8\u0987 \u09B6\u09C1\u09A8\u09C1\u09A8\u0964");
  const [pushTargetEmail, setPushTargetEmail] = useState('');
  const [pushTargetUid, setPushTargetUid] = useState('');
  const [pushLink, setPushLink] = useState('/');
  const [pushImageUrl, setPushImageUrl] = useState('');
  const [pushStoryId, setPushStoryId] = useState('');
  const [pushSelectedStoryId, setPushSelectedStoryId] = useState('');
  const [pushTargetLanguage, setPushTargetLanguage] = useState<'all' | 'bn' | 'hi'>('all');
  const [notifySubscribersOnPublish, setNotifySubscribersOnPublish] = useState<boolean>(true);
  const [publishNotifyTargetLang, setPublishNotifyTargetLang] = useState<'all' | 'bn' | 'hi'>('all');
  const [pushTokenSummary, setPushTokenSummary] = useState<Array<{
    uid: string;
    tokenId: string;
    tokenPreview: string;
    platform: string;
    language?: Language;
    updatedAt: string;
  }>>([]);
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
    const urlsToAuthorize = [customArtworkUrl || '', trailerAudioUrl, trailerVideoUrl, ...episodes.flatMap(ep => [ep.audioUrl || '', ep.videoUrl || ''])].filter(u => typeof u === 'string' && u.startsWith('/api/uploads/') && !u.includes('mt=')).map(u => u.split('?')[0]);
    const missing = Array.from(new Set(urlsToAuthorize)).filter(u => !previewUrls[u]);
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
            Authorization: `Bearer ${activeToken}`
          },
          body: JSON.stringify({
            fileName
          })
        }).then(r => r.ok ? r.json() : null).then(data => {
          if (!cancelled && data?.streamUrl) {
            setPreviewUrls(prev => ({
              ...prev,
              [cleanUrl]: data.streamUrl
            }));
          }
        }).catch(() => {});
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authToken, customArtworkUrl, trailerAudioUrl, trailerVideoUrl, episodes]);

  // Live Firebase Config Metadata
  const firebaseMeta = getFirebasePublicMeta();
  const isOwnerAdmin = user?.role === 'admin';
  const isAuthorizedStaff = user?.role === 'admin' || user?.role === 'editor' && (user.permissions?.length || 0) > 0;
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
            email = privateSnap.data().email as string || '';
          }
        } catch {
          // Rule or network fallback
        }

        // Try reading entitlements for purchased story IDs
        const purchasedStoryIds: string[] = [];
        try {
          const entSnap = await getDocs(collection(db, 'users', uid, 'entitlements'));
          entSnap.forEach(ed => {
            if (ed.id) purchasedStoryIds.push(ed.id);
          });
        } catch {
          // Rule or network fallback
        }
        const role = uData.role === 'admin' ? 'admin' : uData.role === 'editor' ? 'editor' : 'listener';
        firestoreUsers.push({
          id: uid,
          firebaseUid: uid,
          name: uData.name as string || (email ? email.split('@')[0] : 'Goppo Kahini Listener'),
          email: email || `${uData.name || 'user'}@firebase`,
          role,
          preferredLanguage: (uData.preferredLanguage === 'hi' ? 'hi' : uData.preferredLanguage === 'en' ? 'en' : 'bn') as Language,
          purchasedStoryIds,
          storyEntitlements: {},
          membership: {
            planId: 'npass_monthly_9',
            priceInr: 9,
            status: 'INACTIVE'
          }
        });
      }

      // Query orders from Firestore
      const firestoreOrders: OrderRecord[] = [];
      try {
        const ordersSnap = await getDocs(collection(db, 'orders'));
        ordersSnap.forEach(oDoc => {
          const oData = oDoc.data();
          firestoreOrders.push({
            orderId: oDoc.id,
            userId: oData.userId as string || '',
            itemType: oData.itemType as any || 'story_ticket',
            storyId: oData.storyId as string | undefined,
            itemTitle: oData.itemTitle as string || ("\u0985\u09A1\u09BF\u0993 \u0995\u09BE\u09B9\u09BF\u09A8\u09C0 \u099F\u09BF\u0995\u09BF\u099F"),
            language: oData.language as Language || 'bn',
            amountInr: Number(oData.amountInr) || 9,
            paymentMethod: oData.paymentMethod as any || 'upi',
            status: oData.status as any || 'VERIFIED',
            createdAt: oData.createdAt && typeof (oData.createdAt as any).toDate === 'function' ? (oData.createdAt as any).toDate().toISOString() : String(oData.createdAt || new Date().toISOString())
          });
        });
      } catch {
        // Orders collection empty or fallback
      }

      // Merge Firestore users with current allUsers state
      if (firestoreUsers.length > 0) {
        setAllUsers(prevUsers => {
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
                purchasedStoryIds: Array.from(new Set([...existing.purchasedStoryIds, ...fu.purchasedStoryIds]))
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
        setAllOrders(prevOrders => {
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
        orderCount: firestoreOrders.length
      };
    } catch {
      return null;
    }
  };
  const handleManualSyncCustomers = async () => {
    setBusy(true);
    setStatusBanner("\u09AB\u09BE\u09AF\u09BC\u09BE\u09B0\u09AC\u09C7\u09B8 \u09A1\u09C7\u099F\u09BE\u09AC\u09C7\u09B8 \u09A5\u09C7\u0995\u09C7 \u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 \u0993 \u0985\u09B0\u09CD\u09A1\u09BE\u09B0 \u09B8\u09BF\u0999\u09CD\u0995 \u09B9\u099A\u09CD\u099B\u09C7...");
    try {
      const res = await syncCustomersAndOrdersFromFirestore();
      if (res && res.userCount > 0) {
        setStatusBanner(language === 'en' ? `Success! Synced ${res.userCount} customers and ${res.orderCount} orders from Firebase.` : `সফল! ফায়ারবেস থেকে ${res.userCount} জন কাস্টমার ও ${res.orderCount}টি অর্ডার সিঙ্ক সম্পন্ন হয়েছে।`);
      } else {
        setStatusBanner("\u09AB\u09BE\u09AF\u09BC\u09BE\u09B0\u09AC\u09C7\u09B8 \u09A1\u09C7\u099F\u09BE\u09AC\u09C7\u09B8 \u09B8\u09BF\u0999\u09CD\u0995 \u09B8\u09AE\u09CD\u09AA\u09A8\u09CD\u09A8 \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
      }
    } catch (err) {
      setStatusBanner(err instanceof Error ? (language === 'en' ? `Sync failed: ${err.message}` : `সিঙ্ক ব্যর্থ: ${err.message}`) : (language === 'en' ? 'Sync failed.' : "\u09B8\u09BF\u0999\u09CD\u0995 \u09AC\u09CD\u09AF\u09B0\u09CD\u09A5 \u09B9\u09DF\u09C7\u099B\u09C7\u0964"));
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
        headers: token ? {
          Authorization: `Bearer ${token}`
        } : {}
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
          storiesSnap.forEach(d => loadedStories.push(d.data() as StoryItem));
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
          editorsSnap.forEach(d => loadedEditors.push(d.data() as EditorGrant));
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
        const [draftFromFs, pubFromFs] = await Promise.all([fetchDraftAdsFromFirestore(), fetchPublishedAdsFromFirestore()]);
        if (pubFromFs) {
          setAdFirestoreLiveStatus('synced');
        } else {
          setAdFirestoreLiveStatus('missing');
        }
        const fsPubTime = pubFromFs?.publishedAt ? Date.parse(pubFromFs.publishedAt) : 0;
        const apiPubTime = apiPublished?.publishedAt ? Date.parse(apiPublished.publishedAt) : 0;
        const chosenPublished = pubFromFs && (!apiPublished || fsPubTime >= apiPubTime || pubFromFs.version >= apiPublished.version) ? pubFromFs : apiPublished;
        if (chosenPublished) {
          setPublishedAdSnapshot(chosenPublished);
        }
        const fsDraftTime = draftFromFs?.updatedAt ? Date.parse(draftFromFs.updatedAt) : 0;
        const apiDraftTime = apiDraft?.updatedAt ? Date.parse(apiDraft.updatedAt) : 0;
        const chosenDraft = draftFromFs && (!apiDraft || fsDraftTime >= apiDraftTime || draftFromFs.version >= apiDraft.version) ? draftFromFs : apiDraft || (chosenPublished ? normalizeAdSettings({
          ...chosenPublished,
          status: 'draft'
        }, 'draft') : null);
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
      let savedDraft = normalizeAdSettings({
        ...adConfig,
        status: 'draft',
        updatedAt: new Date().toISOString()
      }, 'draft');
      let serverSyncedFirestore = false;
      if (authToken) {
        try {
          const res = await fetch('/api/admin/ads/draft', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`
            },
            body: JSON.stringify(savedDraft)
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
      setStatusBanner(language === "en" ? "The draft of the ad has been saved securely! Click on the \"Publish\" button to go live." : "\u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8\u09C7\u09B0 \u0996\u09B8\u09DC\u09BE (Draft) \u09A8\u09BF\u09B0\u09BE\u09AA\u09A6\u09C7 \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09BF\u09A4 \u09B9\u09DF\u09C7\u099B\u09C7! \u09B2\u09BE\u0987\u09AD \u0995\u09B0\u09A4\u09C7 \"\u09AA\u09CD\u09B0\u0995\u09BE\u09B6 \u0995\u09B0\u09C1\u09A8\" \u09AC\u09BE\u099F\u09A8\u09C7 \u0995\u09CD\u09B2\u09BF\u0995 \u0995\u09B0\u09C1\u09A8\u0964");
    } catch (err) {
      setStatusBanner(err instanceof Error ? (language === 'en' ? `Draft save error: ${err.message.slice(0, 160)}` : `খসড়া সংরক্ষণ ত্রুটি: ${err.message.slice(0, 160)}`) : (language === 'en' ? 'Draft save error.' : "খসড়া সংরক্ষণ করতে ত্রুটি হয়েছে।"));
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
        updatedAt: new Date().toISOString()
      };
      let serverSyncedFirestore = false;
      if (authToken) {
        try {
          const res = await fetch('/api/admin/ads/publish', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`
            },
            body: JSON.stringify({
              ...targetConfig,
              version: Math.max(publishedAdSnapshot.version || 0, targetConfig.version || 0)
            })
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
            version: Math.max(publishedAdSnapshot.version || 0, targetConfig.version || 0)
          });
        }
        const verifiedRemote = await fetchPublishedAdsFromFirestore();
        if (verifiedRemote) {
          nextPublished = verifiedRemote;
          setAdFirestoreLiveStatus('synced');
        } else {
          setAdFirestoreLiveStatus('missing');
          throw new Error("Firestore-\u098F \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09A8\u09BE \u09AF\u09BE\u099A\u09BE\u0987 \u0995\u09B0\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u09AA\u09C1\u09A8\u09B0\u09BE\u09DF \u09B2\u0997\u0987\u09A8 \u0995\u09B0\u09C7 \u099A\u09C7\u09B7\u09CD\u099F\u09BE \u0995\u09B0\u09C1\u09A8\u0964");
        }
      }
      try {
        localStorage.setItem('goppo_kahini_ads', JSON.stringify(nextPublished));
      } catch {}
      setPublishedAdSnapshot(nextPublished);
      setAdConfig(normalizeAdSettings({
        ...nextPublished,
        status: 'draft'
      }, 'draft'));
      if (onAdSettingsUpdated) {
        onAdSettingsUpdated(nextPublished);
      }
      setStatusBanner(nextPublished.enabled ? (language === 'en' ? `Ad settings (v${nextPublished.version}) published successfully to Firestore and website/PWA!` : `বিজ্ঞাপন সেটিংস (v${nextPublished.version}) সফলভাবে Firestore ও ওয়েবসাইট/PWA-তে লাইভ হয়েছে!`) : (language === 'en' ? `All ads disabled and published to website and PWA (v${nextPublished.version}).` : `সমস্ত বিজ্ঞাপন ওয়েবসাইট ও PWA থেকে বন্ধ (Disable) করে প্রকাশ করা হয়েছে (v${nextPublished.version})।`));
    } catch (err) {
      setStatusBanner(err instanceof Error ? (language === 'en' ? `Ad publish error: ${err.message.slice(0, 180)}` : `বিজ্ঞাপন প্রকাশ করতে ত্রুটি: ${err.message.slice(0, 180)}`) : (language === 'en' ? 'Ad publish error.' : "বিজ্ঞাপন প্রকাশ করতে ত্রুটি হয়েছে।"));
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
      const isErrorOrWarning = /(Error|Failed|Warning|Permission|Network|Problem|ত্রুটি|ব্যর্থ|সতর্কতা|পারমিশন|নেটওয়ার্ক|সমস্যা)/i.test(statusBanner);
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
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({})
      });
      const ct = authRes.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const authData = await authRes.json();
        if (!authRes.ok) {
          setAuthError(authData.error || ("\u09AA\u09CD\u09B0\u09AE\u09BE\u09A3\u09C0\u0995\u09B0\u09A3 \u09AC\u09CD\u09AF\u09B0\u09CD\u09A5 \u09B9\u09DF\u09C7\u099B\u09C7\u0964"));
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
      setAuthError("\u09AA\u09CD\u09B0\u09AE\u09BE\u09A3\u09C0\u0995\u09B0\u09A3 \u09AC\u09CD\u09AF\u09B0\u09CD\u09A5 \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
      return;
    }
    const isStaff = verifiedUser.role === 'admin' || verifiedUser.role === 'editor' && (verifiedUser.permissions?.length || 0) > 0;
    if (!isStaff) {
      setAuthError("\u098F\u0987 \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F\u099F\u09BF \u0985\u09CD\u09AF\u09BE\u09A1\u09AE\u09BF\u09A8 \u09AC\u09BE \u098F\u09A1\u09BF\u099F\u09B0 \u09B9\u09BF\u09B8\u09C7\u09AC\u09C7 \u0985\u09A8\u09C1\u09AE\u09CB\u09A6\u09BF\u09A4 \u09A8\u09DF\u0964 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u0985\u09A8\u09C1\u09AE\u09CB\u09A6\u09BF\u09A4 Owner/Admin \u0985\u09A5\u09AC\u09BE Editor \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F \u09A6\u09BF\u09DF\u09C7 \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964");
      return;
    }
    await fetchOverview(idToken);
    if (onAdminLoginSuccess) {
      onAdminLoginSuccess({
        token: idToken,
        user: verifiedUser,
        stories: stories,
        categories: categories
      });
    }
    setStatusBanner(verifiedUser.role === 'admin' ? "Firebase \u09AD\u09C7\u09B0\u09BF\u09AB\u09BE\u0987\u09A1 Owner/Admin \u09B8\u09C7\u09B6\u09A8 \u09B8\u0995\u09CD\u09B0\u09BF\u09DF \u09B9\u09DF\u09C7\u099B\u09C7!" : "Firebase \u09AD\u09C7\u09B0\u09BF\u09AB\u09BE\u0987\u09A1 Editor \u09B8\u09C7\u09B6\u09A8 \u09B8\u0995\u09CD\u09B0\u09BF\u09DF \u09B9\u09DF\u09C7\u099B\u09C7!");
  };
  const handleFirebaseGoogleLogin = async () => {
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      setAuthError("Firebase \u09B8\u0982\u09AF\u09CB\u0997 \u09AC\u09B0\u09CD\u09A4\u09AE\u09BE\u09A8\u09C7 \u09A1\u09BF\u09B8\u09C7\u09AC\u09C7\u09B2 \u0995\u09B0\u09BE \u0986\u099B\u09C7\u0964 \u09A8\u09A4\u09C1\u09A8 Firebase \u09AA\u09CD\u09B0\u09CB\u099C\u09C7\u0995\u09CD\u099F \u09AF\u09C1\u0995\u09CD\u09A4 \u0995\u09B0\u09BE\u09B0 \u09AA\u09B0 \u09B8\u09BE\u0987\u09A8-\u0987\u09A8 \u099A\u09BE\u09B2\u09C1 \u09B9\u09AC\u09C7\u0964");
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
      setAuthError("\u09AA\u09BE\u09B8\u0993\u09DF\u09BE\u09B0\u09CD\u09A1 \u09B0\u09BF\u09B8\u09C7\u099F \u0995\u09B0\u09A4\u09C7 \u0989\u09AA\u09B0\u09C7 \u0986\u09AA\u09A8\u09BE\u09B0 \u0985\u09A8\u09C1\u09AE\u09CB\u09A6\u09BF\u09A4 \u0987\u09AE\u09C7\u0987\u09B2 \u09B2\u09BF\u0996\u09C1\u09A8\u0964");
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, trimmed);
      setAuthNotice("\u09AA\u09BE\u09B8\u0993\u09DF\u09BE\u09B0\u09CD\u09A1 \u09B0\u09BF\u09B8\u09C7\u099F \u0995\u09B0\u09BE\u09B0 \u09B2\u09BF\u0982\u0995 \u0986\u09AA\u09A8\u09BE\u09B0 \u0987\u09AE\u09C7\u0987\u09B2\u09C7 \u09AA\u09BE\u09A0\u09BE\u09A8\u09CB \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err, 'bn').message);
    } finally {
      setBusy(false);
    }
  };
  const handleFirebaseEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFirebaseConfigured || !auth) {
      setAuthError("Firebase \u09B8\u0982\u09AF\u09CB\u0997 \u09AC\u09B0\u09CD\u09A4\u09AE\u09BE\u09A8\u09C7 \u09A1\u09BF\u09B8\u09C7\u09AC\u09C7\u09B2 \u0995\u09B0\u09BE \u0986\u099B\u09C7\u0964 \u09A8\u09A4\u09C1\u09A8 Firebase \u09AA\u09CD\u09B0\u09CB\u099C\u09C7\u0995\u09CD\u099F \u09AF\u09C1\u0995\u09CD\u09A4 \u0995\u09B0\u09BE\u09B0 \u09AA\u09B0 \u09B8\u09BE\u0987\u09A8-\u0987\u09A8 \u099A\u09BE\u09B2\u09C1 \u09B9\u09AC\u09C7\u0964");
      return;
    }
    setAuthError(null);
    setAuthNotice(null);
    if (!authEmail.trim() || !authPassword) {
      setAuthError("\u09AC\u09C8\u09A7 \u0987\u09AE\u09C7\u0987\u09B2 \u098F\u09AC\u0982 \u09AA\u09BE\u09B8\u0993\u09DF\u09BE\u09B0\u09CD\u09A1 \u0989\u09AD\u09DF\u0987 \u09A6\u09BF\u09A8\u0964");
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
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          email: editorEmailInput.trim(),
          name: editorNameInput.trim(),
          uid: editorUidInput.trim() || undefined,
          permissions: editorPermSelection
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner(data.error || ("\u098F\u09A1\u09BF\u099F\u09B0 \u0985\u09A8\u09C1\u09AE\u09CB\u09A6\u09A8 \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3 \u09AC\u09CD\u09AF\u09B0\u09CD\u09A5 \u09B9\u09DF\u09C7\u099B\u09C7\u0964"));
        return;
      }
      setAllEditors(data.editors || []);
      const savedGrant = (data.editors || []).find((ed: EditorGrant) => ed.email.toLowerCase() === editorEmailInput.trim().toLowerCase());
      if (savedGrant?.uid) {
        void syncEditorToFirestore(savedGrant).catch(() => {});
      }
      setEditorEmailInput('');
      setEditorNameInput('');
      setEditorUidInput('');
      setStatusBanner("\u098F\u09A1\u09BF\u099F\u09B0 \u0993 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09B8\u09AB\u09B2\u09AD\u09BE\u09AC\u09C7 \u0986\u09AA\u09A1\u09C7\u099F \u0995\u09B0\u09BE \u09B9\u09DF\u09C7\u099B\u09C7!");
    } catch {
      setStatusBanner("\u098F\u09A1\u09BF\u099F\u09B0 \u0985\u09A8\u09C1\u09AE\u09CB\u09A6\u09A8 \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3\u09C7 \u09A4\u09CD\u09B0\u09C1\u099F\u09BF \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
    } finally {
      setBusy(false);
    }
  };
  const handleRevokeEditor = async (email: string) => {
    if (!authToken || !isOwnerAdmin) return;
    if (!window.confirm(language === 'en' ? `Are you sure you want to remove editor permissions for "${email}"?` : `আপনি কি নিশ্চিতভাবে "${email}"-এর এডিটর অনুমতি বাতিল করতে চান?`)) {
      return;
    }
    const existingGrant = allEditors.find(ed => ed.email.toLowerCase() === email.toLowerCase());
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/editors/${encodeURIComponent(email)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${authToken}`
        }
      });
      const data = await res.json();
      if (res.ok) {
        setAllEditors(data.editors || []);
        if (existingGrant?.uid) {
          void deleteEditorFromFirestore(existingGrant.uid).catch(() => {});
        }
        setStatusBanner("\u098F\u09A1\u09BF\u099F\u09B0 \u0985\u09CD\u09AF\u09BE\u0995\u09CD\u09B8\u09C7\u09B8 \u09B8\u09AB\u09B2\u09AD\u09BE\u09AC\u09C7 \u09AC\u09BE\u09A4\u09BF\u09B2 \u0995\u09B0\u09BE \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
      }
    } catch {
      setStatusBanner("\u0985\u09CD\u09AF\u09BE\u0995\u09CD\u09B8\u09C7\u09B8 \u09AC\u09BE\u09A4\u09BF\u09B2 \u0995\u09B0\u09A4\u09C7 \u09B8\u09AE\u09B8\u09CD\u09AF\u09BE \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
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
    setEpisodes(s.episodes.map((ep, idx) => ({
      id: ep.id,
      title: ep.title,
      durationLabel: ep.durationLabel,
      audioUrl: ep.audioUrl,
      videoUrl: ep.videoUrl,
      storagePath: ep.storagePath,
      mediaType: ep.mediaType || (s.category === 'animation' || s.category === 'films' ? 'video' : 'audio'),
      isFree: idx === 0 || Boolean(ep.isFree),
      synopsis: ep.synopsis || ''
    })));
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
    setStatusBanner("\u0986\u0997\u09C7\u09B0 \u0985\u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u09A1\u09CD\u09B0\u09BE\u09AB\u099F \u09B8\u09AB\u09B2\u09AD\u09BE\u09AC\u09C7 \u09AA\u09C1\u09A8\u09B0\u09C1\u09A6\u09CD\u09A7\u09BE\u09B0 \u0995\u09B0\u09BE \u09B9\u09DF\u09C7\u099B\u09C7\u0964 \u098F\u0996\u09A8 \u0995\u09BE\u099C \u099A\u09BE\u09B2\u09BF\u09DF\u09C7 \u09AF\u09C7\u09A4\u09C7 \u09AC\u09BE \u09B8\u09C7\u09AD \u0995\u09B0\u09A4\u09C7 \u09AA\u09BE\u09B0\u09C7\u09A8\u0964");
  };

  // Auto-backup unsaved new story fields to localStorage so unexpected interruptions never lose work
  useEffect(() => {
    if (editingId || pendingLocalDraft) return;
    const hasMeaningfulInput = Boolean(formTitle.trim() || formSubtitle.trim() || formGenre.trim() || formSynopsis.trim() || formWriter.trim() || formNarrator.trim() || trailerAudioUrl.trim() || trailerVideoUrl.trim() || customArtworkUrl || episodes.some(ep => ep.audioUrl || ep.videoUrl || ep.synopsis.trim()));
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
          episodes
        };
        localStorage.setItem(LOCAL_STORY_DRAFT_KEY, JSON.stringify(payload));
        setLocalDraftSavedAt(now);
      } catch {
        // ignore storage quota errors
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [editingId, pendingLocalDraft, formLanguage, formCategory, formMediaType, formTitle, formSubtitle, formGenre, formSynopsis, formWriter, formNarrator, formCoverArt, customArtworkUrl, formDuration, formPrice, formAccessPolicy, formIsFeaturedHero, trailerAudioUrl, trailerVideoUrl, episodes]);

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
    setEpisodes([{
      id: 'ep-1',
      title: formLanguage === 'bn' ? "\u09AA\u09B0\u09CD\u09AC \u09E7: \u09B8\u09C2\u099A\u09A8\u09BE" : "\u0905\u0927\u094D\u092F\u093E\u092F 1: \u0906\u0930\u0902\u092D",
      durationLabel: '14:30',
      synopsis: '',
      mediaType: initialMediaType,
      isFree: true
    }]);
  };

  // 1-Click Auto Translate to Hindi via Gemini & Intelligent Literary Dictionary
  const handleTranslateToHindi = async () => {
    if (!formTitle && !formGenre && !formSynopsis) {
      setStatusBanner("\u09AA\u09CD\u09B0\u09A5\u09AE\u09C7 \u0985\u09A8\u09CD\u09A4\u09A4 \u098F\u0995\u099F\u09BF \u09B6\u09BF\u09B0\u09CB\u09A8\u09BE\u09AE \u09AC\u09BE \u09AC\u09BF\u09AC\u09B0\u09A3 \u09B2\u09BF\u0996\u09C1\u09A8 \u09AF\u09BE \u09B0\u09C2\u09AA\u09BE\u09A8\u09CD\u09A4\u09B0 \u0995\u09B0\u09A4\u09C7 \u099A\u09BE\u09A8\u0964");
      return;
    }
    setIsTranslating(true);
    setStatusBanner("\u2728 \u09B8\u09CD\u09AC\u09AF\u09BC\u0982\u0995\u09CD\u09B0\u09BF\u09AF\u09BC \u09B9\u09BF\u09A8\u09CD\u09A6\u09BF\u09A4\u09C7 \u09B0\u09C2\u09AA\u09BE\u09A8\u09CD\u09A4\u09B0 \u099A\u09B2\u099B\u09C7...");
    try {
      const res = await fetch('/api/admin/translate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken || ''}`
        },
        body: JSON.stringify({
          title: formTitle,
          subtitle: formSubtitle,
          genre: formGenre,
          synopsis: formSynopsis,
          episodes: episodes.map(e => ({
            title: e.title,
            synopsis: e.synopsis
          }))
        })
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
            setEpisodes(prev => prev.map((ep, idx) => ({
              ...ep,
              title: tr.episodes[idx]?.title || (`अध्याय ${idx + 1}`),
              synopsis: tr.episodes[idx]?.synopsis || ep.synopsis
            })));
          }
          if (formCoverArt.startsWith('bn_')) {
            setFormCoverArt(formCategory === 'animation' ? 'hi_cover_train' : 'hi_cover_haveli');
          }
          setStatusBanner("\u2728 \u09B8\u09AB\u09B2\u09AD\u09BE\u09AC\u09C7 \u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u0997\u09B2\u09CD\u09AA\u099F\u09BF \u0985\u099F\u09CB\u09AE\u09C7\u099F\u09BF\u0995 \u09B9\u09BF\u09A8\u09CD\u09A6\u09BF\u09A4\u09C7 \u0995\u09A8\u09AD\u09BE\u09B0\u09CD\u099F \u0995\u09B0\u09BE \u09B9\u09DF\u09C7\u099B\u09C7!");
        }
      } else {
        setStatusBanner("\u0985\u09A8\u09C1\u09AC\u09BE\u09A6 \u09B8\u09AE\u09CD\u09AA\u09A8\u09CD\u09A8 \u09B9\u09A4\u09C7 \u09B8\u09AE\u09B8\u09CD\u09AF\u09BE \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
      }
    } catch {
      setStatusBanner("\u0985\u09A8\u09C1\u09AC\u09BE\u09A6 \u09B8\u09BE\u09B0\u09CD\u09AD\u09BE\u09B0\u09C7 \u09B8\u0982\u09AF\u09CB\u0997 \u0995\u09B0\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964");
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
      setFormTitle("\u0915\u093E\u0932\u091A\u0915\u094D\u0930 \u0915\u0940 \u0926\u093E\u0938\u094D\u0924\u093E\u0928 (\u090F\u0928\u0940\u092E\u0947\u0936\u0928)");
      setFormSubtitle("\u092C\u0928\u093E\u0930\u0938 \u0915\u0940 \u0930\u0939\u0938\u094D\u092F\u092E\u092F\u0940 \u0917\u0932\u093F\u092F\u094B\u0902 \u092E\u0947\u0902 2D \u0921\u093E\u0930\u094D\u0915-\u092B\u094B\u0915 \u090F\u0928\u0940\u092E\u0947\u0936\u0928");
      setFormGenre("\u0932\u094B\u0915\u091C \u090F\u0928\u0940\u092E\u0947\u0936\u0928 \u0925\u094D\u0930\u093F\u0932\u0930");
      setFormSynopsis("\u0905\u0938\u094D\u0938\u0940 \u0918\u093E\u091F \u0915\u0940 \u0917\u0939\u0930\u093E\u0907\u092F\u094B\u0902 \u092E\u0947\u0902 \u091B\u0941\u092A\u0940 \u090F\u0915 \u092A\u094D\u0930\u093E\u091A\u0940\u0928 \u0918\u0921\u093C\u0940 \u0914\u0930 \u0938\u092E\u092F \u0915\u0947 \u091A\u0915\u094D\u0930 \u092E\u0947\u0902 \u0909\u0932\u091D\u0947 \u090F\u0915 \u092E\u0942\u0930\u094D\u0924\u093F\u0915\u093E\u0930 \u0915\u0940 \u0938\u093F\u0928\u0947\u092E\u093E\u0908 \u090F\u0928\u0940\u092E\u0947\u0936\u0928 \u0917\u093E\u0925\u093E\u0964");
      setFormWriter("\u0935\u093F\u0915\u094D\u0930\u092E \u0906\u0926\u093F\u0924\u094D\u092F");
      setFormNarrator("\u0905\u0928\u0941\u092A\u092E \u0916\u0947\u0930 \u0926\u0932");
      setFormCoverArt('hi_cover_train');
      setTrailerVideoUrl('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4');
      setEpisodes([{
        id: 'ep-1',
        title: "\u0905\u0927\u094D\u092F\u093E\u092F 1: \u0930\u0939\u0938\u094D\u092F\u092E\u092F\u0940 \u0918\u095C\u0940",
        durationLabel: '12:40',
        synopsis: "\u0930\u093E\u0924 \u0915\u0947 \u0924\u0940\u0938\u0930\u0947 \u092A\u0939\u0930 \u0905\u091A\u093E\u0928\u0915 \u092A\u094D\u0930\u093E\u091A\u0940\u0928 \u0918\u0921\u093C\u0940 \u0915\u0940 \u0938\u0941\u0907\u092F\u093E\u0902 \u0909\u0932\u094D\u091F\u0940 \u091A\u0932\u0928\u0947 \u0932\u0917\u0924\u0940 \u0939\u0948\u0902\u0964",
        mediaType: 'video',
        isFree: true,
        videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4'
      }]);
    } else {
      setFormCategory('audio');
      setFormMediaType('audio');
      setFormTitle("\u092A\u0941\u0930\u093E\u0928\u0940 \u0939\u0935\u0947\u0932\u0940 \u0915\u0940 \u0926\u093E\u0938\u094D\u0924\u093E\u0928");
      setFormSubtitle("\u0926\u0947\u0935\u0926\u093E\u0930 \u0915\u0947 \u091C\u0902\u0917\u0932\u094B\u0902 \u092E\u0947\u0902 \u0938\u0941\u0928\u0938\u093E\u0928 \u0939\u0935\u0947\u0932\u0940 \u0915\u093E \u0905\u0928\u0938\u0941\u0928\u093E \u0930\u093E\u091C");
      setFormGenre("\u0905\u0932\u094C\u0915\u093F\u0915 / \u0939\u0949\u0930\u0930 \u0925\u094D\u0930\u093F\u0932\u0930");
      setFormSynopsis("\u0936\u093F\u092E\u0932\u093E \u0915\u0947 \u092A\u093E\u0938 1880 \u092E\u0947\u0902 \u092C\u0928\u0940 \u090F\u0915 \u0935\u0940\u0930\u093E\u0928 \u0939\u0935\u0947\u0932\u0940 \u091C\u0939\u093E\u0902 \u0939\u0930 \u0905\u092E\u093E\u0935\u0938\u094D\u092F\u093E \u0915\u094B \u092A\u093F\u092F\u093E\u0928\u094B \u0915\u0940 \u0927\u0941\u0928 \u0905\u092A\u0928\u0947 \u0906\u092A \u092C\u091C\u0928\u0947 \u0932\u0917\u0924\u0940 \u0939\u0948\u0964");
      setFormWriter("\u0930\u094B\u0939\u093F\u0924 \u092E\u0932\u094D\u0939\u094B\u0924\u094D\u0930\u093E");
      setFormNarrator("\u0938\u0941\u0927\u0940\u0930 \u092A\u093E\u0902\u0921\u0947");
      setFormCoverArt('hi_cover_haveli');
      setEpisodes([{
        id: 'ep-1',
        title: "\u0905\u0927\u094D\u092F\u093E\u092F 1: \u0938\u0941\u0928\u0938\u093E\u0928 \u0930\u093E\u0939",
        durationLabel: '15:20',
        synopsis: "\u092A\u0939\u0932\u0940 \u092C\u0930\u094D\u092B\u092C\u093E\u0930\u0940 \u092E\u0947\u0902 \u0939\u0935\u0947\u0932\u0940 \u0915\u093E \u092D\u093E\u0930\u0940 \u0932\u094B\u0939\u0947 \u0915\u093E \u092B\u093E\u091F\u0915 \u0905\u092A\u0928\u0947 \u0906\u092A \u0916\u0941\u0932 \u091C\u093E\u0924\u093E \u0939\u0948\u0964",
        mediaType: 'audio',
        isFree: true
      }]);
    }
    setStatusBanner("\u09B9\u09BF\u09A8\u09CD\u09A6\u09BF \u09B8\u09CD\u099F\u09CB\u09B0\u09BF \u099F\u09C7\u09AE\u09AA\u09CD\u09B2\u09C7\u099F \u09B8\u09AB\u09B2\u09AD\u09BE\u09AC\u09C7 \u09B2\u09CB\u09A1 \u0995\u09B0\u09BE \u09B9\u09DF\u09C7\u099B\u09C7!");
  };
  const submitStoryWithStatus = async (targetStatus: PublicationStatus) => {
    const user = auth?.currentUser;
    if (!user) {
      setStatusBanner("\u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3 \u0995\u09B0\u09A4\u09C7 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u0986\u0997\u09C7 \u09B8\u09CD\u099F\u09C1\u09A1\u09BF\u0993\u09A4\u09C7 Google-\u098F \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964");
      return;
    }
    const nowTimeLabel = new Date().toLocaleTimeString('bn-BD', {
      hour: '2-digit',
      minute: '2-digit'
    });
    const effectiveTitle = formTitle.trim() || (targetStatus === 'draft' ? formLanguage === 'hi' ? `अधूरी कहानी (ड्राफ्ट ${nowTimeLabel})` : `অসম্পূর্ণ গল্প (ড্রাফট ${nowTimeLabel})` : '');
    const effectiveGenre = formGenre.trim() || (targetStatus === 'draft' ? formLanguage === 'hi' ? "\u0921\u094D\u0930\u093E\u092B\u094D\u091F" : "\u09A1\u09CD\u09B0\u09BE\u09AB\u099F" : '');
    if (!effectiveTitle || !effectiveGenre) {
      setStatusBanner("\u09AA\u09CD\u09B0\u0995\u09BE\u09B6 \u0995\u09B0\u09BE\u09B0 \u0986\u0997\u09C7 \u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u09B6\u09BF\u09B0\u09CB\u09A8\u09BE\u09AE \u098F\u09AC\u0982 \u09A7\u09B0\u09A8/\u0995\u09CD\u09AF\u09BE\u099F\u09BE\u0997\u09B0\u09BF \u09B2\u09BF\u0996\u09C1\u09A8\u0964");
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
      ...(idx === 0 || ep.isFree ? {
        isFree: true
      } : {}),
      synopsis: ep.synopsis.trim() || formSynopsis.slice(0, 140)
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
      episodes: parsedEpisodes
    };
    try {
      await syncStoryToFirestore(newStoryItem);
      const updatedStories = stories.some(s => s.id === storyId) ? stories.map(s => s.id === storyId ? newStoryItem : s) : [newStoryItem, ...stories];
      setStories(updatedStories);
      onCatalogUpdated({
        stories: updatedStories,
        categories
      });
      clearLocalStoryDraft();
      if (targetStatus === 'draft') {
        setEditingId(storyId);
        setFormPubStatus('draft');
        setStatusBanner("\u0997\u09B2\u09CD\u09AA \u0993 \u09AA\u09B0\u09CD\u09AC\u09B8\u09AE\u09C2\u09B9 \u09A1\u09CD\u09B0\u09BE\u09AB\u099F \u09B9\u09BF\u09B8\u09C7\u09AC\u09C7 \u09B8\u09B0\u09BE\u09B8\u09B0\u09BF Firestore-\u098F \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09BF\u09A4 \u09B9\u09DF\u09C7\u099B\u09C7!");
      } else {
        let publishBanner = "\u0997\u09B2\u09CD\u09AA \u0993 \u09B8\u09AC \u09AA\u09B0\u09CD\u09AC \u09B8\u09AB\u09B2\u09AD\u09BE\u09AC\u09C7 \u09B8\u09B0\u09BE\u09B8\u09B0\u09BF Firestore-\u098F \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4 \u09B9\u09DF\u09C7\u099B\u09C7!";
        const previousStory = stories.find(s => s.id === storyId);
        const previousEpisodeIds = new Set((previousStory?.episodes || []).map(ep => ep.id));
        const newEpisodes = parsedEpisodes.filter(ep => !previousEpisodeIds.has(ep.id));
        if (notifySubscribersOnPublish && isOwnerAdmin) {
          const freshToken = await getFreshAuthToken();
          if (freshToken) {
            try {
              const storyPath = getStoryPath(newStoryItem);
              const resolvedHttpsCover = finalCoverArt.startsWith('https://') ? finalCoverArt : typeof window !== 'undefined' && window.location.origin.startsWith('https://') && finalCoverArt.startsWith('/') ? `${window.location.origin}${finalCoverArt}` : undefined;
              const notifTitle = newStoryItem.language === 'hi' ? `नई कहानी: ${effectiveTitle}` : `নতুন গল্প: ${effectiveTitle}`;
              const notifBody = newStoryItem.language === 'hi' ? `${newStoryItem.writer} • ${effectiveGenre}${newStoryItem.subtitle ? ` — ${newStoryItem.subtitle}` : " \u2014 \u0905\u092D\u0940 \u0938\u0941\u0928\u0947\u0902 Goppo Kahini \u092A\u0930!"}` : `${newStoryItem.writer} • ${effectiveGenre}${newStoryItem.subtitle ? ` — ${newStoryItem.subtitle}` : " \u2014 \u098F\u0996\u09A8\u0987 \u09B6\u09C1\u09A8\u09C1\u09A8 Goppo Kahini-\u09A4\u09C7!"}`;
              const notifRes = await fetch('/api/admin/notifications/send', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${freshToken}`
                },
                body: JSON.stringify({
                  title: notifTitle,
                  body: notifBody,
                  link: storyPath,
                  imageUrl: resolvedHttpsCover,
                  storyId,
                  targetLanguage: publishNotifyTargetLang,
                  notificationKey: `story:${storyId}:${newStoryItem.updatedAt || Date.now()}`
                })
              });
              const notifContentType = notifRes.headers.get('content-type') || '';
              if (notifContentType.includes('application/json')) {
                const notifData = await notifRes.json();
                if (notifRes.ok) {
                  if (notifData.targetCount > 0) {
                    publishBanner += ` (পুশ নোটিফিকেশন: ${notifData.sentCount}/${notifData.targetCount}টি ডিভাইসে পাঠানো হয়েছে)`;
                  } else {
                    publishBanner += " (\u09A8\u09CB\u099F\u09BF\u09AB\u09BF\u0995\u09C7\u09B6\u09A8 \u09AA\u09BE\u09A0\u09BE\u09A8\u09CB\u09B0 \u09AE\u09A4\u09CB \u0995\u09CB\u09A8\u09CB \u09B8\u09BE\u09AC\u09B8\u09CD\u0995\u09CD\u09B0\u09BE\u0987\u09AC\u09BE\u09B0 \u099F\u09CB\u0995\u09C7\u09A8 \u098F\u0996\u09A8\u09CB \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF)";
                  }
                } else {
                  publishBanner += ` (পুশ সতর্কতা: ${notifData.error || 'পাঠানো যায়নি'})`;
                }
              }
            } catch {
              publishBanner += " (\u0997\u09B2\u09CD\u09AA \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4 \u09B9\u09DF\u09C7\u099B\u09C7, \u09A4\u09AC\u09C7 \u09AA\u09C1\u09B6 \u09B8\u09BE\u09B0\u09CD\u09AD\u09BE\u09B0\u09C7 \u09B8\u0982\u09AF\u09CB\u0997 \u0995\u09B0\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF)";
            }
          }
        }
        // Episode-level notification for newly added episodes on an already-published story.
        if (newEpisodes.length > 0 && isOwnerAdmin && !notifySubscribersOnPublish) {
          const freshToken = await getFreshAuthToken();
          if (freshToken) {
            try {
              const storyPath = getStoryPath(newStoryItem);
              const resolvedHttpsCover = finalCoverArt.startsWith('https://') ? finalCoverArt : typeof window !== 'undefined' && window.location.origin.startsWith('https://') && finalCoverArt.startsWith('/') ? `${window.location.origin}${finalCoverArt}` : undefined;
              const newEp = newEpisodes[0];
              const notifTitle = newStoryItem.language === 'hi' ? `नया एपिसोड: ${newEp.title} — ${effectiveTitle}` : `নতুন পর্ব: ${newEp.title} — ${effectiveTitle}`;
              const notifBody = newStoryItem.language === 'hi' ? `${newStoryItem.writer} • ${effectiveGenre} — अभी सुनें Goppo Kahini पर!` : `${newStoryItem.writer} • ${effectiveGenre} — এখনই শুনুন Goppo Kahini-তে!`;
              const notifRes = await fetch('/api/admin/notifications/send', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${freshToken}`
                },
                body: JSON.stringify({
                  title: notifTitle,
                  body: notifBody,
                  link: storyPath,
                  imageUrl: resolvedHttpsCover,
                  storyId,
                  targetLanguage: publishNotifyTargetLang,
                  notificationKey: `episode:${storyId}:${newEp.id}`
                })
              });
              const notifContentType = notifRes.headers.get('content-type') || '';
              if (notifContentType.includes('application/json')) {
                const notifData = await notifRes.json();
                if (notifRes.ok) {
                  if (notifData.skipped) {
                    publishBanner += " (\u098F\u0987 \u09AA\u09B0\u09CD\u09AC\u09C7\u09B0 \u09A8\u09CB\u099F\u09BF\u09AB\u09BF\u0995\u09C7\u09B6\u09A8 \u0986\u0997\u09C7\u0987 \u09AA\u09BE\u09A0\u09BE\u09A8\u09CB \u09B9\u09AF\u09BC\u09C7\u099B\u09C7)";
                  } else if (notifData.targetCount > 0) {
                    publishBanner += ` (পর্ব নোটিফিকেশন: ${notifData.sentCount}/${notifData.targetCount}টি ডিভাইসে পাঠানো হয়েছে)`;
                  } else {
                    publishBanner += " (\u09AA\u09B0\u09CD\u09AC \u09A8\u09CB\u099F\u09BF\u09AB\u09BF\u0995\u09C7\u09B6\u09A8\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u0995\u09CB\u09A8\u09CB \u09B8\u09BE\u09AC\u09B8\u09CD\u0995\u09CD\u09B0\u09BE\u0987\u09AC\u09BE\u09B0 \u099F\u09CB\u0995\u09C7\u09A8 \u09A8\u09C7\u0987)";
                  }
                } else {
                  publishBanner += ` (পর্ব নোটিফিকেশন সতর্কতা: ${notifData.error || 'পাঠানো যায়নি'})`;
                }
              }
            } catch {
              publishBanner += " (\u09AA\u09B0\u09CD\u09AC \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4 \u09B9\u09AF\u09BC\u09C7\u099B\u09C7, \u09A4\u09AC\u09C7 \u09AA\u09C1\u09B6 \u09B8\u09BE\u09B0\u09CD\u09AD\u09BE\u09B0\u09C7 \u09B8\u0982\u09AF\u09CB\u0997 \u0995\u09B0\u09BE \u09AF\u09BE\u09AF\u09BC\u09A8\u09BF)";
            }
          }
        }
        setStatusBanner(publishBanner);
        resetForm();
        setActiveTab('catalog');
      }
    } catch (err) {
      console.error('Direct Firestore story save error:', err);
      setStatusBanner(language === 'en' ? `Firestore save error: ${err instanceof Error ? err.message : String(err)}` : `Firestore সংরক্ষণ ত্রুটি: ${err instanceof Error ? err.message : String(err)}`);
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
    const activeToken = (auth?.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null) || authToken;
    if (!activeToken) {
      setStatusBanner("\u0997\u09B2\u09CD\u09AA \u09AE\u09C1\u099B\u09A4\u09C7 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u09AA\u09C1\u09A8\u09B0\u09BE\u09DF \u0985\u09CD\u09AF\u09BE\u09A1\u09AE\u09BF\u09A8 \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F \u09A6\u09BF\u09DF\u09C7 \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964");
      return;
    }
    if (!window.confirm("\u0986\u09AA\u09A8\u09BF \u0995\u09BF \u09A8\u09BF\u09B6\u09CD\u099A\u09BF\u09A4 \u09AF\u09C7 \u098F\u0987 \u0997\u09B2\u09CD\u09AA\u099F\u09BF \u09B8\u09CD\u09A5\u09BE\u09DF\u09C0\u09AD\u09BE\u09AC\u09C7 \u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09A4\u09C7 \u099A\u09BE\u09A8?")) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/stories/${encodeURIComponent(storyId)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${activeToken}`
        }
      });
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const data = await res.json();
        if (res.ok) {
          setStories(data.stories);
          onCatalogUpdated({
            stories: data.stories,
            categories: data.categories
          });
          if (!data.firestoreDeleted) {
            await deleteStoryFromFirestore(storyId).catch(() => {});
          }
          setStatusBanner("\u0997\u09B2\u09CD\u09AA\u099F\u09BF \u09B8\u09BE\u09B0\u09CD\u09AD\u09BE\u09B0 \u0993 Firestore \u09A5\u09C7\u0995\u09C7 \u09B8\u09CD\u09A5\u09BE\u09DF\u09C0\u09AD\u09BE\u09AC\u09C7 \u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09BE \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
        } else {
          setStatusBanner(data.error || ("\u0997\u09B2\u09CD\u09AA\u099F\u09BF \u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09BE \u09B8\u09AE\u09CD\u09AD\u09AC \u09B9\u09DF\u09A8\u09BF\u0964"));
        }
      } else {
        // Static hosting fallback: delete directly in Firestore
        await deleteStoryFromFirestore(storyId);
        const remaining = stories.filter(s => s.id !== storyId);
        setStories(remaining);
        onCatalogUpdated({
          stories: remaining,
          categories
        });
        setStatusBanner("\u0997\u09B2\u09CD\u09AA\u099F\u09BF Firestore \u09A5\u09C7\u0995\u09C7 \u09B8\u09CD\u09A5\u09BE\u09DF\u09C0\u09AD\u09BE\u09AC\u09C7 \u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09BE \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
      }
    } catch {
      try {
        await deleteStoryFromFirestore(storyId);
        const remaining = stories.filter(s => s.id !== storyId);
        setStories(remaining);
        onCatalogUpdated({
          stories: remaining,
          categories
        });
        setStatusBanner("\u0997\u09B2\u09CD\u09AA\u099F\u09BF Firestore \u09A5\u09C7\u0995\u09C7 \u09B8\u09CD\u09A5\u09BE\u09DF\u09C0\u09AD\u09BE\u09AC\u09C7 \u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09BE \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
      } catch {
        setStatusBanner("\u0997\u09B2\u09CD\u09AA \u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09BE \u09B8\u09AE\u09CD\u09AD\u09AC \u09B9\u09DF\u09A8\u09BF\u0964");
      }
    } finally {
      setBusy(false);
    }
  };

  // Bulk delete all remaining seed/demo stories (Owner/Admin only)
  const handleBulkDeleteDemoStories = async () => {
    if (!isOwnerAdmin) return;
    const demoTargets = stories.filter(s => DEMO_STORY_IDS.has(s.id));
    if (demoTargets.length === 0) return;
    if (!window.confirm(language === 'en' ? `Are you sure you want to permanently delete all ${demoTargets.length} demo stories? They will no longer be visible.` : `আপনি কি নিশ্চিত যে সব ${demoTargets.length}টি ডেমো গল্প স্থায়ীভাবে মুছে ফেলতে চান? এরপর থেকে এগুলো আর দেখা যাবে না।`)) {
      return;
    }
    const activeToken = (auth?.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null) || authToken;
    if (!activeToken) {
      setStatusBanner("\u09AA\u09C1\u09A8\u09B0\u09BE\u09DF \u0985\u09CD\u09AF\u09BE\u09A1\u09AE\u09BF\u09A8 \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F \u09A6\u09BF\u09DF\u09C7 \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964");
      return;
    }
    setBusy(true);
    const demoIds = demoTargets.map(s => s.id);
    try {
      const res = await fetch('/api/admin/stories/bulk-delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`
        },
        body: JSON.stringify({
          storyIds: demoIds
        })
      });
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const data = await res.json();
        if (res.ok) {
          setStories(data.stories);
          onCatalogUpdated({
            stories: data.stories,
            categories: data.categories
          });
          if ((data.firestoreDeletedCount || 0) < demoIds.length) {
            for (let i = 0; i < demoIds.length; i += 5) {
              await Promise.all(demoIds.slice(i, i + 5).map(sid => deleteStoryFromFirestore(sid).catch(() => {})));
            }
          }
          setStatusBanner(language === 'en' ? `All ${demoIds.length} demo stories have been permanently deleted!` : `সব ${demoIds.length}টি ডেমো গল্প স্থায়ীভাবে মুছে ফেলা হয়েছে!`);
        } else {
          setStatusBanner(data.error || ("\u09A1\u09C7\u09AE\u09CB \u0997\u09B2\u09CD\u09AA\u0997\u09C1\u09B2\u09CB \u09AE\u09C1\u099B\u09A4\u09C7 \u09B8\u09AE\u09B8\u09CD\u09AF\u09BE \u09B9\u09DF\u09C7\u099B\u09C7\u0964"));
        }
      } else {
        for (let i = 0; i < demoIds.length; i += 5) {
          await Promise.all(demoIds.slice(i, i + 5).map(sid => deleteStoryFromFirestore(sid)));
        }
        const idSet = new Set(demoIds);
        const remaining = stories.filter(s => !idSet.has(s.id));
        setStories(remaining);
        onCatalogUpdated({
          stories: remaining,
          categories
        });
        setStatusBanner(language === 'en' ? `All ${demoIds.length} demo stories have been deleted from Firestore!` : `সব ${demoIds.length}টি ডেমো গল্প Firestore থেকে মুছে ফেলা হয়েছে!`);
      }
    } catch {
      setStatusBanner("\u09A1\u09C7\u09AE\u09CB \u0997\u09B2\u09CD\u09AA\u0997\u09C1\u09B2\u09CB \u09AE\u09C1\u099B\u09A4\u09C7 \u09A8\u09C7\u099F\u0993\u09DF\u09BE\u09B0\u09CD\u0995 \u09B8\u09AE\u09B8\u09CD\u09AF\u09BE \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
    } finally {
      setBusy(false);
    }
  };

  // Set story as featured hero in top box (Requires manage_hero)
  const handleSetHeroStory = async (storyId: string) => {
    if (!hasPermission('manage_hero')) {
      setStatusBanner("\u09B9\u09BF\u09B0\u09CB \u09AC\u0995\u09CD\u09B8 \u09AA\u09B0\u09BF\u09AC\u09B0\u09CD\u09A4\u09A8 \u0995\u09B0\u09BE\u09B0 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09A8\u09C7\u0987\u0964");
      return;
    }
    const targetStory = stories.find(s => s.id === storyId);
    if (!targetStory) return;
    const applyDirectFirestoreHero = async () => {
      const nextStories = stories.map(s => s.language === targetStory.language ? {
        ...s,
        isFeaturedHero: s.id === storyId
      } : s);
      const changed = nextStories.filter(s => s.language === targetStory.language && (s.id === storyId || s.isFeaturedHero !== stories.find(old => old.id === s.id)?.isFeaturedHero));
      for (const st of changed) {
        await syncStoryToFirestore(st);
      }
      setStories(nextStories);
      onCatalogUpdated({
        stories: nextStories,
        categories
      });
      setStatusBanner("\u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09BF\u09A4 \u0997\u09B2\u09CD\u09AA\u099F\u09BF \u098F\u0996\u09A8 \u09AB\u09CD\u09B0\u09A8\u09CD\u099F \u098F\u09A8\u09CD\u09A1\u09C7\u09B0 \u09B6\u09C0\u09B0\u09CD\u09B7 \u09B9\u09BF\u09B0\u09CB \u09AC\u0995\u09CD\u09B8\u09C7 \u09B2\u09BE\u0987\u09AD \u099A\u09B2\u099B\u09C7!");
    };
    try {
      if (authToken) {
        const res = await fetch('/api/hero-selection', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`
          },
          body: JSON.stringify({
            storyId
          })
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const data = await res.json();
          setStories(data.stories);
          onCatalogUpdated({
            stories: data.stories,
            categories
          });
          const heroStory = (data.stories as StoryItem[]).find(s => s.id === storyId);
          if (heroStory) {
            const sameLang = (data.stories as StoryItem[]).filter(s => s.language === heroStory.language);
            for (const st of sameLang) {
              void syncStoryToFirestore(st).catch(() => {});
            }
          }
          setStatusBanner("\u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09BF\u09A4 \u0997\u09B2\u09CD\u09AA\u099F\u09BF \u098F\u0996\u09A8 \u09AB\u09CD\u09B0\u09A8\u09CD\u099F \u098F\u09A8\u09CD\u09A1\u09C7\u09B0 \u09B6\u09C0\u09B0\u09CD\u09B7 \u09B9\u09BF\u09B0\u09CB \u09AC\u0995\u09CD\u09B8\u09C7 \u09B2\u09BE\u0987\u09AD \u099A\u09B2\u099B\u09C7!");
          return;
        }
        if (ct.includes('application/json')) {
          const data = await res.json().catch(() => ({}));
          setStatusBanner(data.error || ("\u09B9\u09BF\u09B0\u09CB \u0997\u09B2\u09CD\u09AA \u09A8\u09BF\u09B0\u09CD\u09A7\u09BE\u09B0\u09A3\u09C7 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09A8\u09C7\u0987\u0964"));
          return;
        }
      }
      await applyDirectFirestoreHero();
    } catch {
      try {
        await applyDirectFirestoreHero();
      } catch {
        setStatusBanner("\u09B9\u09BF\u09B0\u09CB \u0997\u09B2\u09CD\u09AA \u09A8\u09BF\u09B0\u09CD\u09A7\u09BE\u09B0\u09A3\u09C7 \u09A4\u09CD\u09B0\u09C1\u099F\u09BF \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
      }
    }
  };

  // Toggle Category visibility
  const handleToggleCategory = async (categoryId: ContentCategory, nextEnabled: boolean) => {
    const applyDirectFirestoreCategory = async () => {
      await syncCategoryToFirestore(categoryId, nextEnabled);
      const nextCats = categories.map(c => c.id === categoryId ? {
        ...c,
        enabledByAdmin: nextEnabled
      } : c);
      onCatalogUpdated({
        stories,
        categories: nextCats
      });
      setStatusBanner(language === 'en' ? `Category "${categoryId}" has been updated.` : `ক্যাটাগরি "${categoryId}" আপডেট করা হয়েছে।`);
    };
    try {
      if (authToken) {
        const res = await fetch('/api/admin/categories', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`
          },
          body: JSON.stringify({
            categoryId,
            enabled: nextEnabled
          })
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const data = await res.json();
          onCatalogUpdated({
            stories,
            categories: data.categories
          });
          void syncCategoryToFirestore(categoryId, nextEnabled).catch(() => {});
      setStatusBanner(language === 'en' ? `Category "${categoryId}" has been updated.` : `ক্যাটাগরি "${categoryId}" আপডেট করা হয়েছে।`);
          return;
        }
      }
      await applyDirectFirestoreCategory();
    } catch {
      try {
        await applyDirectFirestoreCategory();
      } catch {
        setStatusBanner("\u0995\u09CD\u09AF\u09BE\u099F\u09BE\u0997\u09B0\u09BF \u0986\u09AA\u09A1\u09C7\u099F \u09AC\u09CD\u09AF\u09B0\u09CD\u09A5 \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
      }
    }
  };
  const formatFirebaseStorageFailure = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    if (raw.includes('storage/unauthorized')) {
      return "Firebase Storage \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09AA\u09BE\u09DF\u09A8\u09BF (storage.rules \u09AC\u09BE \u0987\u09AE\u09C7\u09B2 \u09AF\u09BE\u099A\u09BE\u0987 \u0995\u09B0\u09C1\u09A8)";
    }
    if (raw.includes('FIREBASE_STORAGE_TIMEOUT')) {
      return "Firebase Storage \u09AC\u09BE\u0995\u09C7\u099F\u09C7 \u09B8\u0982\u09AF\u09CB\u0997 \u09B9\u09A4\u09C7 \u09B8\u09AE\u09DF \u09AC\u09C7\u09B6\u09BF \u09B2\u09BE\u0997\u099B\u09C7 (\u09AC\u09BE\u0995\u09C7\u099F \u09A4\u09C8\u09B0\u09BF \u09AC\u09BE CORS \u099A\u09C7\u0995 \u0995\u09B0\u09C1\u09A8)";
    }
    if (raw.includes('storage/object-not-found') || raw.includes('storage/bucket-not-found')) {
      return "Firebase Storage \u09AC\u09BE\u0995\u09C7\u099F \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF";
    }
    return raw ? raw.slice(0, 120) : "Firebase Storage-\u098F \u09B8\u09BF\u0999\u09CD\u0995 \u09B9\u09DF\u09A8\u09BF";
  };

  // Upload Media Helper:
  // - Free assets (artwork/trailers) try Firebase Storage (/stories/free/...) first with server fallback.
  // - Episode media (audio/video) uploads to hardened backend vault (/api/uploads/prem_...) AND mirrors directly
  //   from the verified Admin session into protected Firebase Storage (/stories/premium/...) without public tokens.
  const uploadMediaWithFirebaseFallback = async (file: File, folder: 'audio' | 'video' | 'artwork', mediaType: 'audio' | 'video' | 'image', accessTier: 'free' | 'premium' = 'free', targetKey = 'artwork', targetLabel = "\u09AE\u09BF\u09A1\u09BF\u09DF\u09BE \u09AB\u09BE\u0987\u09B2"): Promise<{
    url: string;
    storagePath?: string;
    viaCloudBucket: boolean;
    firebaseWarning?: string;
  }> => {
    const activeToken = await getFreshAuthToken();
    if (!activeToken) {
      throw new Error("\u0985\u09CD\u09AF\u09BE\u09A1\u09AE\u09BF\u09A8 \u09B8\u09C7\u09B6\u09A8 \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u09AA\u09C1\u09A8\u09B0\u09BE\u09DF \u09B8\u09CD\u099F\u09C1\u09A1\u09BF\u0993\u09A4\u09C7 \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964");
    }
    const updateProgressUi = (pct: number, phase: string) => {
      const clamped = Math.min(100, Math.max(0, Math.round(pct)));
      setUploadProgress(clamped);
      setActiveUpload({
        target: targetKey,
        label: targetLabel,
        fileName: file.name,
        progress: clamped,
        phase
      });
    };
    const canUseClientFirebaseStorage = Boolean(isFirebaseStorageConfigured && auth?.currentUser);
    let firebaseWarning: string | undefined;

    // 1. Direct Firebase Storage Client SDK upload (bucket: goppo-kahini.firebasestorage.app)
    if (canUseClientFirebaseStorage) {
      try {
        updateProgressUi(5, "Firebase Storage (goppo-kahini.firebasestorage.app)-\u098F \u0986\u09AA\u09B2\u09CB\u09A1 \u09B9\u099A\u09CD\u099B\u09C7...");
        const uploaded = await uploadMediaFileToFirebaseStorage(file, folder, pct => updateProgressUi(Math.max(5, pct), "Firebase Storage-\u098F \u0986\u09AA\u09B2\u09CB\u09A1 \u09B9\u099A\u09CD\u099B\u09C7..."), accessTier);
        return {
          url: uploaded.url,
          storagePath: uploaded.storagePath,
          viaCloudBucket: true
        };
      } catch (err) {
        firebaseWarning = formatFirebaseStorageFailure(err);
      }
    }

    // 2. Chunked Upload to Hardened Server Vault (all episode media + fallback for free media)
    updateProgressUi(2, "\u09B8\u09C1\u09B0\u0995\u09CD\u09B7\u09BF\u09A4 \u09B8\u09BE\u09B0\u09CD\u09AD\u09BE\u09B0\u09C7 \u0986\u09AA\u09B2\u09CB\u09A1 \u09B6\u09C1\u09B0\u09C1 \u09B9\u099A\u09CD\u099B\u09C7...");
    const initRes = await fetch('/api/admin/upload-media/init', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${activeToken}`
      },
      body: JSON.stringify({
        fileName: file.name,
        fileSize: file.size,
        mediaType,
        mimeType: file.type || '',
        accessTier
      })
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
          Authorization: `Bearer ${activeToken}`
        },
        body: slice
      });
      if (!chunkRes.ok) {
        const chunkErr = await chunkRes.json().catch(() => ({}));
        throw new Error(chunkErr.error || `Chunk upload failed (${chunkRes.status})`);
      }
      offset = end;
      const pct = Math.max(5, Math.round(offset / Math.max(1, file.size) * serverMaxPct));
      updateProgressUi(pct, "\u09B8\u09C1\u09B0\u0995\u09CD\u09B7\u09BF\u09A4 \u09B8\u09BE\u09B0\u09CD\u09AD\u09BE\u09B0\u09C7 \u09AB\u09BE\u0987\u09B2 \u09AA\u09BE\u09A0\u09BE\u09A8\u09CB \u09B9\u099A\u09CD\u099B\u09C7...");
    }
    updateProgressUi(serverMaxPct, "\u09AB\u09BE\u0987\u09B2 \u09AF\u09BE\u099A\u09BE\u0987 \u0993 \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3 \u09B9\u099A\u09CD\u099B\u09C7...");
    const completeRes = await fetch(`/api/admin/upload-media/complete/${encodeURIComponent(uploadId)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${activeToken}`
      }
    });
    const completeData = await completeRes.json().catch(() => ({}));
    if (!completeRes.ok || !completeData.url) {
      throw new Error(completeData.error || `Upload finalization failed (${completeRes.status})`);
    }
    if (completeData.previewUrl) {
      setPreviewUrls(prev => ({
        ...prev,
        [completeData.url]: completeData.previewUrl
      }));
    }

    // 3. For episodes (premium vault): ALSO upload directly from authenticated Admin session
    //    into Firebase Storage /stories/premium/{folder}/{fileName} (private read: Owner/Admin only).
    let cloudStoragePath: string | undefined;
    let viaCloudBucket = false;
    if (accessTier === 'premium' && canUseClientFirebaseStorage) {
      try {
        updateProgressUi(72, "Firebase Storage-\u098F \u09AA\u09B0\u09CD\u09AC \u09B8\u09BF\u0999\u09CD\u0995 \u09B9\u099A\u09CD\u099B\u09C7...");
        const fbRes = await uploadMediaFileToFirebaseStorage(file, folder, pct => updateProgressUi(72 + Math.round(pct / 100 * 28), "Firebase Storage-\u098F \u09AA\u09B0\u09CD\u09AC \u09B8\u09BF\u0999\u09CD\u0995 \u09B9\u099A\u09CD\u099B\u09C7..."), 'premium', typeof completeData.fileName === 'string' ? completeData.fileName : undefined);
        cloudStoragePath = fbRes.storagePath;
        viaCloudBucket = true;
      } catch (err) {
        firebaseWarning = formatFirebaseStorageFailure(err);
      }
    } else if (accessTier === 'premium' && !canUseClientFirebaseStorage) {
      firebaseWarning = "Firebase Storage \u09B8\u09BF\u0999\u09CD\u0995\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF Google \u0985\u09CD\u09AF\u09BE\u09A1\u09AE\u09BF\u09A8 \u09B8\u09BE\u0987\u09A8-\u0987\u09A8 \u09AA\u09CD\u09B0\u09DF\u09CB\u099C\u09A8";
    }
    updateProgressUi(100, "\u0986\u09AA\u09B2\u09CB\u09A1 \u09B8\u09AE\u09CD\u09AA\u09A8\u09CD\u09A8!");
    return {
      url: completeData.url as string,
      storagePath: cloudStoragePath,
      viaCloudBucket,
      firebaseWarning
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
      setStatusBanner("\u0985\u09A1\u09BF\u0993 \u0986\u09AA\u09B2\u09CB\u09A1 \u0995\u09B0\u09A4\u09C7 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u0986\u0997\u09C7 \u09B8\u09CD\u099F\u09C1\u09A1\u09BF\u0993\u09A4\u09C7 \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964");
      return;
    }
    // Trailers, Episode #1, free stories (₹0), and explicitly marked free episodes upload to /stories/free/... so listeners can stream directly
    const isFreeMediaTarget = target === 'trailer' || formPrice <= 0 || typeof target === 'number' && (target === 0 || Boolean(episodes[target]?.isFree));
    const accessTier: 'free' | 'premium' = isFreeMediaTarget ? 'free' : 'premium';
    const targetKey = target === 'trailer' ? 'trailer-audio' : `ep-${target}-audio`;
    const targetLabel = target === 'trailer' ? (language === 'en' ? "Free Trailer Audio" : "ফ্রি ট্রেলার অডিও") : (language === 'en' ? `Episode #${target + 1} Audio` : `পর্ব #${target + 1} অডিও`);
    setBusy(true);
    setUploadTargetNotes(prev => {
      const next = {
        ...prev
      };
      delete next[targetKey];
      return next;
    });
    setStatusBanner(language === 'en' ? `${targetLabel} ("${file.name}") is uploading...` : `${targetLabel} ("${file.name}") আপলোড হচ্ছে...`);
    try {
      const {
        url,
        storagePath,
        viaCloudBucket,
        firebaseWarning
      } = await uploadMediaWithFirebaseFallback(file, 'audio', 'audio', accessTier, targetKey, targetLabel);
      if (target === 'trailer') {
        setTrailerAudioUrl(url);
      } else {
        setEpisodes(prev => prev.map((ep, idx) => idx === target ? {
          ...ep,
          audioUrl: url,
          ...(storagePath ? {
            storagePath
          } : {})
        } : ep));
      }
      const noteText = viaCloudBucket ? accessTier === 'premium' ? (language === 'en' ? `✓ "${file.name}" uploaded to secure vault and Firebase Storage!` : `✓ "${file.name}" সুরক্ষিত ভল্ট ও Firebase Storage-এ আপলোড হয়েছে!`) : (language === 'en' ? `✓ "${file.name}" uploaded to Firebase Storage bucket!` : `✓ "${file.name}" Firebase Storage বাকেটে আপলোড হয়েছে!`) : firebaseWarning ? (language === 'en' ? `✓ "${file.name}" uploaded to server (Warning: ${firebaseWarning})` : `✓ "${file.name}" সার্ভারে আপলোড হয়েছে (সতর্কতা: ${firebaseWarning})`) : (language === 'en' ? `✓ "${file.name}" uploaded to server!` : `✓ "${file.name}" সার্ভারে আপলোড হয়েছে!`);
      setUploadTargetNotes(prev => ({
        ...prev,
        [targetKey]: {
          ok: true,
          warning: firebaseWarning,
          text: noteText
        }
      }));
      setStatusBanner(noteText);
    } catch (err) {
      const reason = err instanceof Error ? err.message : '';
      const errText = reason ? (language === 'en' ? `Audio upload failed: ${reason}` : `অডিও আপলোড ব্যর্থ: ${reason}`) : (language === 'en' ? 'Audio file upload failed.' : "অডিও ফাইল আপলোড করতে সমস্যা হয়েছে।");
      setUploadTargetNotes(prev => ({
        ...prev,
        [targetKey]: {
          ok: false,
          warning: errText,
          text: errText
        }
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
      setStatusBanner("\u09A5\u09BE\u09AE\u09CD\u09AC\u09A8\u09C7\u09B2 \u09AC\u09BE \u09AA\u09CB\u09B8\u09CD\u099F\u09BE\u09B0 \u0986\u09AA\u09B2\u09CB\u09A1 \u0995\u09B0\u09A4\u09C7 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u0986\u0997\u09C7 \u09B8\u09CD\u099F\u09C1\u09A1\u09BF\u0993\u09A4\u09C7 \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964");
      return;
    }
    const targetKey = 'artwork';
    const targetLabel = "\u0995\u09AD\u09BE\u09B0 \u09A5\u09BE\u09AE\u09CD\u09AC\u09A8\u09C7\u09B2 \u099B\u09AC\u09BF";
    setBusy(true);
    setUploadTargetNotes(prev => {
      const next = {
        ...prev
      };
      delete next[targetKey];
      return next;
    });
    setStatusBanner(language === 'en' ? `Poster "${file.name}" is uploading...` : `পোস্টার "${file.name}" আপলোড হচ্ছে...`);
    try {
      const {
        url,
        viaCloudBucket,
        firebaseWarning
      } = await uploadMediaWithFirebaseFallback(file, 'artwork', 'image', 'free', targetKey, targetLabel);
      setCustomArtworkUrl(url);
      const noteText = viaCloudBucket ? (language === 'en' ? `✓ Poster "${file.name}" uploaded to Firebase Storage bucket!` : `✓ পোস্টার "${file.name}" Firebase Storage বাকেটে আপলোড হয়েছে!`) : firebaseWarning ? (language === 'en' ? `✓ Poster "${file.name}" uploaded to server (Warning: ${firebaseWarning})` : `✓ পোস্টার "${file.name}" সার্ভারে আপলোড হয়েছে (সতর্কতা: ${firebaseWarning})`) : (language === 'en' ? `✓ Poster "${file.name}" uploaded to server storage!` : `✓ পোস্টার "${file.name}" সার্ভার স্টোরেজে আপলোড হয়েছে!`);
      setUploadTargetNotes(prev => ({
        ...prev,
        [targetKey]: {
          ok: true,
          warning: firebaseWarning,
          text: noteText
        }
      }));
      setStatusBanner(noteText);
    } catch (err) {
      const reason = err instanceof Error ? err.message : '';
      const errText = reason ? (language === 'en' ? `Image upload failed: ${reason}` : `ছবি আপলোড ব্যর্থ: ${reason}`) : (language === 'en' ? 'Image upload failed.' : "ছবি আপলোড করতে সমস্যা হয়েছে।");
      setUploadTargetNotes(prev => ({
        ...prev,
        [targetKey]: {
          ok: false,
          warning: errText,
          text: errText
        }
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
      setStatusBanner("\u09AD\u09BF\u09A1\u09BF\u0993 \u0986\u09AA\u09B2\u09CB\u09A1 \u0995\u09B0\u09A4\u09C7 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u0986\u0997\u09C7 \u09B8\u09CD\u099F\u09C1\u09A1\u09BF\u0993\u09A4\u09C7 \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964");
      return;
    }
    // Trailers, Episode #1, free stories (₹0), and explicitly marked free episodes upload to /stories/free/... so listeners can stream directly
    const isFreeMediaTarget = target === 'trailer' || formPrice <= 0 || typeof target === 'number' && (target === 0 || Boolean(episodes[target]?.isFree));
    const accessTier: 'free' | 'premium' = isFreeMediaTarget ? 'free' : 'premium';
    const targetKey = target === 'trailer' ? 'trailer-video' : `ep-${target}-video`;
    const targetLabel = target === 'trailer' ? (language === 'en' ? "Free Trailer Video" : "ফ্রি ট্রেলার ভিডিও") : (language === 'en' ? `Episode #${target + 1} Video` : `পর্ব #${target + 1} ভিডিও`);
    setBusy(true);
    setUploadTargetNotes(prev => {
      const next = {
        ...prev
      };
      delete next[targetKey];
      return next;
    });
    setStatusBanner(language === 'en' ? `${targetLabel} ("${file.name}") is uploading... Please wait.` : `${targetLabel} ("${file.name}") আপলোড হচ্ছে... অনুগ্রহ করে অপেক্ষা করুন।`);
    try {
      const {
        url,
        storagePath,
        viaCloudBucket,
        firebaseWarning
      } = await uploadMediaWithFirebaseFallback(file, 'video', 'video', accessTier, targetKey, targetLabel);
      if (target === 'trailer') {
        setTrailerVideoUrl(url);
      } else {
        setEpisodes(prev => prev.map((ep, idx) => idx === target ? {
          ...ep,
          videoUrl: url,
          mediaType: 'video',
          ...(storagePath ? {
            storagePath
          } : {})
        } : ep));
      }
      const noteText = viaCloudBucket ? accessTier === 'premium' ? (language === 'en' ? `✓ "${file.name}" uploaded to secure vault and Firebase Storage!` : `✓ "${file.name}" সুরক্ষিত ভল্ট ও Firebase Storage-এ আপলোড হয়েছে!`) : (language === 'en' ? `✓ "${file.name}" uploaded to Firebase Storage bucket!` : `✓ "${file.name}" Firebase Storage বাকেটে আপলোড হয়েছে!`) : firebaseWarning ? (language === 'en' ? `✓ "${file.name}" uploaded to server (Warning: ${firebaseWarning})` : `✓ "${file.name}" সার্ভারে আপলোড হয়েছে (সতর্কতা: ${firebaseWarning})`) : (language === 'en' ? `✓ "${file.name}" uploaded to server!` : `✓ "${file.name}" সার্ভারে আপলোড হয়েছে!`);
      setUploadTargetNotes(prev => ({
        ...prev,
        [targetKey]: {
          ok: true,
          warning: firebaseWarning,
          text: noteText
        }
      }));
      setStatusBanner(noteText);
    } catch (err) {
      const reason = err instanceof Error ? err.message : '';
      const errText = reason ? (language === 'en' ? `Video upload failed: ${reason}` : `ভিডিও আপলোড ব্যর্থ: ${reason}`) : (language === 'en' ? 'Video upload failed.' : "ভিডিও আপলোড করতে সমস্যা হয়েছে।");
      setUploadTargetNotes(prev => ({
        ...prev,
        [targetKey]: {
          ok: false,
          warning: errText,
          text: errText
        }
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
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true
      });
      audioChunksRef.current = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.ondataavailable = event => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };
      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, {
          type: 'audio/webm'
        });
        const audioUrl = URL.createObjectURL(audioBlob);
        setRecordedAudioUrl(audioUrl);
        setRecorderTarget(target);
        const isFreeRecTarget = target === 'trailer' || formPrice <= 0 || typeof target === 'number' && (target === 0 || Boolean(episodes[target]?.isFree));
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
                Authorization: `Bearer ${activeToken}`
              },
              body: JSON.stringify({
                fileData: base64Data,
                fileName: `voice_record_${Date.now()}.webm`,
                mediaType: 'audio',
                accessTier: recTier
              })
            });
            const data = await res.json();
            if (res.ok && data.url) {
              if (data.previewUrl) {
                setPreviewUrls(prev => ({
                  ...prev,
                  [data.url]: data.previewUrl
                }));
              }
              if (target === 'trailer') {
                setTrailerAudioUrl(data.url);
              } else {
                setEpisodes(prev => prev.map((ep, idx) => idx === target ? {
                  ...ep,
                  audioUrl: data.url
                } : ep));
              }
              setStatusBanner("\u09B0\u09C7\u0995\u09B0\u09CD\u09A1 \u0995\u09B0\u09BE \u09AD\u09DF\u09C7\u09B8 \u0985\u09A1\u09BF\u0993 \u09B8\u09AB\u09B2\u09AD\u09BE\u09AC\u09C7 \u09AF\u09C1\u0995\u09CD\u09A4 \u09B9\u09DF\u09C7\u099B\u09C7!");
            }
          }
        };
        reader.readAsDataURL(audioBlob);

        // Stop all audio tracks
        stream.getTracks().forEach(track => track.stop());
      };
      mediaRecorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerIntervalRef.current = window.setInterval(() => {
        setRecordingSeconds(prev => prev + 1);
      }, 1000);
    } catch {
      alert("\u09AE\u09BE\u0987\u0995\u09CD\u09B0\u09CB\u09AB\u09CB\u09A8 \u0985\u09CD\u09AF\u09BE\u0995\u09CD\u09B8\u09C7\u09B8 \u0995\u09B0\u09A4\u09C7 \u09B8\u09AE\u09B8\u09CD\u09AF\u09BE \u09B9\u099A\u09CD\u099B\u09C7\u0964 \u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u09AC\u09CD\u09B0\u09BE\u0989\u099C\u09BE\u09B0\u09C7 \u09AE\u09BE\u0987\u0995\u09CD\u09B0\u09CB\u09AB\u09CB\u09A8 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09A6\u09BF\u09A8\u0964");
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
        headers: {
          Authorization: `Bearer ${authToken}`
        }
      });
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `goppo-kahini-catalog-backup-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusBanner("\u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u0995\u09CD\u09AF\u09BE\u099F\u09BE\u09B2\u0997 \u09AC\u09CD\u09AF\u09BE\u0995\u0986\u09AA \u09A1\u09BE\u0989\u09A8\u09B2\u09CB\u09A1 \u09B8\u09AE\u09CD\u09AA\u09A8\u09CD\u09A8 \u09B9\u09DF\u09C7\u099B\u09C7!");
    } catch {
      setStatusBanner("\u09AC\u09CD\u09AF\u09BE\u0995\u0986\u09AA \u09A1\u09BE\u0989\u09A8\u09B2\u09CB\u09A1\u09C7 \u09A4\u09CD\u09B0\u09C1\u099F\u09BF\u0964");
    }
  };
  const demoStoriesInCatalog = stories.filter(s => DEMO_STORY_IDS.has(s.id));
  const draftStoriesCount = stories.filter(s => s.publicationStatus === 'draft').length;

  // Filtered stories
  const filteredStories = stories.filter(s => {
    if (filterLang !== 'all' && s.language !== filterLang) return false;
    if (filterCategory !== 'all' && s.category !== filterCategory) return false;
    if (filterPubStatus !== 'all' && s.publicationStatus !== filterPubStatus) return false;
    if (catalogSearch.trim()) {
      const q = catalogSearch.toLowerCase();
      return s.title.toLowerCase().includes(q) || s.writer.toLowerCase().includes(q) || s.narrator.toLowerCase().includes(q) || s.genre.toLowerCase().includes(q);
    }
    return true;
  });

  // Unauthorized / Signed-out Gate: Real Firebase Authentication Only (Zero hardcoded credentials or bypasses)
  if (!isAuthorizedStaff) {
    return <div className="py-12 max-w-lg mx-auto px-4">
        <div className="rounded-2xl bg-gradient-to-b from-[#18131B] via-[#100D14] to-[#0A090C] border border-white/[0.08] p-6 sm:p-8 space-y-6 shadow-2xl shadow-black/80">
          <div className="text-center space-y-2">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-red-500/20 to-transparent border border-red-500/30 text-[#EF4444] mb-1">
              <Shield className="h-6 w-6" />
            </div>
            <h1 className="font-editorial text-2xl font-bold text-[#F5F2EB]">{"\n              Goppo Kahini \xB7 \u09B8\u09C1\u09B0\u0995\u09CD\u09B7\u09BF\u09A4 \u09B8\u09CD\u099F\u09C1\u09A1\u09BF\u0993 \u09B2\u0997\u0987\u09A8\n            "}</h1>
            <p className="text-xs sm:text-sm text-[#A69E95]">{"\n              \u09AA\u09CD\u09B0\u09B6\u09BE\u09B8\u09A8\u09BF\u0995 \u09B8\u09CD\u099F\u09C1\u09A1\u09BF\u0993 \u0985\u09CD\u09AF\u09BE\u0995\u09CD\u09B8\u09C7\u09B8 \u0995\u09B0\u09A4\u09C7 \u0985\u09A8\u09C1\u09AE\u09CB\u09A6\u09BF\u09A4 Owner/Admin \u0985\u09A5\u09AC\u09BE Editor Firebase \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F \u09A6\u09BF\u09DF\u09C7 \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964\n            "}</p>
          </div>

          {user && !isAuthorizedStaff && <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-2">
              <p className="font-semibold">{"\n                \u09AC\u09B0\u09CD\u09A4\u09AE\u09BE\u09A8 \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F ("}{user.email}{") \u0985\u09A8\u09C1\u09AE\u09CB\u09A6\u09BF\u09A4 \u09B8\u09CD\u099F\u09BE\u09AB \u09A8\u09DF\u0964\n              "}</p>
              <button type="button" onClick={async () => {
            if (auth) {
              await signOut(auth).catch(() => {});
            }
            if (onAdminLogout) onAdminLogout();
          }} className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white font-semibold cursor-pointer">{"\n                \u0985\u09A8\u09CD\u09AF \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F\u09C7 \u09B2\u0997\u0987\u09A8 \u0995\u09B0\u09A4\u09C7 \u09B8\u09BE\u0987\u09A8 \u0986\u0989\u099F \u0995\u09B0\u09C1\u09A8\n              "}</button>
            </div>}

          {!isFirebaseConfigured && <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-1.5">
              <p className="font-bold text-amber-300">{"Firebase \u09B8\u0982\u09AF\u09CB\u0997 \u09AC\u09B0\u09CD\u09A4\u09AE\u09BE\u09A8\u09C7 \u09A1\u09BF\u09B8\u09C7\u09AC\u09C7\u09B2 \u0995\u09B0\u09BE \u09B0\u09DF\u09C7\u099B\u09C7"}</p>
              <p>{"\n                \u09AA\u09C2\u09B0\u09CD\u09AC\u09C7\u09B0 Firebase \u09AA\u09CD\u09B0\u09CB\u099C\u09C7\u0995\u09CD\u099F \u09B8\u0982\u09AF\u09CB\u0997 \u09AC\u09BF\u099A\u09CD\u099B\u09BF\u09A8\u09CD\u09A8 \u0995\u09B0\u09BE \u09B9\u09DF\u09C7\u099B\u09C7\u0964 \u0986\u09AA\u09A8\u09BE\u09B0 \u09A8\u09A4\u09C1\u09A8 Firebase \u09AA\u09CD\u09B0\u09CB\u099C\u09C7\u0995\u09CD\u099F \u0995\u09BE\u09A8\u09C7\u0995\u09CD\u099F \u0995\u09B0\u09BE\u09B0 \u09AA\u09B0 \u0985\u09CD\u09AF\u09BE\u09A1\u09AE\u09BF\u09A8 \u0993 \u098F\u09A1\u09BF\u099F\u09B0 \u09B2\u0997\u0987\u09A8 \u09AA\u09C1\u09A8\u09B0\u09BE\u09DF \u09B8\u0995\u09CD\u09B0\u09BF\u09DF \u09B9\u09AC\u09C7\u0964\n              "}</p>
            </div>}

          {authNotice && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 text-center">
              {authNotice}
            </div>}

          {authError && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 text-center">
              {authError}
            </div>}

          <button type="button" disabled={busy || !isFirebaseConfigured} onClick={handleFirebaseGoogleLogin} className="w-full py-3 px-4 rounded-xl bg-white hover:bg-gray-50 text-gray-900 border border-gray-200 font-semibold text-sm transition-all shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-3">
            <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z" />
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.19v3.15C3.17 21.3 7.23 24 12 24z" />
              <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.19C.43 8.12 0 9.87 0 12s.43 3.88 1.19 5.42l4.09-3.15z" />
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.23 0 3.17 2.7 1.19 6.58l4.09 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
            </svg>
            <span>{busy ? "\u09AF\u09BE\u099A\u09BE\u0987 \u09B9\u099A\u09CD\u099B\u09C7..." : "Google \u09A6\u09BF\u09DF\u09C7 \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8"}</span>
          </button>

          <div className="flex items-center gap-3 text-[11px] text-[#7D7670]">
            <div className="h-px flex-1 bg-white/[0.08]" />
            <span>{"\u0985\u09A5\u09AC\u09BE \u0987\u09AE\u09C7\u0987\u09B2 \u0993 \u09AA\u09BE\u09B8\u0993\u09DF\u09BE\u09B0\u09CD\u09A1"}</span>
            <div className="h-px flex-1 bg-white/[0.08]" />
          </div>

          <form onSubmit={handleFirebaseEmailLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#A69E95]">{"\u0985\u09A8\u09C1\u09AE\u09CB\u09A6\u09BF\u09A4 \u0987\u09AE\u09C7\u0987\u09B2"}</label>
              <input type="email" required autoComplete="username" value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="name@domain.com" className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-[#A69E95]">{"\u09AA\u09BE\u09B8\u0993\u09DF\u09BE\u09B0\u09CD\u09A1"}</label>
                <button type="button" disabled={busy || !isFirebaseConfigured} onClick={handleAdminPasswordReset} className="text-[11px] font-medium text-red-400 hover:text-red-300 cursor-pointer disabled:opacity-50">{"\n                  \u09AA\u09BE\u09B8\u0993\u09DF\u09BE\u09B0\u09CD\u09A1 \u09AD\u09C1\u09B2\u09C7 \u0997\u09C7\u099B\u09C7\u09A8?\n                "}</button>
              </div>
              <input type="password" required autoComplete="current-password" value={authPassword} onChange={e => setAuthPassword(e.target.value)} placeholder="••••••••" className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
            </div>

            <button type="submit" disabled={busy || !isFirebaseConfigured} className="w-full py-3 px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-[#F5F2EB] transition-colors cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50">
              <Key className="h-3.5 w-3.5 text-red-400" />
              <span>{busy ? "\u09AF\u09BE\u099A\u09BE\u0987 \u09B9\u099A\u09CD\u099B\u09C7..." : "\u0987\u09AE\u09C7\u0987\u09B2 \u0993 \u09AA\u09BE\u09B8\u0993\u09DF\u09BE\u09B0\u09CD\u09A1 \u09A6\u09BF\u09DF\u09C7 \u09AA\u09CD\u09B0\u09AC\u09C7\u09B6 \u0995\u09B0\u09C1\u09A8"}</span>
            </button>
          </form>
        </div>
      </div>;
  }
  const availableTabs: Array<{
    id: typeof activeTab;
    label: string;
    count?: number;
  }> = [...(hasPermission('manage_stories') || hasPermission('manage_hero') ? [{
    id: 'catalog' as const,
    label: "\uD83D\uDCDA \u0995\u09A8\u09CD\u099F\u09C7\u09A8\u09CD\u099F \u09A4\u09BE\u09B2\u09BF\u0995\u09BE \u0993 \u09AA\u09B0\u09BF\u099A\u09BE\u09B2\u09A8\u09BE",
    count: stories.length
  }] : []), ...(hasPermission('manage_stories') ? [{
    id: 'create_edit' as const,
    label: editingId ? "\u270F\uFE0F \u0997\u09B2\u09CD\u09AA \u09B8\u09AE\u09CD\u09AA\u09BE\u09A6\u09A8\u09BE" : "\u270D\uFE0F \u09A8\u09A4\u09C1\u09A8 \u0997\u09B2\u09CD\u09AA \u09AF\u09CB\u0997 \u0995\u09B0\u09C1\u09A8"
  }] : []), ...(hasPermission('manage_media') ? [{
    id: 'audio_recorder' as const,
    label: "\uD83C\uDF99\uFE0F \u09AD\u09DF\u09C7\u09B8 \u09B0\u09C7\u0995\u09B0\u09CD\u09A1\u09BE\u09B0 \u0993 \u0985\u09A1\u09BF\u0993 \u0986\u09AA\u09B2\u09CB\u09A1"
  }] : []), ...(isOwnerAdmin || hasPermission('manage_categories') ? [{
    id: 'platform_settings' as const,
    label: "\u2699\uFE0F \u0995\u09CD\u09AF\u09BE\u099F\u09BE\u0997\u09B0\u09BF \u0993 \u09AA\u09CD\u09B2\u09CD\u09AF\u09BE\u099F\u09AB\u09B0\u09CD\u09AE \u09B8\u09C7\u099F\u09BF\u0982\u09B8"
  }] : []), ...(isOwnerAdmin ? [{
    id: 'ad_management' as const,
    label: "\uD83D\uDCE2 \u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 \u0993 \u09B8\u09CD\u09B2\u099F \u09B8\u09C7\u099F\u09BF\u0982\u09B8"
  }, {
    id: 'editors_rbac' as const,
    label: language === 'en' ? `👑 Editors & Roles (${allEditors.length})` : language === 'hi' ? `👑 एडिटर और भूमिकाएँ (${allEditors.length})` : `👑 এডিটর ও রোল (${allEditors.length})`,
  }, {
    id: 'firebase_hub' as const,
    label: "\uD83D\uDD25 \u09AB\u09BE\u09AF\u09BC\u09BE\u09B0\u09AC\u09C7\u09B8 \u09AC\u09CD\u09AF\u09BE\u0995\u098F\u09A8\u09CD\u09A1 \u09B9\u09BE\u09AC"
  }, {
    id: 'users_orders' as const,
    label: language === 'en' ? `👥 Customer Data & Orders (${allUsers.length})` : language === 'hi' ? `👥 ग्राहक डेटा और ऑर्डर (${allUsers.length})` : `👥 কাস্টমার ডেটা ও অর্ডার (${allUsers.length})`,
  }, {
    id: 'affiliate_management' as const,
    label: language === 'hi' ? "\u090F\u092B\u093F\u0932\u093F\u090F\u091F \u092A\u094D\u0930\u092C\u0902\u0927\u0928 (Demo)" : "\u0985\u09CD\u09AF\u09BE\u09AB\u09BF\u09B2\u09BF\u09AF\u09BC\u09C7\u099F \u09AE\u09CD\u09AF\u09BE\u09A8\u09C7\u099C\u09AE\u09C7\u09A8\u09CD\u099F (Demo)"
  }] : [])];
  const effectiveTab = availableTabs.some(t => t.id === activeTab) ? activeTab : availableTabs[0]?.id || 'catalog';
  return <div className="space-y-6 pb-16">
      {/* Top Banner / Breadcrumb Bar */}
      <div className="rounded-2xl bg-gradient-to-b from-[#18131B] via-[#120F16] to-[#0A090C] border border-white/[0.08] p-5 sm:p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-500/20 border border-red-500/30 text-[11px] font-semibold text-red-300">
              <Shield className="h-3 w-3" />
              {isOwnerAdmin ? "Owner / Admin \u09B8\u09CD\u099F\u09C1\u09A1\u09BF\u0993" : "Editor \u09B8\u09CD\u099F\u09C1\u09A1\u09BF\u0993 (\u09B8\u09C0\u09AE\u09BF\u09A4 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF)"}
            </span>
            <span className="text-xs text-[#A69E95] font-mono-num">{user?.email}</span>
          </div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#F5F2EB]">{"\n            Goppo Kahini \xB7 \u0995\u09A8\u09CD\u099F\u09C7\u09A8\u09CD\u099F \u0993 \u0985\u09A1\u09BF\u0993 \u09AE\u09CD\u09AF\u09BE\u09A8\u09C7\u099C\u09AE\u09C7\u09A8\u09CD\u099F\n          "}</h1>
          <p className="text-xs sm:text-sm text-[#A69E95]">
            {isOwnerAdmin ? "\u0985\u09A1\u09BF\u0993 \u0997\u09B2\u09CD\u09AA, \u09B2\u09BE\u0987\u09AD \u09B0\u09C7\u0995\u09B0\u09CD\u09A1\u09BF\u0982, \u0985\u09CD\u09AF\u09BE\u09A8\u09BF\u09AE\u09C7\u09B6\u09A8, \u09AB\u09BF\u09B2\u09CD\u09AE, \u098F\u09A1\u09BF\u099F\u09B0 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF, \u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 \u09A1\u09C7\u099F\u09BE \u0993 \u09B8\u09BF\u09B8\u09CD\u099F\u09C7\u09AE \u09A8\u09BF\u09AF\u09BC\u09A8\u09CD\u09A4\u09CD\u09B0\u09A3 \u0995\u09C7\u09A8\u09CD\u09A6\u09CD\u09B0\u0964" : "\u0986\u09AA\u09A8\u09BE\u09B0 \u0985\u09A8\u09C1\u09AE\u09CB\u09A6\u09BF\u09A4 \u0995\u09A8\u09CD\u099F\u09C7\u09A8\u09CD\u099F, \u0985\u09A1\u09BF\u0993 \u0993 \u09B9\u09BF\u09B0\u09CB \u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09A8 \u09AA\u09B0\u09BF\u099A\u09BE\u09B2\u09A8\u09BE \u0995\u09B0\u09C1\u09A8\u0964"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onSwitchToLiveSite && <button type="button" onClick={onSwitchToLiveSite} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-[#F5F2EB] cursor-pointer">
              <ExternalLink className="h-3.5 w-3.5 text-red-400" />
              <span>{"\u09B2\u09BE\u0987\u09AD \u09B8\u09BE\u0987\u099F \u09A6\u09C7\u0996\u09C1\u09A8"}</span>
            </button>}

          {isOwnerAdmin && <button type="button" onClick={handleExportJson} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-[#F5F2EB] cursor-pointer">
              <Download className="h-3.5 w-3.5 text-red-400" />
              <span>{"\u09AC\u09CD\u09AF\u09BE\u0995\u0986\u09AA \u09A1\u09BE\u0989\u09A8\u09B2\u09CB\u09A1"}</span>
            </button>}

          {onAdminLogout && <button type="button" onClick={onAdminLogout} className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-xs font-semibold text-red-300 cursor-pointer">{"\n              \u09B2\u0997\u0986\u0989\u099F\n            "}</button>}
        </div>
      </div>

      {statusBanner && <div className="px-4 py-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs sm:text-sm text-red-200 flex items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#EF4444] shrink-0" />
            <span>{statusBanner}</span>
          </div>
          <button type="button" onClick={() => setStatusBanner(null)} className="text-red-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>}

      {/* Main RBAC Tab Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 border-b border-white/[0.06]">
        {availableTabs.map(tab => <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)} className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 ${effectiveTab === tab.id ? 'bg-gradient-to-r from-red-500/20 via-red-500/10 to-transparent border border-red-500/35 text-red-400 shadow-sm' : 'bg-white/[0.02] hover:bg-white/[0.06] text-[#A69E95] hover:text-[#F5F2EB] border border-white/[0.04]'}`}>
            <span>{tab.label}</span>
            {tab.count !== undefined && <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded-full bg-white/[0.08] text-white/80">
                {tab.count}
              </span>}
          </button>)}
      </div>

      {/* STUDIO OVERVIEW DASHBOARD KPI STRIP */}
      {(() => {
      const totalStoriesCount = stories.length;
      const publishedStoriesCount = stories.filter(s => s.publicationStatus === 'published').length;
      const draftStoriesCount = totalStoriesCount - publishedStoriesCount;
      const totalEpisodesCount = stories.reduce((sum, s) => sum + (s.episodes?.length || 0), 0);
      const verifiedOrdersList = allOrders.filter(o => o.status === 'VERIFIED');
      const pendingOrdersCount = allOrders.filter(o => o.status === 'PENDING').length;
      const failedOrdersCount = allOrders.filter(o => o.status === 'FAILED').length;
      const verifiedRevenueInr = verifiedOrdersList.reduce((sum, o) => sum + (o.amountInr || 0), 0);
      const recentVerifiedOrders = [...verifiedOrdersList].sort((a, b) => Date.parse(b.verifiedAt || b.createdAt) - Date.parse(a.verifiedAt || a.createdAt)).slice(0, 5);
      return <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3">
              <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.07]">
                <p className="text-[11px] text-[#A69E95]">{"\u09AE\u09CB\u099F \u0997\u09B2\u09CD\u09AA"}</p>
                <p className="font-mono-num text-xl font-bold text-[#F5F2EB] mt-0.5">{totalStoriesCount}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-emerald-500/20">
                <p className="text-[11px] text-[#A69E95]">{"\u09AA\u09BE\u09AC\u09B2\u09BF\u09B6\u09A1 \u0997\u09B2\u09CD\u09AA"}</p>
                <p className="font-mono-num text-xl font-bold text-emerald-400 mt-0.5">{publishedStoriesCount}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-amber-500/20">
                <p className="text-[11px] text-[#A69E95]">{"\u09A1\u09CD\u09B0\u09BE\u09AB\u099F \u0997\u09B2\u09CD\u09AA"}</p>
                <p className="font-mono-num text-xl font-bold text-amber-300 mt-0.5">{draftStoriesCount}</p>
              </div>
              <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.07]">
                <p className="text-[11px] text-[#A69E95]">{"\u09AE\u09CB\u099F \u09AA\u09B0\u09CD\u09AC (Episodes)"}</p>
                <p className="font-mono-num text-xl font-bold text-[#F5F2EB] mt-0.5">{totalEpisodesCount}</p>
              </div>
              {isOwnerAdmin && <>
                  <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.07]">
                    <p className="text-[11px] text-[#A69E95]">{"\u09AE\u09CB\u099F \u09A8\u09BF\u09AC\u09A8\u09CD\u09A7\u09BF\u09A4 \u0987\u0989\u099C\u09BE\u09B0"}</p>
                    <p className="font-mono-num text-xl font-bold text-[#F5F2EB] mt-0.5">{allUsers.length}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-emerald-500/20">
                    <p className="text-[11px] text-[#A69E95]">{"\u09AE\u09CB\u099F \u09AF\u09BE\u099A\u09BE\u0987\u0995\u09C3\u09A4 \u09AC\u09BF\u0995\u09CD\u09B0\u09BF"}</p>
                    <p className="font-mono-num text-xl font-bold text-emerald-400 mt-0.5">{verifiedOrdersList.length}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-red-500/25">
                    <p className="text-[11px] text-[#A69E95]">{"\u09AF\u09BE\u099A\u09BE\u0987\u0995\u09C3\u09A4 \u09AE\u09CB\u099F \u0986\u09AF\u09BC"}</p>
                    <p className="font-mono-num text-xl font-bold text-[#EF4444] mt-0.5">₹{verifiedRevenueInr}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-amber-500/20">
                    <p className="text-[11px] text-[#A69E95]">{"\u09AA\u09C7\u09A8\u09CD\u09A1\u09BF\u0982 \u09AA\u09C7\u09AE\u09C7\u09A8\u09CD\u099F"}</p>
                    <p className="font-mono-num text-xl font-bold text-amber-300 mt-0.5">{pendingOrdersCount}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-red-500/20">
                    <p className="text-[11px] text-[#A69E95]">{"\u09AC\u09CD\u09AF\u09B0\u09CD\u09A5 \u09AA\u09C7\u09AE\u09C7\u09A8\u09CD\u099F"}</p>
                    <p className="font-mono-num text-xl font-bold text-red-400 mt-0.5">{failedOrdersCount}</p>
                  </div>
                </>}
            </div>

            {isOwnerAdmin && recentVerifiedOrders.length > 0 && effectiveTab === 'catalog' && <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#F5F2EB]">{"\u09B8\u09BE\u09AE\u09CD\u09AA\u09CD\u09B0\u09A4\u09BF\u0995 \u09AF\u09BE\u099A\u09BE\u0987\u0995\u09C3\u09A4 \u0995\u09CD\u09B0\u09AF\u09BC (Recent Purchases)"}</p>
                  <button type="button" onClick={() => setActiveTab('users_orders')} className="text-[11px] font-semibold text-red-400 hover:text-red-300 cursor-pointer">{"\n                    \u09B8\u09AC \u09A6\u09C7\u0996\u09C1\u09A8 \u2192\n                  "}</button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {recentVerifiedOrders.map(ord => <div key={ord.orderId} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#0E0C12] border border-white/[0.05] text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-[#F5F2EB] truncate">{ord.itemTitle}</p>
                        <p className="font-mono text-[10px] text-[#A69E95] truncate">{ord.orderId}</p>
                      </div>
                      <span className="font-mono-num font-bold text-emerald-400 shrink-0">₹{ord.amountInr}</span>
                    </div>)}
                </div>
              </div>}
          </div>;
    })()}

      {/* TAB 1: STORY CATALOG LIST & MANAGEMENT */}
      {effectiveTab === 'catalog' && <div className="space-y-5">
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#A69E95]">{"\u09AD\u09BE\u09B7\u09BE:"}</span>
              {(['all', 'bn', 'hi'] as const).map(l => <button key={l} type="button" onClick={() => setFilterLang(l)} className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${filterLang === l ? 'bg-[#EF4444] text-white' : 'bg-white/[0.04] text-[#A69E95] hover:text-[#F5F2EB]'}`}>
                  {l === 'all' ? "\u09B8\u09AC" : l === 'bn' ? "\u09AC\u09BE\u0982\u09B2\u09BE" : "\u0939\u093F\u0902\u0926\u0940"}
                </button>)}

              <span className="text-xs text-[#A69E95] ml-2">{"\u09AC\u09BF\u09AD\u09BE\u0997:"}</span>
              {(['all', 'audio', 'animation', 'films'] as const).map(c => <button key={c} type="button" onClick={() => setFilterCategory(c)} className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize cursor-pointer ${filterCategory === c ? 'bg-[#EF4444] text-white' : 'bg-white/[0.04] text-[#A69E95] hover:text-[#F5F2EB]'}`}>
                  {c === 'all' ? "\u09B8\u09AC" : c === 'audio' ? "\u0985\u09A1\u09BF\u0993 \u0997\u09B2\u09CD\u09AA" : c === 'animation' ? "\u0985\u09CD\u09AF\u09BE\u09A8\u09BF\u09AE\u09C7\u09B6\u09A8" : "\u09AB\u09BF\u09B2\u09CD\u09AE"}
                </button>)}

              <span className="text-xs text-[#A69E95] ml-2">{"\u0985\u09AC\u09B8\u09CD\u09A5\u09BE:"}</span>
              {(['all', 'published', 'draft'] as const).map(st => <button key={st} type="button" onClick={() => setFilterPubStatus(st)} className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${filterPubStatus === st ? st === 'draft' ? 'bg-amber-500 text-black' : 'bg-[#EF4444] text-white' : st === 'draft' && draftStoriesCount > 0 ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25' : 'bg-white/[0.04] text-[#A69E95] hover:text-[#F5F2EB]'}`}>
                  {st === 'all' ? (language === 'en' ? 'All' : language === 'hi' ? 'सभी' : 'সব') : st === 'published' ? (language === 'en' ? 'Live' : language === 'hi' ? 'लाइव' : 'লাইভ') : (language === 'en' ? `Draft (${draftStoriesCount})` : language === 'hi' ? `ड्राफ्ट (${draftStoriesCount})` : `ড্রাফট (${draftStoriesCount})`)}
                </button>)}
            </div>

            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <div className="relative flex-1 min-w-[180px] sm:w-56">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A69E95]" />
                <input type="text" placeholder={"\u0997\u09B2\u09CD\u09AA \u09AC\u09BE \u09B2\u09C7\u0996\u0995 \u0996\u09C1\u0981\u099C\u09C1\u09A8..."} value={catalogSearch} onChange={e => setCatalogSearch(e.target.value)} className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#0B090E] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
              </div>

              {isOwnerAdmin && demoStoriesInCatalog.length > 0 && <button type="button" disabled={busy} onClick={handleBulkDeleteDemoStories} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50">
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{"\u09B8\u09AC \u09A1\u09C7\u09AE\u09CB \u0997\u09B2\u09CD\u09AA \u09AE\u09C1\u099B\u09C1\u09A8 ("}{demoStoriesInCatalog.length})</span>
                </button>}

              <button type="button" onClick={() => {
            resetForm(false);
            setActiveTab('create_edit');
          }} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white text-xs font-semibold shrink-0 cursor-pointer shadow-md shadow-red-950/30">
                <Plus className="h-3.5 w-3.5" />
                <span>{"\u09A8\u09A4\u09C1\u09A8 \u0997\u09B2\u09CD\u09AA"}</span>
              </button>
            </div>
          </div>

          {/* Empty state when all demo stories are deleted or search matches none */}
          {filteredStories.length === 0 && <div className="p-8 rounded-2xl bg-white/[0.02] border border-white/[0.06] text-center space-y-3">
              <p className="text-sm text-[#A69E95]">
                {stories.length === 0 ? "\u0995\u09CD\u09AF\u09BE\u099F\u09BE\u09B2\u0997\u09C7 \u098F\u0996\u09A8\u09CB \u0995\u09CB\u09A8\u09CB \u0997\u09B2\u09CD\u09AA \u09A8\u09C7\u0987\u0964 \u098F\u0996\u09A8 \u201C\u09A8\u09A4\u09C1\u09A8 \u0997\u09B2\u09CD\u09AA\u201D \u09AC\u09BE\u099F\u09A8\u09C7 \u0995\u09CD\u09B2\u09BF\u0995 \u0995\u09B0\u09C7 \u0986\u09AA\u09A8\u09BE\u09B0 \u09AA\u09CD\u09B0\u09A5\u09AE \u09AE\u09CC\u09B2\u09BF\u0995 \u0997\u09B2\u09CD\u09AA \u0986\u09AA\u09B2\u09CB\u09A1 \u0995\u09B0\u09C1\u09A8\u0964" : "\u09AB\u09BF\u09B2\u09CD\u099F\u09BE\u09B0 \u09AC\u09BE \u09B8\u09BE\u09B0\u09CD\u099A\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09AE\u09C7\u09B2\u09C7 \u098F\u09AE\u09A8 \u0995\u09CB\u09A8\u09CB \u0997\u09B2\u09CD\u09AA \u09AA\u09BE\u0993\u09DF\u09BE \u09AF\u09BE\u09DF\u09A8\u09BF\u0964"}
              </p>
              {stories.length === 0 && hasPermission('manage_stories') && <button type="button" onClick={() => {
          resetForm(false);
          setActiveTab('create_edit');
        }} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white text-xs font-semibold cursor-pointer">
                  <Plus className="h-3.5 w-3.5" />
                  <span>{"\u09A8\u09A4\u09C1\u09A8 \u0997\u09B2\u09CD\u09AA \u0986\u09AA\u09B2\u09CB\u09A1 \u0995\u09B0\u09C1\u09A8"}</span>
                </button>}
            </div>}

          {/* Stories List */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredStories.map(story => <div key={story.id} className="p-4 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0E0C12] border border-white/[0.06] flex gap-4 hover:border-red-500/30 transition-all shadow-md">
                <div className="w-20 aspect-[3/4] rounded-xl overflow-hidden shrink-0 border border-white/[0.08] bg-[#0A090C] relative">
                  <ArtworkImage srcKeyOrUrl={story.coverArt} alt={story.title} className="h-full w-full object-cover" />
                  {story.isFeaturedHero && <span className="absolute top-1 right-1 h-5 w-5 rounded-full bg-[#EF4444] flex items-center justify-center text-white shadow-md">
                      <Star className="h-3 w-3 fill-current" />
                    </span>}
                </div>

                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-white/[0.06] text-[#A69E95]">
                        {story.language === 'bn' ? "\u09AC\u09BE\u0982\u09B2\u09BE" : "\u0939\u093F\u0902\u0926\u0940"} · {story.category}
                      </span>
                      {story.publicationStatus === 'draft' && <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/35">{"\n                          \u09A1\u09CD\u09B0\u09BE\u09AB\u099F (\u0985\u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4)\n                        "}</span>}
                      {story.isFeaturedHero && <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/30">{"\n                          \u09B9\u09BF\u09B0\u09CB \u09AC\u0995\u09CD\u09B8\u09C7 \u09B2\u09BE\u0987\u09AD\n                        "}</span>}
                      <span className="text-[10px] text-red-400 font-mono-num font-bold">
                        ₹{story.ticketPriceInr}
                      </span>
                    </div>

                    <h3 className="font-editorial text-base font-bold text-[#F5F2EB] truncate">
                      {story.title}
                    </h3>
                    <p className="text-xs text-[#A69E95] truncate">
                      {story.genre} · {story.episodes.length}{" \u09AA\u09B0\u09CD\u09AC \xB7 "}{story.totalDurationLabel}
                    </p>
                    <p className="text-xs text-[#7D7670] truncate">{"\n                      \u0995\u09A5\u0995: "}{story.narrator}{" \xB7 \u09B2\u09C7\u0996\u0995: "}{story.writer}
                    </p>
                  </div>

                  {/* Actions Bar (Permission-gated UI + Server Enforced) */}
                  <div className="pt-2 flex flex-wrap items-center gap-2">
                    {hasPermission('manage_hero') && <button type="button" onClick={() => handleSetHeroStory(story.id)} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${story.isFeaturedHero ? 'bg-[#EF4444] text-white shadow-sm' : 'bg-white/[0.04] hover:bg-white/[0.08] text-[#A69E95] hover:text-[#F5F2EB] border border-white/[0.06]'}`}>
                        <Star className="h-3 w-3" />
                        <span>{story.isFeaturedHero ? "\u09B9\u09BF\u09B0\u09CB \u09AC\u0995\u09CD\u09B8\u09C7 \u09B8\u09C7\u099F" : "\u09B9\u09BF\u09B0\u09CB \u09AC\u0995\u09CD\u09B8\u09C7 \u09A8\u09BF\u09A8"}</span>
                      </button>}

                    {hasPermission('manage_stories') && <>
                        <button type="button" onClick={() => loadIntoForm(story)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-xs font-semibold text-red-400 cursor-pointer">
                          <Edit3 className="h-3 w-3" />
                          <span>{story.publicationStatus === 'draft' ? "\u098F\u09A1\u09BF\u099F \u0993 \u09AA\u09CD\u09B0\u0995\u09BE\u09B6" : "\u098F\u09A1\u09BF\u099F"}</span>
                        </button>

                        {(isOwnerAdmin || story.publicationStatus === 'draft') && <button type="button" onClick={() => handleDeleteStory(story.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-xs font-semibold text-red-400 hover:text-red-300 border border-red-500/20 cursor-pointer ml-auto" title={"\u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09C1\u09A8"}>
                            <Trash2 className="h-3 w-3" />
                          </button>}
                      </>}
                  </div>
                </div>
              </div>)}
          </div>
        </div>}

      {/* TAB 2: CREATE / EDIT STORY WITH AUDIO UPLOAD & RECORDING */}
      {effectiveTab === 'create_edit' && hasPermission('manage_stories') && <form ref={storyFormRef} onSubmit={handleSaveStory} className="space-y-6">
          <div className="p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-6">
            {activeUpload && <div className="sticky top-3 z-30 p-3.5 rounded-xl bg-[#181016]/95 backdrop-blur-md border border-red-500/50 shadow-2xl shadow-red-950/50 space-y-2">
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
                  <div className="h-full rounded-full bg-gradient-to-r from-[#DC2626] via-[#EF4444] to-amber-400 transition-all duration-200" style={{
              width: `${Math.max(4, activeUpload.progress)}%`
            }} />
                </div>
                <p className="text-[11px] text-amber-200/90">{activeUpload.phase}</p>
              </div>}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-editorial text-xl font-bold text-[#F5F2EB]">
                    {editingId ? (language === 'en' ? `Edit Story: ${formTitle || editingId}` : language === 'hi' ? `कहानी संपादित करें: ${formTitle || editingId}` : `গল্প সম্পাদনা: ${formTitle || editingId}`) : (language === 'en' ? 'Publish New Content & Upload Audio' : language === 'hi' ? 'नई सामग्री प्रकाशित करें और ऑडियो अपलोड करें' : 'নতুন কন্টেন্ট প্রকাশ ও অডিও আপলোড')}
                  </h2>
                  {formPubStatus === 'draft' && <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/35 text-[11px] font-bold text-amber-300">{"\n                      \u09A1\u09CD\u09B0\u09BE\u09AB\u099F \u09AE\u09CB\u09A1\n                    "}</span>}
                  {!editingId && localDraftSavedAt && <span className="text-[11px] text-amber-300/80">{"\n                      \xB7 \u0985\u099F\u09CB-\u09AC\u09CD\u09AF\u09BE\u0995\u0986\u09AA \u09B8\u09C7\u09AD\u09A1 ("}{new Date(localDraftSavedAt).toLocaleTimeString('bn-BD', {
                  hour: '2-digit',
                  minute: '2-digit'
                })})
                    </span>}
                </div>
                <p className="text-xs text-[#A69E95]">{"\n                  \u0995\u09BE\u099C\u09C7\u09B0 \u09AE\u09BE\u099D\u09C7 \u09AC\u09CD\u09AF\u09B8\u09CD\u09A4 \u09B9\u09DF\u09C7 \u09AA\u09DC\u09B2\u09C7 \u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u09B8\u09AE\u09DF \u0989\u09AA\u09B0\u09C7 \u09AC\u09BE \u09A8\u09BF\u099A\u09C7 \u201C\u09A1\u09CD\u09B0\u09BE\u09AB\u099F \u09B8\u09C7\u09AD \u0995\u09B0\u09C1\u09A8\u201D \u09AC\u09BE\u099F\u09A8\u09C7 \u0995\u09CD\u09B2\u09BF\u0995 \u0995\u09B0\u09C7 \u09B0\u09C7\u0996\u09C7 \u09AF\u09C7\u09A4\u09C7 \u09AA\u09BE\u09B0\u09AC\u09C7\u09A8\u0964\n                "}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button type="button" disabled={busy} onClick={() => void submitStoryWithStatus('draft')} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-bold text-amber-200 cursor-pointer disabled:opacity-50">
                  <FileText className="h-3.5 w-3.5 text-amber-300" />
                  <span>{busy ? "\u09B8\u09C7\u09AD \u09B9\u099A\u09CD\u099B\u09C7..." : "\u09A1\u09CD\u09B0\u09BE\u09AB\u099F \u09B8\u09C7\u09AD \u0995\u09B0\u09C1\u09A8"}</span>
                </button>

                {editingId && <button type="button" onClick={() => resetForm(true)} className="px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-red-400 cursor-pointer">{"\n                    + \u09A8\u09A4\u09C1\u09A8 \u0997\u09B2\u09CD\u09AA \u09A4\u09C8\u09B0\u09BF \u0995\u09B0\u09C1\u09A8\n                  "}</button>}
              </div>
            </div>

            {!editingId && pendingLocalDraft && <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                    <RotateCcw className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                    <span>{"\u0986\u0997\u09C7 \u09B6\u09C1\u09B0\u09C1 \u0995\u09B0\u09BE \u098F\u0995\u099F\u09BF \u0985\u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u0985\u099F\u09CB-\u09AC\u09CD\u09AF\u09BE\u0995\u0986\u09AA \u09AA\u09BE\u0993\u09DF\u09BE \u0997\u09C7\u099B\u09C7"}</span>
                  </p>
                  <p className="text-[11px] text-amber-100/80">
                    {pendingLocalDraft.title?.trim() ? (language === 'en' ? `Title: "${pendingLocalDraft.title}"` : language === 'hi' ? `शीर्षक: "${pendingLocalDraft.title}"` : `শিরোনাম: "${pendingLocalDraft.title}"`) : (language === 'en' ? 'Untitled Draft' : language === 'hi' ? 'बिना शीर्षक ड्राफ्ट' : 'শিরোনামহীন খসড়া')}{" · "}{language === 'en' ? 'Saved at:' : language === 'hi' ? 'सहेजा गया:' : 'সংরক্ষিত সময়:'}{' '}
                    {new Date(pendingLocalDraft.savedAt).toLocaleString('bn-BD')}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button type="button" onClick={restoreLocalStoryDraft} className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold cursor-pointer">{"\n                    \u09AA\u09C1\u09A8\u09B0\u09C1\u09A6\u09CD\u09A7\u09BE\u09B0 \u0995\u09B0\u09C1\u09A8\n                  "}</button>
                  <button type="button" onClick={clearLocalStoryDraft} className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-[#F5F2EB] cursor-pointer">{"\n                    \u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09C1\u09A8\n                  "}</button>
                </div>
              </div>}

            {/* Language Selection & 1-Click Auto Hindi Conversion */}
            <div className="space-y-3 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-[#F5F2EB]">{"\u09AD\u09BE\u09B7\u09BE \u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09A8 \u0993 \u0985\u099F\u09CB-\u0995\u09A8\u09AD\u09BE\u09B0\u09CD\u099F (Language & Conversion)"}</label>
                  <p className="text-[11px] text-[#A69E95]">{"\n                    \u09B9\u09BF\u09A8\u09CD\u09A6\u09BF \u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09A8 \u0995\u09B0\u09B2\u09C7 \u09E7-\u0995\u09CD\u09B2\u09BF\u0995\u09C7 \u09AC\u09BE\u0982\u09B2\u09BE \u0997\u09B2\u09CD\u09AA\u0995\u09C7 \u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u09B8\u09CD\u09AC\u09AF\u09BC\u0982\u0995\u09CD\u09B0\u09BF\u09AF\u09BC \u09B8\u09BF\u09A8\u09C7\u09AE\u09CD\u09AF\u09BE\u099F\u09BF\u0995 \u09B9\u09BF\u09A8\u09CD\u09A6\u09BF\u09A4\u09C7 \u09B0\u09C2\u09AA\u09BE\u09A8\u09CD\u09A4\u09B0 \u0995\u09B0\u09A4\u09C7 \u09AA\u09BE\u09B0\u09C7\u09A8\u0964\n                  "}</p>
                </div>

                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => {
                setFormLanguage('bn');
                if (formCoverArt.startsWith('hi_')) setFormCoverArt('bn_cover_salbon');
              }} className={`px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-all ${formLanguage === 'bn' ? 'bg-[#EF4444] border-[#EF4444] text-white shadow-md' : 'bg-white/[0.02] border-white/[0.08] text-[#A69E95] hover:text-white'}`}>{"\n                    \u09AC\u09BE\u0982\u09B2\u09BE (Bengali)\n                  "}</button>
                  <button type="button" onClick={() => {
                setFormLanguage('hi');
                if (formCoverArt.startsWith('bn_')) setFormCoverArt('hi_cover_haveli');
              }} className={`px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-all ${formLanguage === 'hi' ? 'bg-[#EF4444] border-[#EF4444] text-white shadow-md' : 'bg-white/[0.02] border-white/[0.08] text-[#A69E95] hover:text-white'}`}>{"\n                    \u0939\u093F\u0902\u0926\u0940 (Hindi)\n                  "}</button>
                </div>
              </div>

              {/* Hindi Auto-Conversion & Template Bar */}
              <div className="pt-2 flex flex-wrap items-center gap-2 border-t border-white/[0.04]">
                {hasPermission('translate_stories') && <button type="button" disabled={isTranslating} onClick={handleTranslateToHindi} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-red-600/30 to-red-500/20 hover:from-red-600/40 hover:to-red-500/30 border border-red-500/40 text-xs font-semibold text-red-200 cursor-pointer shadow-sm transition-all disabled:opacity-50" title={"\u09AC\u09B0\u09CD\u09A4\u09AE\u09BE\u09A8 \u09AC\u09BE\u0982\u09B2\u09BE \u0997\u09B2\u09CD\u09AA\u099F\u09BF\u0995\u09C7 \u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u09A8\u09BF\u09B0\u09CD\u09AD\u09C1\u09B2 \u0993 \u09B8\u09BF\u09A8\u09C7\u09AE\u09CD\u09AF\u09BE\u099F\u09BF\u0995 \u09B9\u09BF\u09A8\u09CD\u09A6\u09BF\u09A4\u09C7 \u0985\u09A8\u09C1\u09AC\u09BE\u09A6 \u0995\u09B0\u09C7 \u09AB\u09B0\u09CD\u09AE \u09AA\u09C2\u09B0\u09A3 \u0995\u09B0\u09AC\u09C7"}>
                    {isTranslating ? <RefreshCw className="h-3.5 w-3.5 animate-spin text-red-400" /> : <Wand2 className="h-3.5 w-3.5 text-red-400" />}
                    <span>{isTranslating ? "\u09B9\u09BF\u09A8\u09CD\u09A6\u09BF\u09A4\u09C7 \u0985\u09A8\u09C1\u09AC\u09BE\u09A6 \u09B9\u099A\u09CD\u099B\u09C7..." : "\u2728 \u09B8\u09CD\u09AC\u09AF\u09BC\u0982\u0995\u09CD\u09B0\u09BF\u09AF\u09BC \u09B9\u09BF\u09A8\u09CD\u09A6\u09BF\u09A4\u09C7 \u09B0\u09C2\u09AA\u09BE\u09A8\u09CD\u09A4\u09B0 \u0995\u09B0\u09C1\u09A8 (Auto Translate to Hindi)"}</span>
                  </button>}

                <div className="flex items-center gap-1.5 ml-auto">
                  <span className="text-[11px] text-[#7D7670]">{"\u09B9\u09BF\u09A8\u09CD\u09A6\u09BF \u099F\u09C7\u09AE\u09AA\u09CD\u09B2\u09C7\u099F:"}</span>
                  <button type="button" onClick={() => handleLoadHindiPreset('banaras')} className="px-2.5 py-1 rounded bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-[#A69E95] hover:text-[#F5F2EB] border border-white/[0.06] cursor-pointer">{"\n                    \uD83C\uDFF0 \u0939\u0935\u0947\u0932\u0940 \u0925\u094D\u0930\u093F\u0932\u0930\n                  "}</button>
                  <button type="button" onClick={() => handleLoadHindiPreset('animation_film')} className="px-2.5 py-1 rounded bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-red-400 hover:text-red-300 border border-red-500/20 cursor-pointer">{"\n                    \uD83C\uDFAC \u0915\u093E\u0932\u091A\u0915\u094D\u0930 \u090F\u0928\u0940\u092E\u0947\u0936\u0928\n                  "}</button>
                </div>
              </div>
            </div>

            {/* Core Categories & Media Type (Audio vs Video) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">{"\u09AE\u09C2\u09B2 \u09AC\u09BF\u09AD\u09BE\u0997 (3 Core Categories)"}</label>
                <select value={formCategory} onChange={e => {
              const nextCat = e.target.value as ContentCategory;
              setFormCategory(nextCat);
              if (nextCat === 'animation' || nextCat === 'films') {
                setFormMediaType('video');
              } else {
                setFormMediaType('audio');
              }
            }} className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]">
                  <option value="audio">{"\u0985\u09A1\u09BF\u0993 \u0997\u09B2\u09CD\u09AA (Audio Stories - Newest Updates First)"}</option>
                  <option value="animation">{"\u0985\u09CD\u09AF\u09BE\u09A8\u09BF\u09AE\u09C7\u09B6\u09A8 (Animation - Video & Audio)"}</option>
                  <option value="films">{"\u09AB\u09BF\u09B2\u09CD\u09AE (Films - Video & Audio)"}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">{"\n                  \u09AE\u09BF\u09A1\u09BF\u09AF\u09BC\u09BE \u09AE\u09CB\u09A1 (Media Content Type)\n                "}</label>
                <div className="flex items-center gap-2 h-11">
                  <button type="button" onClick={() => setFormMediaType('video')} className={`flex-1 h-full rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition-all ${formMediaType === 'video' ? 'bg-red-500/20 border-[#EF4444] text-red-300 shadow-md' : 'bg-white/[0.02] border-white/[0.08] text-[#A69E95] hover:text-[#F5F2EB]'}`}>
                    <Video className="h-3.5 w-3.5 text-[#EF4444]" />
                    <span>{"\u09AD\u09BF\u09A1\u09BF\u0993 \u0995\u09A8\u09CD\u099F\u09C7\u09A8\u09CD\u099F (.mp4 / .webm)"}</span>
                  </button>
                  <button type="button" onClick={() => setFormMediaType('audio')} className={`flex-1 h-full rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer transition-all ${formMediaType === 'audio' ? 'bg-red-500/20 border-[#EF4444] text-red-300 shadow-md' : 'bg-white/[0.02] border-white/[0.08] text-[#A69E95] hover:text-[#F5F2EB]'}`}>
                    <Music className="h-3.5 w-3.5 text-[#EF4444]" />
                    <span>{"\u0985\u09A1\u09BF\u0993 MP3 / WAV"}</span>
                  </button>
                </div>
              </div>

              {(formCategory === 'animation' || formCategory === 'films') && <div className="sm:col-span-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-300 flex items-center gap-2">
                  <Film className="h-4 w-4 text-[#EF4444] shrink-0" />
                  <span>
                    <strong>{formCategory === 'animation' ? "\u0985\u09CD\u09AF\u09BE\u09A8\u09BF\u09AE\u09C7\u09B6\u09A8" : "\u09AB\u09BF\u09B2\u09CD\u09AE"}{" \u09AE\u09CB\u09A1 \u09B8\u0995\u09CD\u09B0\u09BF\u09AF\u09BC:"}</strong>{" \u0986\u09AA\u09A8\u09BF \u09AD\u09BF\u09A1\u09BF\u0993 \u09AB\u09BE\u0987\u09B2 (.mp4 / .webm / .mov) \u09B8\u09B0\u09BE\u09B8\u09B0\u09BF \u0986\u09AA\u09B2\u09CB\u09A1 \u0995\u09B0\u09A4\u09C7 \u09AA\u09BE\u09B0\u09AC\u09C7\u09A8 \u098F\u09AC\u0982 \u0993\u09AF\u09BC\u09C7\u09AC\u09B8\u09BE\u0987\u099F\u09C7 \u09AB\u09C1\u09B2 \u09AD\u09BF\u09A1\u09BF\u0993 \u09AA\u09CD\u09B2\u09C7\u09AF\u09BC\u09BE\u09B0 \u09B8\u0995\u09CD\u09B0\u09BF\u09AF\u09BC \u09B9\u09AC\u09C7\u0964\n                  "}</span>
                </div>}
            </div>

            {/* Titles & Genre */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="block text-xs font-semibold text-[#F5F2EB]">
                  {formLanguage === 'hi' ? "\u0915\u0939\u093E\u0928\u0940 \u0915\u093E \u0936\u0940\u0930\u094D\u0937\u0915 (Title) *" : "\u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u09B6\u09BF\u09B0\u09CB\u09A8\u09BE\u09AE (Title) *"}
                </label>
                <input type="text" required placeholder={formLanguage === 'hi' ? "\u091C\u0948\u0938\u0947: \u092A\u0941\u0930\u093E\u0928\u0940 \u0939\u0935\u0947\u0932\u0940 \u0915\u0940 \u0926\u093E\u0938\u094D\u0924\u093E\u0928, \u0915\u093E\u0932\u091A\u0915\u094D\u0930 \u0915\u0940 \u0930\u0939\u0938\u094D\u092F\u092E\u092F\u0940 \u0918\u095C\u0940..." : "\u09AF\u09C7\u09AE\u09A8: \u0995\u09C1\u09AF\u09BC\u09BE\u09B6\u09BE\u09B0 \u09A1\u09BE\u0995, \u09A8\u09C0\u09B2 \u09AA\u09A6\u09CD\u09AE\u09C7\u09B0 \u09B0\u09B9\u09B8\u09CD\u09AF..."} value={formTitle} onChange={e => setFormTitle(e.target.value)} className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">
                  {formLanguage === 'hi' ? "\u0935\u093F\u0927\u093E / \u091C\u0949\u0928\u0930 (Genre) *" : "\u099C\u09A8\u09B0\u09BE / \u09A7\u09B0\u09A8 (Genre) *"}
                </label>
                <input type="text" required placeholder={formLanguage === 'hi' ? "\u091C\u0948\u0938\u0947: \u0930\u0939\u0938\u094D\u092F-\u0930\u094B\u092E\u093E\u0902\u091A, \u0905\u0932\u094C\u0915\u093F\u0915 / \u0939\u0949\u0930\u0930, \u091C\u093E\u0938\u0942\u0938\u0940..." : "\u09AF\u09C7\u09AE\u09A8: \u09B0\u09B9\u09B8\u09CD\u09AF-\u09B0\u09CB\u09AE\u09BE\u099E\u09CD\u099A, \u09AD\u09CC\u09A4\u09BF\u0995, \u0997\u09CB\u09AF\u09BC\u09C7\u09A8\u09CD\u09A6\u09BE..."} value={formGenre} onChange={e => setFormGenre(e.target.value)} className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">
                  {formLanguage === 'hi' ? "\u0909\u092A\u0936\u0940\u0930\u094D\u0937\u0915 (Subtitle)" : "\u0989\u09AA\u09B6\u09BF\u09B0\u09CB\u09A8\u09BE\u09AE (Subtitle)"}
                </label>
                <input type="text" placeholder={formLanguage === 'hi' ? "\u091C\u0948\u0938\u0947: \u0926\u0947\u0935\u0926\u093E\u0930 \u0915\u0947 \u091C\u0902\u0917\u0932\u094B\u0902 \u092E\u0947\u0902 \u0938\u0941\u0928\u0938\u093E\u0928 \u0939\u0935\u0947\u0932\u0940 \u0915\u093E \u0905\u0928\u0938\u0941\u0928\u093E \u0930\u093E\u091C" : "\u09AF\u09C7\u09AE\u09A8: \u098F\u0995\u099F\u09BF \u0985\u09A4\u09BF\u09AA\u09CD\u09B0\u09BE\u0995\u09C3\u09A4\u09BF\u0995 \u0997\u09BE \u099B\u09AE\u099B\u09AE\u09C7 \u09B0\u09B9\u09B8\u09CD\u09AF \u0995\u09BE\u09B9\u09BF\u09A8\u09C0"} value={formSubtitle} onChange={e => setFormSubtitle(e.target.value)} className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#F5F2EB]">
                    {formLanguage === 'hi' ? "\u0932\u0947\u0916\u0915 (Writer)" : "\u09B2\u09C7\u0996\u0995 (Writer)"}
                  </label>
                  <input type="text" value={formWriter} onChange={e => setFormWriter(e.target.value)} placeholder={formLanguage === 'hi' ? "\u0932\u0947\u0916\u0915 \u0915\u093E \u0928\u093E\u092E" : "\u09B2\u09C7\u0996\u0995\u09C7\u09B0 \u09A8\u09BE\u09AE"} className="w-full h-11 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#F5F2EB]">
                    {formLanguage === 'hi' ? "\u0915\u0925\u093E\u0935\u093E\u091A\u0915 (Narrator)" : "\u0995\u09A3\u09CD\u09A0\u09B6\u09BF\u09B2\u09CD\u09AA\u09C0 (Narrator)"}
                  </label>
                  <input type="text" value={formNarrator} onChange={e => setFormNarrator(e.target.value)} placeholder={formLanguage === 'hi' ? "\u0915\u0925\u093E\u0935\u093E\u091A\u0915 \u0915\u093E \u0928\u093E\u092E" : "\u0995\u09A5\u0995\u09C7\u09B0 \u09A8\u09BE\u09AE"} className="w-full h-11 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
                </div>
              </div>
            </div>

            {/* Synopsis */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#F5F2EB]">
                {formLanguage === 'hi' ? "\u0938\u093E\u0930\u093E\u0902\u0936 (Synopsis)" : "\u09B8\u09BE\u09B0\u09B8\u0982\u0995\u09CD\u09B7\u09C7\u09AA (Synopsis)"}
              </label>
              <textarea rows={3} placeholder={formLanguage === 'hi' ? "\u0915\u0939\u093E\u0928\u0940 \u0915\u093E \u092E\u0941\u0916\u094D\u092F \u0915\u0925\u093E\u0928\u0915 \u0914\u0930 \u0930\u094B\u092E\u093E\u0902\u091A\u0915 \u0935\u093F\u0935\u0930\u0923 \u0932\u093F\u0916\u0947\u0902..." : "\u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u09AE\u09C2\u09B2 \u09AA\u09CD\u09B2\u099F \u0993 \u0986\u0995\u09B0\u09CD\u09B7\u09A3\u09C0\u09AF\u09BC \u09AC\u09B0\u09CD\u09A3\u09A8\u09BE \u09B2\u09BF\u0996\u09C1\u09A8..."} value={formSynopsis} onChange={e => setFormSynopsis(e.target.value)} className="w-full p-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
            </div>

            {/* Pricing, Access Policy & Hero Feature */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">{"\u099F\u09BF\u0995\u09BF\u099F \u09AE\u09C2\u09B2\u09CD\u09AF (\u20B9 Inr)"}</label>
                <input type="number" min={0} value={formPrice} onChange={e => setFormPrice(Math.max(0, Number(e.target.value) || 0))} className="w-full h-10 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm font-mono-num text-[#EF4444] font-bold focus:outline-none focus:border-[#EF4444]" />
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {[{
                price: 0,
                label: "\u20B90 (\u09AB\u09CD\u09B0\u09BF)"
              }, {
                price: 5,
                label: '₹5'
              }, {
                price: 7,
                label: '₹7'
              }, {
                price: 9,
                label: '₹9'
              }].map(opt => <button key={opt.price} type="button" onClick={() => setFormPrice(opt.price)} className={`px-2 py-0.5 rounded-md text-[11px] font-mono-num font-semibold border transition-colors cursor-pointer ${formPrice === opt.price ? 'bg-[#EF4444]/20 border-[#EF4444] text-[#F5F2EB]' : 'bg-white/[0.03] border-white/[0.08] text-[#A69E95] hover:text-[#F5F2EB]'}`}>
                      {opt.label}
                    </button>)}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">{"\u0985\u09CD\u09AF\u09BE\u0995\u09CD\u09B8\u09C7\u09B8 \u09AA\u09B2\u09BF\u09B8\u09BF"}</label>
                <select value={formAccessPolicy} onChange={e => setFormAccessPolicy(e.target.value as AccessPolicy)} className="w-full h-10 px-2 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]">
                  <option value="ticket_only">{"\u09AA\u09B0\u09CD\u09AC \u09E7 \u09AB\u09CD\u09B0\u09BF \xB7 \u09AC\u09BE\u0995\u09BF \u09AA\u09B0\u09CD\u09AC\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u099F\u09BF\u0995\u09BF\u099F"}</option>
                  <option value="both">{"\u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u098F\u0995\u0995 \u099F\u09BF\u0995\u09BF\u099F (\u09AA\u09B0\u09CD\u09AC \u09E7 \u09AB\u09CD\u09B0\u09BF)"}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">{"\u09AA\u09CD\u09B0\u0995\u09BE\u09B6 \u0985\u09AC\u09B8\u09CD\u09A5\u09BE"}</label>
                <select value={formPubStatus} onChange={e => setFormPubStatus(e.target.value as PublicationStatus)} className="w-full h-10 px-2 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]">
                  <option value="published">{"\u09B2\u09BE\u0987\u09AD \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4 (Published)"}</option>
                  <option value="draft">{"\u09A1\u09CD\u09B0\u09BE\u09AB\u099F (Unpublished Draft)"}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#F5F2EB]">{"\u09AE\u09CB\u099F \u09B8\u09AE\u09AF\u09BC\u0995\u09BE\u09B2"}</label>
                <input type="text" placeholder={"\u09AF\u09C7\u09AE\u09A8: 28m, 1h 15m"} value={formDuration} onChange={e => setFormDuration(e.target.value)} className="w-full h-10 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
              </div>

              {hasPermission('manage_hero') && <div className="sm:col-span-4 pt-2">
                  <div className={`p-4 rounded-xl border flex items-center justify-between gap-4 ${formIsFeaturedHero ? 'bg-red-950/30 border-red-500/50' : 'bg-white/[0.03] border-white/[0.08]'}`}>
                    <div>
                      <h4 className="text-sm font-bold text-[#F5F2EB]">{"\u09B9\u09CB\u09AE\u09AA\u09C7\u099C \u09B9\u09BF\u09B0\u09CB \u09AC\u0995\u09CD\u09B8 (\u099A\u09B2\u099B\u09C7)"}</h4>
                      <p className="text-xs text-[#A69E95]">{"\u098F\u099F\u09BF \u0985\u09A8 \u0995\u09B0\u09B2\u09C7 \u098F\u0987 \u0997\u09B2\u09CD\u09AA\u099F\u09BF \u09B8\u09AC\u09BE\u09B0 \u09AA\u09CD\u09B0\u09A5\u09AE\u09C7 \u09B9\u09CB\u09AE\u09AA\u09C7\u099C\u09C7\u09B0 \u09AC\u09DC \u09AC\u09CD\u09AF\u09BE\u09A8\u09BE\u09B0 \u09AC\u09BE \"\u099A\u09B2\u099B\u09C7\" \u09B8\u09C7\u0995\u09B6\u09A8\u09C7 \u09A6\u09C7\u0996\u09BE \u09AF\u09BE\u09AC\u09C7\u0964"}</p>
                    </div>
                    <label className="inline-flex items-center cursor-pointer relative">
                      <input type="checkbox" checked={formIsFeaturedHero} onChange={e => setFormIsFeaturedHero(e.target.checked)} className="sr-only peer" />
                      <div className="w-11 h-6 bg-white/[0.1] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#EF4444]"></div>
                    </label>
                  </div>
                </div>}
            </div>

            {/* Artwork Cover Section */}
            <div className="space-y-3 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-[#F5F2EB]">{"\u0995\u09AD\u09BE\u09B0 \u09AA\u09CB\u09B8\u09CD\u099F\u09BE\u09B0 / \u0986\u09B0\u09CD\u099F\u0993\u09AF\u09BC\u09BE\u09B0\u09CD\u0995"}</label>
                <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium ${activeUpload ? 'bg-white/[0.03] border-white/[0.06] text-[#8C847C] cursor-not-allowed pointer-events-none' : 'bg-white/[0.06] hover:bg-white/[0.1] border-white/[0.08] text-[#F5F2EB] cursor-pointer'}`}>
                  {activeUpload?.target === 'artwork' ? <Loader2 className="h-3.5 w-3.5 text-red-400 animate-spin" /> : <Upload className="h-3.5 w-3.5 text-red-400" />}
                  <span>
                    {activeUpload?.target === 'artwork' ? (language === 'en' ? `Uploading (${activeUpload.progress}%)` : language === 'hi' ? `अपलोड हो रहा है (${activeUpload.progress}%)` : `আপলোড হচ্ছে (${activeUpload.progress}%)`) : (language === 'en' ? 'Upload Cover Image' : language === 'hi' ? 'कवर इमेज अपलोड करें' : 'নিজের ছবি আপলোড করুন')}
                  </span>
                  <input type="file" accept="image/*" disabled={Boolean(activeUpload)} onChange={handleArtworkFileUpload} className="hidden" />
                </label>
              </div>

              {activeUpload?.target === 'artwork' && <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/35 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-red-200">
                    <span className="truncate">{activeUpload.phase} ({activeUpload.fileName})</span>
                    <span className="font-mono-num font-bold shrink-0">{activeUpload.progress}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-black/50 overflow-hidden">
                    <div className="h-full rounded-full bg-gradient-to-r from-[#EF4444] to-amber-400 transition-all duration-200" style={{
                width: `${Math.max(4, activeUpload.progress)}%`
              }} />
                  </div>
                </div>}

              {uploadTargetNotes.artwork && activeUpload?.target !== 'artwork' && <div className={`px-3 py-2 rounded-lg text-[11px] flex items-center gap-1.5 border ${uploadTargetNotes.artwork.ok ? uploadTargetNotes.artwork.warning ? 'bg-amber-500/10 border-amber-500/30 text-amber-200' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/15 border-red-500/35 text-red-200'}`}>
                  {uploadTargetNotes.artwork.warning ? <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> : <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                  <span>{uploadTargetNotes.artwork.text}</span>
                </div>}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <select value={formCoverArt} onChange={e => {
              setFormCoverArt(e.target.value);
              setCustomArtworkUrl(null);
            }} className="w-full h-11 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]">
                  {ARTWORK_PRESETS.map(p => <option key={p.key} value={p.key}>
                      {p.label}
                    </option>)}
                </select>

                <div className="flex items-center gap-3">
                  <div className="h-14 w-12 rounded-lg overflow-hidden border border-white/[0.08] bg-[#0A090C] shrink-0">
                    <ArtworkImage srcKeyOrUrl={resolveAdminPreviewUrl(customArtworkUrl || formCoverArt) || customArtworkUrl || formCoverArt} alt="Preview" className="h-full w-full object-cover" />
                  </div>
                  <span className="text-xs text-[#A69E95]">
                    {customArtworkUrl ? "\u0995\u09BE\u09B8\u09CD\u099F\u09AE \u0986\u09AA\u09B2\u09CB\u09A1 \u0995\u09B0\u09BE \u09AA\u09CB\u09B8\u09CD\u099F\u09BE\u09B0 \u09B8\u0995\u09CD\u09B0\u09BF\u09DF \u09B0\u09DF\u09C7\u099B\u09C7" : "\u09AA\u09CD\u09B0\u09BF\u09B8\u09C7\u099F \u099B\u09AC\u09BF \u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09BF\u09A4 \u09B0\u09DF\u09C7\u099B\u09C7"}
                  </span>
                </div>
              </div>
            </div>

            {/* Trailer Media Section: Video & Audio Options */}
            <div className="p-4 rounded-xl bg-gradient-to-b from-[#1C1217] to-[#120B0E] border border-red-500/25 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-editorial text-sm font-bold text-[#F5F2EB] flex items-center gap-2">
                    {formMediaType === 'video' ? <Video className="h-4 w-4 text-[#EF4444]" /> : <Music className="h-4 w-4 text-[#EF4444]" />}
                    {formMediaType === 'video' ? "\u09AB\u09CD\u09B0\u09BF \u099F\u09CD\u09B0\u09C7\u09B2\u09BE\u09B0 \u09AD\u09BF\u09A1\u09BF\u0993 \u09AB\u09BE\u0987\u09B2 / \u09B2\u09BF\u0999\u09CD\u0995" : "\u09AB\u09CD\u09B0\u09BF \u099F\u09CD\u09B0\u09C7\u09B2\u09BE\u09B0 \u0985\u09A1\u09BF\u0993 \u09AB\u09BE\u0987\u09B2 / \u09B2\u09BE\u0987\u09AD \u09AD\u09DF\u09C7\u09B8 \u09B0\u09C7\u0995\u09B0\u09CD\u09A1"}
                  </h3>
                  <p className="text-xs text-[#A69E95]">
                    {formMediaType === 'video' ? "\u09B6\u09CD\u09B0\u09CB\u09A4\u09BE/\u09A6\u09B0\u09CD\u09B6\u0995\u09B0\u09BE \u098F\u0987 \u099F\u09CD\u09B0\u09C7\u09B2\u09BE\u09B0 \u09AD\u09BF\u09A1\u09BF\u0993\u099F\u09BF \u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u09AB\u09CD\u09B0\u09BF\u09A4\u09C7 \u09A6\u09C7\u0996\u09A4\u09C7 \u09AA\u09BE\u09B0\u09AC\u09C7\u09A8\u0964" : "\u09B6\u09CD\u09B0\u09CB\u09A4\u09BE\u09B0\u09BE \u0995\u09C7\u09A8\u09BE\u09B0 \u0986\u0997\u09C7 \u098F\u0987 \u099F\u09CD\u09B0\u09C7\u09B2\u09BE\u09B0 \u0985\u09A1\u09BF\u0993\u099F\u09BF \u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u09AB\u09CD\u09B0\u09BF\u09A4\u09C7 \u09B6\u09C1\u09A8\u09A4\u09C7 \u09AA\u09BE\u09B0\u09AC\u09C7\u09A8\u0964"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Video Upload for Trailer */}
                  <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${activeUpload ? 'bg-white/[0.03] border-white/[0.06] text-[#8C847C] cursor-not-allowed pointer-events-none' : 'bg-red-500/20 hover:bg-red-500/30 border-red-500/40 text-red-300 cursor-pointer'}`}>
                    {activeUpload?.target === 'trailer-video' ? <Loader2 className="h-3.5 w-3.5 text-red-400 animate-spin" /> : <Video className="h-3.5 w-3.5 text-red-400" />}
                    <span>
                      {activeUpload?.target === 'trailer-video' ? (language === 'en' ? `Uploading (${activeUpload.progress}%)` : language === 'hi' ? `अपलोड हो रहा है (${activeUpload.progress}%)` : `আপলোড হচ্ছে (${activeUpload.progress}%)`) : (language === 'en' ? 'Upload Video File (.mp4 / .webm)' : language === 'hi' ? 'वीडियो फ़ाइल अपलोड करें (.mp4 / .webm)' : 'ভিডিও ফাইল আপলোড (.mp4 / .webm)')}
                    </span>
                    <input type="file" accept="video/mp4,video/webm,video/quicktime,video/*" disabled={Boolean(activeUpload)} onChange={e => handleVideoFileUpload(e, 'trailer')} className="hidden" />
                  </label>

                  {/* Audio Upload for Trailer */}
                  <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${activeUpload ? 'bg-white/[0.03] border-white/[0.06] text-[#8C847C] cursor-not-allowed pointer-events-none' : 'bg-white/[0.06] hover:bg-white/[0.1] border-white/[0.08] text-[#F5F2EB] cursor-pointer'}`}>
                    {activeUpload?.target === 'trailer-audio' ? <Loader2 className="h-3.5 w-3.5 text-red-400 animate-spin" /> : <Upload className="h-3.5 w-3.5 text-red-400" />}
                    <span>
                      {activeUpload?.target === 'trailer-audio' ? (language === 'en' ? `Uploading (${activeUpload.progress}%)` : language === 'hi' ? `अपलोड (${activeUpload.progress}%)` : `আপলোড (${activeUpload.progress}%)`) : (language === 'en' ? 'Audio (.mp3)' : language === 'hi' ? 'ऑडियो (.mp3)' : 'অডিও (.mp3)')}
                    </span>
                    <input type="file" accept="audio/*" disabled={Boolean(activeUpload)} onChange={e => handleAudioFileUpload(e, 'trailer')} className="hidden" />
                  </label>

                  {/* Mic Record Button */}
                  {!isRecording ? <button type="button" onClick={() => startRecording('trailer')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-red-300 cursor-pointer">
                      <Mic className="h-3.5 w-3.5 text-red-400" />
                      <span>{"\u09AD\u09DF\u09C7\u09B8 \u09B0\u09C7\u0995\u09B0\u09CD\u09A1"}</span>
                    </button> : <button type="button" onClick={stopRecording} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold animate-pulse cursor-pointer">
                      <MicOff className="h-3.5 w-3.5" />
                      <span>{"\u09B0\u09C7\u0995\u09B0\u09CD\u09A1\u09BF\u0982 \u09A5\u09BE\u09AE\u09BE\u09A8 ("}{recordingSeconds}s)</span>
                    </button>}
                </div>
              </div>

              {(activeUpload?.target === 'trailer-video' || activeUpload?.target === 'trailer-audio') && <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/35 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-red-200">
                    <span className="truncate">{activeUpload.phase} ({activeUpload.fileName})</span>
                    <span className="font-mono-num font-bold shrink-0">{activeUpload.progress}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-black/50 overflow-hidden">
                    <div className="h-full rounded-full bg-gradient-to-r from-[#EF4444] to-amber-400 transition-all duration-200" style={{
                width: `${Math.max(4, activeUpload.progress)}%`
              }} />
                  </div>
                </div>}

              {(uploadTargetNotes['trailer-video'] || uploadTargetNotes['trailer-audio']) && activeUpload?.target !== 'trailer-video' && activeUpload?.target !== 'trailer-audio' && (() => {
            const note = uploadTargetNotes['trailer-video'] || uploadTargetNotes['trailer-audio'];
            return <div className={`px-3 py-2 rounded-lg text-[11px] flex items-center gap-1.5 border ${note.ok ? note.warning ? 'bg-amber-500/10 border-amber-500/30 text-amber-200' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/15 border-red-500/35 text-red-200'}`}>
                      {note.warning ? <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> : <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                      <span>{note.text}</span>
                    </div>;
          })()}

              {/* Direct Video URL Input for Trailer */}
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#A69E95]">{"\n                  \u09B8\u09B0\u09BE\u09B8\u09B0\u09BF \u099F\u09CD\u09B0\u09C7\u09B2\u09BE\u09B0 \u09AD\u09BF\u09A1\u09BF\u0993 \u09B2\u09BF\u0999\u09CD\u0995 / MP4 URL (\u0990\u099A\u09CD\u099B\u09BF\u0995):\n                "}</label>
                <input type="text" placeholder={"\u09AF\u09C7\u09AE\u09A8: https://.../trailer.mp4 \u09AC\u09BE /api/uploads/video.mp4"} value={trailerVideoUrl} onChange={e => setTrailerVideoUrl(e.target.value)} className="w-full h-9 px-3 rounded-lg bg-[#09080B] border border-white/[0.08] text-xs font-mono text-red-300 focus:outline-none focus:border-[#EF4444]" />
              </div>

              {/* Live Video Preview for Trailer */}
              {trailerVideoUrl && <div className="p-3 rounded-lg bg-black/60 border border-red-500/30 space-y-2">
                  <div className="flex items-center justify-between text-xs text-red-300">
                    <span className="font-semibold flex items-center gap-1.5">
                      <Video className="h-3.5 w-3.5" />{"\n                      \u099F\u09CD\u09B0\u09C7\u09B2\u09BE\u09B0 \u09AD\u09BF\u09A1\u09BF\u0993 \u09AA\u09CD\u09B0\u09BF\u09AD\u09BF\u0989\n                    "}</span>
                    <button type="button" onClick={() => setTrailerVideoUrl('')} className="text-red-400 hover:text-white text-[11px]">{"\n                      \u09AD\u09BF\u09A1\u09BF\u0993 \u09B8\u09B0\u09BE\u09A8\n                    "}</button>
                  </div>
                  <video controls controlsList="nodownload" disablePictureInPicture playsInline src={resolveAdminPreviewUrl(trailerVideoUrl)} className="w-full max-h-56 rounded-lg bg-black border border-white/[0.06] object-contain" />
                </div>}

              {/* Audio Preview for Trailer */}
              {trailerAudioUrl && <div className="p-3 rounded-lg bg-black/40 border border-red-500/20 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Volume2 className="h-4 w-4 text-red-400 shrink-0" />
                    <span className="font-mono text-red-300 truncate">{trailerAudioUrl}</span>
                  </div>
                  <audio controls controlsList="nodownload" src={resolveAdminPreviewUrl(trailerAudioUrl)} className="h-7 w-48 shrink-0" />
                </div>}
            </div>

            {/* Dynamic Episodes Editor: Video & Audio Controls */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-editorial text-sm font-bold text-[#F5F2EB]">
                    {language === 'en' ? "Story's Chapters (Episodes List)" : (formLanguage === 'hi' ? "कहानी के अध्याय (Episodes List)" : "গল্পের পর্বসমূহ (Episodes List)")} — {episodes.length}
                  </h3>
                  <p className="text-xs text-[#A69E95]">
                    {formMediaType === 'video' ? "\u09AA\u09CD\u09B0\u09A4\u09BF\u099F\u09BF \u09AA\u09B0\u09CD\u09AC\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u09AD\u09BF\u09A1\u09BF\u0993/\u0985\u09A1\u09BF\u0993 \u098F\u09AC\u0982 \u0995\u09CB\u09A8 \u09AA\u09B0\u09CD\u09AC \u09AB\u09CD\u09B0\u09BF \u09AC\u09BE \u09AA\u09C7\u0987\u09A1 \u09A5\u09BE\u0995\u09AC\u09C7 \u09A4\u09BE \u09A8\u09BF\u09B0\u09CD\u09A7\u09BE\u09B0\u09A3 \u0995\u09B0\u09C1\u09A8\u0964" : "\u09AA\u09CD\u09B0\u09A4\u09BF\u099F\u09BF \u09AA\u09B0\u09CD\u09AC\u09C7\u09B0 \u0985\u09A1\u09BF\u0993 \u09AF\u09C1\u0995\u09CD\u09A4 \u0995\u09B0\u09C1\u09A8 \u098F\u09AC\u0982 \u0995\u09CB\u09A8 \u09AA\u09B0\u09CD\u09AC \u09AB\u09CD\u09B0\u09BF \u09AA\u09CD\u09B0\u09BF\u09AD\u09BF\u0989 \u0993 \u0995\u09CB\u09A8\u099F\u09BF \u09AA\u09C7\u0987\u09A1 \u09A5\u09BE\u0995\u09AC\u09C7 \u09A4\u09BE \u09B8\u09BF\u09B2\u09C7\u0995\u09CD\u099F \u0995\u09B0\u09C1\u09A8\u0964"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {formPrice > 0 && <>
                      <button type="button" onClick={() => setEpisodes(prev => prev.map((ep, idx) => ({
                  ...ep,
                  isFree: idx === 0
                })))} className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 cursor-pointer">{"\n                        \u09B6\u09C1\u09A7\u09C1 \u09AA\u09B0\u09CD\u09AC \u09E7 \u09AB\u09CD\u09B0\u09BF (\u09AC\u09BE\u0995\u09BF \u09AA\u09C7\u0987\u09A1)\n                      "}</button>
                      {episodes.length > 1 && <button type="button" onClick={() => setEpisodes(prev => prev.map((ep, idx) => ({
                  ...ep,
                  isFree: idx < 2
                })))} className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 cursor-pointer">{"\n                          \u09AA\u09CD\u09B0\u09A5\u09AE \u09E8\u099F\u09BF \u09AB\u09CD\u09B0\u09BF\n                        "}</button>}
                    </>}
                  <button type="button" onClick={() => setEpisodes(prev => [...prev, {
                id: `ep-${prev.length + 1}`,
                title: formLanguage === 'hi' ? `अध्याय ${prev.length + 1}` : `পর্ব ${prev.length + 1}`,
                durationLabel: '15:00',
                synopsis: '',
                mediaType: formMediaType,
                isFree: false
              }])} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-red-400 cursor-pointer">
                    <Plus className="h-3.5 w-3.5" />
                    <span>{"+ \u09A8\u09A4\u09C1\u09A8 \u09AA\u09B0\u09CD\u09AC \u09AF\u09CB\u0997 \u0995\u09B0\u09C1\u09A8"}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {episodes.map((ep, idx) => <div key={ep.id} className="p-3.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.05]">
                      <span className="text-xs font-mono-num font-bold text-red-400">{"\n                        \u09AA\u09B0\u09CD\u09AC #"}{idx + 1}
                      </span>
                      <div className="flex items-center gap-2">
                        {formPrice <= 0 ? <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300">{"\n                            \u2713 \u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u09AB\u09CD\u09B0\u09BF \u0997\u09B2\u09CD\u09AA\n                          "}</span> : idx === 0 ? <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-[11px] font-semibold text-emerald-300">{"\n                            \u2713 \u09AA\u09B0\u09CD\u09AC \u09E7 \u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u09AB\u09CD\u09B0\u09BF (\u09B8\u09AC \u09B6\u09CD\u09B0\u09CB\u09A4\u09BE\u09B0 \u099C\u09A8\u09CD\u09AF)\n                          "}</span> : <button type="button" onClick={() => setEpisodes(prev => prev.map((item, i) => i === idx ? {
                    ...item,
                    isFree: !item.isFree
                  } : item))} className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${ep.isFree ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-amber-500/15 border-amber-500/35 text-amber-200 hover:bg-amber-500/25'}`}>
                            {language === 'en' ? (ep.isFree ? "✓ Free Episode (Free Preview)" : `🔒 Paid (unlocks with ₹${formPrice} ticket)`) : (ep.isFree ? "✓ फ्री पर्ब (Free Preview)" : `🔒 পেইড (₹${formPrice} টিকিটে আনলক হবে)`)}
                          </button>}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                      <div className="sm:col-span-1 text-xs font-mono-num font-bold text-red-400 hidden sm:block">
                        #{idx + 1}
                      </div>

                      <div className="sm:col-span-6">
                        <input type="text" placeholder={formLanguage === 'hi' ? "\u0905\u0927\u094D\u092F\u093E\u092F \u0915\u093E \u0936\u0940\u0930\u094D\u0937\u0915..." : "\u09AA\u09B0\u09CD\u09AC\u09C7\u09B0 \u09A8\u09BE\u09AE..."} value={ep.title} onChange={e => setEpisodes(prev => prev.map((item, i) => i === idx ? {
                    ...item,
                    title: e.target.value
                  } : item))} className="w-full h-9 px-3 rounded-lg bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
                      </div>

                      <div className="sm:col-span-2">
                        <input type="text" placeholder={"\u09B8\u09AE\u09AF\u09BC\u0995\u09BE\u09B2 (14:30)"} value={ep.durationLabel} onChange={e => setEpisodes(prev => prev.map((item, i) => i === idx ? {
                    ...item,
                    durationLabel: e.target.value
                  } : item))} className="w-full h-9 px-2.5 rounded-lg bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
                      </div>

                      <div className="sm:col-span-3 flex items-center gap-1.5 justify-end">
                        {/* Video upload button for episode */}
                        <label className={`p-1.5 rounded-lg text-xs border ${activeUpload ? 'bg-white/[0.03] text-[#8C847C] border-white/[0.06] cursor-not-allowed pointer-events-none' : 'bg-red-500/10 hover:bg-red-500/20 text-red-400 border-red-500/20 cursor-pointer'}`} title={"\u09AA\u09B0\u09CD\u09AC\u09C7\u09B0 \u09AD\u09BF\u09A1\u09BF\u0993 \u09AB\u09BE\u0987\u09B2 \u0986\u09AA\u09B2\u09CB\u09A1 (.mp4 / .webm)"}>
                          {activeUpload?.target === `ep-${idx}-video` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />}
                          <input type="file" accept="video/mp4,video/webm,video/quicktime,video/*" disabled={Boolean(activeUpload)} onChange={e => handleVideoFileUpload(e, idx)} className="hidden" />
                        </label>

                        {/* Audio file upload for episode */}
                        <label className={`p-1.5 rounded-lg text-xs ${activeUpload ? 'bg-white/[0.03] text-[#8C847C] cursor-not-allowed pointer-events-none' : 'bg-white/[0.04] hover:bg-white/[0.08] text-red-400 cursor-pointer'}`} title={"\u0985\u09A1\u09BF\u0993 \u09AB\u09BE\u0987\u09B2 \u0986\u09AA\u09B2\u09CB\u09A1"}>
                          {activeUpload?.target === `ep-${idx}-audio` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                          <input type="file" accept="audio/*" disabled={Boolean(activeUpload)} onChange={e => handleAudioFileUpload(e, idx)} className="hidden" />
                        </label>

                        {/* Mic record for episode */}
                        <button type="button" onClick={() => !isRecording ? startRecording(idx) : stopRecording()} className={`p-1.5 rounded-lg text-xs cursor-pointer ${isRecording && recorderTarget === idx ? 'bg-red-600 text-white animate-pulse' : 'bg-white/[0.04] hover:bg-white/[0.08] text-red-400'}`} title={"\u09AD\u09DF\u09C7\u09B8 \u09B0\u09C7\u0995\u09B0\u09CD\u09A1 \u0995\u09B0\u09C1\u09A8"}>
                          <Mic className="h-4 w-4" />
                        </button>

                        {episodes.length > 1 && <button type="button" onClick={() => setEpisodes(prev => prev.filter((_, i) => i !== idx))} className="p-1.5 rounded-lg text-xs text-red-400 hover:bg-red-500/10 cursor-pointer" title={"\u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09C1\u09A8"}>
                            <Trash2 className="h-4 w-4" />
                          </button>}
                      </div>
                    </div>

                    {/* Optional Episode Video URL / File Upload */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center pt-1 border-t border-white/[0.04]">
                      <span className="sm:col-span-3 text-[11px] font-semibold text-red-400 flex items-center gap-1">
                        <Video className="h-3.5 w-3.5" />
                        <span>{"\u09AD\u09BF\u09A1\u09BF\u0993 \u09AB\u09BE\u0987\u09B2 \u09AC\u09BE \u09B2\u09BF\u0999\u09CD\u0995:"}</span>
                      </span>
                      <div className="sm:col-span-9 flex items-center gap-2">
                        <input type="text" placeholder={"https://.../episode.mp4 \u09AC\u09BE \u09B8\u09B0\u09BE\u09B8\u09B0\u09BF \u09AD\u09BF\u09A1\u09BF\u0993 \u0986\u09AA\u09B2\u09CB\u09A1 \u0995\u09B0\u09C1\u09A8"} value={ep.videoUrl || ''} onChange={e => setEpisodes(prev => prev.map((item, i) => i === idx ? {
                    ...item,
                    videoUrl: e.target.value,
                    mediaType: e.target.value ? 'video' : item.mediaType
                  } : item))} className="w-full h-8 px-2.5 rounded-lg bg-[#09080B] border border-white/[0.08] text-xs font-mono text-red-300 focus:outline-none focus:border-[#EF4444]" />
                        <label className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold shrink-0 flex items-center gap-1 ${activeUpload ? 'bg-white/[0.03] border-white/[0.06] text-[#8C847C] cursor-not-allowed pointer-events-none' : 'bg-red-600/30 hover:bg-red-600/50 border-red-500/40 text-red-200 cursor-pointer'}`}>
                          {activeUpload?.target === `ep-${idx}-video` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                          <span>
                            {activeUpload?.target === `ep-${idx}-video` ? `${activeUpload.progress}%` : "\u0986\u09AA\u09B2\u09CB\u09A1 (.mp4)"}
                          </span>
                          <input type="file" accept="video/mp4,video/webm,video/quicktime,video/*" disabled={Boolean(activeUpload)} onChange={e => handleVideoFileUpload(e, idx)} className="hidden" />
                        </label>
                      </div>
                    </div>

                    {/* Optional Episode Audio URL / File Upload */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <span className="sm:col-span-3 text-[11px] font-semibold text-[#A69E95] flex items-center gap-1">
                        <Music className="h-3.5 w-3.5" />
                        <span>{"\u0985\u09A1\u09BF\u0993 \u09AB\u09BE\u0987\u09B2 \u09AC\u09BE \u09B2\u09BF\u0999\u09CD\u0995:"}</span>
                      </span>
                      <div className="sm:col-span-9 flex items-center gap-2">
                        <input type="text" placeholder={"https://.../audio.mp3 \u09AC\u09BE \u0985\u09A1\u09BF\u0993 \u0986\u09AA\u09B2\u09CB\u09A1 \u0995\u09B0\u09C1\u09A8"} value={ep.audioUrl || ''} onChange={e => setEpisodes(prev => prev.map((item, i) => i === idx ? {
                    ...item,
                    audioUrl: e.target.value
                  } : item))} className="w-full h-8 px-2.5 rounded-lg bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
                        <label className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold shrink-0 flex items-center gap-1 ${activeUpload ? 'bg-white/[0.03] border-white/[0.06] text-[#8C847C] cursor-not-allowed pointer-events-none' : 'bg-white/[0.06] hover:bg-white/[0.1] border-white/[0.08] text-[#F5F2EB] cursor-pointer'}`}>
                          {activeUpload?.target === `ep-${idx}-audio` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                          <span>
                            {activeUpload?.target === `ep-${idx}-audio` ? `${activeUpload.progress}%` : "\u0986\u09AA\u09B2\u09CB\u09A1 (.mp3)"}
                          </span>
                          <input type="file" accept="audio/*" disabled={Boolean(activeUpload)} onChange={e => handleAudioFileUpload(e, idx)} className="hidden" />
                        </label>
                      </div>
                    </div>

                    {(activeUpload?.target === `ep-${idx}-audio` || activeUpload?.target === `ep-${idx}-video`) && <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/35 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-red-200">
                          <span className="truncate flex items-center gap-1.5">
                            <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                            <span>{activeUpload.phase} ({activeUpload.fileName})</span>
                          </span>
                          <span className="font-mono-num font-bold shrink-0">{activeUpload.progress}%</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-black/50 overflow-hidden">
                          <div className="h-full rounded-full bg-gradient-to-r from-[#EF4444] to-amber-400 transition-all duration-200" style={{
                    width: `${Math.max(4, activeUpload.progress)}%`
                  }} />
                        </div>
                      </div>}

                    {(() => {
                const epNote = uploadTargetNotes[`ep-${idx}-video`] || uploadTargetNotes[`ep-${idx}-audio`];
                const isUploadingThisEp = activeUpload?.target === `ep-${idx}-audio` || activeUpload?.target === `ep-${idx}-video`;
                if (epNote && !isUploadingThisEp) {
                  return <div className={`px-3 py-1.5 rounded-lg text-[11px] flex items-center gap-1.5 border ${epNote.ok ? epNote.warning ? 'bg-amber-500/10 border-amber-500/30 text-amber-200' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/15 border-red-500/35 text-red-200'}`}>
                            {epNote.warning ? <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> : <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                            <span>{epNote.text}</span>
                          </div>;
                }
                if (ep.storagePath) {
                  return <div className="px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/25 text-[10px] text-emerald-300 flex items-center gap-1.5">
                            <Cloud className="h-3 w-3 shrink-0" />
                            <span className="truncate font-mono">{"\n                              Firebase Storage-\u098F \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09BF\u09A4: "}{ep.storagePath}
                            </span>
                          </div>;
                }
                return null;
              })()}

                    {/* Previews */}
                    {ep.videoUrl && <div className="p-2.5 rounded-lg bg-black/50 border border-red-500/30 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-red-300">
                          <span className="font-semibold flex items-center gap-1">
                            <Video className="h-3.5 w-3.5" />{"\n                            \u09AA\u09B0\u09CD\u09AC #"}{idx + 1}{" \u09AD\u09BF\u09A1\u09BF\u0993 \u09B8\u0995\u09CD\u09B0\u09BF\u09AF\u09BC \u09B0\u09AF\u09BC\u09C7\u099B\u09C7\n                          "}</span>
                          <button type="button" onClick={() => setEpisodes(prev => prev.map((item, i) => i === idx ? {
                    ...item,
                    videoUrl: undefined
                  } : item))} className="text-red-400 hover:text-white text-[10px]">{"\n                            \u09B8\u09B0\u09BE\u09A8\n                          "}</button>
                        </div>
                        <video controls controlsList="nodownload" disablePictureInPicture playsInline src={resolveAdminPreviewUrl(ep.videoUrl)} className="w-full max-h-44 rounded bg-black object-contain" />
                      </div>}

                    {ep.audioUrl && <div className="p-2.5 rounded bg-black/40 border border-white/[0.06] flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <Music className="h-4 w-4 text-red-400 shrink-0" />
                          <span className="font-mono text-red-300 truncate">{ep.audioUrl}</span>
                        </div>
                        <audio controls controlsList="nodownload" src={resolveAdminPreviewUrl(ep.audioUrl)} className="h-6 w-44 shrink-0" />
                      </div>}
                  </div>)}
              </div>
            </div>

            {statusBanner && <div className="px-4 py-3 rounded-xl bg-red-500/15 border border-red-500/30 text-xs text-red-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#EF4444] shrink-0" />
                  <span>{statusBanner}</span>
                </div>
                <button type="button" onClick={() => setStatusBanner(null)} className="text-red-400 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>}

            {isOwnerAdmin && <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input type="checkbox" checked={notifySubscribersOnPublish} onChange={e => setNotifySubscribersOnPublish(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#0B090E] text-[#EF4444] accent-[#EF4444] cursor-pointer shrink-0" />
                  <span className="text-xs text-[#F5F2EB] leading-relaxed">
                    <span className="font-semibold block">{"\n                      \u09AA\u09CD\u09B0\u0995\u09BE\u09B6 \u0995\u09B0\u09BE\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09B8\u09BE\u09A5\u09C7 \u09A8\u09A4\u09C1\u09A8 \u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u09AA\u09C1\u09B6 \u09A8\u09CB\u099F\u09BF\u09AB\u09BF\u0995\u09C7\u09B6\u09A8 \u09AA\u09BE\u09A0\u09BE\u09A8\n                    "}</span>
                    <span className="text-[11px] text-[#A69E95]">{"\n                      \u09AF\u09BE\u09B0\u09BE \u09A8\u09CB\u099F\u09BF\u09AB\u09BF\u0995\u09C7\u09B6\u09A8\u09C7 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09A6\u09BF\u09DF\u09C7\u099B\u09C7\u09A8, \u09A4\u09BE\u09A6\u09C7\u09B0 \u0995\u09BE\u099B\u09C7 \u098F\u0987 \u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u09B8\u09B0\u09BE\u09B8\u09B0\u09BF \u09B2\u09BF\u0982\u0995\u09B8\u09B9 \u0985\u09CD\u09AF\u09BE\u09B2\u09BE\u09B0\u09CD\u099F \u09AA\u09CC\u0981\u099B\u09C7 \u09AF\u09BE\u09AC\u09C7\u0964\n                    "}</span>
                  </span>
                </label>

                {notifySubscribersOnPublish && <select value={publishNotifyTargetLang} onChange={e => setPublishNotifyTargetLang(e.target.value as 'all' | 'bn' | 'hi')} aria-label="Notification Target Language" className="h-9 px-3 rounded-lg bg-black/40 border border-white/[0.12] text-xs font-semibold text-[#F5F2EB] shrink-0">
                    <option value="all" className="bg-[#1F0B0B]">{"\u09B8\u09AC \u09B8\u09BE\u09AC\u09B8\u09CD\u0995\u09CD\u09B0\u09BE\u0987\u09AC\u09BE\u09B0 (All)"}</option>
                    <option value="bn" className="bg-[#1F0B0B]">{"\u09B6\u09C1\u09A7\u09C1 \u09AC\u09BE\u0982\u09B2\u09BE \u09B6\u09CD\u09B0\u09CB\u09A4\u09BE (BN)"}</option>
                    <option value="hi" className="bg-[#1F0B0B]">{"\u09B6\u09C1\u09A7\u09C1 \u09B9\u09BF\u09A8\u09CD\u09A6\u09BF \u09B6\u09CD\u09B0\u09CB\u09A4\u09BE (HI)"}</option>
                  </select>}
              </div>}

            <div className="flex flex-col sm:flex-row items-stretch gap-3 pt-2">
              <button type="button" disabled={busy} onClick={() => void submitStoryWithStatus('draft')} className="sm:w-1/3 py-4 px-5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-bold text-sm transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2">
                <FileText className="h-4 w-4 text-amber-300" />
                <span>{busy ? "\u0985\u09AA\u09C7\u0995\u09CD\u09B7\u09BE \u0995\u09B0\u09C1\u09A8..." : "\u09A1\u09CD\u09B0\u09BE\u09AB\u099F \u09B9\u09BF\u09B8\u09C7\u09AC\u09C7 \u09B8\u09C7\u09AD \u0995\u09B0\u09C1\u09A8"}</span>
              </button>

              <button type="button" disabled={busy} onClick={() => {
            if (storyFormRef.current && !storyFormRef.current.reportValidity()) {
              return;
            }
            void submitStoryWithStatus('published');
          }} className="sm:flex-1 py-4 px-6 rounded-xl bg-gradient-to-r from-[#DC2626] via-[#EF4444] to-[#B91C1C] hover:brightness-110 text-white font-bold text-sm transition-all shadow-xl shadow-red-950/40 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2">
                <Save className="h-4 w-4" />
                <span>
                  {editingId ? formPubStatus === 'draft' ? "\u098F\u0996\u09A8\u0987 \u09B2\u09BE\u0987\u09AD \u09AA\u09CD\u09B0\u0995\u09BE\u09B6 \u0995\u09B0\u09C1\u09A8 (Publish)" : "\u09AA\u09B0\u09BF\u09AC\u09B0\u09CD\u09A4\u09A8 \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3 \u0995\u09B0\u09C1\u09A8" : "\u09A8\u09A4\u09C1\u09A8 \u0997\u09B2\u09CD\u09AA \u09AA\u09CD\u09B0\u0995\u09BE\u09B6 \u0995\u09B0\u09C1\u09A8 (\u09B8\u09AC\u09BE\u09B0 \u09AA\u09CD\u09B0\u09A5\u09AE\u09C7 \u09AF\u09C1\u0995\u09CD\u09A4 \u09B9\u09AC\u09C7)"}
                </span>
              </button>
            </div>
          </div>
        </form>}

      {/* TAB 3: STANDALONE LIVE AUDIO RECORDER LAB */}
      {effectiveTab === 'audio_recorder' && hasPermission('manage_media') && <div className="p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-6">
          <div>
            <h2 className="font-editorial text-xl font-bold text-[#F5F2EB] flex items-center gap-2">
              <Mic className="h-5 w-5 text-[#EF4444]" />{"\n              \u09B2\u09BE\u0987\u09AD \u09B8\u09CD\u099F\u09CB\u09B0\u09BF \u09AD\u09DF\u09C7\u09B8 \u09B0\u09C7\u0995\u09B0\u09CD\u09A1\u09BE\u09B0 \u09B2\u09CD\u09AF\u09BE\u09AC\n            "}</h2>
            <p className="text-xs text-[#A69E95]">{"\n              \u098F\u0996\u09BE\u09A8\u09C7 \u09B8\u09B0\u09BE\u09B8\u09B0\u09BF \u09AE\u09BE\u0987\u0995\u09CD\u09B0\u09CB\u09AB\u09CB\u09A8\u09C7 \u0997\u09B2\u09CD\u09AA \u09AC\u09BE \u099F\u09CD\u09B0\u09C7\u09B2\u09BE\u09B0 \u09B0\u09C7\u0995\u09B0\u09CD\u09A1 \u0995\u09B0\u09C7 \u09B6\u09C1\u09A8\u09C1\u09A8 \u098F\u09AC\u0982 \u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u0997\u09B2\u09CD\u09AA\u09C7 \u0985\u09A1\u09BF\u0993 \u09B9\u09BF\u09B8\u09C7\u09AC\u09C7 \u09AF\u09C1\u0995\u09CD\u09A4 \u0995\u09B0\u09C1\u09A8\u0964\n            "}</p>
          </div>

          <div className="p-8 rounded-2xl bg-gradient-to-b from-[#1C1216] to-[#120B0E] border border-red-500/25 flex flex-col items-center justify-center text-center space-y-5">
            <div className={`h-24 w-24 rounded-full flex items-center justify-center border-2 transition-all ${isRecording ? 'border-red-500 bg-red-500/20 shadow-lg shadow-red-500/40 animate-pulse' : 'border-white/10 bg-white/[0.03]'}`}>
              <Mic className={`h-10 w-10 ${isRecording ? 'text-red-400' : 'text-[#A69E95]'}`} />
            </div>

            <div className="space-y-1">
              <p className="font-mono-num text-3xl font-bold text-[#F5F2EB]">
                {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:
                {String(recordingSeconds % 60).padStart(2, '0')}
              </p>
              <p className="text-xs text-[#A69E95]">
                {isRecording ? "\u09AD\u09DF\u09C7\u09B8 \u09B0\u09C7\u0995\u09B0\u09CD\u09A1 \u09B9\u099A\u09CD\u099B\u09C7... \u09B8\u09CD\u09AA\u09B7\u09CD\u099F \u0995\u09B0\u09C7 \u09AC\u09B2\u09C1\u09A8" : "\u09B0\u09C7\u0995\u09B0\u09CD\u09A1\u09BF\u0982 \u09B6\u09C1\u09B0\u09C1 \u0995\u09B0\u09A4\u09C7 \u09A8\u09BF\u099A\u09C7\u09B0 \u09AC\u09CB\u09A4\u09BE\u09AE\u09C7 \u099A\u09BE\u09AA\u09C1\u09A8"}
              </p>
            </div>

            <div className="flex items-center gap-3">
              {!isRecording ? <button type="button" onClick={() => startRecording('trailer')} className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white font-bold text-sm cursor-pointer shadow-lg shadow-red-950/40 flex items-center gap-2">
                  <Mic className="h-4 w-4" />
                  <span>{"\u09B0\u09C7\u0995\u09B0\u09CD\u09A1\u09BF\u0982 \u09B6\u09C1\u09B0\u09C1 \u0995\u09B0\u09C1\u09A8"}</span>
                </button> : <button type="button" onClick={stopRecording} className="px-6 py-3 rounded-xl bg-white text-[#09080B] font-bold text-sm cursor-pointer shadow-lg animate-pulse flex items-center gap-2">
                  <MicOff className="h-4 w-4" />
                  <span>{"\u09B0\u09C7\u0995\u09B0\u09CD\u09A1\u09BF\u0982 \u09A5\u09BE\u09AE\u09BE\u09A8 \u0993 \u09B8\u09C7\u09AD \u0995\u09B0\u09C1\u09A8"}</span>
                </button>}
            </div>

            {recordedAudioUrl && <div className="w-full max-w-md pt-4 border-t border-white/[0.08] space-y-2">
                <p className="text-xs font-semibold text-red-400">{"\u09B8\u09B0\u09CD\u09AC\u09B6\u09C7\u09B7 \u09B0\u09C7\u0995\u09B0\u09CD\u09A1 \u0995\u09B0\u09BE \u099F\u09CD\u09B0\u09CD\u09AF\u09BE\u0995 \u09AA\u09CD\u09B0\u09BF\u09AD\u09BF\u0989:"}</p>
                <audio controls src={recordedAudioUrl} className="w-full" />
              </div>}
          </div>
        </div>}

      {/* TAB 4: PLATFORM CATEGORIES & OWNER-ONLY SETTINGS */}
      {effectiveTab === 'platform_settings' && (isOwnerAdmin || hasPermission('manage_categories')) && <div className="space-y-6">
          {/* Categories Toggle Card */}
          {hasPermission('manage_categories') && <div className="p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-4">
              <h2 className="font-editorial text-lg font-bold text-[#F5F2EB]">{"\n                \u09E9\u099F\u09BF \u09AE\u09C2\u09B2 \u0995\u09CD\u09AF\u09BE\u099F\u09BE\u0997\u09B0\u09BF \u09A6\u09C3\u09B6\u09CD\u09AF\u09AE\u09BE\u09A8\u09A4\u09BE (Core Categories Visibility)\n              "}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {categories.map(cat => <div key={cat.id} className="rounded-xl bg-white/[0.03] border border-white/[0.06] p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#F5F2EB] capitalize">
                        {cat.id === 'audio' ? "\u0985\u09A1\u09BF\u0993 \u0997\u09B2\u09CD\u09AA" : cat.id === 'animation' ? "\u0985\u09CD\u09AF\u09BE\u09A8\u09BF\u09AE\u09C7\u09B6\u09A8" : "\u09AB\u09BF\u09B2\u09CD\u09AE"}
                      </p>
                      <p className="font-mono-num text-xs text-[#A69E95]">{"\n                        \u09AC\u09BE\u0982\u09B2\u09BE: "}{cat.publishedCountBn}{" \xB7 \u0939\u093F\u0902\u0926\u0940: "}{cat.publishedCountHi}
                      </p>
                    </div>
                    <button type="button" onClick={() => handleToggleCategory(cat.id, !cat.enabledByAdmin)} className="text-[#EF4444] cursor-pointer">
                      {cat.enabledByAdmin ? <ToggleRight className="h-8 w-8" /> : <ToggleLeft className="h-8 w-8 text-[#8C847C]" />}
                    </button>
                  </div>)}
              </div>
            </div>}

          {/* Payment Gateway (Cashfree / Razorpay) Configuration Card */}
          {isOwnerAdmin && <div className="p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-editorial text-lg font-bold text-[#F5F2EB]">{"\n                    \u09AA\u09C7\u09AE\u09C7\u09A8\u09CD\u099F \u0997\u09C7\u099F\u0993\u09AF\u09BC\u09C7 \u098F\u09AA\u09BF\u0986\u0987 \u0995\u09A8\u09AB\u09BF\u0997\u09BE\u09B0\u09C7\u09B6\u09A8 (Cashfree / Razorpay)\n                  "}</h2>
                  <p className="text-xs text-[#A69E95]">{"\n                    \u0986\u09AA\u09A8\u09BE\u09B0 \u0995\u09CD\u09AF\u09BE\u09B6\u09AB\u09CD\u09B0\u09BF \u09AC\u09BE \u09B0\u09C7\u099C\u09B0\u09AA\u09C7 (Cashfree / Razorpay) API Key, Secret \u098F\u09AC\u0982 Webhook \u098F\u0996\u09BE\u09A8\u09C7 \u09AA\u09C7\u09B8\u09CD\u099F \u0995\u09B0\u09C1\u09A8\u0964\n                  "}</p>
                </div>
                <button type="button" onClick={() => setPgEnabled(!pgEnabled)} className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${pgEnabled ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' : 'bg-red-500/15 text-red-300 border-red-500/30'}`}>
                  {pgEnabled ? "\u09AA\u09C7\u09AE\u09C7\u09A8\u09CD\u099F \u0997\u09C7\u099F\u0993\u09AF\u09BC\u09C7 \u099A\u09BE\u09B2\u09BF\u09A4 (ON)" : "\u09AA\u09C7\u09AE\u09C7\u09A8\u09CD\u099F \u0997\u09C7\u099F\u0993\u09AF\u09BC\u09C7 \u09AC\u09A8\u09CD\u09A7 (OFF)"}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#A69E95]">{"\u0997\u09C7\u099F\u09B8\u0993\u09DF\u09C7 \u09AA\u09CD\u09B0\u09CB\u09AD\u09BE\u0987\u09A1\u09BE\u09B0"}</label>
                  <select value={pgProvider} onChange={(e: any) => setPgProvider(e.target.value)} className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]">
                    <option value="cashfree">{"Cashfree Payments (\u0995\u09CD\u09AF\u09BE\u09B6\u09AB\u09CD\u09B0\u09BF)"}</option>
                    <option value="razorpay">{"Razorpay (\u09B0\u09C7\u099C\u09B0\u09AA\u09C7)"}</option>
                    <option value="sandbox">Test Sandbox / Manual</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#A69E95]">
                    {pgProvider === 'cashfree' ? 'Cashfree App ID (Client ID)' : 'App ID / Key ID'}
                  </label>
                  <input type="text" value={pgKeyId} onChange={e => setPgKeyId(e.target.value)} placeholder={pgProvider === 'cashfree' ? "Cashfree App ID / Client ID \u098F\u0996\u09BE\u09A8\u09C7 \u09A6\u09BF\u09A8" : "\u09AF\u09C7\u09AE\u09A8: rzp_live_..."} className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm font-mono text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-semibold text-[#A69E95]">
                    {pgProvider === 'cashfree' ? 'Cashfree Secret Key (Client Secret)' : "Secret Key (\u098F\u09AA\u09BF\u0986\u0987 \u09B8\u09BF\u0995\u09CD\u09B0\u09C7\u099F)"}
                  </label>
                  <input type="password" value={pgKeySecret} onChange={e => setPgKeySecret(e.target.value)} placeholder={pgProvider === 'cashfree' ? "\u0986\u09AA\u09A8\u09BE\u09B0 Cashfree Secret Key (cfsk_ma_prod_... / cfsk_ma_test_...)" : "\u0986\u09AA\u09A8\u09BE\u09B0 \u09B8\u09BF\u0995\u09CD\u09B0\u09C7\u099F \u0995\u09BF \u098F\u0996\u09BE\u09A8\u09C7 \u09AA\u09C7\u09B8\u09CD\u099F \u0995\u09B0\u09C1\u09A8"} className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm font-mono text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-semibold text-[#A69E95]">{"Webhook Secret (\u0990\u099A\u09CD\u099B\u09BF\u0995)"}</label>
                  <input type="password" value={pgWebhookSecret} onChange={e => setPgWebhookSecret(e.target.value)} placeholder={"\u0993\u09AF\u09BC\u09C7\u09AC\u09B9\u09C1\u0995 \u09B8\u09BF\u0995\u09CD\u09B0\u09C7\u099F \u098F\u0996\u09BE\u09A8\u09C7 \u09AA\u09C7\u09B8\u09CD\u099F \u0995\u09B0\u09C1\u09A8"} className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-sm font-mono text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button type="button" disabled={busy} onClick={handleSavePaymentGateway} className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white font-semibold text-xs cursor-pointer shadow-md shadow-red-950/30">{"\n                  \u09AA\u09C7\u09AE\u09C7\u09A8\u09CD\u099F \u09B8\u09C7\u099F\u09BF\u0982\u09B8 \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3 \u0995\u09B0\u09C1\u09A8\n                "}</button>
              </div>
            </div>}
        </div>}

      {/* TAB: AD MONETIZATION & SLOTS SETTINGS */}
      {effectiveTab === 'ad_management' && isOwnerAdmin && <form onSubmit={handleSaveAds} className="space-y-6">
            {/* Header + Draft/Published Status Card */}
            <div className="p-6 rounded-2xl bg-gradient-to-b from-[#18131B] via-[#120F16] to-[#0A090C] border border-white/[0.08] shadow-xl space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-[#EF4444]">
                      <Megaphone className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="font-editorial text-xl font-bold text-[#F5F2EB]">{"\n                        \u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 \u09AC\u09CD\u09AF\u09AC\u09B8\u09CD\u09A5\u09BE\u09AA\u09A8\u09BE \u09B8\u09CD\u099F\u09C1\u09A1\u09BF\u0993 (Web + PWA Live Sync)\n                      "}</h2>
                      <p className="text-xs text-[#A69E95]">{"\n                        \u0996\u09B8\u09DC\u09BE \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3 (Draft) \u0993 \u09B2\u09BE\u0987\u09AD \u09AA\u09CD\u09B0\u0995\u09BE\u09B6 (Publish) \xB7 \u09A1\u09C7\u09B8\u09CD\u0995\u099F\u09AA, \u09AE\u09CB\u09AC\u09BE\u0987\u09B2 \u0993 PWA-\u09A4\u09C7 \u09A4\u09BE\u09CE\u0995\u09CD\u09B7\u09A3\u09BF\u0995 \u0986\u09AA\u09A1\u09C7\u099F\n                      "}</p>
                    </div>
                  </div>
                </div>

                {/* Master Switch + Quick Kill Switch */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#0B090E] border border-white/[0.08]">
                    <span className="text-xs font-medium text-[#F5F2EB]">{"\u09B8\u09BF\u09B8\u09CD\u099F\u09C7\u09AE \u09B8\u09CD\u099F\u09CD\u09AF\u09BE\u099F\u09BE\u09B8:"}</span>
                    <button type="button" onClick={() => setAdConfig(prev => ({
                ...prev,
                enabled: !prev.enabled
              }))} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${adConfig.enabled ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-red-500/15 text-red-300 border border-red-500/30'}`}>
                      {adConfig.enabled ? <>
                          <ToggleRight className="h-4 w-4 text-emerald-400" />
                          <span>{"\u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 \u099A\u09BE\u09B2\u09C1 (ON)"}</span>
                        </> : <>
                          <ToggleLeft className="h-4 w-4 text-red-400" />
                          <span>{"\u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 \u09AC\u09A8\u09CD\u09A7 (OFF)"}</span>
                        </>}
                    </button>
                  </div>

                  {publishedAdSnapshot.enabled && <button type="button" disabled={busy} onClick={() => {
              const offState = {
                ...adConfig,
                enabled: false
              };
              setAdConfig(offState);
              void handlePublishAds(offState);
            }} className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-red-600/20 hover:bg-red-600/35 border border-red-500/35 text-xs font-semibold text-red-200 cursor-pointer transition-all">
                      <X className="h-3.5 w-3.5" />
                      <span>{"\u098F\u0996\u09A8\u0987 \u09B8\u09AC \u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 \u09AC\u09A8\u09CD\u09A7 \u0995\u09B0\u09C1\u09A8"}</span>
                    </button>}
                </div>
              </div>

              {/* Draft vs Published Live Status Strip */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div className="p-3.5 rounded-xl bg-[#0B090E] border border-white/[0.08] flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="text-[11px] uppercase tracking-wider text-[#A69E95]">{"\n                      Published Live (\u0993\u09AF\u09BC\u09C7\u09AC\u09B8\u09BE\u0987\u099F + PWA)\n                    "}</span>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1 text-xs font-bold ${publishedAdSnapshot.enabled ? 'text-emerald-400' : 'text-amber-300'}`}>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {publishedAdSnapshot.enabled ? (language === 'en' ? `Live (v${publishedAdSnapshot.version || 1})` : `লাইভ চলছে (v${publishedAdSnapshot.version || 1})`) : (language === 'en' ? `Currently off (v${publishedAdSnapshot.version || 1})` : `বর্তমানে বন্ধ আছে (v${publishedAdSnapshot.version || 1})`) }
                      </span>
                      <span className={`text-[10px] px-2 py-0.5 rounded font-semibold ${adFirestoreLiveStatus === 'synced' ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25' : adFirestoreLiveStatus === 'missing' ? 'bg-red-500/15 text-red-300 border border-red-500/30' : 'bg-white/10 text-[#C8BFB5]'}`}>
                        {adFirestoreLiveStatus === 'synced' ? "Firestore \u09B8\u09BF\u0999\u09CD\u0995 \u2713" : adFirestoreLiveStatus === 'missing' ? "Firestore-\u098F \u098F\u0996\u09A8\u09CB \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4 \u09B9\u09AF\u09BC\u09A8\u09BF \u2014 \u098F\u0996\u09A8\u0987 Publish \u0995\u09B0\u09C1\u09A8" : "\u09AF\u09BE\u099A\u09BE\u0987 \u09B9\u099A\u09CD\u099B\u09C7..."}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono-num text-[#9E968F]">
                      {publishedAdSnapshot.publishedAt ? new Date(publishedAdSnapshot.publishedAt).toLocaleString('bn-BD') : "\u0985\u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4"}
                    </span>
                    <button type="button" onClick={() => void fetchOverview()} className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[#C8BFB5] cursor-pointer" title={"Firestore \u09A5\u09C7\u0995\u09C7 \u09B8\u09B0\u09CD\u09AC\u09B6\u09C7\u09B7 \u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 \u09B8\u09C7\u099F\u09BF\u0982\u09B8 \u09B0\u09BF\u09AB\u09CD\u09B0\u09C7\u09B6 \u0995\u09B0\u09C1\u09A8"}>
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-500/[0.07] border border-emerald-500/20 flex items-start gap-2.5">
                  <Shield className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                  <p className="text-xs text-emerald-200/90 leading-relaxed">
                    <span className="font-semibold text-emerald-300">{"Ad-Free \u0997\u09CD\u09B0\u09BE\u09B9\u0995 \u09B8\u09C1\u09B0\u0995\u09CD\u09B7\u09BE:"}</span>{" \u20B9\u09EF \u099F\u09BF\u0995\u09BF\u099F \u0995\u09CD\u09B0\u09C7\u09A4\u09BE \u0993 \u0985\u09CD\u09AF\u09BE\u0995\u09CD\u099F\u09BF\u09AD \u09AE\u09C7\u09AE\u09CD\u09AC\u09BE\u09B0\u09A6\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u09B8\u09BE\u0987\u099F \u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8\u09AE\u09C1\u0995\u09CD\u09A4 \u09A5\u09BE\u0995\u09AC\u09C7\u0964\n                  "}</p>
                </div>
              </div>
            </div>

            {/* Device + Page + Slot Targeting Controls */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* 1. Device Targeting */}
              <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-3">
                <h3 className="text-sm font-bold text-[#F5F2EB] flex items-center gap-2">
                  <Laptop className="h-4 w-4 text-[#EF4444]" />
                  <span>{"\u09A1\u09BF\u09AD\u09BE\u0987\u09B8 \u09A8\u09BF\u09DF\u09A8\u09CD\u09A4\u09CD\u09B0\u09A3 (Desktop / Mobile)"}</span>
                </h3>
                <p className="text-[11px] text-[#A69E95]">{"\n                  \u0995\u09AE\u09CD\u09AA\u09BF\u0989\u099F\u09BE\u09B0 \u098F\u09AC\u0982 \u09AE\u09CB\u09AC\u09BE\u0987\u09B2/PWA-\u09B0 \u099C\u09A8\u09CD\u09AF \u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 \u099A\u09BE\u09B2\u09C1 \u09AC\u09BE \u09AC\u09A8\u09CD\u09A7 \u0995\u09B0\u09C1\u09A8:\n                "}</p>
                <div className="space-y-2">
                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07] cursor-pointer">
                    <span className="flex items-center gap-2 text-xs font-medium text-[#F5F2EB]">
                      <Laptop className="h-4 w-4 text-blue-400" />
                      <span>{"\u0995\u09AE\u09CD\u09AA\u09BF\u0989\u099F\u09BE\u09B0 / \u09A1\u09C7\u09B8\u09CD\u0995\u099F\u09AA (Desktop)"}</span>
                    </span>
                    <input type="checkbox" checked={adConfig.devices?.desktop ?? true} onChange={e => setAdConfig(prev => ({
                ...prev,
                devices: {
                  ...prev.devices,
                  desktop: e.target.checked
                }
              }))} className="h-4 w-4 accent-[#EF4444] cursor-pointer" />
                  </label>
                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07] cursor-pointer">
                    <span className="flex items-center gap-2 text-xs font-medium text-[#F5F2EB]">
                      <Smartphone className="h-4 w-4 text-emerald-400" />
                      <span>{"\u09AE\u09CB\u09AC\u09BE\u0987\u09B2 \u09AC\u09CD\u09B0\u09BE\u0989\u099C\u09BE\u09B0 \u0993 PWA (Mobile)"}</span>
                    </span>
                    <input type="checkbox" checked={adConfig.devices?.mobile ?? true} onChange={e => setAdConfig(prev => ({
                ...prev,
                devices: {
                  ...prev.devices,
                  mobile: e.target.checked
                }
              }))} className="h-4 w-4 accent-[#EF4444] cursor-pointer" />
                  </label>
                </div>
              </div>

              {/* 2. Page Controls */}
              <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-3">
                <h3 className="text-sm font-bold text-[#F5F2EB] flex items-center gap-2">
                  <Eye className="h-4 w-4 text-[#EF4444]" />
                  <span>{"\u09AA\u09C3\u09B7\u09CD\u09A0\u09BE \u09A8\u09BF\u09DF\u09A8\u09CD\u09A4\u09CD\u09B0\u09A3 (Page Selection)"}</span>
                </h3>
                <p className="text-[11px] text-[#A69E95]">{"\n                  \u0995\u09CB\u09A8 \u0995\u09CB\u09A8 \u09AA\u09C3\u09B7\u09CD\u09A0\u09BE\u09DF \u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 \u09A6\u09C7\u0996\u09BE\u09A8\u09CB \u09B9\u09AC\u09C7 \u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09A8 \u0995\u09B0\u09C1\u09A8:\n                "}</p>
                <div className="grid grid-cols-1 gap-2">
                  {([{
              key: 'home',
              label: "\u09B9\u09CB\u09AE\u09AA\u09C7\u099C (Homepage)"
            }, {
              key: 'catalog',
              label: "\u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u09A4\u09BE\u09B2\u09BF\u0995\u09BE / \u0995\u09CD\u09AF\u09BE\u099F\u09BE\u09B2\u0997 \u09AA\u09C3\u09B7\u09CD\u09A0\u09BE"
            }, {
              key: 'story_details',
              label: "\u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u09AC\u09BF\u09AC\u09B0\u09A3 \u0993 \u099F\u09CD\u09B0\u09C7\u09B2\u09BE\u09B0 \u09AA\u09C3\u09B7\u09CD\u09A0\u09BE"
            }, {
              key: 'player',
              label: "\u0985\u09A1\u09BF\u0993 / \u09AD\u09BF\u09A1\u09BF\u0993 \u09AA\u09CD\u09B2\u09C7\u09DF\u09BE\u09B0"
            }] as const).map(pg => <label key={pg.key} className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.03] border border-white/[0.07] cursor-pointer">
                      <span className="text-xs font-medium text-[#F5F2EB]">{pg.label}</span>
                      <input type="checkbox" checked={adConfig.pages?.[pg.key as AdPageKey] ?? true} onChange={e => setAdConfig(prev => ({
                ...prev,
                pages: {
                  ...prev.pages,
                  [pg.key]: e.target.checked
                }
              }))} className="h-4 w-4 accent-[#EF4444] cursor-pointer" />
                    </label>)}
                </div>
              </div>

              {/* 3. Slot Controls */}
              <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-3">
                <h3 className="text-sm font-bold text-[#F5F2EB] flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#EF4444]" />
                  <span>{"\u0985\u09AC\u09B8\u09CD\u09A5\u09BE\u09A8 \u0993 \u09B8\u09CD\u09B2\u099F (Banner Positions)"}</span>
                </h3>
                <p className="text-[11px] text-[#A69E95]">{"\n                  \u09E9\u09E8\u09E6x\u09EB\u09E6 \u0993 \u09A8\u09C7\u099F\u09BF\u09AD \u09AC\u09CD\u09AF\u09BE\u09A8\u09BE\u09B0 \u0995\u09CB\u09A8 \u0985\u09AC\u09B8\u09CD\u09A5\u09BE\u09A8\u09C7 \u09A6\u09C7\u0996\u09BE\u09AC\u09C7:\n                "}</p>
                <div className="grid grid-cols-1 gap-1.5 max-h-44 overflow-y-auto pr-1">
                  {([{
              key: 'home_top',
              label: "\u09B9\u09CB\u09AE\u09AA\u09C7\u099C \u09E7 \u2014 \u0989\u09AA\u09B0\u09C7\u09B0 \u0985\u0982\u09B6 (Hero-\u09B0 \u09A8\u09BF\u099A\u09C7)"
            }, {
              key: 'home_middle',
              label: "\u09B9\u09CB\u09AE\u09AA\u09C7\u099C \u09E8 \u2014 \u09AE\u09BE\u099D\u09C7\u09B0 \u0985\u0982\u09B6 (\u09B0\u200D\u09CD\u09AF\u09BE\u0995\u09C7\u09B0 \u09AE\u09BE\u099D\u09C7)"
            }, {
              key: 'home_bottom',
              label: "\u09B9\u09CB\u09AE\u09AA\u09C7\u099C \u09E9 \u2014 \u09A8\u09BF\u099A\u09C7\u09B0 \u0985\u0982\u09B6 (\u09AB\u09C1\u099F\u09BE\u09B0\u09C7\u09B0 \u0986\u0997\u09C7)"
            }, {
              key: 'catalog_inline',
              label: "\u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u09A4\u09BE\u09B2\u09BF\u0995\u09BE \u09AA\u09C3\u09B7\u09CD\u09A0\u09BE\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7"
            }, {
              key: 'story_details_top',
              label: "\u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u09AC\u09BF\u09AC\u09B0\u09A3 \u2014 \u099F\u09CD\u09B0\u09C7\u09B2\u09BE\u09B0\u09C7\u09B0 \u09A0\u09BF\u0995 \u09A8\u09BF\u099A\u09C7"
            }, {
              key: 'story_details_bottom',
              label: "\u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u09AC\u09BF\u09AC\u09B0\u09A3 \u2014 \u098F\u09AA\u09BF\u09B8\u09CB\u09A1\u09C7\u09B0 \u09AA\u09BE\u09B6\u09C7/\u09A8\u09BF\u099A\u09C7"
            }, {
              key: 'player_banner',
              label: "\u099F\u09CD\u09B0\u09C7\u09B2\u09BE\u09B0 \u0993 \u09AB\u09CD\u09B0\u09BF \u09AA\u09CD\u09B2\u09C7\u09DF\u09BE\u09B0 \u09AC\u09CD\u09AF\u09BE\u09A8\u09BE\u09B0"
            }] as const).map(sl => <label key={sl.key} className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.06] cursor-pointer">
                      <span className="text-[11px] font-medium text-[#F5F2EB]">{sl.label}</span>
                      <input type="checkbox" checked={adConfig.slots?.[sl.key as AdSlotKey] ?? true} onChange={e => setAdConfig(prev => ({
                ...prev,
                slots: {
                  ...prev.slots,
                  [sl.key]: e.target.checked
                }
              }))} className="h-3.5 w-3.5 accent-[#EF4444] cursor-pointer" />
                    </label>)}
                </div>
              </div>
            </div>

            {/* Ad Format Selector Tabs */}
            <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                <h3 className="font-editorial text-lg font-bold text-[#F5F2EB]">{"\n                  \u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8\u09C7\u09B0 \u09A7\u09B0\u09A8 \u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09A8 \u0993 \u0995\u09CB\u09A1 \u09AF\u09C1\u0995\u09CD\u09A4 / \u09AA\u09B0\u09BF\u09AC\u09B0\u09CD\u09A4\u09A8 / \u09AE\u09C1\u099B\u09C1\u09A8\n                "}</h3>
                <div className="flex flex-wrap gap-2">
                  {([{
              id: 'banner_320x50',
              label: "\u09AC\u09CD\u09AF\u09BE\u09A8\u09BE\u09B0 320\xD750"
            }, {
              id: 'native_ad',
              label: "\u09A8\u09C7\u099F\u09BF\u09AD \u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 (Native)"
            }, {
              id: 'social_bar',
              label: "\u09B8\u09CB\u09B6\u09CD\u09AF\u09BE\u09B2 \u09AC\u09BE\u09B0"
            }, {
              id: 'banner_160x300',
              label: "\u09AC\u09CD\u09AF\u09BE\u09A8\u09BE\u09B0 160\xD7300"
            }, {
              id: 'popunder',
              label: "\u09AA\u09AA\u098F\u09A8\u09CD\u09A1\u09BE\u09B0"
            }, {
              id: 'smartlink',
              label: "\u09B8\u09CD\u09AE\u09BE\u09B0\u09CD\u099F\u09B2\u09BF\u0999\u09CD\u0995"
            }] as const).map(tab => {
              const isActive = selectedAdTypeTab === tab.id;
              const typeEnabled = adConfig.enabledTypes?.[tab.id]?.enabled ?? true;
              return <button key={tab.id} type="button" onClick={() => setSelectedAdTypeTab(tab.id)} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${isActive ? 'bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white shadow-md' : 'bg-white/[0.04] hover:bg-white/[0.08] text-[#C8BFB5] border border-white/[0.08]'}`}>
                        <span className={`h-2 w-2 rounded-full ${typeEnabled ? 'bg-emerald-400' : 'bg-gray-500'}`} />
                        <span>{tab.label}</span>
                      </button>;
            })}
                </div>
              </div>

              {/* Per-Format Device & Enable Controls + Code Editor */}
              {(() => {
          const ctrl = adConfig.enabledTypes[selectedAdTypeTab] || {
            enabled: true,
            desktop: true,
            mobile: true
          };
          const updateFormatCtrl = (patch: Partial<typeof ctrl>) => {
            setAdConfig(prev => ({
              ...prev,
              enabledTypes: {
                ...prev.enabledTypes,
                [selectedAdTypeTab]: {
                  ...ctrl,
                  ...patch
                }
              }
            }));
          };
          return <div className="space-y-4">
                    {/* Controls Bar for Selected Ad Type */}
                    <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0B090E] border border-white/[0.08]">
                      <div className="flex flex-wrap items-center gap-4">
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#F5F2EB] cursor-pointer">
                          <input type="checkbox" checked={ctrl.enabled} onChange={e => updateFormatCtrl({
                    enabled: e.target.checked
                  })} className="h-4 w-4 accent-emerald-500 cursor-pointer" />
                          <span>{"\u098F\u0987 \u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 \u09A7\u09B0\u09A8\u099F\u09BF \u099A\u09BE\u09B2\u09C1 \u09B0\u09BE\u0996\u09C1\u09A8"}</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs text-[#C8BFB5] cursor-pointer">
                          <input type="checkbox" checked={ctrl.desktop} onChange={e => updateFormatCtrl({
                    desktop: e.target.checked
                  })} className="h-4 w-4 accent-[#EF4444] cursor-pointer" />
                          <Laptop className="h-3.5 w-3.5 text-blue-400" />
                          <span>{"\u0995\u09AE\u09CD\u09AA\u09BF\u0989\u099F\u09BE\u09B0"}</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs text-[#C8BFB5] cursor-pointer">
                          <input type="checkbox" checked={ctrl.mobile} onChange={e => updateFormatCtrl({
                    mobile: e.target.checked
                  })} className="h-4 w-4 accent-[#EF4444] cursor-pointer" />
                          <Smartphone className="h-3.5 w-3.5 text-emerald-400" />
                          <span>{"\u09AE\u09CB\u09AC\u09BE\u0987\u09B2 / PWA"}</span>
                        </label>
                      </div>
                    </div>

                    {/* BANNER 320x50 */}
                    {selectedAdTypeTab === 'banner_320x50' && <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">{"\n                              \u09AC\u09CD\u09AF\u09BE\u09A8\u09BE\u09B0 \u09E9\u09E8\u09E6\xD7\u09EB\u09E6 \u0995\u09CB\u09A1 (\u09AE\u09CB\u09AC\u09BE\u0987\u09B2 \u0993 \u09B8\u09BE\u09B0\u09CD\u09AC\u099C\u09A8\u09C0\u09A8)\n                            "}</label>
                            {adConfig.banner320x50Code && <button type="button" onClick={() => setAdConfig(prev => ({
                    ...prev,
                    banner320x50Code: ''
                  }))} className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer">
                                <Trash2 className="h-3 w-3" />
                                <span>{"\u0995\u09CB\u09A1 \u09AE\u09C1\u099B\u09C1\u09A8"}</span>
                              </button>}
                          </div>
                          <textarea rows={5} value={adConfig.banner320x50Code || ''} onChange={e => setAdConfig(prev => ({
                  ...prev,
                  banner320x50Code: e.target.value
                }))} placeholder={"<script>...</script> \u2014 \u09B9\u09CB\u09AE\u09AA\u09C7\u099C\u09C7\u09B0 \u09E9\u099F\u09BF \u09B8\u09CD\u09A5\u09BE\u09A8\u09C7, \u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u09AA\u09C7\u099C\u09C7 \u0993 \u099F\u09CD\u09B0\u09C7\u09B2\u09BE\u09B0 \u09AA\u09CD\u09B2\u09C7\u09DF\u09BE\u09B0\u09C7 \u09A6\u09C7\u0996\u09BE\u09AC\u09C7"} className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]" />
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">{"\n                              \u0995\u09AE\u09CD\u09AA\u09BF\u0989\u099F\u09BE\u09B0\u09C7\u09B0 \u099C\u09A8\u09CD\u09AF \u0986\u09B2\u09BE\u09A6\u09BE \u09AC\u09CD\u09AF\u09BE\u09A8\u09BE\u09B0 \u0995\u09CB\u09A1 (\u0990\u099A\u09CD\u099B\u09BF\u0995)\n                            "}</label>
                            {adConfig.banner320x50DesktopCode && <button type="button" onClick={() => setAdConfig(prev => ({
                    ...prev,
                    banner320x50DesktopCode: ''
                  }))} className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer">
                                <Trash2 className="h-3 w-3" />
                                <span>{"\u0995\u09CB\u09A1 \u09AE\u09C1\u099B\u09C1\u09A8"}</span>
                              </button>}
                          </div>
                          <textarea rows={5} value={adConfig.banner320x50DesktopCode || ''} onChange={e => setAdConfig(prev => ({
                  ...prev,
                  banner320x50DesktopCode: e.target.value
                }))} placeholder={"\u0996\u09BE\u09B2\u09BF \u09B0\u09BE\u0996\u09B2\u09C7 \u0995\u09AE\u09CD\u09AA\u09BF\u0989\u099F\u09BE\u09B0\u09C7\u0993 \u0989\u09AA\u09B0\u09C7\u09B0 \u09E9\u09E8\u09E6\xD7\u09EB\u09E6 \u09AC\u09CD\u09AF\u09BE\u09A8\u09BE\u09B0\u099F\u09BF \u09A6\u09C7\u0996\u09BE\u09AC\u09C7; \u09AD\u09BF\u09A8\u09CD\u09A8 \u0995\u09CB\u09A1 \u09A6\u09BF\u09A4\u09C7 \u099A\u09BE\u0987\u09B2\u09C7 \u098F\u0996\u09BE\u09A8\u09C7 \u09AA\u09C7\u09B8\u09CD\u099F \u0995\u09B0\u09C1\u09A8"} className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]" />
                        </div>
                      </div>}

                    {/* NATIVE AD */}
                    {selectedAdTypeTab === 'native_ad' && <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">{"\n                              \u09A8\u09C7\u099F\u09BF\u09AD \u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 \u0995\u09CB\u09A1 (\u09A1\u09C7\u09B8\u09CD\u0995\u099F\u09AA \u0993 \u09B8\u09BE\u09B0\u09CD\u09AC\u099C\u09A8\u09C0\u09A8)\n                            "}</label>
                            {adConfig.nativeAdCode && <button type="button" onClick={() => setAdConfig(prev => ({
                    ...prev,
                    nativeAdCode: ''
                  }))} className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer">
                                <Trash2 className="h-3 w-3" />
                                <span>{"\u0995\u09CB\u09A1 \u09AE\u09C1\u099B\u09C1\u09A8"}</span>
                              </button>}
                          </div>
                          <textarea rows={5} value={adConfig.nativeAdCode || ''} onChange={e => setAdConfig(prev => ({
                  ...prev,
                  nativeAdCode: e.target.value
                }))} placeholder="<script async src='...'></script><div id='container-...'></div>" className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]" />
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">{"\n                              \u09AE\u09CB\u09AC\u09BE\u0987\u09B2 / PWA \u09A8\u09C7\u099F\u09BF\u09AD \u0995\u09CB\u09A1 (\u0990\u099A\u09CD\u099B\u09BF\u0995)\n                            "}</label>
                            {adConfig.nativeAdMobileCode && <button type="button" onClick={() => setAdConfig(prev => ({
                    ...prev,
                    nativeAdMobileCode: ''
                  }))} className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer">
                                <Trash2 className="h-3 w-3" />
                                <span>{"\u0995\u09CB\u09A1 \u09AE\u09C1\u099B\u09C1\u09A8"}</span>
                              </button>}
                          </div>
                          <textarea rows={5} value={adConfig.nativeAdMobileCode || ''} onChange={e => setAdConfig(prev => ({
                  ...prev,
                  nativeAdMobileCode: e.target.value
                }))} placeholder={"\u0996\u09BE\u09B2\u09BF \u09B0\u09BE\u0996\u09B2\u09C7 \u09AE\u09CB\u09AC\u09BE\u0987\u09B2\u09C7\u0993 \u0989\u09AA\u09B0\u09C7\u09B0 \u09A8\u09C7\u099F\u09BF\u09AD \u0995\u09CB\u09A1\u099F\u09BF \u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0 \u09B9\u09AC\u09C7"} className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]" />
                        </div>
                      </div>}

                    {/* SOCIAL BAR */}
                    {selectedAdTypeTab === 'social_bar' && <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">{"\n                              \u09B8\u09CB\u09B6\u09CD\u09AF\u09BE\u09B2 \u09AC\u09BE\u09B0 \u09B8\u09CD\u0995\u09CD\u09B0\u09BF\u09AA\u09CD\u099F (\u09B8\u09BE\u09B0\u09CD\u09AC\u099C\u09A8\u09C0\u09A8 / \u09A1\u09C7\u09B8\u09CD\u0995\u099F\u09AA)\n                            "}</label>
                            {adConfig.socialBarScript && <button type="button" onClick={() => setAdConfig(prev => ({
                    ...prev,
                    socialBarScript: ''
                  }))} className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer">
                                <Trash2 className="h-3 w-3" />
                                <span>{"\u0995\u09CB\u09A1 \u09AE\u09C1\u099B\u09C1\u09A8"}</span>
                              </button>}
                          </div>
                          <textarea rows={5} value={adConfig.socialBarScript || ''} onChange={e => setAdConfig(prev => ({
                  ...prev,
                  socialBarScript: e.target.value
                }))} placeholder="<script type='text/javascript' src='//...social-bar.js'></script>" className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]" />
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">{"\n                              \u09AE\u09CB\u09AC\u09BE\u0987\u09B2 / PWA \u09B8\u09CB\u09B6\u09CD\u09AF\u09BE\u09B2 \u09AC\u09BE\u09B0 \u09B8\u09CD\u0995\u09CD\u09B0\u09BF\u09AA\u09CD\u099F (\u0990\u099A\u09CD\u099B\u09BF\u0995)\n                            "}</label>
                            {adConfig.socialBarMobileScript && <button type="button" onClick={() => setAdConfig(prev => ({
                    ...prev,
                    socialBarMobileScript: ''
                  }))} className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer">
                                <Trash2 className="h-3 w-3" />
                                <span>{"\u0995\u09CB\u09A1 \u09AE\u09C1\u099B\u09C1\u09A8"}</span>
                              </button>}
                          </div>
                          <textarea rows={5} value={adConfig.socialBarMobileScript || ''} onChange={e => setAdConfig(prev => ({
                  ...prev,
                  socialBarMobileScript: e.target.value
                }))} placeholder={"\u0996\u09BE\u09B2\u09BF \u09B0\u09BE\u0996\u09B2\u09C7 \u09AE\u09CB\u09AC\u09BE\u0987\u09B2 \u0993 PWA-\u09A4\u09C7\u0993 \u0989\u09AA\u09B0\u09C7\u09B0 \u09B8\u09CB\u09B6\u09CD\u09AF\u09BE\u09B2 \u09AC\u09BE\u09B0 \u09B8\u09CD\u0995\u09CD\u09B0\u09BF\u09AA\u09CD\u099F \u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0 \u09B9\u09AC\u09C7"} className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]" />
                        </div>
                      </div>}

                    {/* BANNER 160x300 */}
                    {selectedAdTypeTab === 'banner_160x300' && <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-[#F5F2EB]">{"\n                            \u09AC\u09CD\u09AF\u09BE\u09A8\u09BE\u09B0 \u09E7\u09EC\u09E6\xD7\u09E9\u09E6\u09E6 \u0995\u09CB\u09A1 (Vertical Skyscraper)\n                          "}</label>
                          {adConfig.banner160x300Code && <button type="button" onClick={() => setAdConfig(prev => ({
                  ...prev,
                  banner160x300Code: ''
                }))} className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer">
                              <Trash2 className="h-3 w-3" />
                              <span>{"\u0995\u09CB\u09A1 \u09AE\u09C1\u099B\u09C1\u09A8"}</span>
                            </button>}
                        </div>
                        <textarea rows={5} value={adConfig.banner160x300Code || ''} onChange={e => setAdConfig(prev => ({
                ...prev,
                banner160x300Code: e.target.value
              }))} placeholder="<!-- 160x300 Vertical Banner Code -->" className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]" />
                      </div>}

                    {/* POPUNDER */}
                    {selectedAdTypeTab === 'popunder' && <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">{"\n                              \u09AA\u09AA\u098F\u09A8\u09CD\u09A1\u09BE\u09B0 \u09B8\u09CD\u0995\u09CD\u09B0\u09BF\u09AA\u09CD\u099F (\u09B8\u09BE\u09B0\u09CD\u09AC\u099C\u09A8\u09C0\u09A8 / \u09A1\u09C7\u09B8\u09CD\u0995\u099F\u09AA)\n                            "}</label>
                            {adConfig.popunderScript && <button type="button" onClick={() => setAdConfig(prev => ({
                    ...prev,
                    popunderScript: ''
                  }))} className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer">
                                <Trash2 className="h-3 w-3" />
                                <span>{"\u0995\u09CB\u09A1 \u09AE\u09C1\u099B\u09C1\u09A8"}</span>
                              </button>}
                          </div>
                          <textarea rows={5} value={adConfig.popunderScript || ''} onChange={e => setAdConfig(prev => ({
                  ...prev,
                  popunderScript: e.target.value
                }))} placeholder="<script type='text/javascript' src='//...popunder.js'></script>" className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]" />
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-[#F5F2EB]">{"\n                              \u09AE\u09CB\u09AC\u09BE\u0987\u09B2 \u09AA\u09AA\u098F\u09A8\u09CD\u09A1\u09BE\u09B0 \u09B8\u09CD\u0995\u09CD\u09B0\u09BF\u09AA\u09CD\u099F (\u0990\u099A\u09CD\u099B\u09BF\u0995)\n                            "}</label>
                            {adConfig.popunderMobileScript && <button type="button" onClick={() => setAdConfig(prev => ({
                    ...prev,
                    popunderMobileScript: ''
                  }))} className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer">
                                <Trash2 className="h-3 w-3" />
                                <span>{"\u0995\u09CB\u09A1 \u09AE\u09C1\u099B\u09C1\u09A8"}</span>
                              </button>}
                          </div>
                          <textarea rows={5} value={adConfig.popunderMobileScript || ''} onChange={e => setAdConfig(prev => ({
                  ...prev,
                  popunderMobileScript: e.target.value
                }))} placeholder={"\u0996\u09BE\u09B2\u09BF \u09B0\u09BE\u0996\u09B2\u09C7 \u09AE\u09CB\u09AC\u09BE\u0987\u09B2\u09C7\u0993 \u0989\u09AA\u09B0\u09C7\u09B0 \u09AA\u09AA\u098F\u09A8\u09CD\u09A1\u09BE\u09B0 \u09B8\u09CD\u0995\u09CD\u09B0\u09BF\u09AA\u09CD\u099F \u099A\u09B2\u09AC\u09C7"} className="w-full p-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]" />
                        </div>
                      </div>}

                    {/* SMARTLINK */}
                    {selectedAdTypeTab === 'smartlink' && <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-[#F5F2EB]">{"\n                            \u09B8\u09CD\u09AE\u09BE\u09B0\u09CD\u099F\u09B2\u09BF\u0999\u09CD\u0995 / \u09A1\u09BE\u0987\u09B0\u09C7\u0995\u09CD\u099F \u0985\u09AB\u09BE\u09B0 URL\n                          "}</label>
                          {adConfig.smartlinkUrl && <button type="button" onClick={() => setAdConfig(prev => ({
                  ...prev,
                  smartlinkUrl: ''
                }))} className="inline-flex items-center gap-1 text-[11px] text-red-400 hover:text-red-300 cursor-pointer">
                              <Trash2 className="h-3 w-3" />
                              <span>{"\u09B2\u09BF\u0982\u0995 \u09AE\u09C1\u099B\u09C1\u09A8"}</span>
                            </button>}
                        </div>
                        <input type="url" value={adConfig.smartlinkUrl || ''} onChange={e => setAdConfig(prev => ({
                ...prev,
                smartlinkUrl: e.target.value
              }))} placeholder="https://..." className="w-full h-11 px-3.5 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] placeholder:text-[#524B57] focus:outline-none focus:border-[#EF4444]" />
                      </div>}
                  </div>;
        })()}
            </div>

            {/* Dual Action Bar: Save Draft vs Publish Live */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#120F16] border border-white/[0.08]">
              <p className="text-xs text-[#A69E95]">{"\n                \u09AA\u09CD\u09B0\u09A5\u09AE\u09C7 "}<strong className="text-[#F5F2EB]">{"\u0996\u09B8\u09DC\u09BE \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3"}</strong>{" \u0995\u09B0\u09C7 \u09AA\u09B0\u09C0\u0995\u09CD\u09B7\u09BE \u0995\u09B0\u09A4\u09C7 \u09AA\u09BE\u09B0\u09C7\u09A8, \u0985\u09A5\u09AC\u09BE \u09B8\u09B0\u09BE\u09B8\u09B0\u09BF "}<strong className="text-red-400">{"\u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 \u09AA\u09CD\u09B0\u0995\u09BE\u09B6"}</strong>{" \u0995\u09B0\u09C7 \u09B8\u09AC \u09A1\u09BF\u09AD\u09BE\u0987\u09B8\u09C7 \u09B2\u09BE\u0987\u09AD \u0995\u09B0\u09C1\u09A8\u0964\n              "}</p>
              <div className="flex flex-wrap items-center justify-end gap-3">
                <button type="button" disabled={busy} onClick={handleSaveAdDraft} className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-[#F5F2EB] font-semibold text-xs sm:text-sm cursor-pointer transition-all disabled:opacity-50">
                  <Save className="h-4 w-4 text-amber-400" />
                  <span>{"\u0996\u09B8\u09DC\u09BE \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3 (Save Draft)"}</span>
                </button>

                <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white font-semibold text-xs sm:text-sm cursor-pointer shadow-lg shadow-red-950/40 hover:brightness-110 transition-all disabled:opacity-50">
                  {busy ? <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      <span>{"\u09AA\u09CD\u09B0\u0995\u09BE\u09B6 \u09B9\u099A\u09CD\u099B\u09C7..."}</span>
                    </> : <>
                      <Send className="h-4 w-4" />
                      <span>{"\u09AC\u09BF\u099C\u09CD\u099E\u09BE\u09AA\u09A8 \u09AA\u09CD\u09B0\u0995\u09BE\u09B6 \u0995\u09B0\u09C1\u09A8 (Publish Live)"}</span>
                    </>}
                </button>
              </div>
            </div>
          </form>}

      {/* TAB: OWNER/ADMIN ONLY EDITOR & RBAC PERMISSION MANAGEMENT */}
      {effectiveTab === 'editors_rbac' && isOwnerAdmin && <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSaveEditorGrant} className="lg:col-span-5 p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-4">
            <div className="space-y-1 border-b border-white/[0.06] pb-3">
              <h2 className="font-editorial text-lg font-bold text-[#F5F2EB] flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#EF4444]" />
                <span>{"\u09A8\u09A4\u09C1\u09A8 \u098F\u09A1\u09BF\u099F\u09B0 \u09AF\u09CB\u0997 \u09AC\u09BE \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09AA\u09B0\u09BF\u09AC\u09B0\u09CD\u09A4\u09A8"}</span>
              </h2>
              <p className="text-xs text-[#A69E95]">{"\n                \u098F\u09A1\u09BF\u099F\u09B0\u09B0\u09BE \u0995\u09C7\u09AC\u09B2 \u0986\u09AA\u09A8\u09BE\u09B0 \u09A8\u09BF\u09B0\u09CD\u09A7\u09BE\u09B0\u09BF\u09A4 \u0995\u09A8\u09CD\u099F\u09C7\u09A8\u09CD\u099F \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09AA\u09BE\u09AC\u09C7\u09A8 \u2014 \u09B8\u09C7\u099F\u09BF\u0982\u09B8, \u09AA\u09C7\u09AE\u09C7\u09A8\u09CD\u099F \u09AC\u09BE \u0987\u0989\u099C\u09BE\u09B0 \u09A1\u09C7\u099F\u09BE\u09DF \u0995\u09CB\u09A8\u09CB \u09B8\u09CD\u09AC\u09DF\u0982\u0995\u09CD\u09B0\u09BF\u09DF \u0985\u09CD\u09AF\u09BE\u0995\u09CD\u09B8\u09C7\u09B8 \u09A5\u09BE\u0995\u09AC\u09C7 \u09A8\u09BE\u0964\n              "}</p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#A69E95]">{"\u098F\u09A1\u09BF\u099F\u09B0\u09C7\u09B0 \u0987\u09AE\u09C7\u0987\u09B2 *"}</label>
              <input type="email" required value={editorEmailInput} onChange={e => setEditorEmailInput(e.target.value)} placeholder="editor@domain.com" className="w-full h-10 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#A69E95]">{"\u09A8\u09BE\u09AE"}</label>
                <input type="text" value={editorNameInput} onChange={e => setEditorNameInput(e.target.value)} placeholder={"\u098F\u09A1\u09BF\u099F\u09B0\u09C7\u09B0 \u09A8\u09BE\u09AE"} className="w-full h-10 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-[#A69E95]">{"Firebase UID (\u0990\u099A\u09CD\u099B\u09BF\u0995)"}</label>
                <input type="text" value={editorUidInput} onChange={e => setEditorUidInput(e.target.value)} placeholder={"\u09AA\u09CD\u09B0\u09A5\u09AE \u09B2\u0997\u0987\u09A8\u09C7 \u0985\u099F\u09CB-\u09B8\u09BF\u0999\u09CD\u0995"} className="w-full h-10 px-3 rounded-xl bg-[#09080B] border border-white/[0.08] text-xs font-mono text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="block text-xs font-semibold text-[#F5F2EB]">{"\n                \u09A8\u09BF\u09B0\u09CD\u09A6\u09BF\u09B7\u09CD\u099F \u098F\u09A1\u09BF\u099F\u09B0 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF (Explicit Permissions)\n              "}</label>
              <div className="space-y-2">
                {getEditorPermissionLabels(language).map(perm => {
              const checked = editorPermSelection.includes(perm.key);
              return <label key={perm.key} className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${checked ? 'bg-red-500/10 border-red-500/35' : 'bg-white/[0.02] border-white/[0.06]'}`}>
                      <input type="checkbox" checked={checked} onChange={e => {
                  if (e.target.checked) {
                    setEditorPermSelection(prev => Array.from(new Set([...prev, perm.key])));
                  } else {
                    setEditorPermSelection(prev => prev.filter(p => p !== perm.key));
                  }
                }} className="mt-0.5 accent-[#EF4444] cursor-pointer" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#F5F2EB]">{perm.label}</p>
                        <p className="text-[11px] text-[#9E968F]">{perm.desc}</p>
                      </div>
                    </label>;
            })}
              </div>
            </div>

            <button type="submit" disabled={busy || editorPermSelection.length === 0} className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white text-xs font-bold cursor-pointer disabled:opacity-50">{"\n              \u098F\u09A1\u09BF\u099F\u09B0 \u0985\u09CD\u09AF\u09BE\u0995\u09CD\u09B8\u09C7\u09B8 \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09A3 \u0995\u09B0\u09C1\u09A8\n            "}</button>
          </form>

          <div className="lg:col-span-7 p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-4">
            <h2 className="font-editorial text-lg font-bold text-[#F5F2EB] border-b border-white/[0.06] pb-3">{"\n              \u09B8\u0995\u09CD\u09B0\u09BF\u09DF \u098F\u09A1\u09BF\u099F\u09B0 \u09A4\u09BE\u09B2\u09BF\u0995\u09BE ("}{allEditors.length})
            </h2>
            {allEditors.length === 0 ? <p className="text-xs text-[#A69E95] py-8 text-center">{"\n                \u098F\u0996\u09A8\u09CB \u0995\u09CB\u09A8\u09CB \u098F\u09A1\u09BF\u099F\u09B0 \u09AF\u09C1\u0995\u09CD\u09A4 \u0995\u09B0\u09BE \u09B9\u09DF\u09A8\u09BF\u0964 \u09AC\u09BE\u09AE \u09AA\u09BE\u09B6\u09C7\u09B0 \u09AB\u09B0\u09CD\u09AE \u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0 \u0995\u09B0\u09C7 \u0985\u09A8\u09C1\u09AE\u09CB\u09A6\u09BF\u09A4 \u098F\u09A1\u09BF\u099F\u09B0 \u09AF\u09CB\u0997 \u0995\u09B0\u09C1\u09A8\u0964\n              "}</p> : <div className="divide-y divide-white/[0.06]">
                {allEditors.map(ed => <div key={ed.email} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[#F5F2EB] truncate">{ed.name}</span>
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-semibold text-amber-300">
                          EDITOR
                        </span>
                      </div>
                      <p className="text-xs font-mono text-[#C8BFB5] truncate">{ed.email}</p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {ed.permissions.map(p => <span key={p} className="px-2 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-[10px] font-mono text-red-300">
                            {p}
                          </span>)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button type="button" onClick={() => {
                setEditorEmailInput(ed.email);
                setEditorNameInput(ed.name);
                setEditorUidInput(ed.uid || '');
                setEditorPermSelection(ed.permissions);
              }} className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-xs font-semibold text-[#F5F2EB] cursor-pointer">{"\n                        \u098F\u09A1\u09BF\u099F\n                      "}</button>
                      <button type="button" onClick={() => handleRevokeEditor(ed.email)} className="px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-xs font-semibold text-red-300 cursor-pointer">{"\n                        \u09AC\u09BE\u09A4\u09BF\u09B2\n                      "}</button>
                    </div>
                  </div>)}
              </div>}
          </div>
        </div>}

      {/* TAB 5: FIREBASE BACKEND INTEGRATION HUB (OWNER / ADMIN ONLY) */}
      {effectiveTab === 'firebase_hub' && isOwnerAdmin && <div className="p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.06] pb-4">
            <div>
              <h2 className="font-editorial text-xl font-bold text-[#F5F2EB] flex items-center gap-2">
                <Flame className="h-5 w-5 text-[#EF4444]" />{"\n                \u09AB\u09BE\u09AF\u09BC\u09BE\u09B0\u09AC\u09C7\u09B8 \u09AC\u09CD\u09AF\u09BE\u0995\u098F\u09A8\u09CD\u09A1 \u0987\u09A8\u09CD\u099F\u09BF\u0997\u09CD\u09B0\u09C7\u09B6\u09A8 \u09B9\u09BE\u09AC (Auth + Firestore + Storage)\n              "}</h2>
              <p className="text-xs text-[#A69E95]">{"\n                \u09AA\u09CD\u09B0\u09CB\u099C\u09C7\u0995\u09CD\u099F: "}{firebaseMeta.projectId}{" \xB7 \u09B0\u09BF\u09AF\u09BC\u09C7\u09B2-\u099F\u09BE\u0987\u09AE \u09A1\u09C7\u099F\u09BE\u09AC\u09C7\u09B8, \u0985\u09A5\u09C7\u09A8\u09CD\u099F\u09BF\u0995\u09C7\u09B6\u09A8 \u098F\u09AC\u0982 \u09AE\u09BF\u09A1\u09BF\u09AF\u09BC\u09BE \u09AC\u09BE\u0995\u09C7\u099F \u09B8\u09BF\u0999\u09CD\u0995 \u09B8\u09C7\u09A8\u09CD\u099F\u09BE\u09B0\n              "}</p>
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-xs font-semibold text-emerald-300">
              <Database className="h-3.5 w-3.5" />
              {firebaseMeta.configured ? "Firebase \u09B8\u0982\u09AF\u09C1\u0995\u09CD\u09A4" : "\u0985\u09B8\u0982\u09AF\u09C1\u0995\u09CD\u09A4"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
              <span className="text-xs text-[#A69E95]">Firebase Authentication</span>
              <p className="font-mono text-sm font-bold text-emerald-400">{"Google + Staff RBAC \u09B8\u0995\u09CD\u09B0\u09BF\u09DF"}</p>
              <p className="text-[11px] text-[#7D7670] truncate">Auth Domain: {firebaseMeta.authDomain}</p>
              <p className="text-[11px] text-[#9E968F] truncate">
                UID: {auth?.currentUser?.uid || user?.firebaseUid || ("\u09B8\u09BE\u0987\u09A8-\u0987\u09A8 \u0995\u09B0\u09BE")}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
              <span className="text-xs text-[#A69E95]">Firestore Database</span>
              <p className="font-mono text-sm font-bold text-[#F5F2EB] truncate">{firebaseMeta.projectId}</p>
              <p className="text-[11px] text-[#7D7670] truncate">DB: {firebaseMeta.databaseId}</p>
              <p className="text-[11px] text-red-300">{"\n                \u0995\u09BE\u09B2\u09C7\u0995\u09B6\u09A8: stories \xB7 categories \xB7 users \xB7 orders \xB7 editors \xB7 admins \xB7 settings\n              "}</p>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
              <span className="text-xs text-[#A69E95]">Firebase Cloud Storage Bucket</span>
              <p className="font-mono text-sm font-bold text-amber-300 truncate">
                {firebaseMeta.storageBucket || ("\u0985\u09A8\u09BF\u09B0\u09CD\u09A7\u09BE\u09B0\u09BF\u09A4")}
              </p>
              <p className="text-[11px] text-[#9E968F]">{"\n                SDK \u09AF\u09C1\u0995\u09CD\u09A4 \u0986\u099B\u09C7 (\u0985\u09A1\u09BF\u0993, \u09AD\u09BF\u09A1\u09BF\u0993, \u09AA\u09CB\u09B8\u09CD\u099F\u09BE\u09B0 \u09B8\u09B0\u09BE\u09B8\u09B0\u09BF \u09AC\u09BE\u0995\u09C7\u099F\u09C7 \u0986\u09AA\u09B2\u09CB\u09A1 \u09B9\u09AC\u09C7; \u09AC\u09BE\u0995\u09C7\u099F \u09A4\u09C8\u09B0\u09BF\u09B0 \u0986\u0997\u09C7 \u09B8\u09BE\u09B0\u09CD\u09AD\u09BE\u09B0 \u09AB\u09B2\u09AC\u09CD\u09AF\u09BE\u0995 \u099A\u09BE\u09B2\u09C1 \u0986\u099B\u09C7)\n              "}</p>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1.5">
              <span className="text-xs text-[#A69E95]">Google Analytics (GA4)</span>
              <p className="font-mono text-sm font-bold text-cyan-400">
                {firebaseMeta.measurementId ? "\u09B8\u0995\u09CD\u09B0\u09BF\u09DF \u0993 \u09B8\u0982\u09AF\u09C1\u0995\u09CD\u09A4" : "\u0985\u09B8\u0982\u09AF\u09C1\u0995\u09CD\u09A4"}
              </p>
              <p className="text-[11px] text-[#7D7670] font-mono truncate">
                ID: {firebaseMeta.measurementId || ("\u0985\u09A8\u09C1\u09AA\u09B8\u09CD\u09A5\u09BF\u09A4")}
              </p>
              <p className="text-[11px] text-emerald-300">{"\n                \u09B0\u09BF\u09DF\u09C7\u09B2\u099F\u09BE\u0987\u09AE \u09AD\u09BF\u099C\u09BF\u099F\u09B0 \u099F\u09CD\u09B0\u09CD\u09AF\u09BE\u0995\u09BF\u0982 \u0993 \u0985\u09A1\u09BF\u09DF\u09C7\u09A8\u09CD\u09B8 \u0985\u09CD\u09AF\u09BE\u09A8\u09BE\u09B2\u09BF\u099F\u09BF\u0995\u09CD\u09B8 \u09B2\u09BE\u0987\u09AD\n              "}</p>
            </div>
          </div>

          {/* Live Firestore Diagnostics & Full Catalog Sync */}
          <div className="p-5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-editorial text-sm font-bold text-[#F5F2EB]">{"\n                  \u09B2\u09BE\u0987\u09AD Firestore \u0995\u09BE\u09A8\u09C7\u0995\u09CD\u099F\u09BF\u09AD\u09BF\u099F\u09BF \u0993 \u0995\u09CD\u09AF\u09BE\u099F\u09BE\u09B2\u0997 \u09B8\u09BF\u0999\u09CD\u0995\n                "}</h3>
                <p className="text-xs text-[#A69E95]">{"\n                  \u09B8\u09AC \u0997\u09B2\u09CD\u09AA ("}{stories.length}{"\u099F\u09BF), \u0995\u09CD\u09AF\u09BE\u099F\u09BE\u0997\u09B0\u09BF, \u098F\u09AC\u0982 \u09AA\u09CD\u09B2\u09CD\u09AF\u09BE\u099F\u09AB\u09B0\u09CD\u09AE \u09B8\u09C7\u099F\u09BF\u0982\u09B8 \u098F\u0995 \u0995\u09CD\u09B2\u09BF\u0995\u09C7 Firestore-\u098F \u09AA\u09C1\u09B6 \u0995\u09B0\u09C1\u09A8 \u098F\u09AC\u0982 \u0995\u09BE\u09A8\u09C7\u0995\u09B6\u09A8 \u09AF\u09BE\u099A\u09BE\u0987 \u0995\u09B0\u09C1\u09A8\u0964\n                "}</p>
              </div>
              {uploadProgress !== null && <span className="font-mono text-xs px-2.5 py-1 rounded bg-red-500/20 text-red-300">{"\n                  \u0986\u09AA\u09B2\u09CB\u09A1: "}{uploadProgress}%
                </span>}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button type="button" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              const diag = await fetchFirestoreDiagnostics();
              setFirestoreDiag({
                checked: true,
                ...diag
              });
              setStatusBanner(diag.message);
            } catch {
              setStatusBanner("Firestore \u09B8\u0982\u09AF\u09CB\u0997 \u09AF\u09BE\u099A\u09BE\u0987\u09DF\u09C7 \u09A4\u09CD\u09B0\u09C1\u099F\u09BF \u09B9\u09DF\u09C7\u099B\u09C7 (Security Rules \u09AC\u09BE \u09A8\u09C7\u099F\u0993\u09DF\u09BE\u09B0\u09CD\u0995 \u09AA\u09B0\u09C0\u0995\u09CD\u09B7\u09BE \u0995\u09B0\u09C1\u09A8)\u0964");
            } finally {
              setBusy(false);
            }
          }} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.12] text-xs font-semibold text-[#F5F2EB] cursor-pointer disabled:opacity-50">
                <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
                <span>{"Firestore \u09B8\u0982\u09AF\u09CB\u0997 \u09AA\u09B0\u09C0\u0995\u09CD\u09B7\u09BE \u0995\u09B0\u09C1\u09A8"}</span>
              </button>

              <button type="button" disabled={busy} onClick={async () => {
            setBusy(true);
            setStatusBanner("Firestore-\u098F \u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u0995\u09CD\u09AF\u09BE\u099F\u09BE\u09B2\u0997 \u09B8\u09BF\u0999\u09CD\u0995 \u09B9\u099A\u09CD\u099B\u09C7...");
            try {
              const result = await syncFullCatalogToFirestore(stories, categories, nPassPriceInr);
              const diag = await fetchFirestoreDiagnostics().catch(() => null);
              if (diag) setFirestoreDiag({
                checked: true,
                ...diag
              });
      setStatusBanner(language === 'en' ? `Success! ${result.syncedStories} stories and ${result.syncedCategories} categories synced to Firestore.` : `সফল! ${result.syncedStories}টি গল্প এবং ${result.syncedCategories}টি ক্যাটাগরি Firestore-এ সিঙ্ক হয়েছে।`);
            } catch (err) {
      setStatusBanner(err instanceof Error ? (language === 'en' ? `Firestore sync failed: ${err.message}` : `Firestore সিঙ্ক ব্যর্থ হয়েছে: ${err.message}`) : (language === 'en' ? 'Firestore sync failed.' : "Firestore সিঙ্ক ব্যর্থ হয়েছে।"));
            } finally {
              setBusy(false);
            }
          }} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] text-white text-xs font-semibold cursor-pointer shadow-md shadow-red-950/30 disabled:opacity-50">
                <Database className="h-4 w-4" />
                <span>{"\u09B8\u09AC \u0997\u09B2\u09CD\u09AA \u0993 \u0995\u09CD\u09AF\u09BE\u099F\u09BE\u0997\u09B0\u09BF Firestore-\u098F \u09B8\u09BF\u0999\u09CD\u0995 \u0995\u09B0\u09C1\u09A8"}</span>
              </button>

              <button type="button" disabled={busy} onClick={handleManualSyncCustomers} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.12] text-xs font-semibold text-[#F5F2EB] cursor-pointer disabled:opacity-50">
                <RefreshCw className={`h-3.5 w-3.5 text-cyan-400 ${busy ? 'animate-spin' : ''}`} />
                <span>{"\u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 \u0993 \u0985\u09B0\u09CD\u09A1\u09BE\u09B0 \u09B8\u09BF\u0999\u09CD\u0995 \u0995\u09B0\u09C1\u09A8 ("}{allUsers.length})</span>
              </button>

              <button type="button" onClick={handleExportJson} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-[#F5F2EB] cursor-pointer">
                <Download className="h-4 w-4 text-red-400" />
                <span>{"JSON \u09AC\u09CD\u09AF\u09BE\u0995\u0986\u09AA \u09A1\u09BE\u0989\u09A8\u09B2\u09CB\u09A1"}</span>
              </button>

              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-[#F5F2EB] cursor-pointer">
                <Upload className="h-4 w-4 text-red-400" />
                <span>{"JSON \u0987\u09AE\u09AA\u09CB\u09B0\u09CD\u099F"}</span>
                <input type="file" accept=".json" onChange={async e => {
              const file = e.target.files?.[0];
              if (!file || !authToken) return;
              const text = await file.text();
              try {
                const parsed = JSON.parse(text);
                const res = await fetch('/api/admin/import', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${authToken}`
                  },
                  body: JSON.stringify(parsed)
                });
                if (res.ok) {
                  const data = await res.json();
                  setStories(data.stories);
                  onCatalogUpdated({
                    stories: data.stories,
                    categories: data.categories
                  });
                  setStatusBanner("\u09AC\u09CD\u09AF\u09BE\u0995\u0986\u09AA \u09A1\u09C7\u099F\u09BE \u09B8\u09AB\u09B2\u09AD\u09BE\u09AC\u09C7 \u0987\u09AE\u09AA\u09CB\u09B0\u09CD\u099F \u09B8\u09AE\u09CD\u09AA\u09A8\u09CD\u09A8 \u09B9\u09DF\u09C7\u099B\u09C7!");
                }
              } catch {
                setStatusBanner("JSON \u09AB\u09BE\u0987\u09B2 \u0987\u09AE\u09AA\u09CB\u09B0\u09CD\u099F \u09AC\u09CD\u09AF\u09B0\u09CD\u09A5 \u09B9\u09DF\u09C7\u099B\u09C7\u0964");
              }
            }} className="hidden" />
              </label>
            </div>

            {firestoreDiag && <div className="p-3.5 rounded-xl bg-[#0B090E] border border-white/[0.08] grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-[#8C847C]">{"\u09B8\u09CD\u099F\u09CD\u09AF\u09BE\u099F\u09BE\u09B8:"}</span>{' '}
                  <span className={firestoreDiag.connected ? 'text-emerald-400 font-semibold' : 'text-red-400 font-semibold'}>
                    {firestoreDiag.connected ? 'Online' : 'Offline'}
                  </span>
                </div>
                <div>
                  <span className="text-[#8C847C]">{"Firestore \u0997\u09B2\u09CD\u09AA:"}</span>{' '}
                  <span className="font-mono font-bold text-[#F5F2EB]">{firestoreDiag.storiesCount}</span>
                </div>
                <div>
                  <span className="text-[#8C847C]">{"\u0995\u09CD\u09AF\u09BE\u099F\u09BE\u0997\u09B0\u09BF:"}</span>{' '}
                  <span className="font-mono font-bold text-[#F5F2EB]">{firestoreDiag.categoriesCount}</span>
                </div>
                <div>
                  <span className="text-[#8C847C]">Admin Doc:</span>{' '}
                  <span className="font-mono font-semibold text-emerald-400">
                    {firestoreDiag.adminDocPresent ? 'Verified' : 'Bootstrapped'}
                  </span>
                </div>
              </div>}
          </div>

          {/* Web Push Notifications (FCM + Cloud Run Firebase Admin SDK) */}
          <div className="p-5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-editorial text-sm font-bold text-[#F5F2EB] flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[#EF4444]" />{"\n                  Web Push \u09A8\u09CB\u099F\u09BF\u09AB\u09BF\u0995\u09C7\u09B6\u09A8 (FCM + Firebase Admin SDK)\n                "}</h3>
                <p className="text-xs text-[#A69E95]">{"\n                  VAPID Key \u09B8\u09CD\u099F\u09CD\u09AF\u09BE\u099F\u09BE\u09B8:"}{' '}
                  <span className={firebaseMeta.vapidConfigured ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                    {firebaseMeta.vapidConfigured ? "\u09AF\u09C1\u0995\u09CD\u09A4 (VITE_FIREBASE_VAPID_KEY)" : "\u0985\u09A8\u09BF\u09B0\u09CD\u09A7\u09BE\u09B0\u09BF\u09A4"}
                  </span>{' '}{"\n                  \xB7 \u09A8\u09A4\u09C1\u09A8 \u0997\u09B2\u09CD\u09AA \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09B8\u09BE\u09A5\u09C7 \u09AC\u09BE \u09AE\u09CD\u09AF\u09BE\u09A8\u09C1\u09DF\u09BE\u09B2\u09BF \u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u0997\u09B2\u09CD\u09AA\u09C7\u09B0 \u09A8\u09CB\u099F\u09BF\u09AB\u09BF\u0995\u09C7\u09B6\u09A8 \u09AA\u09BE\u09A0\u09BE\u09A8\u0964\n                "}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={busy} onClick={async () => {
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
                        Authorization: `Bearer ${freshToken}`
                      },
                      body: JSON.stringify({
                        token: res.token,
                        platform: 'web',
                        language: 'bn'
                      })
                    }).catch(() => {});
                  }
                  setPushTargetUid(auth.currentUser.uid);
                  setPushDispatchResult(language === 'en' ? `Current browser token saved (UID: ${auth.currentUser.uid}).` : `বর্তমান ব্রাউজার টোকেন সংরক্ষিত হয়েছে (UID: ${auth.currentUser.uid})।`);
                } else if (res.error === 'VAPID_KEY_NOT_CONFIGURED') {
                  setPushDispatchResult("\u09AC\u09CD\u09B0\u09BE\u0989\u099C\u09BE\u09B0 \u0985\u09A8\u09C1\u09AE\u09A4\u09BF \u09AA\u09BE\u0993\u09DF\u09BE \u0997\u09C7\u099B\u09C7, \u0995\u09BF\u09A8\u09CD\u09A4\u09C1 \u09AA\u09C1\u09B6 \u099F\u09CB\u0995\u09C7\u09A8 \u09A4\u09C8\u09B0\u09BF\u09B0 \u099C\u09A8\u09CD\u09AF \u098F\u09A8\u09AD\u09BE\u09DF\u09B0\u09A8\u09AE\u09C7\u09A8\u09CD\u099F\u09C7 VITE_FIREBASE_VAPID_KEY \u09B8\u09C7\u099F \u0995\u09B0\u09BE \u09A8\u09C7\u0987\u0964");
                } else {
                  setPushDispatchResult(language === 'en' ? `Token not created: ${res.error || res.permission}` : `টোকেন তৈরি হয়নি: ${res.error || res.permission}`);
                }
              } finally {
                setBusy(false);
              }
            }} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-semibold text-[#F5F2EB] cursor-pointer disabled:opacity-50">
                  <Bell className="h-3.5 w-3.5 text-amber-300" />
                  <span>{"\u098F\u0987 \u09AC\u09CD\u09B0\u09BE\u0989\u099C\u09BE\u09B0 \u09B0\u09C7\u099C\u09BF\u09B8\u09CD\u099F\u09BE\u09B0 \u0995\u09B0\u09C1\u09A8"}</span>
                </button>
                <button type="button" disabled={busy} onClick={async () => {
              const freshToken = await getFreshAuthToken();
              if (!freshToken) {
                setPushDispatchResult("\u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u0986\u0997\u09C7 \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964");
                return;
              }
              setBusy(true);
              try {
                const resp = await fetch('/api/admin/notifications/tokens', {
                  headers: {
                    Authorization: `Bearer ${freshToken}`
                  }
                });
                const data = await resp.json();
                if (resp.ok) {
                  setPushTokenSummary(Array.isArray(data.tokens) ? data.tokens : []);
                  setPushDispatchResult(language === 'en' ? `Found ${data.totalTokens || 0} registered device tokens.` : `মোট ${data.totalTokens || 0}টি রেজিস্টার্ড ডিভাইস টোকেন পাওয়া গেছে।`);
                } else {
                  setPushDispatchResult(data.error || ("\u099F\u09CB\u0995\u09C7\u09A8 \u09A4\u09BE\u09B2\u09BF\u0995\u09BE \u09B2\u09CB\u09A1 \u0995\u09B0\u09BE \u09AF\u09BE\u09AF\u09BC\u09A8\u09BF\u0964"));
                }
              } finally {
                setBusy(false);
              }
            }} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-[#D1C5C5] cursor-pointer disabled:opacity-50">
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{"\u09B8\u09BE\u09AC\u09B8\u09CD\u0995\u09CD\u09B0\u09BE\u0987\u09AC\u09BE\u09B0 \u09A6\u09C7\u0996\u09C1\u09A8"}</span>
                </button>
              </div>
            </div>

            {!firebaseMeta.vapidConfigured && <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                <span>{"\n                  \u09AC\u09CD\u09AF\u09BE\u0995\u0997\u09CD\u09B0\u09BE\u0989\u09A8\u09CD\u09A1 \u0993\u09DF\u09C7\u09AC \u09AA\u09C1\u09B6 \u099F\u09CB\u0995\u09C7\u09A8 \u099C\u09C7\u09A8\u09BE\u09B0\u09C7\u099F \u0995\u09B0\u09A4\u09C7 Firebase Console \u2192 Project Settings \u2192 Cloud Messaging \u2192 Web Push certificates \u09A5\u09C7\u0995\u09C7 \u09AA\u09BE\u0993\u09DF\u09BE key-\u099F\u09BF "}<code className="font-mono text-amber-100">VITE_FIREBASE_VAPID_KEY</code>{" \u09B9\u09BF\u09B8\u09C7\u09AC\u09C7 \u09B8\u09C7\u099F \u0995\u09B0\u09C1\u09A8\u0964\n                "}</span>
              </div>}

            {/* Published Story Auto-Fill Selector for New Story Notification */}
            <div className="p-3 rounded-xl bg-black/30 border border-white/[0.08] space-y-2 text-xs">
              <label className="text-[#D1C5C5] font-semibold block">{"\n                \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4 \u0997\u09B2\u09CD\u09AA \u09A5\u09C7\u0995\u09C7 \u0985\u099F\u09CB-\u09AB\u09BF\u09B2 \u0995\u09B0\u09C1\u09A8 (New Story Notification Preset)\n              "}</label>
              <select value={pushSelectedStoryId} onChange={e => {
            const sid = e.target.value;
            setPushSelectedStoryId(sid);
            const chosen = stories.find(st => st.id === sid);
            if (!chosen) {
              setPushStoryId('');
              return;
            }
            setPushStoryId(chosen.id);
            setPushTitle(chosen.language === 'hi' ? `नई कहानी: ${chosen.title}` : `নতুন গল্প: ${chosen.title}`);
            setPushBody(chosen.language === 'hi' ? `${chosen.writer} • ${chosen.genre}${chosen.subtitle ? ` — ${chosen.subtitle}` : " \u2014 \u0905\u092D\u0940 \u0938\u0941\u0928\u0947\u0902!"}` : `${chosen.writer} • ${chosen.genre}${chosen.subtitle ? ` — ${chosen.subtitle}` : " \u2014 \u098F\u0996\u09A8\u0987 \u09B6\u09C1\u09A8\u09C1\u09A8!"}`);
            setPushLink(getStoryPath(chosen));
            setPushTargetLanguage(chosen.language === 'hi' ? 'hi' : 'bn');
            setPushImageUrl(chosen.coverArt?.startsWith('https://') ? chosen.coverArt : typeof window !== 'undefined' && window.location.origin.startsWith('https://') && chosen.coverArt?.startsWith('/') ? `${window.location.origin}${chosen.coverArt}` : '');
          }} className="w-full px-3 py-2 rounded-xl bg-[#0B090E] border border-white/[0.12] text-[#F5F2EB]">
                <option value="">{"-- \u09AF\u09C7\u0995\u09CB\u09A8\u09CB \u09AA\u09CD\u09B0\u0995\u09BE\u09B6\u09BF\u09A4 \u0997\u09B2\u09CD\u09AA \u09B8\u09BF\u09B2\u09C7\u0995\u09CD\u099F \u0995\u09B0\u09C1\u09A8 (\u0990\u099A\u09CD\u099B\u09BF\u0995) --"}</option>
                {stories.filter(st => st.publicationStatus === 'published').map(st => <option key={st.id} value={st.id}>
                      [{st.language.toUpperCase()}] {st.title} — {st.writer}
                    </option>)}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <label className="text-[#A69E95] block">{"\u099F\u09C7\u09B8\u09CD\u099F \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F Email (\u0990\u099A\u09CD\u099B\u09BF\u0995)"}</label>
                <input type="email" value={pushTargetEmail} onChange={e => setPushTargetEmail(e.target.value)} placeholder="testuser@example.com" className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB]" />
              </div>
              <div className="space-y-1">
                <label className="text-[#A69E95] block">{"\u0985\u09A5\u09AC\u09BE User UID (\u09AB\u09BE\u0981\u0995\u09BE \u09B0\u09BE\u0996\u09B2\u09C7 \u09B8\u09AC \u0987\u0989\u099C\u09BE\u09B0)"}</label>
                <input type="text" value={pushTargetUid} onChange={e => setPushTargetUid(e.target.value)} placeholder="Firebase Auth UID" className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB] font-mono" />
              </div>
              <div className="space-y-1">
                <label className="text-[#A69E95] block">{"\u09A8\u09CB\u099F\u09BF\u09AB\u09BF\u0995\u09C7\u09B6\u09A8 \u09B6\u09BF\u09B0\u09CB\u09A8\u09BE\u09AE (Title)"}</label>
                <input type="text" value={pushTitle} onChange={e => setPushTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB]" />
              </div>
              <div className="space-y-1">
                <label className="text-[#A69E95] block">{"\u09B2\u09BF\u0982\u0995 \u09AA\u09BE\u09A5 (Link Path)"}</label>
                <input type="text" value={pushLink} onChange={e => setPushLink(e.target.value)} placeholder="/story/..." className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB] font-mono" />
              </div>
              <div className="space-y-1">
                <label className="text-[#A69E95] block">{"\u09B2\u0995\u09CD\u09B7\u09CD\u09AF \u09AD\u09BE\u09B7\u09BE (Audience Language)"}</label>
                <select value={pushTargetLanguage} onChange={e => setPushTargetLanguage(e.target.value as 'all' | 'bn' | 'hi')} className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB]">
                  <option value="all" className="bg-[#1F0B0B]">{"\u09B8\u09AC \u09B8\u09BE\u09AC\u09B8\u09CD\u0995\u09CD\u09B0\u09BE\u0987\u09AC\u09BE\u09B0 (All)"}</option>
                  <option value="bn" className="bg-[#1F0B0B]">{"\u09B6\u09C1\u09A7\u09C1 \u09AC\u09BE\u0982\u09B2\u09BE \u09B8\u09BE\u09AC\u09B8\u09CD\u0995\u09CD\u09B0\u09BE\u0987\u09AC\u09BE\u09B0 (BN)"}</option>
                  <option value="hi" className="bg-[#1F0B0B]">{"\u09B6\u09C1\u09A7\u09C1 \u09B9\u09BF\u09A8\u09CD\u09A6\u09BF \u09B8\u09BE\u09AC\u09B8\u09CD\u0995\u09CD\u09B0\u09BE\u0987\u09AC\u09BE\u09B0 (HI)"}</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[#A69E95] block">{"\u09AA\u09CB\u09B8\u09CD\u099F\u09BE\u09B0 \u099B\u09AC\u09BF HTTPS URL (\u0990\u099A\u09CD\u099B\u09BF\u0995)"}</label>
                <input type="url" value={pushImageUrl} onChange={e => setPushImageUrl(e.target.value)} placeholder="https://..." className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB] font-mono" />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[#A69E95] block">{"\u09AC\u09BE\u09B0\u09CD\u09A4\u09BE (Message Body)"}</label>
                <input type="text" value={pushBody} onChange={e => setPushBody(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/[0.1] text-[#F5F2EB]" />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button type="button" disabled={busy} onClick={async () => {
            const freshToken = await getFreshAuthToken();
            if (!freshToken) {
              setPushDispatchResult("\u0985\u09A8\u09C1\u0997\u09CD\u09B0\u09B9 \u0995\u09B0\u09C7 \u0986\u0997\u09C7 \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964");
              return;
            }
            setBusy(true);
            setPushDispatchResult(null);
            try {
              const resp = await fetch('/api/admin/notifications/send', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${freshToken}`
                },
                body: JSON.stringify({
                  title: pushTitle,
                  body: pushBody,
                  targetEmail: pushTargetEmail.trim() || undefined,
                  targetUid: pushTargetUid.trim() || undefined,
                  targetLanguage: pushTargetLanguage,
                  link: pushLink.trim() || '/',
                  imageUrl: pushImageUrl.trim() || undefined,
                  storyId: pushStoryId.trim() || undefined
                })
              });
              const data = await resp.json();
              if (resp.ok) {
                setPushDispatchResult(language === 'en' ? `Result: target ${data.targetCount}, success ${data.sentCount}, failed ${data.failureCount}${data.warnings && data.warnings.length ? ` (${data.warnings.join('; ')})` : ''}` : `ফলাফল: টার্গেট ${data.targetCount}, সফল ${data.sentCount}, ব্যর্থ ${data.failureCount}${data.warnings && data.warnings.length ? ` (${data.warnings.join('; ')})` : ''}`);
              } else {
                setPushDispatchResult(data.error || ("\u09AA\u09C1\u09B6 \u09A8\u09CB\u099F\u09BF\u09AB\u09BF\u0995\u09C7\u09B6\u09A8 \u09AA\u09BE\u09A0\u09BE\u09A8\u09CB \u09AF\u09BE\u09AF\u09BC\u09A8\u09BF\u0964"));
              }
            } catch {
              setPushDispatchResult("\u09AC\u09CD\u09AF\u09BE\u0995\u098F\u09A8\u09CD\u09A1 \u09B8\u09BE\u09B0\u09CD\u09AD\u09BE\u09B0\u09C7\u09B0 \u09B8\u09BE\u09A5\u09C7 \u09B8\u0982\u09AF\u09CB\u0997 \u09AC\u09CD\u09AF\u09B0\u09CD\u09A5 \u09B9\u09AF\u09BC\u09C7\u099B\u09C7\u0964");
            } finally {
              setBusy(false);
            }
          }} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white text-xs font-semibold cursor-pointer shadow-md disabled:opacity-50">
                <Send className="h-3.5 w-3.5" />
                <span>{"Push Notification \u09AA\u09BE\u09A0\u09BE\u09A8 (Firebase Admin)"}</span>
              </button>
              {pushDispatchResult && <span className="text-xs text-emerald-300">{pushDispatchResult}</span>}
            </div>

            {pushTokenSummary.length > 0 && <div className="p-3 rounded-xl bg-black/30 border border-white/[0.06] space-y-1.5 text-[11px] max-h-40 overflow-y-auto">
                {pushTokenSummary.map(item => <div key={item.tokenId} className="flex flex-wrap items-center justify-between gap-2 text-[#D1C5C5] border-b border-white/[0.04] pb-1 last:border-b-0 last:pb-0">
                    <button type="button" onClick={() => setPushTargetUid(item.uid)} className="font-mono text-amber-300 hover:underline cursor-pointer">
                      UID: {item.uid}
                    </button>
                    <span className="font-mono text-[#8C847C]">{item.tokenPreview}</span>
                    <span className="text-[#8C847C]">
                      {item.platform}{item.language ? ` · ${item.language.toUpperCase()}` : ''}
                    </span>
                  </div>)}
              </div>}
          </div>

          {/* Bucket Creation & Custom Domain Launch Checklist */}
          <div className="p-5 rounded-xl bg-gradient-to-b from-[#1A1318] to-[#100C10] border border-amber-500/25 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-editorial text-sm font-bold text-amber-300">{"\n                Storage \u09AC\u09BE\u0995\u09C7\u099F \u0993 \u0995\u09BE\u09B8\u09CD\u099F\u09AE \u09A1\u09CB\u09AE\u09C7\u0987\u09A8 \u09B2\u099E\u09CD\u099A \u099A\u09C7\u0995\u09B2\u09BF\u09B8\u09CD\u099F\n              "}</h3>
              <button type="button" onClick={async () => {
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
          }} className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 font-semibold cursor-pointer">
                {rulesCopied ? "Storage Rules \u0995\u09AA\u09BF \u09B9\u09DF\u09C7\u099B\u09C7 \u2713" : "storage.rules \u0995\u09AA\u09BF \u0995\u09B0\u09C1\u09A8"}
              </button>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-[#D5CCC3] leading-relaxed">
              <li>
                <strong>{language === 'en' ? "Storage bucket setup:" : "Storage বাকেট তৈরি:"}</strong> Firebase Console → Storage → <em>Get Started</em>{"-এ গিয়ে"}{' '}
                <code className="font-mono text-amber-200">{firebaseMeta.storageBucket}</code>{" \u09AC\u09BE\u0995\u09C7\u099F \u099A\u09BE\u09B2\u09C1 \u0995\u09B0\u09C7 Rules \u099F\u09CD\u09AF\u09BE\u09AC\u09C7 \u0989\u09AA\u09B0\u09C7\u09B0 "}<code className="font-mono">storage.rules</code>{" \u09AA\u09C7\u09B8\u09CD\u099F \u0995\u09B0\u09C1\u09A8\u0964\n              "}</li>
              <li>
                <strong>{"\u0995\u09BE\u09B8\u09CD\u099F\u09AE \u09A1\u09CB\u09AE\u09C7\u0987\u09A8 \u0985\u09A8\u09C1\u09AE\u09CB\u09A6\u09A8:"}</strong>{" \u0986\u09AA\u09A8\u09BE\u09B0 \u09A1\u09CB\u09AE\u09C7\u0987\u09A8 \u09AF\u09C1\u0995\u09CD\u09A4 \u0995\u09B0\u09BE\u09B0 \u09AA\u09B0 Firebase Console \u2192 Authentication \u2192 Settings \u2192"}{' '}
                <em>Authorized domains</em>{"-\u098F \u09A1\u09CB\u09AE\u09C7\u0987\u09A8\u099F\u09BF \u09AF\u09CB\u0997 \u0995\u09B0\u09C1\u09A8 \u09AF\u09BE\u09A4\u09C7 \u09B8\u09AC \u09AC\u09CD\u09B0\u09BE\u0989\u099C\u09BE\u09B0\u09C7 Google \u09B2\u0997\u0987\u09A8 \u0995\u09BE\u099C \u0995\u09B0\u09C7\u0964\n              "}</li>
              <li>
                <strong>{"\u09B8\u09BE\u09B0\u09CD\u09AD\u09BE\u09B0 \u098F\u09A8\u09AD\u09BE\u09DF\u09B0\u09A8\u09AE\u09C7\u09A8\u09CD\u099F:"}</strong>{" \u09AA\u09CD\u09B0\u09CB\u09A1\u09BE\u0995\u09B6\u09A8 \u09B9\u09CB\u09B8\u09CD\u099F\u09BF\u0982-\u098F"}{' '}
                <code className="font-mono text-emerald-300">OWNER_ADMIN_EMAILS</code>{" \u098F\u09AC\u0982 "}<code className="font-mono text-emerald-300">GEMINI_API_KEY</code>{" \u09B8\u09C7\u099F \u09B0\u09BE\u0996\u09C1\u09A8\u0964\n              "}</li>
            </ol>
          </div>
        </div>}

      {/* TAB 6: CUSTOMER DATA & ORDER RECORDS (OWNER / ADMIN ONLY) */}
      {effectiveTab === 'users_orders' && isOwnerAdmin && (() => {
      const listenerUsers = allUsers.filter(u => u.role !== 'admin');
      const verifiedOrders = allOrders.filter(o => o.status === 'VERIFIED');
      const totalRevenue = verifiedOrders.reduce((sum, o) => sum + (o.amountInr || 0), 0);
      const q = customerSearch.trim().toLowerCase();
      const filteredUsers = allUsers.filter(u => {
        if (!q) return true;
        return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.id.toLowerCase().includes(q);
      });
      const handleExportCustomersCsv = () => {
        const header = ['Customer ID', 'Name', 'Email', 'Role', 'Language', 'Purchased Stories', 'Verified Orders', 'Total Spent INR'];
        const rows = allUsers.map(u => {
          const userVerifiedOrders = verifiedOrders.filter(o => o.userId === u.id);
          const spent = userVerifiedOrders.reduce((sum, o) => sum + (o.amountInr || 0), 0);
          const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
          return [esc(u.id), esc(u.name), esc(u.email), esc(u.role), esc(u.preferredLanguage === 'hi' ? 'Hindi' : 'Bengali'), esc(u.purchasedStoryIds.length), esc(userVerifiedOrders.length), esc(spent)].join(',');
        });
        const csv = [header.join(','), ...rows].join('\n');
        const blob = new Blob([csv], {
          type: 'text/csv;charset=utf-8;'
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `goppo-kahini-customers-${Date.now()}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        setStatusBanner("\u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 \u09A1\u09C7\u099F\u09BE CSV \u09AB\u09BE\u0987\u09B2 \u09A1\u09BE\u0989\u09A8\u09B2\u09CB\u09A1 \u09B8\u09AE\u09CD\u09AA\u09A8\u09CD\u09A8 \u09B9\u09AF\u09BC\u09C7\u099B\u09C7!");
      };
      return <div className="space-y-6">
            {/* Customer Analytics KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="p-4 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-1">
                <span className="text-xs text-[#A69E95]">{"\u09AE\u09CB\u099F \u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 / \u09B6\u09CD\u09B0\u09CB\u09A4\u09BE"}</span>
                <p className="font-mono-num text-2xl font-bold text-[#F5F2EB]">{listenerUsers.length}</p>
              </div>
              <div className="p-4 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-1">
                <span className="text-xs text-[#A69E95]">{"\u09B8\u0995\u09B2 \u09A8\u09BF\u09AC\u09A8\u09CD\u09A7\u09BF\u09A4 \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F"}</span>
                <p className="font-mono-num text-2xl font-bold text-[#F5F2EB]">{allUsers.length}</p>
              </div>
              <div className="p-4 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-1">
                <span className="text-xs text-[#A69E95]">{"\u09B8\u09AB\u09B2 \u099F\u09BF\u0995\u09BF\u099F \u0985\u09B0\u09CD\u09A1\u09BE\u09B0"}</span>
                <p className="font-mono-num text-2xl font-bold text-emerald-400">{verifiedOrders.length}</p>
              </div>
              <div className="p-4 rounded-2xl bg-gradient-to-b from-[#16131A] to-[#0B090E] border border-white/[0.08] space-y-1">
                <span className="text-xs text-[#A69E95]">{"\u09AE\u09CB\u099F \u09AF\u09BE\u099A\u09BE\u0987\u0995\u09C3\u09A4 \u0986\u09AF\u09BC"}</span>
                <p className="font-mono-num text-2xl font-bold text-[#EF4444]">₹{totalRevenue}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Registered Customer Directory */}
              <div className="lg:col-span-7 p-5 sm:p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
                  <div>
                    <h2 className="font-editorial text-lg font-bold text-[#F5F2EB]">{"\n                      \u09A8\u09BF\u09AC\u09A8\u09CD\u09A7\u09BF\u09A4 \u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 \u09A1\u09C7\u099F\u09BE\u09AC\u09C7\u09B8 ("}{filteredUsers.length})
                    </h2>
                    <p className="text-xs text-[#A69E95]">{"\n                      \u0997\u09CD\u09B0\u09BE\u09B9\u0995\u09C7\u09B0 \u09A8\u09BE\u09AE, \u0987\u09AE\u09C7\u0987\u09B2, \u09AD\u09BE\u09B7\u09BE, \u0995\u09C7\u09A8\u09BE \u0997\u09B2\u09CD\u09AA \u0993 \u0996\u09B0\u099A\u09C7\u09B0 \u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u09A4\u09A5\u09CD\u09AF\n                    "}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
                    <button type="button" disabled={busy} onClick={handleManualSyncCustomers} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-[#F5F2EB] cursor-pointer disabled:opacity-50" title={"\u09AB\u09BE\u09AF\u09BC\u09BE\u09B0\u09AC\u09C7\u09B8 \u09A1\u09C7\u099F\u09BE\u09AC\u09C7\u09B8 \u09A5\u09C7\u0995\u09C7 \u09B8\u09AC \u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 \u0993 \u0985\u09B0\u09CD\u09A1\u09BE\u09B0 \u09B8\u09BF\u0999\u09CD\u0995 \u0995\u09B0\u09C1\u09A8"}>
                      <RefreshCw className={`h-3.5 w-3.5 text-emerald-400 ${busy ? 'animate-spin' : ''}`} />
                      <span>{"\u09AB\u09BE\u09AF\u09BC\u09BE\u09B0\u09AC\u09C7\u09B8 \u09A5\u09C7\u0995\u09C7 \u09B8\u09BF\u0999\u09CD\u0995"}</span>
                    </button>
                    <button type="button" onClick={handleExportCustomersCsv} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-[#F5F2EB] cursor-pointer">
                      <Download className="h-3.5 w-3.5 text-[#EF4444]" />
                      <span>{"CSV \u098F\u0995\u09CD\u09B8\u09AA\u09CB\u09B0\u09CD\u099F"}</span>
                    </button>
                  </div>
                </div>

                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A69E95]" />
                  <input type="text" value={customerSearch} onChange={e => setCustomerSearch(e.target.value)} placeholder={"\u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0\u09C7\u09B0 \u09A8\u09BE\u09AE \u09AC\u09BE \u0987\u09AE\u09C7\u0987\u09B2 \u09A6\u09BF\u09DF\u09C7 \u0996\u09C1\u0981\u099C\u09C1\u09A8..."} className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#0B090E] border border-white/[0.08] text-xs text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]" />
                </div>

                <div className="divide-y divide-white/[0.05] max-h-[420px] overflow-y-auto pr-1 text-xs">
                  {filteredUsers.length === 0 ? <p className="text-xs text-[#A69E95] py-6 text-center">{"\n                      \u0995\u09CB\u09A8\u09CB \u0995\u09BE\u09B8\u09CD\u099F\u09AE\u09BE\u09B0 \u09A4\u09A5\u09CD\u09AF \u09AA\u09BE\u0993\u09AF\u09BC\u09BE \u09AF\u09BE\u09AF\u09BC\u09A8\u09BF\u0964\n                    "}</p> : filteredUsers.map(u => {
                const userOrders = allOrders.filter(o => o.userId === u.id);
                const userSpent = userOrders.filter(o => o.status === 'VERIFIED').reduce((sum, o) => sum + (o.amountInr || 0), 0);
                const purchasedTitles = u.purchasedStoryIds.map(sid => stories.find(s => s.id === sid)?.title || sid).slice(0, 3);
                return <div key={u.id} className="py-3.5 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-bold text-sm text-[#F5F2EB] truncate">{u.name}</span>
                              <span className="text-[10px] px-2 py-0.5 rounded bg-white/[0.06] text-[#D1C5C5] font-mono">
                                {u.preferredLanguage === 'hi' ? "\u0939\u093F\u0902\u0926\u0940" : "\u09AC\u09BE\u0982\u09B2\u09BE"}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono-num text-xs font-semibold text-emerald-400">
                                ₹{userSpent}
                              </span>
                              <span className={`text-[10px] px-2 py-0.5 rounded font-mono ${u.role === 'admin' ? 'bg-red-500/20 text-red-300 border border-red-500/30' : 'bg-white/[0.06] text-[#A69E95]'}`}>
                                {u.role}
                              </span>
                            </div>
                          </div>
                          <p className="text-[#C8BFB5] font-mono">{u.email}</p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#9E968F]">
                            <span>{"\u0995\u09C7\u09A8\u09BE \u099F\u09BF\u0995\u09BF\u099F: "}{u.purchasedStoryIds.length}</span>
                            <span>·</span>
                            <span>{"\u09AE\u09CB\u099F \u0985\u09B0\u09CD\u09A1\u09BE\u09B0: "}{userOrders.length}</span>
                            <span>·</span>
                            <span className="font-mono text-[#7D7670]">ID: {u.id}</span>
                          </div>
                          {purchasedTitles.length > 0 && <p className="text-[11px] text-red-300/90 truncate">{"\n                              \u0997\u09B2\u09CD\u09AA: "}{purchasedTitles.join(', ')}
                              {u.purchasedStoryIds.length > 3 ? ` (+${u.purchasedStoryIds.length - 3})` : ''}
                            </p>}
                        </div>;
              })}
                </div>
              </div>

              {/* Order & Ticket Transactions */}
              <div className="lg:col-span-5 p-5 sm:p-6 rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-xl space-y-4">
                <h2 className="font-editorial text-lg font-bold text-[#F5F2EB] border-b border-white/[0.06] pb-3">{"\n                  \u0985\u09B0\u09CD\u09A1\u09BE\u09B0 \u0993 \u099F\u09BF\u0995\u09BF\u099F \u09B2\u09C7\u09A8\u09A6\u09C7\u09A8 \u09B9\u09BF\u09B8\u09CD\u099F\u09CD\u09B0\u09BF ("}{allOrders.length})
                </h2>
                <div className="divide-y divide-white/[0.04] max-h-[460px] overflow-y-auto pr-1">
                  {allOrders.length === 0 ? <p className="text-xs text-[#A69E95] py-6 text-center">{"\n                      \u098F\u0996\u09A8\u09CB \u0995\u09CB\u09A8\u09CB \u099F\u09BF\u0995\u09BF\u099F \u09AC\u09BF\u0995\u09CD\u09B0\u09BF\u09B0 \u09B0\u09C7\u0995\u09B0\u09CD\u09A1 \u09A8\u09C7\u0987\u0964\n                    "}</p> : allOrders.map(ord => {
                const buyer = allUsers.find(u => u.id === ord.userId);
                return <div key={ord.orderId} className="py-3 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-bold text-[#F5F2EB] truncate">{ord.itemTitle}</p>
                            {buyer && <p className="text-[11px] text-[#C8BFB5] truncate">
                                {buyer.name} ({buyer.email})
                              </p>}
                            <p className="font-mono text-[11px] text-[#A69E95]">
                              {ord.orderId} · {new Date(ord.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono font-bold text-red-400">₹{ord.amountInr}</p>
                            <span className={`text-[10px] font-bold ${ord.status === 'VERIFIED' ? 'text-emerald-400' : ord.status === 'FAILED' ? 'text-red-400' : 'text-[#A69E95]'}`}>
                              {ord.status}
                            </span>
                          </div>
                        </div>;
              })}
                </div>
              </div>
            </div>
          </div>;
    })()}

      {effectiveTab === 'affiliate_management' && isOwnerAdmin && <AdminAffiliatePanel language={language} onChangeLanguage={onChangeLanguage} authToken={authToken} />}
    </div>;
};