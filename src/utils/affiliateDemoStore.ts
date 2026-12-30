import {
  DEFAULT_AFFILIATE_SETTINGS,
  DEMO_AFFILIATE_ACCOUNTS,
  DEMO_COMMISSIONS,
  DEMO_SHORT_LINKS,
  DEMO_WITHDRAWALS,
  generateAffiliateId,
  generateShortCode,
  roundInr,
} from '../data/affiliateDemoData';
import type {
  AffiliateAccount,
  AffiliateCommissionRecord,
  AffiliateSettings,
  AffiliateShortLink,
  AffiliateStatus,
  AffiliateWithdrawalRecord,
  WithdrawalStatus,
} from '../types/affiliate';

export interface AffiliateDemoStoreState {
  affiliates: AffiliateAccount[];
  shortLinks: AffiliateShortLink[];
  commissions: AffiliateCommissionRecord[];
  withdrawals: AffiliateWithdrawalRecord[];
  settings: AffiliateSettings;
}

const STORAGE_KEY = 'goppo_kahini_affiliate_demo_v2';
const SYNC_EVENT = 'gk:affiliate-demo-updated';

function getDefaultState(): AffiliateDemoStoreState {
  return {
    affiliates: DEMO_AFFILIATE_ACCOUNTS.map((a) => ({ ...a, paymentDetails: { ...a.paymentDetails, bank: { ...a.paymentDetails.bank } } })),
    shortLinks: DEMO_SHORT_LINKS.map((l) => ({ ...l })),
    commissions: DEMO_COMMISSIONS.map((c) => ({ ...c })),
    withdrawals: DEMO_WITHDRAWALS.map((w) => ({ ...w })),
    settings: { ...DEFAULT_AFFILIATE_SETTINGS },
  };
}

export function loadAffiliateDemoStore(): AffiliateDemoStoreState {
  if (typeof window === 'undefined') return getDefaultState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultState();
    const parsed = JSON.parse(raw) as Partial<AffiliateDemoStoreState>;
    if (!Array.isArray(parsed.affiliates) || !Array.isArray(parsed.shortLinks)) {
      return getDefaultState();
    }
    return {
      affiliates: parsed.affiliates,
      shortLinks: parsed.shortLinks,
      commissions: Array.isArray(parsed.commissions) ? parsed.commissions : DEMO_COMMISSIONS,
      withdrawals: Array.isArray(parsed.withdrawals) ? parsed.withdrawals : DEMO_WITHDRAWALS,
      settings: {
        commissionRatePercent:
          typeof parsed.settings?.commissionRatePercent === 'number'
            ? parsed.settings.commissionRatePercent
            : DEFAULT_AFFILIATE_SETTINGS.commissionRatePercent,
        minWithdrawalInr:
          typeof parsed.settings?.minWithdrawalInr === 'number'
            ? parsed.settings.minWithdrawalInr
            : null,
        commissionClearanceDays:
          typeof parsed.settings?.commissionClearanceDays === 'number' &&
          parsed.settings.commissionClearanceDays > 0
            ? Math.floor(parsed.settings.commissionClearanceDays)
            : null,
      },
    };
  } catch {
    return getDefaultState();
  }
}

export function saveAffiliateDemoStore(next: AffiliateDemoStoreState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT));
  } catch {
    // Ignore storage quota errors in restricted preview browsers
  }
}

export function subscribeAffiliateDemoStore(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener(SYNC_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(SYNC_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

export function resetAffiliateDemoStore(): AffiliateDemoStoreState {
  const fresh = getDefaultState();
  saveAffiliateDemoStore(fresh);
  return fresh;
}

export function upsertApplicationInStore(
  application: Omit<AffiliateAccount, 'id' | 'affiliateId' | 'totalClicks' | 'uniqueClicks' | 'referredCustomers' | 'totalConversions' | 'eligibleSalesCount' | 'eligibleSalesInr' | 'pendingEarningsInr' | 'availableEarningsInr' | 'lifetimeCommissionInr' | 'paidOutInr'>,
  existingRecordId?: string,
): AffiliateAccount {
  const state = loadAffiliateDemoStore();
  const existing = existingRecordId
    ? state.affiliates.find((a) => a.id === existingRecordId)
    : state.affiliates.find((a) => a.userEmail.toLowerCase() === application.userEmail.toLowerCase());

  if (existing) {
    const updated: AffiliateAccount = {
      ...existing,
      ...application,
      status:
        existing.status === 'approved' || existing.status === 'suspended'
          ? existing.status
          : application.status,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    const nextAffiliates = state.affiliates.map((a) => (a.id === existing.id ? updated : a));
    saveAffiliateDemoStore({ ...state, affiliates: nextAffiliates });
    return updated;
  }

  const created: AffiliateAccount = {
    ...application,
    id: `aff_local_${Date.now()}`,
    affiliateId: '', // NEVER assigned until Admin approves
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
  };
  saveAffiliateDemoStore({ ...state, affiliates: [created, ...state.affiliates] });
  return created;
}

export function updateAffiliateStatusInStore(
  recordId: string,
  nextStatus: AffiliateStatus,
  reason?: string,
): AffiliateDemoStoreState {
  const state = loadAffiliateDemoStore();
  const existingIds = new Set(state.affiliates.map((a) => a.affiliateId).filter(Boolean));
  const today = new Date().toISOString().slice(0, 10);

  const affiliates = state.affiliates.map((a) => {
    if (a.id !== recordId) return a;
    const shouldAssignId = nextStatus === 'approved' && !a.affiliateId;
    return {
      ...a,
      status: nextStatus,
      affiliateId: shouldAssignId ? generateAffiliateId(existingIds) : a.affiliateId,
      approvedAt: nextStatus === 'approved' && !a.approvedAt ? today : a.approvedAt,
      statusReason: reason !== undefined ? reason : nextStatus === 'approved' ? '' : a.statusReason,
      updatedAt: today,
    };
  });

  const next = { ...state, affiliates };
  saveAffiliateDemoStore(next);
  return next;
}

export function updateAffiliateProfileInStore(
  recordId: string,
  patch: Pick<AffiliateAccount, 'fullName' | 'mobile' | 'preferredLanguage' | 'socialDetails' | 'paymentDetails'>,
): AffiliateDemoStoreState {
  const state = loadAffiliateDemoStore();
  const today = new Date().toISOString().slice(0, 10);
  const affiliates = state.affiliates.map((a) =>
    a.id === recordId ? { ...a, ...patch, updatedAt: today } : a,
  );
  const next = { ...state, affiliates };
  saveAffiliateDemoStore(next);
  return next;
}

export function createShortLinkInStore(
  affiliate: AffiliateAccount,
  story: {
    id: string;
    titleBn: string;
    titleHi: string;
    language: 'bn' | 'hi';
    ticketPriceInr: number;
  },
): { link: AffiliateShortLink; created: boolean } {
  const state = loadAffiliateDemoStore();
  const existing = state.shortLinks.find(
    (l) => l.affiliateRecordId === affiliate.id && l.storyId === story.id,
  );
  if (existing) {
    return { link: existing, created: false };
  }

  const existingCodes = new Set(state.shortLinks.map((l) => l.shortCode));
  const newLink: AffiliateShortLink = {
    id: `lnk_${Date.now()}`,
    affiliateRecordId: affiliate.id,
    affiliateId: affiliate.affiliateId,
    shortCode: generateShortCode(existingCodes, 5),
    storyId: story.id,
    storyTitleBn: story.titleBn,
    storyTitleHi: story.titleHi,
    storyLanguage: story.language,
    ticketPriceInr: story.ticketPriceInr,
    createdAt: new Date().toISOString().slice(0, 10),
    totalClicks: 0,
    uniqueClicks: 0,
    eligibleSales: 0,
    status: 'active',
  };

  saveAffiliateDemoStore({ ...state, shortLinks: [newLink, ...state.shortLinks] });
  return { link: newLink, created: true };
}

export function submitWithdrawalInStore(
  record: Omit<AffiliateWithdrawalRecord, 'id' | 'requestedAt' | 'status'>,
): AffiliateDemoStoreState {
  const state = loadAffiliateDemoStore();
  const today = new Date().toISOString().slice(0, 10);
  const created: AffiliateWithdrawalRecord = {
    ...record,
    id: `wd_demo_${Math.floor(600 + Math.random() * 399)}`,
    requestedAt: today,
    status: 'pending',
  };
  const affiliates = state.affiliates.map((a) =>
    a.id === record.affiliateRecordId
      ? { ...a, availableEarningsInr: Math.max(0, roundInr(a.availableEarningsInr - record.amountInr)) }
      : a,
  );
  const next = { ...state, affiliates, withdrawals: [created, ...state.withdrawals] };
  saveAffiliateDemoStore(next);
  return next;
}

export function updateWithdrawalStatusInStore(
  withdrawalId: string,
  nextStatus: WithdrawalStatus,
): AffiliateDemoStoreState {
  const state = loadAffiliateDemoStore();
  const target = state.withdrawals.find((w) => w.id === withdrawalId);
  if (!target) return state;
  const today = new Date().toISOString().slice(0, 10);

  const withdrawals = state.withdrawals.map((w) =>
    w.id === withdrawalId ? { ...w, status: nextStatus, processedAt: today } : w,
  );

  let affiliates = state.affiliates;
  if (nextStatus === 'paid' && target.status !== 'paid') {
    affiliates = state.affiliates.map((a) =>
      a.id === target.affiliateRecordId
        ? { ...a, paidOutInr: roundInr(a.paidOutInr + target.amountInr), updatedAt: today }
        : a,
    );
  }
  if (nextStatus === 'rejected' && target.status !== 'rejected' && target.status !== 'paid') {
    affiliates = state.affiliates.map((a) =>
      a.id === target.affiliateRecordId
        ? { ...a, availableEarningsInr: roundInr(a.availableEarningsInr + target.amountInr), updatedAt: today }
        : a,
    );
  }

  const next = { ...state, affiliates, withdrawals };
  saveAffiliateDemoStore(next);
  return next;
}

export function updateAffiliateSettingsInStore(
  patch: Partial<AffiliateSettings>,
): AffiliateDemoStoreState {
  const state = loadAffiliateDemoStore();
  const next = {
    ...state,
    settings: {
      ...state.settings,
      ...patch,
    },
  };
  saveAffiliateDemoStore(next);
  return next;
}
