import React, { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, X } from 'lucide-react';
import {
  auth,
  getExistingFcmTokenIfGranted,
  requestAndGenerateFcmToken,
  subscribeForegroundPushMessages,
} from '../firebase';
import { saveFcmTokenToFirestore } from '../services/firestoreService';
import type { Language, UserProfile } from '../types/content';

export const PENDING_FCM_TOKEN_KEY = 'goppo_pending_fcm_token';
export const ACTIVE_FCM_TOKEN_KEY = 'goppo_active_fcm_token';
export const NOTIFICATION_CHOICE_KEY = 'goppo_notif_user_choice';
export const NOTIFICATION_SNOOZE_KEY = 'goppo_notif_prompt_snoozed_at';
export const NOTIFICATION_CHOICE_EVENT = 'goppo-notification-choice-changed';

export type StoredNotificationChoice = 'accepted' | 'denied' | null;

export function getStoredNotificationChoice(): StoredNotificationChoice {
  try {
    const val = localStorage.getItem(NOTIFICATION_CHOICE_KEY);
    if (val === 'accepted' || val === 'denied') return val;
  } catch {
    // Ignore storage unavailability
  }
  return null;
}

export function setStoredNotificationChoice(choice: 'accepted' | 'denied') {
  try {
    localStorage.setItem(NOTIFICATION_CHOICE_KEY, choice);
    localStorage.removeItem(NOTIFICATION_SNOOZE_KEY);
    window.dispatchEvent(new CustomEvent(NOTIFICATION_CHOICE_EVENT, { detail: choice }));
  } catch {
    // Ignore storage unavailability
  }
}

interface NotificationPermissionModalProps {
  language?: Language;
  user?: UserProfile | null;
  authToken?: string | null;
  ready?: boolean;
  onNavigateUrl?: (path: string) => void;
}

interface ForegroundPushToast {
  title: string;
  body: string;
  url?: string;
  imageUrl?: string;
}

export const NotificationPermissionModal: React.FC<NotificationPermissionModalProps> = ({
  language = 'bn',
  user = null,
  authToken = null,
  ready = true,
  onNavigateUrl,
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'success' | 'info' | 'error' } | null>(
    null,
  );
  const [foregroundToast, setForegroundToast] = useState<ForegroundPushToast | null>(null);

  const syncTokenWithAccount = useCallback(
    async (fcmToken: string) => {
      const cleanToken = (fcmToken || '').trim();
      if (!cleanToken) return;

      try {
        localStorage.setItem(ACTIVE_FCM_TOKEN_KEY, cleanToken);
        localStorage.setItem(PENDING_FCM_TOKEN_KEY, cleanToken);
      } catch {
        // Ignore storage unavailability
      }

      let firestoreSaved = false;
      const firebaseUid = auth?.currentUser?.uid;
      if (firebaseUid && auth?.currentUser?.emailVerified) {
        try {
          await saveFcmTokenToFirestore(firebaseUid, cleanToken, language);
          firestoreSaved = true;
        } catch {
          // Handled inside saveFcmTokenToFirestore; backend sync still runs below
        }
      }

      let serverSaved = false;
      const freshIdToken =
        (auth?.currentUser ? await auth.currentUser.getIdToken().catch(() => null) : null) ||
        authToken;

      if (freshIdToken) {
        try {
          const resp = await fetch('/api/notifications/token', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${freshIdToken}`,
            },
            body: JSON.stringify({
              token: cleanToken,
              platform: 'web',
              language,
            }),
          });
          if (resp.ok) {
            serverSaved = true;
          }
        } catch {
          // Static hosting fallback when Express API is absent
        }
      }

      if (serverSaved || (firestoreSaved && !freshIdToken)) {
        try {
          localStorage.removeItem(PENDING_FCM_TOKEN_KEY);
        } catch {
          // Ignore
        }
      }
    },
    [authToken, language],
  );

  // Show first-time Accept / Deny prompt once splash has finished, if user hasn't chosen yet
  useEffect(() => {
    if (!ready || typeof window === 'undefined' || !('Notification' in window)) return;

    const browserPerm = Notification.permission;
    const savedChoice = getStoredNotificationChoice();

    if (browserPerm === 'granted') {
      if (savedChoice !== 'accepted') {
        setStoredNotificationChoice('accepted');
      }
      return;
    }

    if (browserPerm === 'denied' || savedChoice === 'denied' || savedChoice === 'accepted') {
      return;
    }

    try {
      const snoozedAt = Number(localStorage.getItem(NOTIFICATION_SNOOZE_KEY) || '0');
      if (snoozedAt && Date.now() - snoozedAt < 3 * 24 * 60 * 60 * 1000) {
        return;
      }
    } catch {
      // Ignore
    }

    const timer = window.setTimeout(() => {
      setIsVisible(true);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [ready]);

  // Auto-link FCM token when authenticated user signs in (either from pending token or already granted permission)
  useEffect(() => {
    if (!user && !auth?.currentUser?.uid) return;
    let cancelled = false;

    void (async () => {
      let tokenToSync: string | null = null;
      try {
        tokenToSync =
          localStorage.getItem(PENDING_FCM_TOKEN_KEY) || localStorage.getItem(ACTIVE_FCM_TOKEN_KEY);
      } catch {
        // Ignore
      }
      if (
        !tokenToSync &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        getStoredNotificationChoice() !== 'denied'
      ) {
        tokenToSync = await getExistingFcmTokenIfGranted();
      }
      if (tokenToSync && !cancelled) {
        await syncTokenWithAccount(tokenToSync);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.id, authToken, syncTokenWithAccount]);

  // Listen for foreground FCM messages while user is browsing
  useEffect(() => {
    let unsub: (() => void) | null = null;
    let cancelled = false;

    void subscribeForegroundPushMessages((payload) => {
      if (cancelled) return;
      const title =
        payload.notification?.title || payload.data?.title || 'গল্পকাহিনি (Goppo Kahini)';
      const body = payload.notification?.body || payload.data?.body || '';
      const url = payload.fcmOptions?.link || payload.data?.url;
      const imageUrl = payload.notification?.image || payload.data?.imageUrl;
      setForegroundToast({ title, body, url, imageUrl });
    }).then((fn) => {
      if (cancelled) {
        fn();
      } else {
        unsub = fn;
      }
    });

    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, []);

  useEffect(() => {
    if (!foregroundToast) return;
    const timer = window.setTimeout(() => setForegroundToast(null), 9000);
    return () => window.clearTimeout(timer);
  }, [foregroundToast]);

  const handleSnoozeLater = () => {
    try {
      localStorage.setItem(NOTIFICATION_SNOOZE_KEY, String(Date.now()));
    } catch {
      // Ignore
    }
    setIsVisible(false);
  };

  const handleDeny = () => {
    if (busy) return;
    setStoredNotificationChoice('denied');
    setIsVisible(false);
  };

  const handleAccept = async () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await requestAndGenerateFcmToken();
      if (result.token) {
        await syncTokenWithAccount(result.token);
        setStoredNotificationChoice('accepted');
        setFeedback({
          text:
            language === 'en' ? 'Notifications are enabled! You will be notified as soon as a new story arrives.' : language === 'hi'
              ? 'नोटिफिकेशन चालू हो गए! नई कहानी आते ही आपको सूचना मिलेगी।'
              : 'নোটিফিকেশন চালু হয়েছে! নতুন গল্প এলেই সাথে সাথে আপডেট পাবেন।',
          tone: 'success',
        });
        window.setTimeout(() => setIsVisible(false), 1100);
      } else if (result.permission === 'granted' && result.error === 'VAPID_KEY_NOT_CONFIGURED') {
        // User explicitly accepted in browser; push token certificate isn't configured yet
        setStoredNotificationChoice('accepted');
        setFeedback({
          text:
            language === 'en' ? 'Your permission has been saved.' : language === 'hi'
              ? 'आपकी अनुमति सहेज ली गई है।'
              : 'আপনার নোটিফিকেশন অনুমতি সংরক্ষিত হয়েছে!',
          tone: 'info',
        });
        window.setTimeout(() => setIsVisible(false), 1100);
      } else if (result.permission === 'denied') {
        setStoredNotificationChoice('denied');
        setFeedback({
          text:
            language === 'en' ? 'Notifications have been turned off in the browser. You can change this at any time from your account settings.' : language === 'hi'
              ? 'ब्राउज़र में नोटिफिकेशन बंद किए गए हैं। आप अकाउंट सेटिंग्स से कभी भी इसे बदल सकते हैं।'
              : 'নোটিফিকেশন বন্ধ রাখা হয়েছে। আপনি চাইলে পরে অ্যাকাউন্ট সেটিংস থেকে চালু করতে পারবেন।',
          tone: 'info',
        });
        window.setTimeout(() => setIsVisible(false), 1400);
      } else {
        setStoredNotificationChoice('denied');
        setFeedback({
          text:
            language === 'en' ? 'Web push notifications are not supported in this browser.' : language === 'hi'
              ? 'इस ब्राउज़र में वेब पुश नोटिफिकेशन समर्थित नहीं है।'
              : 'এই ব্রাউজারে ওয়েব পুশ নোটিফিকেশন সমর্থিত নয়।',
          tone: 'error',
        });
        window.setTimeout(() => setIsVisible(false), 1400);
      }
    } catch {
      setIsVisible(false);
    } finally {
      setBusy(false);
    }
  };

  const handleToastNavigate = () => {
    if (!foregroundToast?.url || !onNavigateUrl) {
      setForegroundToast(null);
      return;
    }
    try {
      const resolved = new URL(foregroundToast.url, window.location.origin);
      if (resolved.origin === window.location.origin) {
        onNavigateUrl(resolved.pathname + resolved.search);
      }
    } catch {
      if (foregroundToast.url.startsWith('/')) {
        onNavigateUrl(foregroundToast.url);
      }
    }
    setForegroundToast(null);
  };

  return (
    <>
      {foregroundToast && (
        <div className="fixed bottom-20 right-4 z-[60] max-w-sm rounded-2xl bg-[#1F0B0B] border border-red-500/40 p-4 shadow-2xl text-[#F5F2EB] flex items-start gap-3 animate-in fade-in duration-200">
          {foregroundToast.imageUrl ? (
            <img
              src={foregroundToast.imageUrl}
              alt=""
              className="h-11 w-11 shrink-0 rounded-xl object-cover border border-white/10"
            />
          ) : (
            <div className="h-10 w-10 shrink-0 rounded-full bg-red-500/20 flex items-center justify-center">
              <Bell className="h-4 w-4 text-[#EF4444]" />
            </div>
          )}
          <div className="flex-1 min-w-0 cursor-pointer" onClick={handleToastNavigate}>
            <p className="text-sm font-bold truncate">{foregroundToast.title}</p>
            {foregroundToast.body && (
              <p className="text-xs text-[#D1C5C5] mt-0.5 line-clamp-2">{foregroundToast.body}</p>
            )}
            {foregroundToast.url && (
              <p className="text-[11px] font-semibold text-red-400 mt-1">
                {language === 'en' ? 'Listen Now →' : language === 'hi' ? 'अभी सुनें →' : 'এখনই শুনুন →'}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setForegroundToast(null)}
            className="p-1 text-[#A69E95] hover:text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {isVisible && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="relative w-full max-w-sm rounded-3xl bg-[#1F0B0B] border border-red-500/30 p-6 shadow-2xl space-y-4 text-center">
            <button
              type="button"
              disabled={busy}
              onClick={handleSnoozeLater}
              className="absolute top-4 right-4 p-1.5 rounded-full text-[#A69E95] hover:text-white hover:bg-white/[0.06] cursor-pointer disabled:opacity-50"
              aria-label={language === 'en' ? 'Remind me later' : language === 'hi' ? 'बाद में याद दिलाएं' : 'পরে মনে করিয়ে দিন'}
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mx-auto h-16 w-16 rounded-full bg-red-500/20 flex items-center justify-center">
              <Bell className="h-8 w-8 text-[#EF4444]" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-editorial font-bold text-[#F5F2EB]">
                {language === 'en' ? 'Get alerts for new stories?' : language === 'hi' ? 'नई कहानियों का अलर्ट पाएं' : 'নতুন গল্পের আপডেট পেতে চান?'}
              </h2>
              <p className="text-sm text-[#D1C5C5] leading-relaxed">
                {language === 'en' ? 'Click Allow to get notified immediately when a new story or episode is published.' : language === 'hi'
                  ? 'नई कहानी या एपिसोड प्रकाशित होते ही तुरंत सूचना पाने के लिए Allow पर क्लिक करें।'
                  : 'নতুন অডিও গল্প, সিরিজ বা ভিডিও প্রকাশ হওয়ার সাথে সাথেই নোটিফিকেশন পেতে অনুমতি দিন।'}
              </p>
              {feedback && (
                <p
                  className={`text-xs font-semibold pt-1 ${
                    feedback.tone === 'success'
                      ? 'text-emerald-300'
                      : feedback.tone === 'error'
                        ? 'text-red-300'
                        : 'text-amber-300'
                  }`}
                >
                  {feedback.text}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleDeny}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-[#D1C5C5] text-sm font-semibold hover:bg-white/[0.08] cursor-pointer disabled:opacity-50"
              >
                <BellOff className="h-4 w-4 text-[#A69E95]" />
                <span>{language === 'en' ? 'No, keep disabled' : language === 'hi' ? 'नहीं, बंद रखें' : 'না, বন্ধ রাখুন'}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleAccept}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white text-sm font-semibold hover:brightness-110 cursor-pointer shadow-lg disabled:opacity-50"
              >
                <Bell className="h-4 w-4" />
                <span>
                  {busy
                    ? language === 'en' ? 'Activating...' : language === 'hi'
                      ? 'सक्रिय हो रहा है...'
                      : 'চালু হচ্ছে...'
                    : language === 'en' ? 'Yes, turn it on' : language === 'hi'
                      ? 'हाँ, चालू करें'
                      : 'হ্যাঁ, চালু করুন'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
