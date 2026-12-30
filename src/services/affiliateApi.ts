import type {
  AffiliateAccount,
  AffiliateCommissionRecord,
  AffiliatePaymentDetails,
  AffiliatePaymentMethod,
  AffiliateSettings,
  AffiliateShortLink,
  AffiliateStatus,
  AffiliateWithdrawalRecord,
  CommissionStatus,
  RefundReversalStatus,
  WithdrawalStatus,
} from '../types/affiliate';
import type { Language, StoryItem } from '../types/content';

/* -------------------------------------------------------------------------- */
/* Backend response shapes (subset of server/affiliateTypes.ts)               */
/* -------------------------------------------------------------------------- */

interface BackendApplication {
  id: string;
  userId: string;
  displayName: string;
  email: string;
  phone?: string;
  preferredLanguage?: Language;
  socialDetails?: string;
  status: 'pending' | 'under_review' | 'approved' | 'rejected' | 'suspended';
  termsAccepted: boolean;
  termsAcceptedAt?: string;
  createdAt: string;
  updatedAt?: string;
  rejectionReason?: string;
  reviewNotes?: string;
}

interface BackendAffiliate {
  affiliateId: string;
  userId: string;
  displayName: string;
  email: string;
  status: 'active' | 'suspended' | 'inactive';
  applicationId?: string;
  commissionRate?: number;
  createdAt?: string;
  updatedAt?: string;
  approvedAt?: string;
  phone?: string;
  preferredLanguage?: Language;
  socialDetails?: string;
  totalClicks?: number;
  totalSales?: number;
  totalCommissionEarned?: number;
  totalCommissionPending?: number;
  totalCommissionAvailable?: number;
  totalWithdrawn?: number;
}

interface BackendLink {
  id: string;
  affiliateId: string;
  storyId: string;
  shortCode: string;
  status: 'active' | 'inactive' | 'suspended';
  createdAt: string;
  clicks?: number;
  uniqueClicks?: number;
  conversions?: number;
  shortUrl?: string;
  storyTitle?: string;
}

interface BackendCommission {
  id: string;
  affiliateId: string;
  customerId?: string;
  storyId: string;
  orderId?: string;
  ticketPrice?: number;
  commissionRate?: number;
  commissionAmount?: number;
  status?: string;
  createdAt: string;
  reversedAt?: string;
  refundStatus?: string;
  storyTitle?: string;
}

interface BackendWithdrawal {
  id: string;
  affiliateId: string;
  amount: number;
  payoutMethod?: 'upi' | 'bank_transfer';
  upiId?: string;
  bankDetails?: {
    accountHolderName?: string;
    accountNumber?: string;
    ifscCode?: string;
    bankName?: string;
  };
  status: string;
  requestedAt: string;
  updatedAt?: string;
  rejectionReason?: string;
  reviewNotes?: string;
  paymentReference?: string;
}

interface BackendPaymentDetails {
  payoutMethod?: 'upi' | 'bank_transfer';
  upiId?: string;
  bankDetails?: {
    accountHolderName?: string;
    accountNumber?: string;
    ifscCode?: string;
    bankName?: string;
  };
}

interface BackendSettings {
  commissionRate?: number;
  minimumWithdrawalAmount?: number | null;
  commissionClearanceDays?: number | null;
}

interface BackendDashboard {
  affiliate: BackendAffiliate;
  stats?: {
    totalEarnings?: number;
    pendingCommission?: number;
    availableBalance?: number;
    successfulSales?: number;
    totalClicks?: number;
    conversionRate?: number;
  };
  commissions?: BackendCommission[];
  withdrawals?: BackendWithdrawal[];
  links?: BackendLink[];
  settings?: BackendSettings;
}

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

/* -------------------------------------------------------------------------- */
/* Generic request helper                                                     */
/* -------------------------------------------------------------------------- */

async function apiRequest<T>(
  path: string,
  options: { token?: string | null; method?: string; body?: unknown } = {},
): Promise<ApiResult<T>> {
  const { token, method = 'GET', body } = options;
  try {
    const res = await fetch(path, {
      method,
      cache: 'no-store',
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? ((await res.json().catch(() => null)) as T | null)
      : null;
    if (!res.ok) {
      const errObj = data as { error?: string } | null;
      return {
        ok: false,
        status: res.status,
        data,
        error: errObj?.error || `Request failed (HTTP ${res.status}).`,
      };
    }
    return { ok: true, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'Network error.',
    };
  }
}

/* -------------------------------------------------------------------------- */
/* Display helpers and mappers                                                */
/* -------------------------------------------------------------------------- */

function round2(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function dateLabel(value?: string): string {
  if (!value) return '';
  return String(value).slice(0, 10);
}

function maskSensitive(value: string): string {
  if (!value) return '';
  if (value.length <= 4) return '****';
  return `${value.slice(0, 2)}****${value.slice(-2)}`;
}

function maskBankAccount(value: string): string {
  const digits = (value || '').replace(/[^0-9]/g, '');
  if (digits.length >= 4) return `XXXX-XXXX-${digits.slice(-4)}`;
  return value || '';
}

function storyTitle(stories: StoryItem[], storyId: string, fallback?: string): string {
  const story = stories.find((s) => s.id === storyId);
  return story?.title || fallback || storyId;
}

function storyPrice(stories: StoryItem[], storyId: string): number {
  return stories.find((s) => s.id === storyId)?.ticketPriceInr ?? 0;
}

export function emptyAffiliateSettings(): AffiliateSettings {
  return { commissionRatePercent: 15, minWithdrawalInr: null, commissionClearanceDays: null };
}

export function emptyAffiliatePaymentDetails(): AffiliatePaymentDetails {
  return {
    method: 'upi',
    upiId: '',
    bank: { accountHolder: '', accountNumber: '', ifscCode: '', bankName: '' },
  };
}

function mapSettings(raw?: BackendSettings | null): AffiliateSettings {
  const fallback = emptyAffiliateSettings();
  if (!raw) return fallback;
  return {
    commissionRatePercent:
      typeof raw.commissionRate === 'number' ? raw.commissionRate : fallback.commissionRatePercent,
    minWithdrawalInr:
      typeof raw.minimumWithdrawalAmount === 'number' ? raw.minimumWithdrawalAmount : null,
    commissionClearanceDays:
      typeof raw.commissionClearanceDays === 'number' && raw.commissionClearanceDays > 0
        ? Math.floor(raw.commissionClearanceDays)
        : null,
  };
}

function mapApplicationStatus(status?: string): AffiliateStatus {
  if (
    status === 'pending' ||
    status === 'under_review' ||
    status === 'approved' ||
    status === 'rejected' ||
    status === 'suspended'
  ) {
    return status;
  }
  return 'pending';
}

function mapAffiliateStatus(affiliate?: BackendAffiliate): AffiliateStatus | null {
  if (!affiliate) return null;
  if (affiliate.status === 'active') return 'approved';
  if (affiliate.status === 'suspended' || affiliate.status === 'inactive') return 'suspended';
  return null;
}

function mapCommissionStatus(status?: string): CommissionStatus {
  if (status === 'pending') return 'pending';
  if (status === 'reversed') return 'reversed';
  if (status === 'approved') return 'approved';
  if (status === 'available' || status === 'paid') return 'available';
  return 'pending';
}

function mapWithdrawalStatus(status?: string): WithdrawalStatus {
  if (status === 'under_review' || status === 'processing') return 'under_review';
  if (status === 'approved' || status === 'rejected' || status === 'paid') return status;
  return 'pending';
}

export function mapPaymentDetails(raw?: BackendPaymentDetails | null): AffiliatePaymentDetails {
  if (!raw) return emptyAffiliatePaymentDetails();
  return {
    method: raw.payoutMethod === 'bank_transfer' ? 'bank' : 'upi',
    upiId: raw.upiId || '',
    bank: {
      accountHolder: raw.bankDetails?.accountHolderName || '',
      accountNumber: raw.bankDetails?.accountNumber || '',
      ifscCode: raw.bankDetails?.ifscCode || '',
      bankName: raw.bankDetails?.bankName || '',
    },
  };
}

export function mapBackendLink(link: BackendLink, stories: StoryItem[]): AffiliateShortLink {
  const title = storyTitle(stories, link.storyId, link.storyTitle);
  return {
    id: link.id,
    affiliateRecordId: link.affiliateId,
    affiliateId: link.affiliateId,
    shortCode: link.shortCode,
    storyId: link.storyId,
    storyTitleBn: title,
    storyTitleHi: title,
    storyLanguage: 'bn',
    ticketPriceInr: storyPrice(stories, link.storyId),
    createdAt: dateLabel(link.createdAt),
    totalClicks: link.clicks || 0,
    uniqueClicks: link.uniqueClicks || 0,
    eligibleSales: link.conversions || 0,
    status: link.status === 'active' ? 'active' : 'paused',
  };
}

export function mapBackendCommission(
  commission: BackendCommission,
  stories: StoryItem[],
): AffiliateCommissionRecord {
  const title = storyTitle(stories, commission.storyId, commission.storyTitle);
  const isReversed = commission.status === 'reversed';
  const refundStatus: RefundReversalStatus = isReversed ? 'reversed' : 'none';
  return {
    id: commission.id,
    affiliateRecordId: commission.affiliateId,
    storyId: commission.storyId,
    storyTitleBn: title,
    storyTitleHi: title,
    orderRef: commission.orderId || '',
    customerLabel: '',
    ticketPriceInr: round2(commission.ticketPrice || 0),
    commissionRatePercent: commission.commissionRate || 0,
    commissionAmountInr: round2(commission.commissionAmount || 0),
    transactionDate: dateLabel(commission.createdAt),
    commissionStatus: mapCommissionStatus(commission.status),
    refundStatus,
  };
}

export function mapBackendWithdrawal(
  withdrawal: BackendWithdrawal,
  affiliateName = '',
): AffiliateWithdrawalRecord {
  const paymentMethod: AffiliatePaymentMethod =
    withdrawal.payoutMethod === 'bank_transfer' ? 'bank' : 'upi';
  let destinationSummary = '';
  if (paymentMethod === 'upi') {
    destinationSummary = withdrawal.upiId ? maskSensitive(withdrawal.upiId) : '';
  } else {
    const bank = withdrawal.bankDetails;
    if (bank?.accountNumber) {
      destinationSummary = `${bank.bankName || ''} · ${maskBankAccount(bank.accountNumber)}`.trim();
    }
  }
  return {
    id: withdrawal.id,
    affiliateRecordId: withdrawal.affiliateId,
    affiliateId: withdrawal.affiliateId,
    affiliateName,
    amountInr: round2(withdrawal.amount),
    paymentMethod,
    destinationSummary,
    requestedAt: dateLabel(withdrawal.requestedAt),
    processedAt: dateLabel(withdrawal.updatedAt),
    status: mapWithdrawalStatus(withdrawal.status),
    adminNote: withdrawal.rejectionReason || withdrawal.reviewNotes || undefined,
  };
}

function computeMetricsFromRecords(
  commissions: BackendCommission[],
  withdrawals: BackendWithdrawal[],
  affiliate?: BackendAffiliate,
) {
  const nonReversed = commissions.filter((c) => c.status !== 'reversed');
  const pending = commissions
    .filter((c) => c.status === 'pending')
    .reduce((sum, c) => sum + Number(c.commissionAmount || 0), 0);
  const availableCommissions = commissions
    .filter((c) => c.status === 'available')
    .reduce((sum, c) => sum + Number(c.commissionAmount || 0), 0);
  const reserved = withdrawals
    .filter(
      (w) =>
        w.status === 'pending' ||
        w.status === 'approved' ||
        w.status === 'processing' ||
        w.status === 'paid',
    )
    .reduce((sum, w) => sum + Number(w.amount || 0), 0);
  const paidOut = withdrawals
    .filter((w) => w.status === 'paid')
    .reduce((sum, w) => sum + Number(w.amount || 0), 0);
  const lifetime = nonReversed.reduce((sum, c) => sum + Number(c.commissionAmount || 0), 0);
  const eligibleSalesInr = nonReversed.reduce((sum, c) => sum + Number(c.ticketPrice || 0), 0);
  const customers = new Set(nonReversed.map((c) => c.customerId).filter(Boolean));
  return {
    totalClicks: affiliate?.totalClicks || 0,
    referredCustomers: customers.size || nonReversed.length,
    totalConversions: nonReversed.length,
    eligibleSalesCount: nonReversed.length,
    eligibleSalesInr: round2(eligibleSalesInr),
    pendingEarningsInr: round2(pending),
    availableEarningsInr: round2(Math.max(0, availableCommissions - reserved)),
    lifetimeCommissionInr: round2(lifetime),
    paidOutInr: round2(paidOut),
  };
}

function buildAccount(params: {
  application?: BackendApplication | null;
  affiliate?: BackendAffiliate | null;
  commissions?: BackendCommission[];
  withdrawals?: BackendWithdrawal[];
  links?: BackendLink[];
  paymentDetails?: AffiliatePaymentDetails;
  dashboardStats?: BackendDashboard['stats'];
}): AffiliateAccount {
  const { application, affiliate, commissions = [], withdrawals = [], links = [] } = params;
  const computed = computeMetricsFromRecords(commissions, withdrawals, affiliate || undefined);
  const affStatus = mapAffiliateStatus(affiliate || undefined);
  const status = affStatus || mapApplicationStatus(application?.status);
  const uniqueClicks = links.reduce((sum, l) => sum + Number(l.uniqueClicks || 0), 0);
  const stats = params.dashboardStats;
  return {
    id: application?.id || affiliate?.applicationId || affiliate?.affiliateId || '',
    affiliateId: affiliate?.affiliateId || '',
    userEmail: affiliate?.email || application?.email || '',
    fullName: affiliate?.displayName || application?.displayName || '',
    email: affiliate?.email || application?.email || '',
    mobile: application?.phone || affiliate?.phone || '',
    preferredLanguage: application?.preferredLanguage || affiliate?.preferredLanguage || 'bn',
    socialDetails: application?.socialDetails || affiliate?.socialDetails || '',
    termsAccepted: application?.termsAccepted ?? true,
    termsAcceptedAt: dateLabel(application?.termsAcceptedAt),
    status,
    statusReason: application?.rejectionReason || application?.reviewNotes || '',
    paymentDetails: params.paymentDetails || emptyAffiliatePaymentDetails(),
    appliedAt: dateLabel(application?.createdAt || affiliate?.createdAt),
    approvedAt: dateLabel(affiliate?.approvedAt),
    updatedAt: dateLabel(affiliate?.updatedAt || application?.updatedAt),
    totalClicks: stats?.totalClicks ?? computed.totalClicks,
    uniqueClicks: uniqueClicks || computed.totalClicks,
    referredCustomers: computed.referredCustomers,
    totalConversions: stats?.successfulSales ?? computed.totalConversions,
    eligibleSalesCount: stats?.successfulSales ?? computed.eligibleSalesCount,
    eligibleSalesInr: computed.eligibleSalesInr,
    pendingEarningsInr: round2(
      typeof stats?.pendingCommission === 'number' ? stats.pendingCommission : computed.pendingEarningsInr,
    ),
    availableEarningsInr: computed.availableEarningsInr,
    lifetimeCommissionInr: round2(
      typeof stats?.totalEarnings === 'number' ? stats.totalEarnings : computed.lifetimeCommissionInr,
    ),
    paidOutInr: computed.paidOutInr,
  };
}

/* -------------------------------------------------------------------------- */
/* Portal data                                                                */
/* -------------------------------------------------------------------------- */

export interface AffiliatePortalData {
  account: AffiliateAccount | null;
  links: AffiliateShortLink[];
  commissions: AffiliateCommissionRecord[];
  withdrawals: AffiliateWithdrawalRecord[];
  settings: AffiliateSettings;
}

export async function fetchAffiliatePortalData(params: {
  token: string | null;
  stories: StoryItem[];
}): Promise<{ data: AffiliatePortalData; error: string | null }> {
  const { token, stories } = params;
  const settingsRes = await apiRequest<BackendSettings>('/api/affiliate/settings');
  let settings = mapSettings(settingsRes.ok ? settingsRes.data : null);

  const empty: AffiliatePortalData = {
    account: null,
    links: [],
    commissions: [],
    withdrawals: [],
    settings,
  };

  if (!token) return { data: empty, error: null };

  const appRes = await apiRequest<{
    application: BackendApplication | null;
    affiliate: BackendAffiliate | null;
  }>('/api/affiliate/application', { token });

  if (!appRes.ok) {
    return {
      data: empty,
      error: appRes.status === 401 ? null : appRes.error || 'Could not load application status.',
    };
  }

  const application = appRes.data?.application || null;
  const affiliate = appRes.data?.affiliate || null;
  if (!application && !affiliate) {
    return { data: empty, error: null };
  }

  if (affiliate && affiliate.status === 'active') {
    const dashRes = await apiRequest<BackendDashboard>('/api/affiliate/dashboard', { token });
    if (dashRes.ok && dashRes.data) {
      const dash = dashRes.data;
      settings = dash.settings ? mapSettings(dash.settings) : settings;
      const payRes = await apiRequest<{ paymentDetails: BackendPaymentDetails | null }>(
        '/api/affiliate/payment-details',
        { token },
      );
      const paymentDetails = mapPaymentDetails(payRes.ok ? payRes.data?.paymentDetails : null);
      const commissions = dash.commissions || [];
      const withdrawals = dash.withdrawals || [];
      const links = dash.links || [];
      const account = buildAccount({
        application,
        affiliate: dash.affiliate || affiliate,
        commissions,
        withdrawals,
        links,
        paymentDetails,
        dashboardStats: dash.stats,
      });
      return {
        data: {
          account,
          links: links.map((l) => mapBackendLink(l, stories)),
          commissions: commissions.map((c) => mapBackendCommission(c, stories)),
          withdrawals: withdrawals.map((w) => mapBackendWithdrawal(w, account.fullName)),
          settings,
        },
        error: null,
      };
    }
    // Dashboard failed unexpectedly: still show account data we have.
    const account = buildAccount({ application, affiliate, paymentDetails: emptyAffiliatePaymentDetails() });
    return {
      data: { ...empty, account, settings },
      error: dashRes.error || 'Could not load dashboard data.',
    };
  }

  const account = buildAccount({ application, affiliate });
  return { data: { ...empty, account, settings }, error: null };
}

/* -------------------------------------------------------------------------- */
/* Portal actions                                                             */
/* -------------------------------------------------------------------------- */

export function applyAffiliate(
  token: string,
  payload: {
    fullName: string;
    mobile: string;
    preferredLanguage: Language;
    socialDetails: string;
    termsAccepted: boolean;
  },
) {
  return apiRequest<{ ok: boolean; application?: BackendApplication }>('/api/affiliate/apply', {
    token,
    method: 'POST',
    body: {
      fullName: payload.fullName,
      phone: payload.mobile,
      preferredLanguage: payload.preferredLanguage,
      socialDetails: payload.socialDetails,
      termsAccepted: payload.termsAccepted,
    },
  });
}

export function createAffiliateLink(token: string, storyId: string) {
  return apiRequest<{ ok: boolean; link?: BackendLink; shortUrl?: string }>('/api/affiliate/links', {
    token,
    method: 'POST',
    body: { storyId },
  });
}

export function requestAffiliateWithdrawal(
  token: string,
  amount: number,
  method: AffiliatePaymentMethod,
) {
  return apiRequest<{ ok: boolean }>('/api/affiliate/withdraw', {
    token,
    method: 'POST',
    body: {
      amount,
      payoutMethod: method === 'bank' ? 'bank_transfer' : 'upi',
    },
  });
}

export function saveAffiliatePaymentDetails(
  token: string,
  payload: {
    method: AffiliatePaymentMethod;
    upiId: string;
    accountHolderName: string;
    accountNumber: string;
    ifscCode: string;
    bankName: string;
  },
) {
  return apiRequest<{ ok: boolean; paymentDetails?: BackendPaymentDetails }>(
    '/api/affiliate/payment-details',
    {
      token,
      method: 'POST',
      body:
        payload.method === 'bank'
          ? {
              payoutMethod: 'bank_transfer',
              accountHolderName: payload.accountHolderName,
              accountNumber: payload.accountNumber,
              ifscCode: payload.ifscCode,
              bankName: payload.bankName,
            }
          : {
              payoutMethod: 'upi',
              upiId: payload.upiId,
            },
    },
  );
}

export function clearAffiliatePaymentDetails(
  token: string,
  scope: 'upi' | 'bank' | 'all' = 'all',
) {
  return apiRequest<{ ok: boolean; cleared?: string }>(
    `/api/affiliate/payment-details?scope=${encodeURIComponent(scope)}`,
    {
      token,
      method: 'DELETE',
    },
  );
}

export function updateAffiliateProfile(
  token: string,
  payload: {
    fullName: string;
    mobile: string;
    preferredLanguage: Language;
    socialDetails: string;
  },
) {
  return apiRequest<{ ok: boolean }>('/api/affiliate/profile', {
    token,
    method: 'POST',
    body: {
      fullName: payload.fullName,
      mobile: payload.mobile,
      preferredLanguage: payload.preferredLanguage,
      socialDetails: payload.socialDetails,
    },
  });
}

/* -------------------------------------------------------------------------- */
/* Admin data and actions                                                     */
/* -------------------------------------------------------------------------- */

export interface AdminAffiliateData {
  accounts: AffiliateAccount[];
  links: AffiliateShortLink[];
  commissions: AffiliateCommissionRecord[];
  withdrawals: AffiliateWithdrawalRecord[];
  settings: AffiliateSettings;
}

export async function fetchAdminAffiliateData(params: {
  token: string | null;
  stories: StoryItem[];
}): Promise<{ data: AdminAffiliateData; error: string | null }> {
  const { token, stories } = params;
  const emptyData: AdminAffiliateData = {
    accounts: [],
    links: [],
    commissions: [],
    withdrawals: [],
    settings: emptyAffiliateSettings(),
  };
  if (!token) {
    return { data: emptyData, error: 'Admin authentication required.' };
  }

  const [appsRes, affsRes, wdsRes, commsRes, linksRes, settingsRes] = await Promise.all([
    apiRequest<{ applications: BackendApplication[] }>('/api/admin/affiliate/applications', { token }),
    apiRequest<{ affiliates: BackendAffiliate[] }>('/api/admin/affiliate/affiliates', { token }),
    apiRequest<{ withdrawals: BackendWithdrawal[] }>('/api/admin/affiliate/withdrawals', { token }),
    apiRequest<{ commissions: BackendCommission[] }>('/api/admin/affiliate/commissions', { token }),
    apiRequest<{ links: BackendLink[] }>('/api/admin/affiliate/links', { token }),
    apiRequest<BackendSettings>('/api/affiliate/settings'),
  ]);

  const failed = [appsRes, affsRes, wdsRes, commsRes, linksRes].find((r) => !r.ok);
  if (failed) {
    return { data: emptyData, error: failed.error || 'Could not load affiliate admin data.' };
  }

  const applications = appsRes.data?.applications || [];
  const affiliates = affsRes.data?.affiliates || [];
  const withdrawalsRaw = wdsRes.data?.withdrawals || [];
  const commissionsRaw = commsRes.data?.commissions || [];
  const linksRaw = linksRes.data?.links || [];

  const affiliateById = new Map<string, BackendAffiliate>();
  for (const aff of affiliates) affiliateById.set(aff.affiliateId, aff);

  const accounts: AffiliateAccount[] = [];
  const seenApplicationIds = new Set<string>();

  for (const app of applications) {
    seenApplicationIds.add(app.id);
    const aff =
      affiliates.find((a) => a.applicationId === app.id) ||
      affiliates.find((a) => a.userId === app.userId) ||
      null;
    const affiliateId = aff?.affiliateId || '';
    const affComms = commissionsRaw.filter((c) => affiliateId && c.affiliateId === affiliateId);
    const affWds = withdrawalsRaw.filter((w) => affiliateId && w.affiliateId === affiliateId);
    const account = buildAccount({
      application: app,
      affiliate: aff,
      commissions: affComms,
      withdrawals: affWds,
    });
    accounts.push(account);
  }

  for (const aff of affiliates) {
    if (aff.applicationId && seenApplicationIds.has(aff.applicationId)) continue;
    if (accounts.some((a) => a.affiliateId === aff.affiliateId)) continue;
    const affComms = commissionsRaw.filter((c) => c.affiliateId === aff.affiliateId);
    const affWds = withdrawalsRaw.filter((w) => w.affiliateId === aff.affiliateId);
    accounts.push(
      buildAccount({ affiliate: aff, commissions: affComms, withdrawals: affWds }),
    );
  }

  const nameByAffiliateId = new Map<string, string>();
  for (const aff of affiliates) nameByAffiliateId.set(aff.affiliateId, aff.displayName);

  const commissions = commissionsRaw.map((c) => mapBackendCommission(c, stories));
  const withdrawals = withdrawalsRaw.map((w) =>
    mapBackendWithdrawal(w, nameByAffiliateId.get(w.affiliateId) || w.affiliateId),
  );
  const links = linksRaw.map((l) => mapBackendLink(l, stories));

  return {
    data: {
      accounts,
      links,
      commissions,
      withdrawals,
      settings: mapSettings(settingsRes.ok ? settingsRes.data : null),
    },
    error: null,
  };
}

export function reviewAffiliateApplication(
  token: string,
  applicationId: string,
  action: 'approve' | 'reject' | 'suspend' | 'reactivate' | 'under_review',
  reason?: string,
) {
  return apiRequest<{ ok: boolean }>(
    `/api/admin/affiliate/applications/${encodeURIComponent(applicationId)}/review`,
    {
      token,
      method: 'POST',
      body: { action, reason: reason || undefined },
    },
  );
}

export function reviewAffiliateWithdrawal(
  token: string,
  withdrawalId: string,
  action: 'approve' | 'reject' | 'paid',
  reason?: string,
) {
  return apiRequest<{ ok: boolean }>(
    `/api/admin/affiliate/withdrawals/${encodeURIComponent(withdrawalId)}/review`,
    {
      token,
      method: 'POST',
      body: { action, reason: reason || undefined },
    },
  );
}

export function updateAffiliateSettingsApi(
  token: string,
  payload: {
    commissionRatePercent: number;
    minWithdrawalInr: number | null;
    commissionClearanceDays: number | null;
  },
) {
  return apiRequest<{ ok: boolean; settings?: BackendSettings }>('/api/admin/affiliate/settings', {
    token,
    method: 'POST',
    body: {
      commissionRate: payload.commissionRatePercent,
      minimumWithdrawalAmount: payload.minWithdrawalInr,
      commissionClearanceDays: payload.commissionClearanceDays,
    },
  });
}

export function clearAffiliateCommission(token: string, commissionId: string) {
  return apiRequest<{ ok: boolean }>(
    `/api/admin/affiliate/commissions/${encodeURIComponent(commissionId)}/clear`,
    { token, method: 'POST' },
  );
}

export async function fetchAdminAffiliatePaymentDetails(
  token: string,
  affiliateId: string,
): Promise<{ ok: boolean; paymentDetails: AffiliatePaymentDetails | null; error?: string }> {
  const res = await apiRequest<{ paymentDetails: BackendPaymentDetails | null }>(
    `/api/admin/affiliate/payment-details/${encodeURIComponent(affiliateId)}`,
    { token },
  );
  if (!res.ok) {
    if (res.status === 404) return { ok: true, paymentDetails: null };
    return { ok: false, paymentDetails: null, error: res.error };
  }
  return {
    ok: true,
    paymentDetails: res.data?.paymentDetails ? mapPaymentDetails(res.data.paymentDetails) : null,
  };
}
