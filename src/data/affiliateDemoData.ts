import type {
  AffiliateAccount,
  AffiliateActivityItem,
  AffiliateCommissionRecord,
  AffiliateMetricsSummary,
  AffiliateSettings,
  AffiliateShortLink,
  AffiliateWithdrawalRecord,
} from '../types/affiliate';
import type { StoryItem } from '../types/content';

export const DEFAULT_AFFILIATE_COMMISSION_RATE = 15;

export const DEFAULT_AFFILIATE_SETTINGS: AffiliateSettings = {
  commissionRatePercent: DEFAULT_AFFILIATE_COMMISSION_RATE,
  minWithdrawalInr: null, // Never hardcoded; configurable by Admin only
  commissionClearanceDays: null,
};

const BASE62_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

export function roundInr(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatInr(value: number): string {
  const rounded = roundInr(value);
  return Number.isInteger(rounded) ? `₹${rounded}` : `₹${rounded.toFixed(2)}`;
}

export function maskBankAccountNumber(raw: string): string {
  const cleaned = (raw || '').replace(/\s+/g, '');
  if (!cleaned) return '—';
  const digitsOnly = cleaned.replace(/[^0-9]/g, '');
  if (digitsOnly.length >= 4) {
    return `XXXX-XXXX-${digitsOnly.slice(-4)}`;
  }
  return 'XXXX-XXXX';
}

export function calculateCommissionInr(
  ticketPriceInr: number,
  ratePercent = DEFAULT_AFFILIATE_COMMISSION_RATE,
): number {
  return roundInr((ticketPriceInr * ratePercent) / 100);
}

export function generateShortCode(existingCodes: Set<string>, length = 5): string {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    let code = '';
    const randomSource =
      typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function'
        ? crypto.getRandomValues(new Uint8Array(length))
        : Array.from({ length }, () => Math.floor(Math.random() * 256));
    for (let i = 0; i < length; i += 1) {
      code += BASE62_ALPHABET[randomSource[i] % BASE62_ALPHABET.length];
    }
    if (!existingCodes.has(code)) {
      return code;
    }
  }
  return `G${Date.now().toString(36).slice(-4)}`;
}

export function generateAffiliateId(existingIds: Set<string>): string {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const num = Math.floor(1000 + Math.random() * 8999);
    const candidate = `GK-AFF-${num}`;
    if (!existingIds.has(candidate)) {
      return candidate;
    }
  }
  return `GK-AFF-${String(Date.now()).slice(-4)}`;
}

export function buildShortReferralUrl(origin: string, shortCode: string): string {
  const safeOrigin = (origin || 'https://goppokahini.in').replace(/\/+$/, '');
  return `${safeOrigin}/r/${encodeURIComponent(shortCode)}`;
}

export function computeAffiliateMetrics(account: AffiliateAccount): AffiliateMetricsSummary {
  const conversionRatePercent =
    account.uniqueClicks > 0
      ? Math.round((account.eligibleSalesCount / account.uniqueClicks) * 1000) / 10
      : account.totalClicks > 0
        ? Math.round((account.eligibleSalesCount / account.totalClicks) * 1000) / 10
        : 0;
  return {
    totalClicks: account.totalClicks,
    uniqueClicks: account.uniqueClicks,
    referredCustomers: account.referredCustomers,
    eligibleSalesCount: account.eligibleSalesCount,
    eligibleSalesInr: account.eligibleSalesInr,
    availableEarningsInr: account.availableEarningsInr,
    pendingEarningsInr: account.pendingEarningsInr,
    lifetimeCommissionInr: account.lifetimeCommissionInr,
    conversionRatePercent,
  };
}

export const DEMO_APPROVED_AFFILIATE: AffiliateAccount = {
  id: 'aff_demo_01',
  affiliateId: 'GK-AFF-4092',
  userEmail: 'anirban.demo@example.com',
  fullName: 'অনির্বাণ সেনগুপ্ত',
  email: 'anirban.demo@example.com',
  mobile: '9830012345',
  preferredLanguage: 'bn',
  socialDetails: 'YouTube: @BanglaAudioCorner (14K subs) · Instagram: @bangla.golpo',
  termsAccepted: true,
  termsAcceptedAt: '2026-11-04',
  status: 'approved',
  paymentDetails: {
    method: 'upi',
    upiId: 'anirban.demo@okaxis',
    bank: {
      accountHolder: 'Anirban Sengupta',
      accountNumber: 'XXXX-XXXX-4821',
      ifscCode: 'SBIN0001234',
      bankName: 'State Bank of India',
    },
  },
  appliedAt: '2026-11-04',
  approvedAt: '2026-11-06',
  updatedAt: '2026-12-20',
  totalClicks: 428,
  uniqueClicks: 312,
  referredCustomers: 34,
  totalConversions: 34,
  eligibleSalesCount: 28,
  eligibleSalesInr: 416,
  pendingEarningsInr: 12.15,
  availableEarningsInr: 38.25,
  lifetimeCommissionInr: 62.4,
  paidOutInr: 12.0,
};

export const DEMO_AFFILIATE_ACCOUNTS: AffiliateAccount[] = [
  DEMO_APPROVED_AFFILIATE,
  {
    id: 'aff_demo_02',
    affiliateId: '',
    userEmail: 'rima.demo@example.com',
    fullName: 'রিমা চট্টোপাধ্যায়',
    email: 'rima.demo@example.com',
    mobile: '9874056789',
    preferredLanguage: 'bn',
    socialDetails: 'Facebook Page: রাতের গল্প আড্ডা (8.2K followers)',
    termsAccepted: true,
    termsAcceptedAt: '2026-12-26',
    status: 'pending',
    paymentDetails: {
      method: 'upi',
      upiId: '',
      bank: { accountHolder: '', accountNumber: '', ifscCode: '', bankName: '' },
    },
    appliedAt: '2026-12-26',
    updatedAt: '2026-12-26',
    totalClicks: 0,
    uniqueClicks: 0,
    referredCustomers: 0,
    totalConversions: 0,
    eligibleSalesCount: 0,
    eligibleSalesInr: 0,
    pendingEarningsInr: 0,
    availableEarningsInr: 0,
    lifetimeCommissionInr: 0,
    paidOutInr: 0,
  },
  {
    id: 'aff_demo_07',
    affiliateId: '',
    userEmail: 'arjun.demo@example.com',
    fullName: 'अर्जुन वर्मा',
    email: 'arjun.demo@example.com',
    mobile: '9820033445',
    preferredLanguage: 'hi',
    socialDetails: 'Instagram Reels: @raat.ki.kahaniyan (22K followers)',
    termsAccepted: true,
    termsAcceptedAt: '2026-12-24',
    status: 'under_review',
    paymentDetails: {
      method: 'upi',
      upiId: '',
      bank: { accountHolder: '', accountNumber: '', ifscCode: '', bankName: '' },
    },
    appliedAt: '2026-12-24',
    updatedAt: '2026-12-27',
    totalClicks: 0,
    uniqueClicks: 0,
    referredCustomers: 0,
    totalConversions: 0,
    eligibleSalesCount: 0,
    eligibleSalesInr: 0,
    pendingEarningsInr: 0,
    availableEarningsInr: 0,
    lifetimeCommissionInr: 0,
    paidOutInr: 0,
  },
  {
    id: 'aff_demo_03',
    affiliateId: 'GK-AFF-3187',
    userEmail: 'rohit.demo@example.com',
    fullName: 'रोहित शर्मा',
    email: 'rohit.demo@example.com',
    mobile: '9811099887',
    preferredLanguage: 'hi',
    socialDetails: 'Telegram Channel: Hindi Suspense Tales (6.5K members)',
    termsAccepted: true,
    termsAcceptedAt: '2026-10-18',
    status: 'approved',
    paymentDetails: {
      method: 'bank',
      upiId: '',
      bank: {
        accountHolder: 'Rohit Sharma',
        accountNumber: 'XXXX-XXXX-7104',
        ifscCode: 'HDFC0000412',
        bankName: 'HDFC Bank',
      },
    },
    appliedAt: '2026-10-18',
    approvedAt: '2026-10-20',
    updatedAt: '2026-12-22',
    totalClicks: 612,
    uniqueClicks: 468,
    referredCustomers: 49,
    totalConversions: 49,
    eligibleSalesCount: 41,
    eligibleSalesInr: 589,
    pendingEarningsInr: 18.9,
    availableEarningsInr: 44.45,
    lifetimeCommissionInr: 88.35,
    paidOutInr: 25.0,
  },
  {
    id: 'aff_demo_05',
    affiliateId: 'GK-AFF-2041',
    userEmail: 'subhro.demo@example.com',
    fullName: 'শুভ্রজিৎ দাস',
    email: 'subhro.demo@example.com',
    mobile: '9007044556',
    preferredLanguage: 'bn',
    socialDetails: 'WhatsApp Community Groups',
    termsAccepted: true,
    termsAcceptedAt: '2026-09-12',
    status: 'suspended',
    statusReason: 'Suspicious self-referral activity under review (demo note).',
    paymentDetails: {
      method: 'upi',
      upiId: 'subhro.d@paytm',
      bank: { accountHolder: '', accountNumber: '', ifscCode: '', bankName: '' },
    },
    appliedAt: '2026-09-12',
    approvedAt: '2026-09-14',
    updatedAt: '2026-12-10',
    totalClicks: 94,
    uniqueClicks: 41,
    referredCustomers: 4,
    totalConversions: 4,
    eligibleSalesCount: 3,
    eligibleSalesInr: 27,
    pendingEarningsInr: 0,
    availableEarningsInr: 4.05,
    lifetimeCommissionInr: 4.05,
    paidOutInr: 0,
  },
  {
    id: 'aff_demo_06',
    affiliateId: '',
    userEmail: 'devjyoti.demo@example.com',
    fullName: 'দেবজ্যোতি রায়',
    email: 'devjyoti.demo@example.com',
    mobile: '9433088122',
    preferredLanguage: 'bn',
    socialDetails: '',
    termsAccepted: true,
    termsAcceptedAt: '2026-12-01',
    status: 'rejected',
    statusReason: 'Promotional channel details could not be verified (demo note).',
    paymentDetails: {
      method: 'upi',
      upiId: '',
      bank: { accountHolder: '', accountNumber: '', ifscCode: '', bankName: '' },
    },
    appliedAt: '2026-12-01',
    updatedAt: '2026-12-03',
    totalClicks: 0,
    uniqueClicks: 0,
    referredCustomers: 0,
    totalConversions: 0,
    eligibleSalesCount: 0,
    eligibleSalesInr: 0,
    pendingEarningsInr: 0,
    availableEarningsInr: 0,
    lifetimeCommissionInr: 0,
    paidOutInr: 0,
  },
];

export const DEMO_SHORT_LINKS: AffiliateShortLink[] = [
  {
    id: 'lnk_demo_01',
    affiliateRecordId: 'aff_demo_01',
    affiliateId: 'GK-AFF-4092',
    shortCode: 'A7kP2',
    storyId: 'story_demo_amavasya',
    storyTitleBn: 'অমাবস্যার শেষ ডাক (নমুনা)',
    storyTitleHi: 'अमावस्या की आख़िरी पुकार (नमूना)',
    storyLanguage: 'bn',
    ticketPriceInr: 9,
    createdAt: '2026-11-12',
    totalClicks: 164,
    uniqueClicks: 121,
    eligibleSales: 11,
    status: 'active',
  },
  {
    id: 'lnk_demo_02',
    affiliateRecordId: 'aff_demo_01',
    affiliateId: 'GK-AFF-4092',
    shortCode: 'M9xQ4',
    storyId: 'story_demo_zamindar',
    storyTitleBn: 'জমিদার বাড়ির ছায়া (নমুনা)',
    storyTitleHi: 'ज़मींदार हवेली की छाया (नमूना)',
    storyLanguage: 'bn',
    ticketPriceInr: 15,
    createdAt: '2026-11-24',
    totalClicks: 128,
    uniqueClicks: 96,
    eligibleSales: 8,
    status: 'active',
  },
  {
    id: 'lnk_demo_03',
    affiliateRecordId: 'aff_demo_01',
    affiliateId: 'GK-AFF-4092',
    shortCode: 'T3nV8',
    storyId: 'story_demo_train',
    storyTitleBn: 'শেষ রাতের ট্রেন (নমুনা)',
    storyTitleHi: 'आख़िरी रात की ट्रेन (नमूना)',
    storyLanguage: 'hi',
    ticketPriceInr: 29,
    createdAt: '2026-12-03',
    totalClicks: 92,
    uniqueClicks: 65,
    eligibleSales: 6,
    status: 'active',
  },
  {
    id: 'lnk_demo_04',
    affiliateRecordId: 'aff_demo_03',
    affiliateId: 'GK-AFF-3187',
    shortCode: 'R5wK7',
    storyId: 'story_demo_train',
    storyTitleBn: 'শেষ রাতের ট্রেন (নমুনা)',
    storyTitleHi: 'आख़िरी रात की ट्रेन (नमूना)',
    storyLanguage: 'hi',
    ticketPriceInr: 29,
    createdAt: '2026-11-08',
    totalClicks: 340,
    uniqueClicks: 256,
    eligibleSales: 23,
    status: 'active',
  },
  {
    id: 'lnk_demo_05',
    affiliateRecordId: 'aff_demo_03',
    affiliateId: 'GK-AFF-3187',
    shortCode: 'H8pL3',
    storyId: 'story_demo_salbon',
    storyTitleBn: 'শালবনের লণ্ঠন (নমুনা)',
    storyTitleHi: 'सालवन की लालटेन (नमूना)',
    storyLanguage: 'bn',
    ticketPriceInr: 19,
    createdAt: '2026-11-29',
    totalClicks: 272,
    uniqueClicks: 212,
    eligibleSales: 18,
    status: 'active',
  },
];

export const DEMO_COMMISSIONS: AffiliateCommissionRecord[] = [
  {
    id: 'com_demo_101',
    affiliateRecordId: 'aff_demo_01',
    storyId: 'story_demo_amavasya',
    storyTitleBn: 'অমাবস্যার শেষ ডাক (নমুনা)',
    storyTitleHi: 'अमावस्या की आख़िरी पुकार (नमूना)',
    orderRef: 'DEMO-ORD-8401',
    customerLabel: 'নতুন গ্রাহক #8401',
    ticketPriceInr: 9,
    commissionRatePercent: 15,
    commissionAmountInr: calculateCommissionInr(9, 15),
    transactionDate: '2026-12-27',
    commissionStatus: 'available',
    refundStatus: 'none',
  },
  {
    id: 'com_demo_102',
    affiliateRecordId: 'aff_demo_01',
    storyId: 'story_demo_zamindar',
    storyTitleBn: 'জমিদার বাড়ির ছায়া (নমুনা)',
    storyTitleHi: 'ज़मींदार हवेली की छाया (नमूना)',
    orderRef: 'DEMO-ORD-8389',
    customerLabel: 'নতুন গ্রাহক #8389',
    ticketPriceInr: 15,
    commissionRatePercent: 15,
    commissionAmountInr: calculateCommissionInr(15, 15),
    transactionDate: '2026-12-25',
    commissionStatus: 'available',
    refundStatus: 'none',
  },
  {
    id: 'com_demo_103',
    affiliateRecordId: 'aff_demo_01',
    storyId: 'story_demo_train',
    storyTitleBn: 'শেষ রাতের ট্রেন (নমুনা)',
    storyTitleHi: 'आख़िरी रात की ट्रेन (नमूना)',
    orderRef: 'DEMO-ORD-8354',
    customerLabel: 'নতুন গ্রাহক #8354',
    ticketPriceInr: 29,
    commissionRatePercent: 15,
    commissionAmountInr: calculateCommissionInr(29, 15),
    transactionDate: '2026-12-24',
    commissionStatus: 'pending',
    refundStatus: 'none',
  },
  {
    id: 'com_demo_104',
    affiliateRecordId: 'aff_demo_01',
    storyId: 'story_demo_salbon',
    storyTitleBn: 'শালবনের লণ্ঠন (নমুনা)',
    storyTitleHi: 'सालवन की लालटेन (नमूना)',
    orderRef: 'DEMO-ORD-8312',
    customerLabel: 'নতুন গ্রাহক #8312',
    ticketPriceInr: 19,
    commissionRatePercent: 15,
    commissionAmountInr: calculateCommissionInr(19, 15),
    transactionDate: '2026-12-21',
    commissionStatus: 'approved',
    refundStatus: 'none',
  },
  {
    id: 'com_demo_105',
    affiliateRecordId: 'aff_demo_01',
    storyId: 'story_demo_mandir',
    storyTitleBn: 'পোড়ামাটির মন্দির (নমুনা)',
    storyTitleHi: 'टेराकोटा मंदिर का रहस्य (नमूना)',
    orderRef: 'DEMO-ORD-8290',
    customerLabel: 'নতুন গ্রাহক #8290',
    ticketPriceInr: 15,
    commissionRatePercent: 15,
    commissionAmountInr: calculateCommissionInr(15, 15),
    transactionDate: '2026-12-18',
    commissionStatus: 'reversed',
    refundStatus: 'reversed',
  },
  {
    id: 'com_demo_106',
    affiliateRecordId: 'aff_demo_03',
    storyId: 'story_demo_train',
    storyTitleBn: 'শেষ রাতের ট্রেন (নমুনা)',
    storyTitleHi: 'आख़िरी रात की ट्रेन (नमूना)',
    orderRef: 'DEMO-ORD-8244',
    customerLabel: 'नया ग्राहक #8244',
    ticketPriceInr: 29,
    commissionRatePercent: 15,
    commissionAmountInr: calculateCommissionInr(29, 15),
    transactionDate: '2026-12-14',
    commissionStatus: 'available',
    refundStatus: 'none',
  },
];

export const DEMO_WITHDRAWALS: AffiliateWithdrawalRecord[] = [
  {
    id: 'wd_demo_501',
    affiliateRecordId: 'aff_demo_01',
    affiliateId: 'GK-AFF-4092',
    affiliateName: 'অনির্বাণ সেনগুপ্ত',
    amountInr: 12.0,
    paymentMethod: 'upi',
    destinationSummary: 'anirban.demo@okaxis',
    requestedAt: '2026-12-12',
    processedAt: '2026-12-14',
    status: 'paid',
  },
  {
    id: 'wd_demo_502',
    affiliateRecordId: 'aff_demo_01',
    affiliateId: 'GK-AFF-4092',
    affiliateName: 'অনির্বাণ সেনগুপ্ত',
    amountInr: 8.5,
    paymentMethod: 'upi',
    destinationSummary: 'anirban.demo@okaxis',
    requestedAt: '2026-12-23',
    status: 'under_review',
  },
  {
    id: 'wd_demo_503',
    affiliateRecordId: 'aff_demo_03',
    affiliateId: 'GK-AFF-3187',
    affiliateName: 'रोहित शर्मा',
    amountInr: 20.0,
    paymentMethod: 'bank',
    destinationSummary: 'HDFC Bank · XXXX-7104',
    requestedAt: '2026-12-26',
    status: 'pending',
  },
  {
    id: 'wd_demo_504',
    affiliateRecordId: 'aff_demo_01',
    affiliateId: 'GK-AFF-4092',
    affiliateName: 'অনির্বাণ সেনগুপ্ত',
    amountInr: 6.0,
    paymentMethod: 'upi',
    destinationSummary: 'anirban-old@ybl',
    requestedAt: '2026-11-29',
    processedAt: '2026-11-30',
    status: 'rejected',
  },
];

export const DEMO_ACTIVITY: AffiliateActivityItem[] = [
  {
    id: 'act_01',
    type: 'conversion',
    titleBn: 'নতুন যোগ্য স্টোরি টিকিট বিক্রয় (ডেমো)',
    titleHi: 'नई पात्र स्टोरी टिकट बिक्री (डेमो)',
    detailBn: 'অমাবস্যার শেষ ডাক · ₹9 টিকিট · ১৫% কমিশন',
    detailHi: 'अमावस्या की आख़िरी पुकार · ₹9 टिकट · 15% कमीशन',
    amountLabel: '+₹1.35',
    timestamp: '2026-12-27',
  },
  {
    id: 'act_02',
    type: 'link',
    titleBn: 'শর্ট লিংকে নতুন ইউনিক ক্লিক (ডেমো)',
    titleHi: 'शॉर्ट लिंक पर नए यूनिक क्लिक (डेमो)',
    detailBn: '/r/M9xQ4 · জমিদার বাড়ির ছায়া · ১৪টি নতুন ইউনিক ভিজিট',
    detailHi: '/r/M9xQ4 · ज़मींदार हवेली की छाया · 14 नए यूनिक विज़िट',
    timestamp: '2026-12-26',
  },
  {
    id: 'act_03',
    type: 'withdrawal',
    titleBn: 'উত্তোলন অনুরোধ পর্যালোচনায় (ডেমো)',
    titleHi: 'निकासी अनुरोध समीक्षाधीन (डेमो)',
    detailBn: 'wd_demo_502 · UPI · অ্যাডমিন যাচাই চলছে',
    detailHi: 'wd_demo_502 · UPI · एडमिन सत्यापन जारी',
    amountLabel: '₹8.50',
    timestamp: '2026-12-23',
  },
  {
    id: 'act_04',
    type: 'reversal',
    titleBn: 'রিফান্ডের কারণে কমিশন রিভার্সড (ডেমো)',
    titleHi: 'रिफ़ंड के कारण कमीशन रिवर्सड (डेमो)',
    detailBn: 'পোড়ামাটির মন্দির · DEMO-ORD-8290',
    detailHi: 'टेराकोटा मंदिर का रहस्य · DEMO-ORD-8290',
    amountLabel: '-₹2.25',
    timestamp: '2026-12-18',
  },
];

export const FALLBACK_STORY_CATALOG_CHOICES: Array<{
  id: string;
  titleBn: string;
  titleHi: string;
  language: 'bn' | 'hi';
  ticketPriceInr: number;
}> = [
  {
    id: 'story_demo_amavasya',
    titleBn: 'অমাবস্যার শেষ ডাক (নমুনা)',
    titleHi: 'अमावस्या की आख़िरी पुकार (नमूना)',
    language: 'bn',
    ticketPriceInr: 9,
  },
  {
    id: 'story_demo_zamindar',
    titleBn: 'জমিদার বাড়ির ছায়া (নমুনা)',
    titleHi: 'ज़मींदार हवेली की छाया (नमूना)',
    language: 'bn',
    ticketPriceInr: 15,
  },
  {
    id: 'story_demo_train',
    titleBn: 'শেষ রাতের ট্রেন (নমুনা)',
    titleHi: 'आख़िरी रात की ट्रेन (नमूना)',
    language: 'hi',
    ticketPriceInr: 29,
  },
  {
    id: 'story_demo_salbon',
    titleBn: 'শালবনের লণ্ঠন (নমুনা)',
    titleHi: 'सालवन की लालटेन (नमूना)',
    language: 'bn',
    ticketPriceInr: 19,
  },
  {
    id: 'story_demo_mandir',
    titleBn: 'পোড়ামাটির মন্দির (নমুনা)',
    titleHi: 'टेराकोटा मंदिर का रहस्य (नमूना)',
    language: 'bn',
    ticketPriceInr: 15,
  },
];

export function getPublishedStoryChoices(stories: StoryItem[]) {
  const realPaid = stories
    .filter((s) => s.publicationStatus === 'published' && (s.ticketPriceInr || 0) > 0)
    .map((s) => ({
      id: s.id,
      titleBn: s.title,
      titleHi: s.title,
      language: s.language,
      ticketPriceInr: s.ticketPriceInr || 9,
    }));

  if (realPaid.length > 0) return realPaid;
  return FALLBACK_STORY_CATALOG_CHOICES;
}
