import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, Link2, Lock, Share2, ShieldCheck } from 'lucide-react';
import { AFFILIATE_TRANSLATIONS } from '../i18n/affiliateTranslations';
import {
  buildShortReferralUrl,
  computeAffiliateMetrics,
  formatInr,
  getPublishedStoryChoices,
  maskBankAccountNumber,
  roundInr,
} from '../data/affiliateDemoData';
import {
  applyAffiliate,
  clearAffiliatePaymentDetails,
  createAffiliateLink,
  emptyAffiliateSettings,
  fetchAffiliatePortalData,
  requestAffiliateWithdrawal,
  saveAffiliatePaymentDetails,
  updateAffiliateProfile,
  type AffiliatePortalData,
} from '../services/affiliateApi';
import type {
  AffiliateAccount,
  AffiliateActivityItem,
  AffiliatePaymentMethod,
  AffiliateSectionTab,
  AffiliateStatus,
  CommissionStatus,
  WithdrawalStatus,
} from '../types/affiliate';
import type { Language, StoryItem, UserProfile } from '../types/content';
import type { ActiveRoute } from '../utils/routes';

interface AffiliatePortalViewProps {
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  stories: StoryItem[];
  user: UserProfile | null;
  authToken?: string | null;
  activeTab: AffiliateSectionTab;
  onTabChange: (tab: AffiliateSectionTab) => void;
  onNavigate: (route: ActiveRoute) => void;
}

const STATUS_TEXT_COLOR: Record<AffiliateStatus, string> = {
  draft: 'text-[#C8BEE0]',
  pending: 'text-[#F2C94C]',
  under_review: 'text-[#C490FF]',
  approved: 'text-emerald-400',
  rejected: 'text-red-400',
  suspended: 'text-orange-400',
};

const COMMISSION_TEXT_COLOR: Record<CommissionStatus, string> = {
  pending: 'text-[#F2C94C]',
  approved: 'text-[#C490FF]',
  available: 'text-emerald-400',
  reversed: 'text-red-400',
};

const WITHDRAWAL_TEXT_COLOR: Record<WithdrawalStatus, string> = {
  pending: 'text-[#F2C94C]',
  under_review: 'text-[#C490FF]',
  approved: 'text-sky-300',
  rejected: 'text-red-400',
  paid: 'text-emerald-400',
};

function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

const APPLICATION_DRAFT_KEY = 'gk_affiliate_application_draft_v1';

interface ApplicationDraft {
  fullName?: string;
  email?: string;
  mobile?: string;
  preferredLanguage?: Language;
  socialDetails?: string;
}

function readApplicationDraft(): ApplicationDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(APPLICATION_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ApplicationDraft;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function saveApplicationDraft(draft: ApplicationDraft): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(APPLICATION_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage errors in restricted browsers.
  }
}

function clearApplicationDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(APPLICATION_DRAFT_KEY);
  } catch {
    // Ignore storage errors in restricted browsers.
  }
}

export const AffiliatePortalView: React.FC<AffiliatePortalViewProps> = ({
  language,
  onChangeLanguage,
  stories,
  user,
  authToken = null,
  activeTab,
  onTabChange,
  onNavigate,
}) => {
  const s = AFFILIATE_TRANSLATIONS[language];
  const [portal, setPortal] = useState<AffiliatePortalData>(() => ({
    account: null,
    links: [],
    commissions: [],
    withdrawals: [],
    settings: emptyAffiliateSettings(),
  }));
  const [loadingPortal, setLoadingPortal] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const refreshPortal = useCallback(async () => {
    const { data, error } = await fetchAffiliatePortalData({ token: authToken, stories });
    setPortal(data);
    setLoadError(error);
    setLoadingPortal(false);
  }, [authToken, stories]);

  useEffect(() => {
    void refreshPortal();
  }, [refreshPortal]);

  const activeAccount: AffiliateAccount | null = portal.account;
  const isApprovedActive = activeAccount?.status === 'approved';
  const effectiveOrigin = 'https://goppokahini.in';

  // Enforce strict gating: non-approved affiliates cannot view dashboard, links, commissions, withdraw, or profile
  const effectiveTab: AffiliateSectionTab = useMemo(() => {
    const protectedTabs: AffiliateSectionTab[] = [
      'dashboard',
      'links',
      'commissions',
      'payments',
      'withdraw',
      'profile',
    ];
    if (protectedTabs.includes(activeTab) && !isApprovedActive) {
      return activeAccount ? 'status' : 'landing';
    }
    return activeTab;
  }, [activeTab, isApprovedActive, activeAccount]);

  const metrics = useMemo(
    () => (activeAccount ? computeAffiliateMetrics(activeAccount) : null),
    [activeAccount],
  );

  // Registration form state (NO payment or financial fields collected prior to approval)
  const [regFullName, setRegFullName] = useState(
    () => readApplicationDraft()?.fullName || user?.name || '',
  );
  const [regEmail, setRegEmail] = useState(
    () => readApplicationDraft()?.email || user?.email || '',
  );
  const [regMobile, setRegMobile] = useState(() => readApplicationDraft()?.mobile || '');
  const [regLanguage, setRegLanguage] = useState<Language>(
    () => readApplicationDraft()?.preferredLanguage || language,
  );
  const [regSocial, setRegSocial] = useState(
    () => readApplicationDraft()?.socialDetails || '',
  );
  const [regTerms, setRegTerms] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [regNotice, setRegNotice] = useState<string | null>(null);

  useEffect(() => {
    if (user?.email && !regEmail) setRegEmail(user.email);
    if (user?.name && !regFullName) setRegFullName(user.name);
  }, [user?.email, user?.name]);

  // Short link builder state
  const storyChoices = useMemo(() => getPublishedStoryChoices(stories), [stories]);
  const [selectedStoryId, setSelectedStoryId] = useState<string>('');
  const [linkNotice, setLinkNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const myStoryLinks = portal.links;
  const myCommissions = portal.commissions;
  const myWithdrawals = portal.withdrawals;
  const recentActivity = useMemo<AffiliateActivityItem[]>(() => {
    const items: AffiliateActivityItem[] = [];
    for (const c of portal.commissions.slice(0, 6)) {
      const reversed = c.commissionStatus === 'reversed';
      items.push({
        id: `comm_${c.id}`,
        type: reversed ? 'reversal' : 'conversion',
        titleBn: reversed ? 'কমিশন বাতিল হয়েছে' : 'বিক্রয় কমিশন',
        titleHi: reversed ? 'कमीशन रद्द हुआ' : 'बिक्री कमीशन',
        detailBn: `${c.storyTitleBn}${c.orderRef ? ` · ${c.orderRef}` : ''}`,
        detailHi: `${c.storyTitleHi}${c.orderRef ? ` · ${c.orderRef}` : ''}`,
        amountLabel: `${reversed ? '-' : '+'}${formatInr(c.commissionAmountInr)}`,
        timestamp: c.transactionDate,
      });
    }
    for (const w of portal.withdrawals.slice(0, 4)) {
      items.push({
        id: `wd_${w.id}`,
        type: 'withdrawal',
        titleBn: 'উত্তোলনের অনুরোধ',
        titleHi: 'निकासी अनुरोध',
        detailBn: `${w.id} · ${w.destinationSummary || w.paymentMethod.toUpperCase()}`,
        detailHi: `${w.id} · ${w.destinationSummary || w.paymentMethod.toUpperCase()}`,
        amountLabel: `-${formatInr(w.amountInr)}`,
        timestamp: w.requestedAt,
      });
    }
    for (const l of portal.links.slice(0, 4)) {
      items.push({
        id: `link_${l.id}`,
        type: 'link',
        titleBn: 'রেফারেল লিংক তৈরি হয়েছে',
        titleHi: 'रेफ़रल लिंक बना',
        detailBn: `/r/${l.shortCode} · ${l.storyTitleBn}`,
        detailHi: `/r/${l.shortCode} · ${l.storyTitleHi}`,
        timestamp: l.createdAt,
      });
    }
    return items
      .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))
      .slice(0, 8);
  }, [portal.commissions, portal.withdrawals, portal.links]);

  // Withdrawal form state (NO hardcoded minimum amount!)
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawMethod, setWithdrawMethod] = useState<AffiliatePaymentMethod>('upi');
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [withdrawNotice, setWithdrawNotice] = useState<string | null>(null);

  // Private Payment Details state (approved owner only)
  const [payEditing, setPayEditing] = useState(false);
  const [payMethod, setPayMethod] = useState<AffiliatePaymentMethod>('upi');
  const [payUpi, setPayUpi] = useState('');
  const [payBankHolder, setPayBankHolder] = useState('');
  const [payBankNum, setPayBankNum] = useState('');
  const [payBankIfsc, setPayBankIfsc] = useState('');
  const [payBankName, setPayBankName] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [paySaved, setPaySaved] = useState(false);

  const startPaymentEdit = () => {
    if (!activeAccount) return;
    const pd = activeAccount.paymentDetails;
    setPayMethod(pd.method);
    // The API returns masked UPI/account values. Keep them out of the form so a
    // masked value can never be saved back as real payment details.
    setPayUpi('');
    setPayBankHolder(pd.bank.accountHolder);
    setPayBankNum('');
    setPayBankIfsc(pd.bank.ifscCode);
    setPayBankName(pd.bank.bankName);
    setPayError(null);
    setPaySaved(false);
    setPayEditing(true);
  };

  useEffect(() => {
    if (activeAccount?.paymentDetails?.method) {
      setWithdrawMethod(activeAccount.paymentDetails.method);
    }
  }, [activeAccount?.id, activeAccount?.paymentDetails?.method]);

  // Profile edit state (non-financial personal details only)
  const [profileEditing, setProfileEditing] = useState(false);
  const [profName, setProfName] = useState('');
  const [profMobile, setProfMobile] = useState('');
  const [profLang, setProfLang] = useState<Language>(language);
  const [profSocial, setProfSocial] = useState('');
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const startProfileEdit = () => {
    if (!activeAccount) return;
    setProfName(activeAccount.fullName);
    setProfMobile(activeAccount.mobile);
    setProfLang(activeAccount.preferredLanguage);
    setProfSocial(activeAccount.socialDetails);
    setProfileSaved(false);
    setProfileError(null);
    setProfileEditing(true);
  };

  const handleCopy = async (id: string, text: string) => {
    await copyTextSafe(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
  };

  const handleSocialShare = (
    platform: 'whatsapp' | 'facebook' | 'telegram' | 'twitter' | 'native',
    url: string,
    title: string,
  ) => {
    const message = `${s.links.shareMessagePrefix} ${title}\n${url}`;
    if (platform === 'native' && typeof navigator !== 'undefined' && navigator.share) {
      navigator.share({ title, text: s.links.shareMessagePrefix, url }).catch(() => {});
      return;
    }
    const encodedUrl = encodeURIComponent(url);
    const encodedMsg = encodeURIComponent(message);
    let shareUrl = '';
    if (platform === 'whatsapp') shareUrl = `https://wa.me/?text=${encodedMsg}`;
    if (platform === 'facebook') shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
    if (platform === 'telegram') shareUrl = `https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(title)}`;
    if (platform === 'twitter') shareUrl = `https://twitter.com/intent/tweet?text=${encodedMsg}`;
    if (shareUrl) {
      const linkEl = document.createElement('a');
      linkEl.href = shareUrl;
      linkEl.target = '_blank';
      linkEl.rel = 'noopener noreferrer';
      document.body.appendChild(linkEl);
      linkEl.click();
      document.body.removeChild(linkEl);
    }
  };

  const saveApplication = async (targetStatus: 'draft' | 'pending') => {
    setRegError(null);
    setRegNotice(null);

    if (!user?.email) {
      setRegError(s.register.authRequiredBody);
      return;
    }

    const name = regFullName.trim();
    const email = regEmail.trim();
    const mobile = regMobile.replace(/\D/g, '');

    if (targetStatus === 'draft') {
      saveApplicationDraft({
        fullName: name || user.name,
        email: email || user.email,
        mobile,
        preferredLanguage: regLanguage,
        socialDetails: regSocial.trim(),
      });
      setRegNotice(s.register.draftSavedMsg);
      return;
    }

    if (name.length < 2) {
      setRegError(s.register.errors.fullNameRequired);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setRegError(s.register.errors.emailInvalid);
      return;
    }
    if (mobile.length < 10) {
      setRegError(s.register.errors.mobileInvalid);
      return;
    }
    if (!regTerms) {
      setRegError(s.register.errors.termsRequired);
      return;
    }
    if (!authToken) {
      setRegError(s.register.authRequiredBody);
      return;
    }

    setActionBusy(true);
    try {
      const res = await applyAffiliate(authToken, {
        fullName: name || user.name,
        mobile,
        preferredLanguage: regLanguage,
        socialDetails: regSocial.trim(),
        termsAccepted: regTerms,
      });
      if (!res.ok) {
        if (res.status === 409) {
          clearApplicationDraft();
          await refreshPortal();
          onTabChange('status');
          return;
        }
        setRegError(
          res.error ||
            (language === 'en' ? 'Application could not be submitted.' : language === 'hi' ? 'आवेदन सबमिट नहीं हो सका।' : 'আবেদন জমা করা যায়নি।'),
        );
        return;
      }
      clearApplicationDraft();
      setJustSubmitted(true);
      await refreshPortal();
      onTabChange('status');
    } finally {
      setActionBusy(false);
    }
  };

  const handleGenerateShortLink = async () => {
    setLinkNotice(null);
    if (!activeAccount || activeAccount.status !== 'approved' || !authToken) return;
    const chosen = storyChoices.find((st) => st.id === selectedStoryId);
    if (!chosen) return;
    if (portal.links.some((l) => l.storyId === chosen.id)) {
      setLinkNotice(s.links.alreadyExistsMsg);
      return;
    }
    setActionBusy(true);
    try {
      const res = await createAffiliateLink(authToken, chosen.id);
      if (!res.ok) {
        setLinkNotice(
          res.error ||
            (language === 'en' ? 'Link could not be created.' : language === 'hi' ? 'लिंक नहीं बना।' : 'লিংক তৈরি হয়নি।'),
        );
        return;
      }
      await refreshPortal();
      setLinkNotice(s.links.generatedMsg);
    } finally {
      setActionBusy(false);
    }
  };

  const handleWithdrawalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setWithdrawError(null);
    setWithdrawNotice(null);
    if (!activeAccount || activeAccount.status !== 'approved') return;
    if (!authToken) {
      setWithdrawError(s.register.authRequiredBody);
      return;
    }

    const amount = roundInr(Number(withdrawAmount));
    if (!Number.isFinite(amount) || amount <= 0) {
      setWithdrawError(s.withdraw.errors.amountInvalid);
      return;
    }
    if (amount > activeAccount.availableEarningsInr) {
      setWithdrawError(s.withdraw.errors.exceedsAvailable);
      return;
    }
    const adminMin = portal.settings.minWithdrawalInr;
    if (adminMin === null) {
      setWithdrawError(s.withdraw.minNotConfigured);
      return;
    }
    if (adminMin > 0 && amount < adminMin) {
      setWithdrawError(`${s.withdraw.errors.belowAdminMin} ${formatInr(adminMin)}`);
      return;
    }
    const destination =
      withdrawMethod === 'upi'
        ? activeAccount.paymentDetails.upiId.trim()
        : activeAccount.paymentDetails.bank.accountNumber.trim()
          ? `${activeAccount.paymentDetails.bank.bankName} · ${maskBankAccountNumber(activeAccount.paymentDetails.bank.accountNumber)}`
          : '';
    if (!destination) {
      setWithdrawError(s.withdraw.errors.missingDetails);
      return;
    }

    setActionBusy(true);
    try {
      const res = await requestAffiliateWithdrawal(authToken, amount, withdrawMethod);
      if (!res.ok) {
        setWithdrawError(
          res.error ||
            (language === 'en' ? 'Withdrawal request failed.' : language === 'hi' ? 'निकासी अनुरोध विफल हुआ।' : 'উত্তোলনের অনুরোধ ব্যর্থ হয়েছে।'),
        );
        return;
      }
      setWithdrawAmount('');
      setWithdrawNotice(s.withdraw.successMsg);
      await refreshPortal();
    } finally {
      setActionBusy(false);
    }
  };

  const handlePaymentDetailsSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount) return;
    setPayError(null);
    setPaySaved(false);

    const upiTrimmed = payUpi.trim();
    const hasAnyBank =
      Boolean(payBankHolder.trim()) ||
      Boolean(payBankNum.trim()) ||
      Boolean(payBankIfsc.trim()) ||
      Boolean(payBankName.trim());
    const hasFullBank =
      Boolean(payBankHolder.trim()) &&
      Boolean(payBankNum.trim()) &&
      Boolean(payBankIfsc.trim()) &&
      Boolean(payBankName.trim());

    if (upiTrimmed && !/^[\w.-]+@[\w.-]+$/.test(upiTrimmed)) {
      setPayError(s.payments.errors.upiInvalid);
      return;
    }
    if (hasAnyBank && !hasFullBank) {
      setPayError(s.payments.errors.bankIncomplete);
      return;
    }
    if (payMethod === 'upi' && !upiTrimmed) {
      setPayError(s.payments.errors.preferredMissing);
      return;
    }
    if (payMethod === 'bank' && !hasFullBank) {
      setPayError(s.payments.errors.preferredMissing);
      return;
    }
    if (!authToken) {
      setPayError(s.register.authRequiredBody);
      return;
    }

    setActionBusy(true);
    try {
      const res = await saveAffiliatePaymentDetails(authToken, {
        method: payMethod,
        upiId: upiTrimmed,
        accountHolderName: payBankHolder.trim(),
        accountNumber: payBankNum.trim(),
        ifscCode: payBankIfsc.trim().toUpperCase(),
        bankName: payBankName.trim(),
      });
      if (!res.ok) {
        setPayError(
          res.error ||
            (language === 'en' ? 'Payment details could not be saved.' : language === 'hi' ? 'भुगतान विवरण सहेजा नहीं गया।' : 'পেমেন্ট তথ্য সংরক্ষণ হয়নি।'),
        );
        return;
      }
      setPayEditing(false);
      setPaySaved(true);
      await refreshPortal();
    } finally {
      setActionBusy(false);
    }
  };

  const clearPaymentDetailsScope = async (scope: 'upi' | 'bank') => {
    if (!activeAccount || !authToken) return;
    setActionBusy(true);
    try {
      const res = await clearAffiliatePaymentDetails(authToken, scope);
      if (!res.ok) {
        setPayError(
          res.error ||
            (language === 'en' ? 'Payment details could not be removed.' : language === 'hi' ? 'भुगतान विवरण हटाया नहीं गया।' : 'পেমেন্ট তথ্য মুছে ফেলা যায়নি।'),
        );
        return;
      }
      if (scope === 'upi') {
        setPayUpi('');
      } else {
        setPayBankHolder('');
        setPayBankNum('');
        setPayBankIfsc('');
        setPayBankName('');
      }
      setPaySaved(true);
      await refreshPortal();
    } finally {
      setActionBusy(false);
    }
  };

  const handleClearUpi = () => void clearPaymentDetailsScope('upi');
  const handleClearBank = () => void clearPaymentDetailsScope('bank');

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount) return;
    if (!authToken) {
      setProfileError(s.register.authRequiredBody);
      return;
    }
    setProfileError(null);
    setActionBusy(true);
    try {
      const res = await updateAffiliateProfile(authToken, {
        fullName: profName.trim() || activeAccount.fullName,
        mobile: profMobile.trim() || activeAccount.mobile,
        preferredLanguage: profLang,
        socialDetails: profSocial.trim(),
      });
      if (!res.ok) {
        setProfileError(
          res.error ||
            (language === 'en' ? 'Profile could not be updated.' : language === 'hi' ? 'प्रोफ़ाइल अपडेट नहीं हुई।' : 'প্রোফাইল আপডেট হয়নি।'),
        );
        return;
      }
      setProfileEditing(false);
      setProfileSaved(true);
      await refreshPortal();
    } finally {
      setActionBusy(false);
    }
  };

  const visibleTabs: Array<{ id: AffiliateSectionTab; label: string }> = isApprovedActive
    ? [
        { id: 'dashboard', label: s.tabs.dashboard },
        { id: 'links', label: s.tabs.links },
        { id: 'commissions', label: s.tabs.commissions },
        { id: 'payments', label: s.tabs.payments },
        { id: 'withdraw', label: s.tabs.withdraw },
        { id: 'profile', label: s.tabs.profile },
        { id: 'landing', label: s.tabs.landing },
      ]
    : [
        { id: 'landing', label: s.tabs.landing },
        { id: 'register', label: s.tabs.register },
        { id: 'status', label: s.tabs.status },
      ];

  const surfaceClass = 'rounded-2xl bg-[#120C1F]/90 border border-white/[0.08]';
  const inputClass =
    'w-full h-11 px-3.5 rounded-xl bg-[#090611] border border-white/[0.12] text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#8B2EFF]';

  return (
    <div className="mx-auto max-w-6xl py-4 sm:py-8 space-y-6 pb-20">
      {/* Top Banner + Language + Demo Notice */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#F2C94C]">
            {s.common.commissionRateTag} · {portal.settings.commissionRatePercent}%
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-white [text-wrap:balance]">
            {s.brandTitle}
          </h1>
          <p className="text-sm text-[#C8BEE0] max-w-2xl">{s.brandSubtitle}</p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#090611] border border-white/[0.1]">
            <button
              type="button"
              onClick={() => onChangeLanguage('bn')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                language === 'bn' ? 'bg-[#8B2EFF] text-white' : 'text-[#C8BEE0] hover:text-white'
              }`}
            >
              {s.common.bangla}
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('hi')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                language === 'hi' ? 'bg-[#8B2EFF] text-white' : 'text-[#C8BEE0] hover:text-white'
              }`}
            >
              {s.common.hindi}
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('en')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                language === 'en' ? 'bg-[#8B2EFF] text-white' : 'text-[#C8BEE0] hover:text-white'
              }`}
            >
              English
            </button>
          </div>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-xl bg-red-500/10 border border-red-500/35 p-3.5 text-xs text-red-200"
        >
          {loadError}
        </div>
      )}
      {loadingPortal && (
        <div
          role="status"
          className="rounded-xl bg-white/[0.04] border border-white/[0.08] p-3.5 text-xs text-[#C8BEE0]"
        >
          {language === 'en' ? 'Loading affiliate data...' : language === 'hi' ? 'एफिलिएट डेटा लोड हो रहा है...' : 'অ্যাফিলিয়েট তথ্য লোড হচ্ছে...'}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-white/[0.08] pb-1">
        {visibleTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={`min-h-[44px] px-4 py-2 rounded-t-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer border-b-2 transition-colors ${
              effectiveTab === tab.id
                ? 'bg-[#8B2EFF]/15 text-white border-[#8B2EFF]'
                : 'text-[#C8BEE0] border-transparent hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. PUBLIC AFFILIATE LANDING PAGE */}
      {effectiveTab === 'landing' && (
        <div className="space-y-10">
          <section className="rounded-3xl bg-gradient-to-br from-[#211142] via-[#140B29] to-[#090611] border border-[#8B2EFF]/35 p-6 sm:p-10 lg:p-12 space-y-6">
            <div className="max-w-3xl space-y-4">
              <h2 className="font-editorial text-2xl sm:text-4xl lg:text-[42px] font-bold text-white leading-tight [text-wrap:balance]">
                {s.landing.heroTitle}
              </h2>
              <p className="text-sm sm:text-base text-[#D6CDEA] leading-relaxed">
                {s.landing.heroSubtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onTabChange('register')}
                className="min-h-[48px] px-7 py-3 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] hover:from-[#9C4AFF] hover:to-[#6B26DF] text-white text-sm sm:text-base font-semibold cursor-pointer shadow-lg shadow-[#5B16C9]/30 transition-all"
              >
                {s.landing.primaryCta}
              </button>
              <button
                type="button"
                onClick={() => onTabChange(isApprovedActive ? 'dashboard' : 'status')}
                className="min-h-[48px] px-6 py-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.14] text-white text-sm font-semibold cursor-pointer transition-colors"
              >
                {isApprovedActive ? s.dashboard.heading : s.landing.secondaryCta}
              </button>
            </div>
          </section>

          {/* 4-column Highlights Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {s.landing.highlights.map((item) => (
              <div key={item.label} className={`${surfaceClass} p-4 sm:p-5 space-y-1.5`}>
                <p className="text-xs text-[#BFB5D6]">{item.label}</p>
                <p className="text-base sm:text-lg font-bold text-[#F2C94C]">{item.value}</p>
              </div>
            ))}
          </div>

          {/* What is it + Approval Note */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className={`${surfaceClass} lg:col-span-7 p-6 sm:p-8 space-y-3`}>
              <h3 className="font-editorial text-xl font-bold text-white">{s.landing.whatTitle}</h3>
              <p className="text-sm text-[#D6CDEA] leading-relaxed">{s.landing.whatBody}</p>
            </div>
            <div className={`${surfaceClass} lg:col-span-5 p-6 sm:p-8 space-y-3 border-[#F2C94C]/25`}>
              <div className="flex items-center gap-2 text-[#F2C94C]">
                <Lock className="h-4 w-4 shrink-0" />
                <h3 className="font-semibold text-sm">{s.landing.approvalNoteTitle}</h3>
              </div>
              <p className="text-sm text-[#D6CDEA] leading-relaxed">{s.landing.approvalNoteBody}</p>
            </div>
          </div>

          {/* How it Works */}
          <section className="space-y-4">
            <h3 className="font-editorial text-xl sm:text-2xl font-bold text-white">
              {s.landing.howTitle}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {s.landing.howSteps.map((st) => (
                <div key={st.step} className={`${surfaceClass} p-5 space-y-2.5`}>
                  <p className="font-mono-num text-sm font-bold text-[#F2C94C]">{st.step}</p>
                  <h4 className="font-semibold text-base text-white">{st.title}</h4>
                  <p className="text-xs sm:text-sm text-[#BFB5D6] leading-relaxed">{st.detail}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Story-Specific Short Link Preview + Commission Rules */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className={`${surfaceClass} lg:col-span-6 p-6 sm:p-8 space-y-4`}>
              <h3 className="font-editorial text-xl font-bold text-white">
                {s.landing.promoteStoriesTitle}
              </h3>
              <p className="text-sm text-[#D6CDEA] leading-relaxed">
                {s.landing.promoteStoriesBody}
              </p>
              <div className="pt-2 space-y-1">
                <p className="text-xs text-[#BFB5D6]">{s.landing.exampleLinkLabel}</p>
                <p className="font-mono-num text-sm sm:text-base font-semibold text-[#C490FF] break-all">
                  https://goppokahini.in/r/A7kP2
                </p>
                <p className="text-[11px] text-[#9689B3]">{s.landing.exampleLinkNote}</p>
              </div>
            </div>

            <div className={`${surfaceClass} lg:col-span-6 p-6 sm:p-8 space-y-4`}>
              <h3 className="font-editorial text-xl font-bold text-white">
                {s.landing.rulesTitle}
              </h3>
              <ul className="space-y-2.5 text-sm text-[#D6CDEA]">
                {s.landing.rules.map((rule) => (
                  <li key={rule} className="flex items-start gap-2.5 leading-relaxed">
                    <ShieldCheck className="h-4 w-4 text-[#F2C94C] shrink-0 mt-1" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={() => onTabChange('register')}
              className="min-h-[48px] px-8 py-3 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] hover:from-[#9C4AFF] hover:to-[#6B26DF] text-white text-sm sm:text-base font-semibold cursor-pointer"
            >
              {s.landing.primaryCta}
            </button>
          </div>
        </div>
      )}

      {/* 2. DEDICATED AFFILIATE REGISTRATION / APPLICATION */}
      {effectiveTab === 'register' && (
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="space-y-1.5">
            <h2 className="font-editorial text-2xl font-bold text-white">{s.register.heading}</h2>
            <p className="text-sm text-[#C8BEE0]">{s.register.subheading}</p>
          </div>

          {!user ? (
            <div className={`${surfaceClass} p-6 sm:p-8 text-center space-y-4`}>
              <Lock className="h-8 w-8 text-[#F2C94C] mx-auto" />
              <h3 className="font-editorial text-xl font-bold text-white">
                {s.register.authRequiredTitle}
              </h3>
              <p className="text-sm text-[#D6CDEA] max-w-lg mx-auto leading-relaxed">
                {s.register.authRequiredBody}
              </p>
              <button
                type="button"
                onClick={() => onNavigate({ view: 'library', initialTab: 'account' })}
                className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] text-white text-sm font-semibold cursor-pointer"
              >
                {s.register.authRequiredButton}
              </button>
            </div>
          ) : isApprovedActive ? (
            <div className={`${surfaceClass} p-6 sm:p-8 text-center space-y-4`}>
              <ShieldCheck className="h-8 w-8 text-emerald-400 mx-auto" />
              <h3 className="font-editorial text-xl font-bold text-white">
                {s.register.alreadyActiveTitle}
              </h3>
              <p className="text-sm text-[#D6CDEA]">{s.register.alreadyActiveBody}</p>
              <button
                type="button"
                onClick={() => onTabChange('dashboard')}
                className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] text-white text-sm font-semibold cursor-pointer"
              >
                {s.register.openDashboardBtn}
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveApplication('pending');
              }}
              className={`${surfaceClass} p-5 sm:p-8 space-y-5`}
            >
              {regError && (
                <div
                  role="alert"
                  className="px-4 py-3 rounded-xl bg-red-500/12 border border-red-500/35 text-xs sm:text-sm text-red-200"
                >
                  {regError}
                </div>
              )}
              {regNotice && (
                <div
                  role="status"
                  className="px-4 py-3 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-xs sm:text-sm text-emerald-200"
                >
                  {regNotice}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="aff-name" className="block text-xs font-medium text-[#D6CDEA]">
                    {s.register.fullNameLabel}
                  </label>
                  <input
                    id="aff-name"
                    type="text"
                    value={regFullName}
                    onChange={(e) => setRegFullName(e.target.value)}
                    placeholder={s.register.fullNamePlaceholder}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="aff-email" className="block text-xs font-medium text-[#D6CDEA]">
                    {s.register.emailLabel}
                  </label>
                  <input
                    id="aff-email"
                    type="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder={s.register.emailPlaceholder}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="aff-mobile" className="block text-xs font-medium text-[#D6CDEA]">
                    {s.register.mobileLabel}
                  </label>
                  <input
                    id="aff-mobile"
                    type="tel"
                    value={regMobile}
                    onChange={(e) => setRegMobile(e.target.value)}
                    placeholder={s.register.mobilePlaceholder}
                    className={inputClass}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="aff-lang" className="block text-xs font-medium text-[#D6CDEA]">
                    {s.register.languageLabel}
                  </label>
                  <select
                    id="aff-lang"
                    value={regLanguage}
                    onChange={(e) => setRegLanguage(e.target.value as Language)}
                    className={inputClass}
                  >
                    <option value="bn" className="bg-[#120C1F]">{s.common.bangla}</option>
                    <option value="hi" className="bg-[#120C1F]">{s.common.hindi}</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="aff-social" className="block text-xs font-medium text-[#D6CDEA]">
                  {s.register.socialLabel}
                </label>
                <textarea
                  id="aff-social"
                  rows={2}
                  value={regSocial}
                  onChange={(e) => setRegSocial(e.target.value)}
                  placeholder={s.register.socialPlaceholder}
                  className="w-full p-3.5 rounded-xl bg-[#090611] border border-white/[0.12] text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#8B2EFF]"
                />
              </div>

              {/* Terms Acceptance */}
              <label className="flex items-start gap-3 pt-2 cursor-pointer text-xs sm:text-sm text-[#D6CDEA]">
                <input
                  type="checkbox"
                  checked={regTerms}
                  onChange={(e) => setRegTerms(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#8B2EFF] shrink-0"
                />
                <span>{s.register.termsLabel}</span>
              </label>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="submit"
                  className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] hover:from-[#9C4AFF] hover:to-[#6B26DF] text-white text-sm font-semibold cursor-pointer"
                >
                  {s.register.submitAppBtn}
                </button>
                <button
                  type="button"
                  onClick={() => saveApplication('draft')}
                  className="min-h-[46px] px-5 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.12] text-[#E5DCF5] text-sm font-semibold cursor-pointer"
                >
                  {s.register.saveDraftBtn}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 3. APPLICATION STATUS PAGE (strictly gates tools for non-approved states) */}
      {effectiveTab === 'status' && (
        <div className="max-w-2xl mx-auto space-y-6">
          <h2 className="font-editorial text-2xl font-bold text-white">{s.statusPage.heading}</h2>

          {justSubmitted && (
            <div
              role="status"
              className="rounded-2xl bg-emerald-500/12 border border-emerald-500/35 p-5 space-y-1.5"
            >
              <p className="text-sm font-bold text-emerald-200">
                {s.register.submittedExactMessage}
              </p>
              <p className="text-xs text-emerald-100/90 leading-relaxed">
                {s.register.submittedSubnote}
              </p>
            </div>
          )}

          {!activeAccount ? (
            <div className={`${surfaceClass} p-6 sm:p-8 space-y-4 text-center`}>
              <h3 className="font-editorial text-xl font-bold text-white">
                {s.statusPage.notAppliedTitle}
              </h3>
              <p className="text-sm text-[#C8BEE0]">{s.statusPage.notAppliedBody}</p>
              <button
                type="button"
                onClick={() => onTabChange('register')}
                className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] text-white text-sm font-semibold cursor-pointer"
              >
                {s.common.joinCta}
              </button>
            </div>
          ) : (
            <div className={`${surfaceClass} p-6 sm:p-8 space-y-6`}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                <div>
                  <p className="text-xs text-[#BFB5D6]">{activeAccount.fullName}</p>
                  <p className="text-sm font-mono-num text-[#E5DCF5]">{activeAccount.email}</p>
                </div>
                <span className={`text-sm font-bold ${STATUS_TEXT_COLOR[activeAccount.status]}`}>
                  {s.statuses[activeAccount.status]}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
                <div>
                  <p className="text-[#9689B3]">{s.statusPage.submittedDateLabel}</p>
                  <p className="font-mono-num text-white">{activeAccount.appliedAt}</p>
                </div>
                <div>
                  <p className="text-[#9689B3]">{s.statusPage.affiliateIdLabel}</p>
                  <p className="font-mono-num text-[#F2C94C]">
                    {activeAccount.affiliateId || s.statusPage.assignedAfterApproval}
                  </p>
                </div>
              </div>

              {activeAccount.status === 'draft' && (
                <div className="space-y-4">
                  <p className="text-base font-semibold text-white">{s.statusPage.draftTitle}</p>
                  <p className="text-sm text-[#D6CDEA]">{s.statusPage.draftBody}</p>
                  <button
                    type="button"
                    onClick={() => onTabChange('register')}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] text-white text-sm font-semibold cursor-pointer"
                  >
                    {s.statusPage.continueAppBtn}
                  </button>
                </div>
              )}

              {activeAccount.status === 'pending' && (
                <div className="space-y-3">
                  <p className="text-base font-semibold text-[#F2C94C]">
                    {s.statusPage.pendingTitle}
                  </p>
                  <p className="text-sm text-[#D6CDEA] leading-relaxed">
                    {s.statusPage.pendingBody}
                  </p>
                  <p className="text-xs text-[#9689B3] pt-2 border-t border-white/[0.06]">
                    {s.statusPage.pendingLockNote}
                  </p>
                </div>
              )}

              {activeAccount.status === 'under_review' && (
                <div className="space-y-3">
                  <p className="text-base font-semibold text-[#C490FF]">
                    {s.statusPage.underReviewTitle}
                  </p>
                  <p className="text-sm text-[#D6CDEA] leading-relaxed">
                    {s.statusPage.underReviewBody}
                  </p>
                  <p className="text-xs text-[#9689B3] pt-2 border-t border-white/[0.06]">
                    {s.statusPage.pendingLockNote}
                  </p>
                </div>
              )}

              {activeAccount.status === 'approved' && (
                <div className="space-y-4">
                  <p className="text-base font-semibold text-emerald-400">
                    {s.statusPage.approvedTitle}
                  </p>
                  <p className="text-sm text-[#D6CDEA]">{s.statusPage.approvedBody}</p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => onTabChange('dashboard')}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] text-white text-sm font-semibold cursor-pointer"
                    >
                      {s.statusPage.openDashboardBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => onTabChange('links')}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white/[0.06] border border-white/[0.12] text-white text-sm font-semibold cursor-pointer"
                    >
                      {s.statusPage.openLinksBtn}
                    </button>
                  </div>
                </div>
              )}

              {(activeAccount.status === 'rejected' || activeAccount.status === 'suspended') && (
                <div className="space-y-3">
                  <p
                    className={`text-base font-semibold ${
                      activeAccount.status === 'rejected' ? 'text-red-400' : 'text-orange-400'
                    }`}
                  >
                    {activeAccount.status === 'rejected'
                      ? s.statusPage.rejectedTitle
                      : s.statusPage.suspendedTitle}
                  </p>
                  <p className="text-sm text-[#D6CDEA] leading-relaxed">
                    {activeAccount.status === 'rejected'
                      ? s.statusPage.rejectedBody
                      : s.statusPage.suspendedBody}
                  </p>
                  {activeAccount.statusReason && (
                    <div className="pt-2 border-t border-white/[0.06] text-xs">
                      <span className="text-[#9689B3]">{s.statusPage.reasonLabel}: </span>
                      <span className="text-white">{activeAccount.statusReason}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. AFFILIATE DASHBOARD (Approved & Active ONLY) */}
      {effectiveTab === 'dashboard' && activeAccount && metrics && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-editorial text-2xl font-bold text-white">{s.dashboard.heading}</h2>
              <p className="text-sm text-[#C8BEE0]">
                {s.dashboard.affiliateIdLabel}:{' '}
                <span className="font-mono-num font-bold text-[#F2C94C]">
                  {activeAccount.affiliateId}
                </span>{' '}
                · {s.statuses[activeAccount.status]}
              </p>
              <p className="text-xs text-[#9689B3]">{s.dashboard.commissionRuleNote}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onTabChange('links')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                {s.dashboard.quickLinksBtn}
              </button>
              <button
                type="button"
                onClick={() => onTabChange('withdraw')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.06] border border-white/[0.12] text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                {s.dashboard.quickWithdrawBtn}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[
              { label: s.dashboard.metrics.totalClicks, value: String(metrics.totalClicks), color: 'text-white' },
              { label: s.dashboard.metrics.uniqueClicks, value: String(metrics.uniqueClicks), color: 'text-white' },
              { label: s.dashboard.metrics.referredCustomers, value: String(metrics.referredCustomers), color: 'text-[#C490FF]' },
              { label: s.dashboard.metrics.eligibleSales, value: `${metrics.eligibleSalesCount} (${formatInr(metrics.eligibleSalesInr)})`, color: 'text-[#C490FF]' },
              { label: s.dashboard.metrics.conversionRate, value: `${metrics.conversionRatePercent}%`, color: 'text-[#F2C94C]' },
              { label: s.dashboard.metrics.pendingEarnings, value: formatInr(metrics.pendingEarningsInr), color: 'text-[#F2C94C]' },
              { label: s.dashboard.metrics.availableEarnings, value: formatInr(metrics.availableEarningsInr), color: 'text-emerald-400' },
              { label: s.dashboard.metrics.lifetimeEarnings, value: formatInr(metrics.lifetimeCommissionInr), color: 'text-white' },
            ].map((m) => (
              <div key={m.label} className={`${surfaceClass} p-4 sm:p-5 space-y-1.5`}>
                <p className="text-xs text-[#BFB5D6]">{m.label}</p>
                <p className={`text-xl sm:text-2xl font-bold font-mono-num ${m.color}`}>{m.value}</p>
              </div>
            ))}
          </div>

          <div className={`${surfaceClass} p-5 sm:p-6 space-y-4`}>
            <h3 className="font-editorial text-lg font-bold text-white">
              {s.dashboard.recentActivityTitle}
            </h3>
            <div className="divide-y divide-white/[0.06]">
              {recentActivity.length === 0 && (
                <p className="py-6 text-sm text-[#BFB5D6]">
                  {language === 'en' ? 'No activity yet.' : language === 'hi' ? 'अभी कोई गतिविधि नहीं है।' : 'এখনো কোনো কার্যক্রম নেই।'}
                </p>
              )}
              {recentActivity.map((item) => (
                <div
                  key={item.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-white">
                      {language === 'en' ? (item.type === 'conversion' ? 'Sale Commission' : item.type === 'reversal' ? 'Commission Cancelled' : item.type === 'withdrawal' ? 'Withdrawal Request' : item.type === 'link' ? 'Referral Link Created' : item.titleBn) : language === 'hi' ? item.titleHi : item.titleBn}
                    </p>
                    <p className="text-xs text-[#BFB5D6]">
                      {language === 'hi' ? item.detailHi : item.detailBn}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono-num shrink-0">
                    {item.amountLabel && (
                      <span
                        className={
                          item.amountLabel.startsWith('-')
                            ? 'text-red-400 font-semibold'
                            : 'text-emerald-400 font-semibold'
                        }
                      >
                        {item.amountLabel}
                      </span>
                    )}
                    <span className="text-[#9689B3]">{item.timestamp}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 5. MY STORY LINKS — UNIQUE SHORT REFERRAL LINKS (Approved ONLY) */}
      {effectiveTab === 'links' && activeAccount && (
        <div className="space-y-6">
          <div className="space-y-1">
            <h2 className="font-editorial text-2xl font-bold text-white">{s.links.heading}</h2>
            <p className="text-sm text-[#C8BEE0]">{s.links.subheading}</p>
            <p className="text-xs text-[#9689B3]">{s.links.securityNote}</p>
          </div>

          <div className={`${surfaceClass} p-5 sm:p-6 space-y-4`}>
            <h3 className="text-sm font-semibold text-white">{s.links.pickerTitle}</h3>
            <div className="flex flex-col sm:flex-row gap-3">
              <select
                value={selectedStoryId}
                onChange={(e) => setSelectedStoryId(e.target.value)}
                className="flex-1 h-11 px-3.5 rounded-xl bg-[#090611] border border-white/[0.12] text-sm text-white focus:outline-none focus:border-[#8B2EFF]"
              >
                <option value="" className="bg-[#120C1F]">
                  {s.links.pickerPlaceholder}
                </option>
                {storyChoices.map((st) => (
                  <option key={st.id} value={st.id} className="bg-[#120C1F]">
                    {(language === 'hi' ? st.titleHi : st.titleBn)} — ₹{st.ticketPriceInr}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!selectedStoryId}
                onClick={handleGenerateShortLink}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] disabled:opacity-45 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Link2 className="h-4 w-4" />
                <span>{s.links.generateBtn}</span>
              </button>
            </div>
            {linkNotice && (
              <p role="status" className="text-xs text-emerald-300">
                {linkNotice}
              </p>
            )}
          </div>

          <div className={`${surfaceClass} overflow-hidden`}>
            <div className="px-5 py-4 border-b border-white/[0.08]">
              <h3 className="font-editorial text-lg font-bold text-white">{s.links.tableTitle}</h3>
            </div>

            {myStoryLinks.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#BFB5D6]">{s.links.emptyTable}</div>
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-xs text-[#BFB5D6] bg-[#090611]/50">
                        <th className="py-3 px-4 font-medium">{s.links.cols.story}</th>
                        <th className="py-3 px-4 font-medium">{s.links.cols.shortLink}</th>
                        <th className="py-3 px-4 font-medium">{s.links.cols.createdAt}</th>
                        <th className="py-3 px-4 font-medium text-right">{s.links.cols.totalClicks}</th>
                        <th className="py-3 px-4 font-medium text-right">{s.links.cols.uniqueClicks}</th>
                        <th className="py-3 px-4 font-medium text-right">{s.links.cols.eligibleSales}</th>
                        <th className="py-3 px-4 font-medium text-right">{s.links.cols.conversionRate}</th>
                        <th className="py-3 px-4 font-medium">{s.links.cols.status}</th>
                        <th className="py-3 px-4 font-medium text-right">{s.links.cols.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {myStoryLinks.map((lnk) => {
                        const shortUrl = buildShortReferralUrl(effectiveOrigin, lnk.shortCode);
                        const title = language === 'hi' ? lnk.storyTitleHi : lnk.storyTitleBn;
                        const conv =
                          lnk.uniqueClicks > 0
                            ? Math.round((lnk.eligibleSales / lnk.uniqueClicks) * 1000) / 10
                            : 0;
                        return (
                          <tr key={lnk.id} className="hover:bg-white/[0.025]">
                            <td className="py-3.5 px-4 font-medium text-white max-w-[200px] truncate">
                              {title}
                            </td>
                            <td className="py-3.5 px-4 font-mono-num text-xs text-[#C490FF] whitespace-nowrap">
                              {shortUrl}
                            </td>
                            <td className="py-3.5 px-4 font-mono-num text-xs text-[#D6CDEA]">
                              {lnk.createdAt}
                            </td>
                            <td className="py-3.5 px-4 font-mono-num text-xs text-right text-white">
                              {lnk.totalClicks}
                            </td>
                            <td className="py-3.5 px-4 font-mono-num text-xs text-right text-[#E5DCF5]">
                              {lnk.uniqueClicks}
                            </td>
                            <td className="py-3.5 px-4 font-mono-num text-xs text-right text-emerald-400">
                              {lnk.eligibleSales}
                            </td>
                            <td className="py-3.5 px-4 font-mono-num text-xs text-right text-[#F2C94C]">
                              {conv}%
                            </td>
                            <td className="py-3.5 px-4 text-xs font-semibold text-emerald-400">
                              {lnk.status === 'active' ? s.links.statusActive : s.links.statusPaused}
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleCopy(lnk.id, shortUrl)}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#8B2EFF]/25 hover:bg-[#8B2EFF]/40 border border-[#8B2EFF]/45 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  {copiedId === lnk.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                  <span>{copiedId === lnk.id ? s.common.copied : s.common.copy}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSocialShare('whatsapp', shortUrl, title)}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-[11px] font-semibold text-emerald-200 cursor-pointer whitespace-nowrap"
                                >
                                  {s.common.whatsapp}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSocialShare('telegram', shortUrl, title)}
                                  className="min-h-[34px] px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-[#E5DCF5] cursor-pointer"
                                  title={s.common.telegram}
                                >
                                  TG
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSocialShare('facebook', shortUrl, title)}
                                  className="min-h-[34px] px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-[#E5DCF5] cursor-pointer"
                                  title={s.common.facebook}
                                >
                                  FB
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <div className="md:hidden divide-y divide-white/[0.06]">
                  {myStoryLinks.map((lnk) => {
                    const shortUrl = buildShortReferralUrl(effectiveOrigin, lnk.shortCode);
                    const title = language === 'hi' ? lnk.storyTitleHi : lnk.storyTitleBn;
                    const conv =
                      lnk.uniqueClicks > 0
                        ? Math.round((lnk.eligibleSales / lnk.uniqueClicks) * 1000) / 10
                        : 0;
                    return (
                      <div key={lnk.id} className="p-4 space-y-3">
                        <div className="space-y-1">
                          <p className="font-semibold text-white text-sm">{title}</p>
                          <p className="font-mono-num text-xs text-[#C490FF] break-all">{shortUrl}</p>
                          <p className="text-[11px] font-mono-num text-[#9689B3]">
                            {lnk.createdAt} · {lnk.totalClicks} / {lnk.uniqueClicks} · {lnk.eligibleSales} · {conv}%
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopy(lnk.id, shortUrl)}
                            className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#8B2EFF]/25 border border-[#8B2EFF]/45 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            {copiedId === lnk.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                            <span>{copiedId === lnk.id ? s.common.copied : s.common.copy}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSocialShare('whatsapp', shortUrl, title)}
                            className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600/20 border border-emerald-500/35 text-emerald-200 text-xs font-semibold cursor-pointer"
                          >
                            {s.common.whatsapp}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSocialShare('native', shortUrl, title)}
                            className="min-h-[42px] px-3 py-2 rounded-xl bg-white/[0.06] text-[#E5DCF5] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                            <span>{s.common.share}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 6. COMMISSION HISTORY (Approved ONLY) */}
      {effectiveTab === 'commissions' && activeAccount && (
        <div className="space-y-6">
          <div className="space-y-1">
            <h2 className="font-editorial text-2xl font-bold text-white">{s.commissions.heading}</h2>
            <p className="text-sm text-[#C8BEE0]">{s.commissions.subheading}</p>
          </div>

          <div className={`${surfaceClass} overflow-hidden`}>
            {myCommissions.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#BFB5D6]">{s.commissions.empty}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-[#BFB5D6] bg-[#090611]/50">
                      <th className="py-3 px-4 font-medium">{s.commissions.cols.story}</th>
                      <th className="py-3 px-4 font-medium text-right">{s.commissions.cols.ticketPrice}</th>
                      <th className="py-3 px-4 font-medium text-right">{s.commissions.cols.rate}</th>
                      <th className="py-3 px-4 font-medium text-right">{s.commissions.cols.amount}</th>
                      <th className="py-3 px-4 font-medium">{s.commissions.cols.date}</th>
                      <th className="py-3 px-4 font-medium">{s.commissions.cols.commissionStatus}</th>
                      <th className="py-3 px-4 font-medium">{s.commissions.cols.refundStatus}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {myCommissions.map((c) => (
                      <tr key={c.id} className="hover:bg-white/[0.025]">
                        <td className="py-3.5 px-4 font-medium text-white">
                          {language === 'hi' ? c.storyTitleHi : c.storyTitleBn}
                        </td>
                        <td className="py-3.5 px-4 font-mono-num text-xs text-right text-[#E5DCF5]">
                          {formatInr(c.ticketPriceInr)}
                        </td>
                        <td className="py-3.5 px-4 font-mono-num text-xs text-right text-[#C490FF]">
                          {c.commissionRatePercent}%
                        </td>
                        <td className="py-3.5 px-4 font-mono-num text-xs text-right font-bold text-[#F2C94C]">
                          {formatInr(c.commissionAmountInr)}
                        </td>
                        <td className="py-3.5 px-4 font-mono-num text-xs text-[#D6CDEA]">
                          {c.transactionDate}
                        </td>
                        <td className={`py-3.5 px-4 text-xs font-semibold ${COMMISSION_TEXT_COLOR[c.commissionStatus]}`}>
                          {s.commissionStatuses[c.commissionStatus]}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#BFB5D6]">
                          {s.refundStatuses[c.refundStatus]}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className={`${surfaceClass} p-5 sm:p-6 space-y-3`}>
            <h3 className="font-editorial text-lg font-bold text-white">{s.commissions.rulesTitle}</h3>
            <ul className="space-y-2 text-xs sm:text-sm text-[#D6CDEA]">
              {s.commissions.rules.map((r) => (
                <li key={r} className="flex items-start gap-2.5 leading-relaxed">
                  <ShieldCheck className="h-4 w-4 text-[#F2C94C] shrink-0 mt-0.5" />
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* 6B. PRIVATE PAYMENT DETAILS SECTION (Approved Owner Only) */}
      {effectiveTab === 'payments' && activeAccount && (
        <div className="max-w-3xl space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-editorial text-2xl font-bold text-white">{s.payments.heading}</h2>
              <p className="text-sm text-[#C8BEE0]">{s.payments.subheading}</p>
            </div>
            {!payEditing && (
              <button
                type="button"
                onClick={startPaymentEdit}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                {s.payments.addEditBtn}
              </button>
            )}
          </div>

          <div className="rounded-xl bg-[#8B2EFF]/[0.08] border border-[#8B2EFF]/30 p-3.5 flex items-start gap-2.5 text-xs text-[#E5DCF5]">
            <Lock className="h-4 w-4 text-[#F2C94C] shrink-0 mt-0.5" />
            <span>{s.payments.privacyNote}</span>
          </div>

          {paySaved && (
            <div
              role="status"
              className="px-4 py-3 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-xs sm:text-sm text-emerald-200"
            >
              {s.payments.savedMsg}
            </div>
          )}

          {!payEditing ? (
            <div className={`${surfaceClass} p-6 space-y-6`}>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/[0.08]">
                <span className="text-xs text-[#BFB5D6]">{s.payments.preferredLabel}</span>
                <span className="text-sm font-bold text-[#F2C94C]">
                  {activeAccount.paymentDetails.method === 'upi'
                    ? s.payments.upiSectionTitle
                    : s.payments.bankSectionTitle}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-white">{s.payments.upiSectionTitle}</h3>
                    {activeAccount.paymentDetails.upiId && (
                      <button
                        type="button"
                        onClick={handleClearUpi}
                        className="text-[11px] text-red-300 hover:text-red-200 cursor-pointer"
                      >
                        {s.payments.clearUpiBtn}
                      </button>
                    )}
                  </div>
                  <p className="font-mono-num text-sm text-[#E5DCF5]">
                    {activeAccount.paymentDetails.upiId || s.payments.notAddedYet}
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-white">{s.payments.bankSectionTitle}</h3>
                    {activeAccount.paymentDetails.bank.accountNumber && (
                      <button
                        type="button"
                        onClick={handleClearBank}
                        className="text-[11px] text-red-300 hover:text-red-200 cursor-pointer"
                      >
                        {s.payments.clearBankBtn}
                      </button>
                    )}
                  </div>
                  {activeAccount.paymentDetails.bank.accountNumber ? (
                    <div className="space-y-1 text-xs sm:text-sm text-[#E5DCF5]">
                      <p>{activeAccount.paymentDetails.bank.accountHolder}</p>
                      <p className="font-mono-num text-[#F2C94C]">
                        {maskBankAccountNumber(activeAccount.paymentDetails.bank.accountNumber)}
                      </p>
                      <p className="font-mono-num text-[#BFB5D6]">
                        {activeAccount.paymentDetails.bank.bankName} · {activeAccount.paymentDetails.bank.ifscCode}
                      </p>
                    </div>
                  ) : (
                    <p className="text-sm text-[#9689B3]">{s.payments.notAddedYet}</p>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handlePaymentDetailsSave} className={`${surfaceClass} p-5 sm:p-6 space-y-6`}>
              {payError && (
                <div
                  role="alert"
                  className="px-4 py-3 rounded-xl bg-red-500/12 border border-red-500/35 text-xs sm:text-sm text-red-200"
                >
                  {payError}
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-medium text-[#D6CDEA]">{s.payments.preferredLabel}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPayMethod('upi')}
                    className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                      payMethod === 'upi'
                        ? 'bg-[#8B2EFF] border-[#8B2EFF] text-white'
                        : 'bg-[#090611] border-white/[0.12] text-[#C8BEE0]'
                    }`}
                  >
                    {s.payments.upiSectionTitle}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayMethod('bank')}
                    className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                      payMethod === 'bank'
                        ? 'bg-[#8B2EFF] border-[#8B2EFF] text-white'
                        : 'bg-[#090611] border-white/[0.12] text-[#C8BEE0]'
                    }`}
                  >
                    {s.payments.bankSectionTitle}
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-white/[0.08]">
                <label htmlFor="priv-upi" className="block text-sm font-semibold text-white">
                  {s.payments.upiSectionTitle}
                </label>
                <input
                  id="priv-upi"
                  type="text"
                  value={payUpi}
                  onChange={(e) => setPayUpi(e.target.value)}
                  placeholder={s.register.upiPlaceholder}
                  className={`${inputClass} font-mono-num`}
                />
              </div>

              <div className="space-y-3 pt-3 border-t border-white/[0.08]">
                <p className="text-sm font-semibold text-white">{s.payments.bankSectionTitle}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="text"
                    value={payBankHolder}
                    onChange={(e) => setPayBankHolder(e.target.value)}
                    placeholder={s.register.bankHolderLabel}
                    className={inputClass}
                  />
                  <input
                    type="text"
                    value={payBankNum}
                    onChange={(e) => setPayBankNum(e.target.value)}
                    placeholder={s.register.bankNumberLabel}
                    className={`${inputClass} font-mono-num`}
                  />
                  <input
                    type="text"
                    value={payBankIfsc}
                    onChange={(e) => setPayBankIfsc(e.target.value)}
                    placeholder={s.register.bankIfscLabel}
                    className={`${inputClass} font-mono-num uppercase`}
                  />
                  <input
                    type="text"
                    value={payBankName}
                    onChange={(e) => setPayBankName(e.target.value)}
                    placeholder={s.register.bankNameLabel}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] text-white text-sm font-semibold cursor-pointer"
                >
                  {s.payments.saveBtn}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPayEditing(false);
                    setPayError(null);
                  }}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/[0.06] text-[#E5DCF5] text-sm cursor-pointer"
                >
                  {s.common.cancel}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 7. WITHDRAWAL MANAGEMENT (Approved ONLY, NO hardcoded minimum) */}
      {effectiveTab === 'withdraw' && activeAccount && (() => {
        const hasUpi = Boolean(activeAccount.paymentDetails.upiId.trim());
        const hasBank = Boolean(activeAccount.paymentDetails.bank.accountNumber.trim());
        const selectedMethodReady = withdrawMethod === 'upi' ? hasUpi : hasBank;
        return (
          <div className="space-y-6">
            <div className="space-y-1">
              <h2 className="font-editorial text-2xl font-bold text-white">{s.withdraw.heading}</h2>
              <p className="text-sm text-[#C8BEE0]">{s.withdraw.subheading}</p>
            </div>

            {!selectedMethodReady && (
              <div
                role="alert"
                className="rounded-2xl bg-[#F2C94C]/[0.09] border border-[#F2C94C]/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <p className="text-sm font-bold text-[#F2C94C]">
                    {s.withdraw.missingBannerExact}
                  </p>
                  <p className="text-xs text-[#F7E3A0]">{s.withdraw.missingBannerSub}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onTabChange('payments')}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#F2C94C] text-[#140B24] text-xs font-bold whitespace-nowrap cursor-pointer shrink-0"
                >
                  {s.withdraw.goToPaymentsBtn}
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form onSubmit={handleWithdrawalSubmit} className={`${surfaceClass} lg:col-span-5 p-5 sm:p-6 space-y-4`}>
                <div className="space-y-1 pb-4 border-b border-white/[0.08]">
                  <p className="text-xs text-[#BFB5D6]">{s.withdraw.availableLabel}</p>
                  <p className="text-3xl font-bold font-mono-num text-emerald-400">
                    {formatInr(activeAccount.availableEarningsInr)}
                  </p>
                  <p className="text-[11px] text-[#9689B3]">{s.withdraw.pendingExcludedNote}</p>
                  <p className="text-[11px] text-[#C8BEE0] pt-1">
                    {s.withdraw.minPolicyLabel}:{' '}
                    <span className="font-mono-num font-semibold text-[#F2C94C]">
                      {typeof portal.settings.minWithdrawalInr === 'number'
                        ? formatInr(portal.settings.minWithdrawalInr)
                        : s.withdraw.minNotConfigured}
                    </span>
                  </p>
                </div>

                {withdrawError && (
                  <div role="alert" className="px-3.5 py-2.5 rounded-xl bg-red-500/12 border border-red-500/35 text-xs text-red-200">
                    {withdrawError}
                  </div>
                )}
                {withdrawNotice && (
                  <div role="status" className="px-3.5 py-2.5 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-xs text-emerald-200">
                    {withdrawNotice}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="wd-amount" className="block text-xs font-medium text-[#D6CDEA]">
                    {s.withdraw.amountLabel}
                  </label>
                  <input
                    id="wd-amount"
                    type="number"
                    step="0.01"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    placeholder={s.withdraw.amountPlaceholder}
                    className={`${inputClass} font-mono-num`}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#D6CDEA]">
                    {s.withdraw.methodLabel}
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setWithdrawMethod('upi')}
                      className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                        withdrawMethod === 'upi'
                          ? 'bg-[#8B2EFF] border-[#8B2EFF] text-white'
                          : 'bg-[#090611] border-white/[0.12] text-[#C8BEE0]'
                      }`}
                    >
                      UPI
                    </button>
                    <button
                      type="button"
                      onClick={() => setWithdrawMethod('bank')}
                      className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                        withdrawMethod === 'bank'
                          ? 'bg-[#8B2EFF] border-[#8B2EFF] text-white'
                          : 'bg-[#090611] border-white/[0.12] text-[#C8BEE0]'
                      }`}
                    >
                      {s.register.methodBank}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                    <p className="font-mono-num text-[#C8BEE0]">
                      {withdrawMethod === 'upi'
                        ? hasUpi
                          ? activeAccount.paymentDetails.upiId
                          : s.payments.notAddedYet
                        : hasBank
                          ? `${activeAccount.paymentDetails.bank.bankName} · ${maskBankAccountNumber(activeAccount.paymentDetails.bank.accountNumber)}`
                          : s.payments.notAddedYet}
                    </p>
                    <button
                      type="button"
                      onClick={() => onTabChange('payments')}
                      className="text-[#C490FF] hover:text-[#F2C94C] underline cursor-pointer shrink-0"
                    >
                      {s.common.edit}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={!selectedMethodReady}
                  className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] hover:from-[#9C4AFF] hover:to-[#6B26DF] disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold cursor-pointer"
                >
                  {s.withdraw.submitBtn}
                </button>
              </form>

              <div className={`${surfaceClass} lg:col-span-7 overflow-hidden`}>
                <div className="px-5 py-4 border-b border-white/[0.08]">
                  <h3 className="font-editorial text-lg font-bold text-white">
                    {s.withdraw.historyTitle}
                  </h3>
                </div>
                {myWithdrawals.length === 0 ? (
                  <div className="p-10 text-center text-sm text-[#BFB5D6]">
                    {s.withdraw.emptyHistory}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-xs text-[#BFB5D6] bg-[#090611]/50">
                          <th className="py-3 px-4 font-medium">{s.withdraw.cols.requestId}</th>
                          <th className="py-3 px-4 font-medium text-right">{s.withdraw.cols.amount}</th>
                          <th className="py-3 px-4 font-medium">{s.withdraw.cols.method}</th>
                          <th className="py-3 px-4 font-medium">{s.withdraw.cols.date}</th>
                          <th className="py-3 px-4 font-medium">{s.withdraw.cols.status}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {myWithdrawals.map((w) => (
                          <tr key={w.id} className="hover:bg-white/[0.025]">
                            <td className="py-3.5 px-4 font-mono-num text-xs text-[#E5DCF5]">{w.id}</td>
                            <td className="py-3.5 px-4 font-mono-num text-xs text-right font-bold text-[#F2C94C]">
                              {formatInr(w.amountInr)}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-[#D6CDEA]">
                              {w.paymentMethod.toUpperCase()} · {w.destinationSummary}
                            </td>
                            <td className="py-3.5 px-4 font-mono-num text-xs text-[#D6CDEA]">
                              {w.requestedAt}
                            </td>
                            <td className={`py-3.5 px-4 text-xs font-semibold ${WITHDRAWAL_TEXT_COLOR[w.status]}`}>
                              {s.withdrawalStatuses[w.status]}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 8. AFFILIATE PROFILE (Approved ONLY — Personal details; Payment managed privately in Payment Details) */}
      {effectiveTab === 'profile' && activeAccount && (
        <div className="max-w-3xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial text-2xl font-bold text-white">{s.profile.heading}</h2>
              <p className="text-sm text-[#C8BEE0]">{s.profile.subheading}</p>
            </div>
            {!profileEditing && (
              <button
                type="button"
                onClick={startProfileEdit}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.06] border border-white/[0.12] text-white text-xs font-semibold cursor-pointer"
              >
                {s.common.edit}
              </button>
            )}
          </div>

          {profileSaved && (
            <div role="status" className="px-4 py-3 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-xs sm:text-sm text-emerald-200">
              {s.profile.savedMsg}
            </div>
          )}
          {profileError && (
            <div role="alert" className="px-4 py-3 rounded-xl bg-red-500/12 border border-red-500/35 text-xs sm:text-sm text-red-200">
              {profileError}
            </div>
          )}

          {!profileEditing ? (
            <div className={`${surfaceClass} p-6 grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm`}>
              <div>
                <p className="text-xs text-[#9689B3]">{s.profile.affiliateIdLabel}</p>
                <p className="font-mono-num font-bold text-[#F2C94C]">{activeAccount.affiliateId}</p>
              </div>
              <div>
                <p className="text-xs text-[#9689B3]">{s.profile.accountStatusLabel}</p>
                <p className={`font-semibold ${STATUS_TEXT_COLOR[activeAccount.status]}`}>
                  {s.statuses[activeAccount.status]}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#9689B3]">{s.profile.fullNameLabel}</p>
                <p className="text-white font-medium">{activeAccount.fullName}</p>
              </div>
              <div>
                <p className="text-xs text-[#9689B3]">{s.profile.emailLabel}</p>
                <p className="font-mono-num text-[#E5DCF5]">{activeAccount.email}</p>
              </div>
              <div>
                <p className="text-xs text-[#9689B3]">{s.profile.mobileLabel}</p>
                <p className="font-mono-num text-[#E5DCF5]">{activeAccount.mobile}</p>
              </div>
              <div>
                <p className="text-xs text-[#9689B3]">{s.profile.languageLabel}</p>
                <p className="text-white">
                  {activeAccount.preferredLanguage === 'hi' ? s.common.hindi : s.common.bangla}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-[#9689B3]">{s.profile.socialLabel}</p>
                <p className="text-[#E5DCF5]">{activeAccount.socialDetails || '—'}</p>
              </div>
              <div className="sm:col-span-2 pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-[#9689B3]">{s.profile.paymentMethodLabel}</p>
                  <p className="font-mono-num text-white">
                    {activeAccount.paymentDetails.method === 'upi' && activeAccount.paymentDetails.upiId
                      ? `UPI · ${activeAccount.paymentDetails.upiId}`
                      : activeAccount.paymentDetails.method === 'bank' &&
                          activeAccount.paymentDetails.bank.accountNumber
                        ? `${activeAccount.paymentDetails.bank.bankName} · ${maskBankAccountNumber(activeAccount.paymentDetails.bank.accountNumber)}`
                        : s.payments.notAddedYet}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onTabChange('payments')}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#8B2EFF]/25 border border-[#8B2EFF]/45 text-xs font-semibold text-white cursor-pointer"
                >
                  {s.tabs.payments}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleProfileSave} className={`${surfaceClass} p-6 space-y-4`}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  type="text"
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  placeholder={s.profile.fullNameLabel}
                  className={inputClass}
                />
                <input
                  type="tel"
                  value={profMobile}
                  onChange={(e) => setProfMobile(e.target.value)}
                  placeholder={s.profile.mobileLabel}
                  className={inputClass}
                />
                <select
                  value={profLang}
                  onChange={(e) => setProfLang(e.target.value as Language)}
                  className={inputClass}
                >
                  <option value="bn" className="bg-[#120C1F]">{s.common.bangla}</option>
                  <option value="hi" className="bg-[#120C1F]">{s.common.hindi}</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={profSocial}
                onChange={(e) => setProfSocial(e.target.value)}
                placeholder={s.profile.socialLabel}
                className="w-full p-3.5 rounded-xl bg-[#090611] border border-white/[0.12] text-sm text-white focus:outline-none focus:border-[#8B2EFF]"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] text-white text-sm font-semibold cursor-pointer"
                >
                  {s.common.save}
                </button>
                <button
                  type="button"
                  onClick={() => setProfileEditing(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.06] text-[#E5DCF5] text-sm cursor-pointer"
                >
                  {s.common.cancel}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
