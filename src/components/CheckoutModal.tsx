import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, CreditCard, Loader2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import {
  buildPendingCheckoutRecord,
  clearPendingCheckout,
  getPendingVerifyRetryDelayMs,
  isStandaloneDisplayMode,
  readPendingCheckout,
  savePendingCheckout,
  shouldUseSelfRedirect,
} from '../utils/pendingCheckout';
import type {
  CheckoutState,
  Language,
  OrderItemType,
  OrderRecord,
  StoryItem,
  UserProfile,
} from '../types/content';
import type { UIStrings } from '../i18n/translations';
import { normalizeIndianMobile } from '../utils/phone';

interface CashfreeSdkInstance {
  checkout: (options: {
    paymentSessionId: string;
    redirectTarget?: '_self' | '_blank' | '_top' | '_modal';
  }) => Promise<{
    error?: { message?: string; code?: string };
    redirect?: boolean;
    paymentDetails?: { paymentMessage?: string };
  }>;
}

declare global {
  interface Window {
    Cashfree?: (config: { mode: 'production' | 'sandbox' }) => CashfreeSdkInstance;
  }
}

let cashfreeSdkPromise: Promise<(config: { mode: 'production' | 'sandbox' }) => CashfreeSdkInstance> | null =
  null;

function loadCashfreeJsSdk(): Promise<
  (config: { mode: 'production' | 'sandbox' }) => CashfreeSdkInstance
> {
  if (typeof window !== 'undefined' && typeof window.Cashfree === 'function') {
    return Promise.resolve(window.Cashfree);
  }
  if (cashfreeSdkPromise) return cashfreeSdkPromise;

  cashfreeSdkPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://sdk.cashfree.com/js/v3/cashfree.js"]',
    );
    if (existing) {
      existing.addEventListener('load', () => {
        if (window.Cashfree) resolve(window.Cashfree);
        else reject(new Error('Cashfree SDK unavailable.'));
      });
      existing.addEventListener('error', () => {
        cashfreeSdkPromise = null;
        reject(new Error('Failed to load Cashfree Checkout SDK.'));
      });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    script.async = true;
    script.onload = () => {
      if (window.Cashfree) {
        resolve(window.Cashfree);
      } else {
        cashfreeSdkPromise = null;
        reject(new Error('Cashfree SDK unavailable after load.'));
      }
    };
    script.onerror = () => {
      cashfreeSdkPromise = null;
      reject(new Error('Failed to load Cashfree Checkout SDK.'));
    };
    document.head.appendChild(script);
  });

  return cashfreeSdkPromise;
}

interface CheckoutModalProps {
  isOpen: boolean;
  itemType: OrderItemType;
  story?: StoryItem;
  nPassPriceInr: number;
  language: Language;
  t: UIStrings;
  user: UserProfile | null;
  authToken: string | null;
  sandboxModeEnabled?: boolean;
  onUserUpdated?: (user: UserProfile) => void;
  onClose: () => void;
  onRequireLogin: () => void;
  onOrderUpdated: (payload: {
    user?: UserProfile;
    orders: OrderRecord[];
    unlockedStory?: StoryItem;
    orderId?: string;
  }) => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  itemType,
  story,
  nPassPriceInr,
  language,
  t,
  user,
  authToken,
  sandboxModeEnabled = false,
  onUserUpdated,
  onClose,
  onRequireLogin,
  onOrderUpdated,
}) => {
  const [checkoutState, setCheckoutState] = useState<CheckoutState | 'redirecting'>('ready');
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(null);
  const [cashfreeMode, setCashfreeMode] = useState<'production' | 'sandbox'>('production');
  const [sandboxBusy, setSandboxBusy] = useState(false);
  const [gatewayMessage, setGatewayMessage] = useState<string | null>(null);
  const [paymentErrorKind, setPaymentErrorKind] = useState<'unconfigured' | 'pending_payment' | 'payment_failed'>('payment_failed');
  const [savedPhone, setSavedPhone] = useState<string>('');
  const [phoneInput, setPhoneInput] = useState<string>('');
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [phoneNotice, setPhoneNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCheckoutState('ready');
      setActiveOrder(null);
      setCashfreeMode('production');
      setSandboxBusy(false);
      setGatewayMessage(null);
      setPaymentErrorKind('payment_failed');
      setPhoneError(null);
      setPhoneNotice(null);
    }
  }, [isOpen, story?.id, itemType]);

  // Load the authenticated user's own saved phone number from the profile endpoint.
  useEffect(() => {
    if (!isOpen) return;
    const initialPhone = normalizeIndianMobile(user?.phone) || '';
    setSavedPhone(initialPhone);
    setPhoneInput(initialPhone);
    if (!user || !authToken) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/profile', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        const fetchedPhone = normalizeIndianMobile(data?.user?.phone);
        if (!cancelled && fetchedPhone) {
          setSavedPhone(fetchedPhone);
          setPhoneInput(fetchedPhone);
          if (data.user) onUserUpdated?.(data.user);
        }
      } catch {
        // Non-blocking: checkout still requires a valid saved phone before paying.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, user?.id, authToken]);

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (checkoutState !== 'successful') return;
    const timer = setTimeout(() => {
      onCloseRef.current();
    }, 4000);
    return () => clearTimeout(timer);
  }, [checkoutState]);

  // NOTE: Do NOT return early before all hooks run.
  // An early `if (!isOpen) return null` above the hooks below changes the hook
  // count between the closed and open states, which triggers React error #310
  // ("Rendered more hooks than during the previous render") and blanks the app.
  const amountInr = itemType === 'npass_monthly' ? nPassPriceInr : story?.ticketPriceInr ?? 0;
  const itemTitle = itemType === 'npass_monthly' ? t.npass.title : story?.title ?? '';

  interface CreatedOrderResponse {
    order: OrderRecord;
    liveGatewayConnected?: boolean;
    gatewayProvider?: 'cashfree' | 'razorpay' | 'sandbox';
    paymentSessionId?: string;
    cashfreeMode?: 'production' | 'sandbox';
    error?: string;
  }

  const handleSavePhone = async (): Promise<boolean> => {
    if (!authToken) {
      setPhoneError(
        language === 'en'
          ? 'Please sign in again to save your phone number.'
          : language === 'hi'
            ? 'फ़ोन नंबर सहेजने के लिए फिर से लॉगिन करें।'
            : 'ফোন নম্বর সংরক্ষণ করতে আবার লগইন করুন।',
      );
      return false;
    }
    const normalized = normalizeIndianMobile(phoneInput);
    if (!normalized) {
      setPhoneNotice(null);
      setPhoneError(
        language === 'en'
          ? 'Enter a valid 10-digit Indian mobile number (starting with 6-9).'
          : language === 'hi'
            ? 'सही 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें (6-9 से शुरू)।'
            : 'সঠিক ১০ সংখ্যার ভারতীয় মোবাইল নম্বর দিন (৬-৯ দিয়ে শুরু)।',
      );
      return false;
    }
    setPhoneBusy(true);
    setPhoneError(null);
    setPhoneNotice(null);
    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ phone: normalized }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPhoneError(
          data.error ||
            (language === 'en'
              ? 'Could not save your phone number.'
              : language === 'hi'
                ? 'फ़ोन नंबर सहेजा नहीं जा सका।'
                : 'ফোন নম্বর সংরক্ষণ করা যায়নি।'),
        );
        return false;
      }
      setSavedPhone(normalized);
      setPhoneInput(normalized);
      if (data.user) onUserUpdated?.(data.user);
      setPhoneNotice(
        language === 'en'
          ? 'Phone number saved.'
          : language === 'hi'
            ? 'फ़ोन नंबर सहेजा गया।'
            : 'ফোন নম্বর সংরক্ষিত হয়েছে।',
      );
      return true;
    } catch {
      setPhoneError(
        language === 'en'
          ? 'Network error. Please try again.'
          : language === 'hi'
            ? 'नेटवर्क समस्या। फिर से प्रयास करें।'
            : 'নেটওয়ার্ক সমস্যা। আবার চেষ্টা করুন।',
      );
      return false;
    } finally {
      setPhoneBusy(false);
    }
  };

  const createBackendOrder = async (): Promise<CreatedOrderResponse | null> => {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({
        itemType,
        storyId: story?.id,
        paymentMethod,
        language,
        customerPhone: savedPhone,
        returnPath:
          typeof window !== 'undefined'
            ? `${window.location.pathname}${window.location.search}`
            : undefined,
      }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      setPaymentErrorKind('payment_failed');
      setGatewayMessage(
        language === 'en' ? 'The payment backend (/api/orders) is not connected to this domain. Please use the live Express / Cloud Run URL (Static Firebase Hosting alone does not run the API).' : language === 'hi'
          ? 'इस डोमेन पर पेमेंट बैकएंड (/api/orders) कनेक्ट नहीं है। कृपया लाइव Express / Cloud Run URL का उपयोग करें (स्टैटिक Firebase Hosting अकेले API नहीं चलाती)।'
          : 'এই ডোমেইনে পেমেন্ট ব্যাকএন্ড (/api/orders) সংযুক্ত নেই (HTML পেজ ফেরত এসেছে)। অনুগ্রহ করে লাইভ Express / Cloud Run URL ব্যবহার করুন।',
      );
      return null;
    }
    const data = (await res.json().catch(() => null)) as CreatedOrderResponse | null;
    if (!res.ok) {
      if (res.status === 503) {
        setPaymentErrorKind('unconfigured');
      } else {
        setPaymentErrorKind('payment_failed');
      }
      setGatewayMessage(
        data?.error ||
          (language === 'hi'
            ? `ऑर्डर बनाने में समस्या आई (HTTP ${res.status})।`
            : `অর্ডার তৈরি করা যায়নি (HTTP ${res.status})।`),
      );
      if (data?.order) setActiveOrder(data.order);
      return null;
    }
    if (!data?.order) {
      setPaymentErrorKind('payment_failed');
      setGatewayMessage(
        language === 'en' ? 'Invalid order data received from the server. Please try again.' : language === 'hi'
          ? 'सर्वर से अमान्य ऑर्डर डेटा मिला। कृपया पुनः प्रयास करें।'
          : 'সার্ভার থেকে সঠিক অর্ডার তথ্য পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
      );
      return null;
    }
    if (data?.cashfreeMode === 'sandbox' || data?.cashfreeMode === 'production') {
      setCashfreeMode(data.cashfreeMode);
    }
    if (data?.order?.orderId) {
      savePendingCheckout(
        typeof window !== 'undefined' ? window.localStorage : null,
        buildPendingCheckoutRecord({
          orderId: data.order.orderId,
          storyId: story?.id,
          itemType,
        }),
      );
    }
    return data;
  };

  const verifyOrderWithBackend = async (
    orderId: string,
    fallbackOrder: OrderRecord | null = null,
  ): Promise<'verified' | 'pending' | 'failed' | 'unconfigured'> => {
    const verifyRes = await fetch(`/api/orders/${encodeURIComponent(orderId)}/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
    });
    const verifyContentType = verifyRes.headers.get('content-type') || '';
    if (!verifyContentType.includes('application/json')) {
      if (fallbackOrder) setActiveOrder(fallbackOrder);
      setPaymentErrorKind('payment_failed');
      setGatewayMessage(
        language === 'en' ? 'Payment verification backend (/api/orders/.../verify) is not available on this domain.' : language === 'hi'
          ? 'इस डोमेन पर पेमेंट वेरिफिकेशन बैकएंड (/api/orders/.../verify) उपलब्ध नहीं है।'
          : 'এই ডোমেইনে পেমেন্ট যাচাই ব্যাকএন্ড (/api/orders/.../verify) পাওয়া যায়নি।',
      );
      setCheckoutState('failed');
      return 'failed';
    }
    const verifyData = await verifyRes.json().catch(() => ({}));

    if (verifyRes.ok && verifyData.verified) {
      setActiveOrder(verifyData.order);
      setGatewayMessage(null);
      setCheckoutState('successful');
      clearPendingCheckout(typeof window !== 'undefined' ? window.localStorage : null);
      onOrderUpdated({
        user: verifyData.user,
        orders: verifyData.orders || [],
        unlockedStory: story,
        orderId: verifyData.order?.orderId || activeOrder?.orderId,
      });
      return 'verified';
    }

    const returnedOrder = (verifyData.order as OrderRecord | undefined) || fallbackOrder;
    if (returnedOrder) setActiveOrder(returnedOrder);

    if (verifyData?.reason === 'LIVE_GATEWAY_NOT_AUTHORIZED' || verifyRes.status === 503) {
      setPaymentErrorKind('unconfigured');
      setGatewayMessage(null);
      setCheckoutState('failed');
      if (verifyData.orders) onOrderUpdated({ orders: verifyData.orders });
      return 'unconfigured';
    }

    if (verifyData?.reason === 'PAYMENT_NOT_COMPLETED' || verifyRes.status === 402) {
      setPaymentErrorKind('pending_payment');
      setGatewayMessage(
        language === 'en' ? 'The payment has not been completed yet. If you have made the payment, click on "Verify Payment" below.' : language === 'hi'
          ? 'भुगतान अभी पूरा नहीं हुआ है। यदि आपने भुगतान कर दिया है, तो नीचे "भुगतान सत्यापित करें" पर क्लिक करें।'
          : 'পেমেন্ট এখনো সম্পূর্ণ হয়নি। আপনি পেমেন্ট করে থাকলে নিচে "পেমেন্ট যাচাই করুন" বাটনে ক্লিক করুন।',
      );
      setCheckoutState('failed');
      if (verifyData.orders) onOrderUpdated({ orders: verifyData.orders });
      return 'pending';
    }

    if (verifyRes.status === 400 || verifyRes.status === 401 || verifyRes.status === 403 || verifyRes.status === 404 || verifyRes.status === 409) {
      clearPendingCheckout(typeof window !== 'undefined' ? window.localStorage : null);
    }
    setPaymentErrorKind('payment_failed');
    setGatewayMessage(
      typeof verifyData?.error === 'string' && verifyData.error
        ? verifyData.error
        : language === 'en' ? 'Payment could not be completed. No episode has been unlocked.' : language === 'hi'
          ? 'भुगतान पूरा नहीं हो सका। कोई भी एपिसोड अनलॉक नहीं हुआ है।'
          : 'পেমেন্ট সম্পন্ন হয়নি। কোনো পেইড পর্ব আনলক করা হয়নি।',
    );
    setCheckoutState('failed');
    if (verifyData.orders) onOrderUpdated({ orders: verifyData.orders });
    return 'failed';
  };

  useEffect(() => {
    if (!isOpen || !user || !authToken) return;
    const pending = readPendingCheckout(typeof window !== 'undefined' ? window.localStorage : null);
    if (!pending || pending.itemType !== itemType) return;
    if (itemType === 'story_ticket' && story?.id && pending.storyId && pending.storyId !== story.id) {
      return;
    }
    let cancelled = false;
    void (async () => {
      await verifyOrderWithBackend(pending.orderId, null);
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, user?.id, authToken, itemType, story?.id]);

  useEffect(() => {
    if (!isOpen || !user || !authToken || !activeOrder || activeOrder.status !== 'PENDING') return;
    if (checkoutState !== 'failed' || paymentErrorKind !== 'pending_payment') return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 1;

    const poll = () => {
      if (cancelled) return;
      void (async () => {
        const status = await verifyOrderWithBackend(activeOrder.orderId, activeOrder);
        if (cancelled) return;
        if (status === 'pending' || status === 'unconfigured') {
          timer = setTimeout(poll, getPendingVerifyRetryDelayMs(attempt));
          attempt += 1;
        }
      })();
    };

    timer = setTimeout(poll, getPendingVerifyRetryDelayMs(attempt));
    attempt += 1;

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void verifyOrderWithBackend(activeOrder.orderId, activeOrder);
      }
    };
    const handleFocus = () => {
      void verifyOrderWithBackend(activeOrder.orderId, activeOrder);
    };
    const handlePageShow = () => {
      void verifyOrderWithBackend(activeOrder.orderId, activeOrder);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [isOpen, user?.id, authToken, activeOrder?.orderId, activeOrder?.status, checkoutState, paymentErrorKind]);

  const handleStandardPaymentAttempt = async () => {
    if (!user || !authToken) {
      onRequireLogin();
      return;
    }
    if (!normalizeIndianMobile(savedPhone)) {
      setPaymentErrorKind('payment_failed');
      setGatewayMessage(
        language === 'en'
          ? 'Add and save a valid Indian mobile number before checkout.'
          : language === 'hi'
            ? 'चेकआउट से पहले एक वैध भारतीय मोबाइल नंबर जोड़ें और सहेजें।'
            : 'চেকআউটের আগে একটি সঠিক ভারতীয় মোবাইল নম্বর যোগ করুন ও সংরক্ষণ করুন।',
      );
      return;
    }
    setGatewayMessage(null);
    setCheckoutState('pending');
    try {
      const createdRes =
        activeOrder?.status === 'PENDING' && activeOrder.paymentSessionId
          ? {
              order: activeOrder,
              gatewayProvider: activeOrder.gatewayProvider,
              paymentSessionId: activeOrder.paymentSessionId,
              cashfreeMode,
            }
          : await createBackendOrder();

      if (!createdRes?.order) {
        setCheckoutState('failed');
        return;
      }

      const created = createdRes.order;
      setActiveOrder(created);

      if (createdRes.gatewayProvider === 'cashfree' && createdRes.paymentSessionId) {
        const useSelfRedirect = shouldUseSelfRedirect({
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          isStandalone: isStandaloneDisplayMode(),
        });
        if (useSelfRedirect) {
          setCheckoutState('redirecting');
        }
        const CashfreeFactory = await loadCashfreeJsSdk();
        const cashfree = CashfreeFactory({
          mode: (createdRes.cashfreeMode || cashfreeMode) === 'sandbox' ? 'sandbox' : 'production',
        });
        const cfResult = await cashfree.checkout({
          paymentSessionId: createdRes.paymentSessionId,
          redirectTarget: useSelfRedirect ? '_self' : '_modal',
        });

        if (cfResult?.redirect) {
          setCheckoutState('redirecting');
          return;
        }
        if (cfResult?.error) {
          setPaymentErrorKind('payment_failed');
          setGatewayMessage(
            cfResult.error.message ||
              (language === 'en' ? 'Payment was canceled or failed. No episodes have been unlocked.' : language === 'hi'
                ? 'भुगतान रद्द या विफल हो गया। कोई भी एपिसोड अनलॉक नहीं हुआ है।'
                : 'পেমেন্ট বাতিল বা ব্যর্থ হয়েছে। কোনো পেইড পর্ব আনলক করা হয়নি।'),
          );
          setCheckoutState('failed');
          return;
        }

        await verifyOrderWithBackend(created.orderId, created);
        return;
      }

      if (createdRes.gatewayProvider === 'cashfree' && !createdRes.paymentSessionId) {
        setPaymentErrorKind('payment_failed');
        setGatewayMessage(
          language === 'en' ? 'The Cashfree payment session could not be created. Please try again.' : language === 'hi'
            ? 'Cashfree पेमेंट सेशन नहीं बन पाया। कृपया दोबारा प्रयास करें।'
            : 'Cashfree পেমেন্ট সেশন তৈরি হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
        );
        setCheckoutState('failed');
        return;
      }

      // Non-Cashfree or unconfigured gateway fallback check against backend
      await new Promise((r) => setTimeout(r, 450));
      await verifyOrderWithBackend(created.orderId, created);
    } catch (err) {
      setPaymentErrorKind('payment_failed');
      setGatewayMessage(
        err instanceof Error && err.message
          ? err.message
          : language === 'en' ? 'There was a problem initiating the payment. Please try again.' : language === 'hi'
            ? 'पेमेंट शुरू करने में समस्या आई। कृपया पुनः प्रयास करें।'
            : 'পেমেন্ট শুরু করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।',
      );
      setCheckoutState('failed');
    }
  };

  const handleSandboxTestVerification = async () => {
    if (!user || !authToken) {
      onRequireLogin();
      return;
    }
    setSandboxBusy(true);
    setCheckoutState('pending');
    try {
      const created = activeOrder ? { order: activeOrder } : await createBackendOrder();
      const orderToVerify = created?.order;
      if (!orderToVerify) {
        setCheckoutState('failed');
        setSandboxBusy(false);
        return;
      }
      await new Promise((r) => setTimeout(r, 500));
      const res = await fetch(`/api/orders/${orderToVerify.orderId}/sandbox-verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = await res.json();
      if (res.ok && data.verified) {
        setActiveOrder(data.order);
        setCheckoutState('successful');
        onOrderUpdated({
          user: data.user,
          orders: data.orders || [],
          unlockedStory: story,
          orderId: data.order?.orderId,
        });
      } else {
        setCheckoutState('failed');
      }
    } catch {
      setCheckoutState('failed');
    } finally {
      setSandboxBusy(false);
    }
  };

  const handleRetry = () => {
    setGatewayMessage(null);
    if (
      activeOrder?.status === 'PENDING' &&
      activeOrder.gatewayProvider === 'cashfree' &&
      activeOrder.paymentSessionId
    ) {
      void handleStandardPaymentAttempt();
      return;
    }
    setActiveOrder(null);
    setCheckoutState('ready');
  };

  const validSavedPhone = normalizeIndianMobile(savedPhone);

  // All hooks above this line must run unconditionally.
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div className="w-full max-w-lg rounded-2xl bg-gradient-to-b from-[#16131A] via-[#100D14] to-[#09080B] border border-white/[0.08] shadow-2xl shadow-black/80 overflow-hidden text-[#F5F2EB]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4.5 border-b border-white/[0.06] bg-[#120F16]/90 backdrop-blur-md">
          <div>
            <h2 className="font-editorial text-lg sm:text-xl font-bold text-[#F5F2EB]">
              {itemType === 'npass_monthly'
                ? t.checkout.modalTitleNPass
                : t.checkout.modalTitleTicket}
            </h2>
            <p className="text-xs text-red-400 font-medium pt-0.5">
              {checkoutState === 'ready' && t.checkout.stateReady}
              {checkoutState === 'pending' && t.checkout.statePending}
              {checkoutState === 'successful' && t.checkout.stateSuccess}
              {checkoutState === 'failed' && t.checkout.stateFailed}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#A69E95] hover:text-[#F5F2EB] hover:bg-white/[0.06] transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5">
          {/* Shared Order Summary */}
          <div className="rounded-xl bg-gradient-to-b from-white/[0.03] to-transparent border border-white/[0.06] p-4 space-y-2.5 text-sm">
            <div className="flex items-start justify-between gap-4">
              <span className="text-[#A69E95]">{t.checkout.itemLabel}</span>
              <span className="font-editorial font-semibold text-[#F5F2EB] text-right">
                {itemTitle}
              </span>
            </div>
            {story && (
              <>
                <div className="flex items-center justify-between gap-4 text-xs">
                  <span className="text-[#A69E95]">{t.checkout.languageLabel}</span>
                  <span className="text-[#F5F2EB]">
                    {story.language === 'bn' ? 'বাংলা' : story.language === 'en' ? 'Hindi' : language === 'hi' ? 'हिंदी' : 'English'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 text-xs">
                  <span className="text-[#A69E95]">{t.checkout.accessTermsLabel}</span>
                  <span className="text-emerald-300 font-medium text-right">
                    {t.checkout.accessTermsAdFree.replace('{price}', `₹${amountInr}`)}
                  </span>
                </div>
              </>
            )}
            <div className="pt-2.5 border-t border-white/[0.06] flex items-baseline justify-between">
              <span className="font-medium text-[#F5F2EB]">{t.checkout.totalPayable}</span>
              <span className="font-mono-num text-2xl font-bold text-[#EF4444]">
                ₹{amountInr}
              </span>
            </div>
          </div>

          {!user ? (
            <div className="rounded-xl bg-gradient-to-b from-[#18131B] to-[#0E0C12] border border-red-500/20 p-5 space-y-3.5 text-center">
              <p className="text-sm text-[#F5F2EB] leading-relaxed">{t.checkout.loginRequiredNote}</p>
              <button
                type="button"
                onClick={onRequireLogin}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#DC2626] via-[#EF4444] to-[#B91C1C] hover:brightness-110 text-white font-semibold text-sm transition-all shadow-md shadow-red-950/30 cursor-pointer"
              >
                {t.checkout.goToLogin}
              </button>
            </div>
          ) : (
            <>
              {/* STATE 1: READY TO PAY */}
              {checkoutState === 'ready' && (
                <div className="space-y-4">
                  <div className="space-y-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
                    <label className="block text-xs font-medium text-[#A69E95]">
                      {language === 'en' ? 'Mobile Number for Payment' : language === 'hi' ? 'भुगतान के लिए मोबाइल नंबर' : 'পেমেন্টের জন্য মোবাইল নম্বর'}
                    </label>
                    {validSavedPhone ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num text-sm font-semibold text-[#F5F2EB]">+91 {validSavedPhone}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setSavedPhone('');
                            setPhoneNotice(null);
                            setPhoneError(null);
                          }}
                          className="text-xs font-semibold text-red-400 hover:text-red-300 cursor-pointer"
                        >
                          {language === 'en' ? 'Change' : language === 'hi' ? 'बदलें' : 'পরিবর্তন করুন'}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="tel"
                            inputMode="numeric"
                            autoComplete="tel"
                            value={phoneInput}
                            onChange={(e) => {
                              setPhoneInput(e.target.value);
                              setPhoneError(null);
                              setPhoneNotice(null);
                            }}
                            placeholder={language === 'en' ? '10-digit mobile number' : language === 'hi' ? '10 अंकों का मोबाइल नंबर' : '১০ সংখ্যার মোবাইল নম্বর'}
                            className="flex-1 h-10 px-3 rounded-xl bg-[#0B090E] border border-white/[0.08] text-sm text-[#F5F2EB] focus:outline-none focus:border-[#EF4444]"
                          />
                          <button
                            type="button"
                            disabled={phoneBusy}
                            onClick={() => void handleSavePhone()}
                            className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#B91C1C] hover:brightness-110 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            {phoneBusy
                              ? language === 'en' ? 'Saving...' : language === 'hi' ? 'सहेज रहे हैं...' : 'সংরক্ষণ হচ্ছে...'
                              : language === 'en' ? 'Save Phone' : language === 'hi' ? 'फ़ोन सहेजें' : 'ফোন সংরক্ষণ করুন'}
                          </button>
                        </div>
                        <p className="text-[11px] text-[#A69E95]/80">
                          {language === 'en'
                            ? 'A valid mobile number is required before you can pay. It is saved to your profile.'
                            : language === 'hi'
                              ? 'भुगतान से पहले एक वैध मोबाइल नंबर आवश्यक है। यह आपकी प्रोफ़ाइल में सहेजा जाएगा।'
                              : 'পেমেন্ট করার আগে একটি সঠিক মোবাইল নম্বর প্রয়োজন। এটি আপনার প্রোফাইলে সংরক্ষিত হবে।'}
                        </p>
                      </div>
                    )}
                    {phoneError && <p className="text-xs text-red-300">{phoneError}</p>}
                    {phoneNotice && <p className="text-xs text-emerald-300">{phoneNotice}</p>}
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-[#A69E95]">
                      {t.checkout.selectPaymentMethod}
                    </label>
                    <div className="grid grid-cols-1 gap-2">
                      {(
                        [
                          { id: 'upi', label: t.checkout.methodUpi },
                          { id: 'card', label: t.checkout.methodCard },
                          { id: 'netbanking', label: t.checkout.methodNetbanking },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setPaymentMethod(m.id)}
                          className={`flex items-center justify-between px-4 py-3 rounded-xl border text-left text-sm transition-all cursor-pointer ${
                            paymentMethod === m.id
                              ? 'bg-gradient-to-r from-red-500/15 via-red-500/5 to-transparent border-red-500/35 text-[#F5F2EB] shadow-sm'
                              : 'bg-white/[0.02] border-white/[0.06] text-[#A69E95] hover:text-[#F5F2EB] hover:bg-white/[0.04]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <CreditCard className={`h-4 w-4 ${paymentMethod === m.id ? 'text-[#EF4444]' : 'text-[#8C847C]'}`} />
                            <span>{m.label}</span>
                          </span>
                          <span className="font-mono-num text-xs font-semibold text-[#EF4444]">
                            ₹{amountInr}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!validSavedPhone}
                    onClick={handleStandardPaymentAttempt}
                    className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-[#DC2626] via-[#EF4444] to-[#B91C1C] hover:brightness-110 text-white font-semibold text-sm transition-all shadow-lg shadow-red-950/30 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {t.checkout.proceedToPay} · <span className="font-mono-num">₹{amountInr}</span>
                  </button>

                  {/* QA / Sandbox Backend Verification Option (Shown ONLY when explicitly allowed in non-production) */}
                  {sandboxModeEnabled && (
                    <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                      <button
                        type="button"
                        disabled={sandboxBusy}
                        onClick={handleSandboxTestVerification}
                        className="w-full py-2.5 px-4 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.07] text-xs font-medium text-red-400 hover:text-red-300 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <ShieldCheck className="h-4 w-4 text-[#EF4444]" />
                        <span>{t.checkout.sandboxVerifyButton}</span>
                      </button>
                      <p className="text-[11px] text-[#A69E95]/75 text-center">
                        {t.checkout.sandboxDisclaimer}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* STATE 2: PAYMENT PENDING */}
              {checkoutState === 'pending' && (
                <div className="py-8 flex flex-col items-center justify-center text-center space-y-3">
                  <Loader2 className="h-9 w-9 text-[#EF4444] animate-spin" />
                  <p className="text-base font-semibold text-[#F5F2EB]">
                    {t.checkout.statePending}
                  </p>
                  <p className="text-xs text-[#A69E95] max-w-sm">
                    {t.checkout.gatewayPendingMessage}
                  </p>
                </div>
              )}

              {/* STATE 2B: REDIRECTING TO CASHFREE */}
              {checkoutState === 'redirecting' && (
                <div className="py-8 flex flex-col items-center justify-center text-center space-y-3">
                  <Loader2 className="h-9 w-9 text-[#EF4444] animate-spin" />
                  <p className="text-base font-semibold text-[#F5F2EB]">
                    {language === 'en' ? 'Redirecting to the Cashfree payment page...' : language === 'hi'
                      ? 'Cashfree पेमेंट पेज पर जा रहे हैं...'
                      : 'Cashfree পেমেন্ট পেজে নিয়ে যাওয়া হচ্ছে...'}
                  </p>
                  <p className="text-xs text-[#A69E95] max-w-sm">
                    {language === 'en' ? 'After the payment is completed, you will be redirected to this story page.' : language === 'hi'
                      ? 'भुगतान पूरा होने के बाद आप इसी गल्प पेज पर वापस आएंगे।'
                      : 'পেমেন্ট সম্পন্ন হওয়ার পর আপনি এই গল্পের পেজেই ফিরে আসবেন।'}
                  </p>
                </div>
              )}

              {/* STATE 3: PAYMENT FAILED / PENDING VERIFICATION + RETRY */}
              {checkoutState === 'failed' && (
                <div className="space-y-4">
                  <div
                    className={`rounded-xl bg-gradient-to-b p-4 space-y-2 border ${
                      paymentErrorKind === 'pending_payment'
                        ? 'from-[#1B1810] to-[#12100B] border-amber-400/35'
                        : 'from-[#1C1216] to-[#120B0E] border-red-500/30'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F2EB]">
                      <AlertCircle
                        className={`h-4 w-4 shrink-0 ${
                          paymentErrorKind === 'pending_payment' ? 'text-amber-300' : 'text-red-400'
                        }`}
                      />
                      <span>
                        {paymentErrorKind === 'pending_payment'
                          ? language === 'en' ? 'Payment is pending (awaiting verification)' : language === 'hi'
                            ? 'भुगतान लंबित है (सत्यापन प्रतीक्षित)'
                            : 'পেমেন্ট পেন্ডিং আছে (যাচাই বাকি)'
                          : paymentErrorKind === 'payment_failed'
                            ? language === 'en' ? 'Payment not completed' : language === 'hi'
                              ? 'भुगतान पूरा नहीं हुआ'
                              : 'পেমেন্ট সম্পন্ন হয়নি'
                            : t.checkout.gatewayNotAuthorizedTitle}
                      </span>
                    </div>
                    <p className="text-xs text-[#A69E95] leading-relaxed">
                      {gatewayMessage || t.checkout.gatewayNotAuthorizedBody}
                    </p>
                    {activeOrder && (
                      <p className="font-mono-num text-xs text-red-400 pt-1">
                        {t.checkout.orderConfirmedLabel}: {activeOrder.orderId}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    {activeOrder?.gatewayProvider === 'cashfree' && activeOrder.status === 'PENDING' && (
                      <button
                        type="button"
                        onClick={async () => {
                          setCheckoutState('pending');
                          await verifyOrderWithBackend(activeOrder.orderId, activeOrder);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-sm font-semibold transition-all cursor-pointer"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        <span>{language === 'en' ? 'Verify Payment' : language === 'hi' ? 'भुगतान सत्यापित करें' : 'পেমেন্ট যাচাই করুন'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleRetry}
                      className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-r from-[#DC2626] via-[#EF4444] to-[#B91C1C] hover:brightness-110 text-white text-sm font-semibold transition-all cursor-pointer shadow-md shadow-red-950/30"
                    >
                      <RefreshCw className="h-4 w-4" />
                      <span>{t.checkout.retryPayment}</span>
                    </button>

                    {sandboxModeEnabled && (
                      <button
                        type="button"
                        disabled={sandboxBusy}
                        onClick={handleSandboxTestVerification}
                        className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-red-400 hover:text-red-300 transition-colors cursor-pointer"
                      >
                        <ShieldCheck className="h-4 w-4 text-[#EF4444]" />
                        <span>{t.checkout.sandboxVerifyButton}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* STATE 4: PAYMENT SUCCESSFUL (ORDER CONFIRMATION) */}
              {checkoutState === 'successful' && (
                <div className="space-y-4 text-center py-3">
                  <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500/20 to-transparent border border-emerald-500/30 text-emerald-300">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-editorial text-xl font-bold text-[#F5F2EB]">
                      {t.checkout.stateSuccess}
                    </h3>
                    <p className="text-sm text-emerald-200">
                      Payment Successful! Your story episodes have been permanently unlocked.
                    </p>
                    {activeOrder && (
                      <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-left text-xs space-y-1 text-[#C9C2B8] mt-2">
                        <div className="flex justify-between gap-3">
                          <span>{t.checkout.itemLabel}</span>
                          <span className="text-[#F5F2EB] font-medium text-right">{itemTitle}</span>
                        </div>
                        <div className="flex justify-between gap-3">
                          <span>{t.checkout.orderConfirmedLabel}</span>
                          <span className="font-mono-num text-emerald-300">{activeOrder.orderId}</span>
                        </div>
                        <div className="flex justify-between gap-3">
                          <span>{t.checkout.totalPayable}</span>
                          <span className="font-mono-num text-emerald-300">₹{activeOrder.amountInr}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-[#059669] via-[#10B981] to-[#047857] hover:brightness-110 text-white font-semibold text-sm transition-all shadow-lg shadow-emerald-950/30 cursor-pointer"
                  >
                    Return to Story
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
