import type { Language } from './content';

export type AffiliateStatus =
  | 'draft'
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'suspended';

export type CommissionStatus = 'pending' | 'approved' | 'available' | 'reversed';

export type RefundReversalStatus = 'none' | 'refunded' | 'reversed';

export type WithdrawalStatus =
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'paid';

export type AffiliatePaymentMethod = 'upi' | 'bank';

export type AffiliateSectionTab =
  | 'landing'
  | 'register'
  | 'status'
  | 'dashboard'
  | 'links'
  | 'commissions'
  | 'payments'
  | 'withdraw'
  | 'profile';

export interface AffiliateBankDetails {
  accountHolder: string;
  accountNumber: string;
  ifscCode: string;
  bankName: string;
}

export interface AffiliatePaymentDetails {
  method: AffiliatePaymentMethod;
  upiId: string;
  bank: AffiliateBankDetails;
}

export interface AffiliateAccount {
  id: string;
  affiliateId: string; // Assigned only after approval (e.g. GK-AFF-4092), empty while unapproved
  userEmail: string;
  fullName: string;
  email: string;
  mobile: string;
  preferredLanguage: Language;
  socialDetails: string;
  termsAccepted: boolean;
  termsAcceptedAt?: string;
  status: AffiliateStatus;
  statusReason?: string;
  paymentDetails: AffiliatePaymentDetails;
  appliedAt: string;
  approvedAt?: string;
  updatedAt: string;
  totalClicks: number;
  uniqueClicks: number;
  referredCustomers: number;
  totalConversions: number;
  eligibleSalesCount: number;
  eligibleSalesInr: number;
  pendingEarningsInr: number;
  availableEarningsInr: number;
  lifetimeCommissionInr: number;
  paidOutInr: number;
}

export interface AffiliateShortLink {
  id: string;
  affiliateRecordId: string;
  affiliateId: string;
  shortCode: string; // Base62 5-6 char code; NEVER an internal database ID
  storyId: string;
  storyTitleBn: string;
  storyTitleHi: string;
  storyLanguage: Language;
  ticketPriceInr: number;
  createdAt: string;
  totalClicks: number;
  uniqueClicks: number;
  eligibleSales: number;
  status: 'active' | 'paused';
}

export interface AffiliateCommissionRecord {
  id: string;
  affiliateRecordId: string;
  storyId: string;
  storyTitleBn: string;
  storyTitleHi: string;
  orderRef: string;
  customerLabel: string;
  ticketPriceInr: number;
  commissionRatePercent: number;
  commissionAmountInr: number;
  transactionDate: string;
  commissionStatus: CommissionStatus;
  refundStatus: RefundReversalStatus;
}

export interface AffiliateWithdrawalRecord {
  id: string;
  affiliateRecordId: string;
  affiliateId: string;
  affiliateName: string;
  amountInr: number;
  paymentMethod: AffiliatePaymentMethod;
  destinationSummary: string;
  requestedAt: string;
  processedAt?: string;
  status: WithdrawalStatus;
  adminNote?: string;
}

export interface AffiliateActivityItem {
  id: string;
  type: 'click' | 'conversion' | 'reversal' | 'withdrawal' | 'status' | 'link';
  titleBn: string;
  titleHi: string;
  detailBn: string;
  detailHi: string;
  amountLabel?: string;
  timestamp: string;
}

export interface AffiliateSettings {
  commissionRatePercent: number;
  minWithdrawalInr: number | null; // Null = not configured yet (never hardcoded)
  commissionClearanceDays: number | null; // Null/0 = automatic clearance disabled (manual admin clearance only)
}

export interface AffiliateMetricsSummary {
  totalClicks: number;
  uniqueClicks: number;
  referredCustomers: number;
  eligibleSalesCount: number;
  eligibleSalesInr: number;
  availableEarningsInr: number;
  pendingEarningsInr: number;
  lifetimeCommissionInr: number;
  conversionRatePercent: number;
}
