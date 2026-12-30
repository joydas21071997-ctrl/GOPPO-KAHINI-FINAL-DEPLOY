// Affiliate system types for Goppo Kahini
// These types are shared between frontend and backend.

export type AffiliateApplicationStatus =
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'suspended';

export type AffiliateLinkStatus = 'active' | 'inactive' | 'suspended';

export type CommissionStatus = 'pending' | 'available' | 'reversed' | 'paid';

export type WithdrawalStatus = 'pending' | 'approved' | 'rejected' | 'paid' | 'processing';

export type AffiliatePayoutMethod = 'upi' | 'bank_transfer';

export type AffiliateSectionTab =
  | 'overview'
  | 'links'
  | 'commissions'
  | 'withdrawals'
  | 'profile'
  | 'payments';

export interface AffiliatePaymentDetails {
  affiliateId: string;
  userId: string;
  firebaseUid: string;
  payoutMethod: AffiliatePayoutMethod;
  upiId?: string;
  bankDetails?: {
    accountHolderName?: string;
    accountNumber?: string;
    ifscCode?: string;
    bankName?: string;
  };
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface AffiliateApplication {
  id: string;
  userId: string;
  firebaseUid: string;
  displayName: string;
  email: string;
  phone?: string;
  preferredLanguage?: 'bn' | 'hi';
  socialDetails?: string;
  status: AffiliateApplicationStatus;
  termsAccepted: boolean;
  termsAcceptedAt: string;
  createdAt: string;
  updatedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
  rejectionReason?: string;
}

export interface Affiliate {
  affiliateId: string;
  userId: string;
  firebaseUid: string;
  displayName: string;
  email: string;
  status: 'active' | 'suspended' | 'inactive';
  applicationId: string;
  commissionRate: number;
  createdAt: string;
  updatedAt: string;
  approvedBy: string;
  approvedAt: string;
  suspendedAt?: string;
  suspendedBy?: string;
  reactivatedAt?: string;
  reactivatedBy?: string;
  totalClicks: number;
  totalSales: number;
  totalCommissionEarned: number;
  totalCommissionPending: number;
  totalCommissionAvailable: number;
  totalWithdrawn: number;
  phone?: string;
  preferredLanguage?: 'bn' | 'hi';
  socialDetails?: string;
  bankDetails?: {
    upiId?: string;
    accountHolderName?: string;
    accountNumber?: string;
    ifscCode?: string;
    bankName?: string;
  };
}

export interface AffiliateLink {
  id: string;
  affiliateId: string;
  storyId: string;
  shortCode: string;
  status: AffiliateLinkStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  clicks: number;
  uniqueClicks: number;
  conversions: number;
}

export interface AffiliateClick {
  id: string;
  shortCode: string;
  affiliateId: string;
  storyId: string;
  visitorId: string;
  ipAddress?: string;
  userAgent?: string;
  referrer?: string;
  clickedAt: string;
  isUnique: boolean;
}

export interface AffiliateAttribution {
  id: string;
  customerId: string;
  firebaseUid?: string;
  affiliateId: string;
  shortCode: string;
  storyId: string;
  attributedAt: string;
  expiresAt?: string;
  isActive: boolean;
}

export interface AffiliateCommission {
  id: string;
  affiliateId: string;
  customerId: string;
  orderId: string;
  storyId: string;
  ticketPrice: number;
  commissionRate: number;
  commissionAmount: number;
  currency: string;
  paymentVerified: boolean;
  paymentVerifiedAt?: string;
  status: CommissionStatus;
  createdAt: string;
  updatedAt: string;
  availableAt?: string;
  refundStatus?: 'none' | 'reversed';
  statusHistory?: Array<{ status: string; at: string; by: string; note?: string }>;
  reversedAt?: string;
  reversedBy?: string;
  reversalReason?: string;
  paidAt?: string;
  withdrawalId?: string;
}

export interface AffiliateWithdrawal {
  id: string;
  affiliateId: string;
  amount: number;
  currency: string;
  payoutMethod: AffiliatePayoutMethod;
  upiId?: string;
  bankDetails?: {
    accountHolderName?: string;
    accountNumber?: string;
    ifscCode?: string;
    bankName?: string;
  };
  status: WithdrawalStatus;
  requestedAt: string;
  updatedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
  rejectionReason?: string;
  paidAt?: string;
  paymentReference?: string;
  paidBy?: string;
}

export interface AffiliateSettings {
  commissionRate: number;
  minimumWithdrawalAmount: number | null; // null = not configured yet; do not assume a value
  commissionClearanceDays?: number | null; // null/0 = auto clearance disabled; manual admin clearance only
  attributionExpiryDays?: number;
  attributionStorageStrategy: 'cookie' | 'localStorage' | 'server_session';
  selfReferralPrevention: boolean;
  updatedBy?: string;
  updatedAt?: string;
}

export interface AffiliateStats {
  affiliateId: string;
  totalClicks: number;
  uniqueClicks: number;
  totalConversions: number;
  conversionRate: number;
  totalCommissionEarned: number;
  totalCommissionPending: number;
  totalCommissionAvailable: number;
  totalWithdrawn: number;
  availableBalance: number;
  storyWiseStats: Array<{
    storyId: string;
    storyTitle: string;
    clicks: number;
    uniqueClicks: number;
    conversions: number;
    commissionEarned: number;
  }>;
}
