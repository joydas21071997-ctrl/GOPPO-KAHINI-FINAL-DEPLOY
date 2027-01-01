import { INITIAL_STORIES } from '../../../server/catalogSeed.ts';

export const E2E_ACCOUNTS = {
  buyer: { userId: 'usr_e2e_buyer', email: 'buyer.e2e@example.test', name: 'E2E Buyer' },
  approved: {
    userId: 'usr_e2e_approved',
    email: 'approved.e2e@example.test',
    name: 'E2E Approved Affiliate',
    affiliateId: 'AFF-E2E-APPROVED',
    shortCode: 'E2EDEMO1',
  },
  pending: { userId: 'usr_e2e_pending', email: 'pending.e2e@example.test', name: 'E2E Pending Affiliate' },
  rejected: {
    userId: 'usr_e2e_rejected',
    email: 'rejected.e2e@example.test',
    name: 'E2E Rejected Affiliate',
  },
} as const;

export function buildE2ESeedState() {
  const now = '2026-12-01T10:00:00.000Z';

  const membership = { planId: 'npass_monthly_9', priceInr: 9, status: 'INACTIVE' as const };

  const buyerEntitlement = {
    storyId: 'bn-zamindar-bari',
    remainingListens: 2,
    totalListensUsed: 0,
    completedEpisodeIdsInCycle: [],
    updatedAt: now,
  };

  const users: Record<string, unknown> = {
    [E2E_ACCOUNTS.buyer.userId]: {
      id: E2E_ACCOUNTS.buyer.userId,
      name: E2E_ACCOUNTS.buyer.name,
      email: E2E_ACCOUNTS.buyer.email,
      phone: '9123456780',
      role: 'listener',
      preferredLanguage: 'bn',
      purchasedStoryIds: ['bn-zamindar-bari'],
      storyEntitlements: { 'bn-zamindar-bari': buyerEntitlement },
      membership,
    },
    [E2E_ACCOUNTS.approved.userId]: {
      id: E2E_ACCOUNTS.approved.userId,
      name: E2E_ACCOUNTS.approved.name,
      email: E2E_ACCOUNTS.approved.email,
      role: 'listener',
      preferredLanguage: 'bn',
      purchasedStoryIds: [],
      storyEntitlements: {},
      membership,
    },
    [E2E_ACCOUNTS.pending.userId]: {
      id: E2E_ACCOUNTS.pending.userId,
      name: E2E_ACCOUNTS.pending.name,
      email: E2E_ACCOUNTS.pending.email,
      role: 'listener',
      preferredLanguage: 'bn',
      purchasedStoryIds: [],
      storyEntitlements: {},
      membership,
    },
    [E2E_ACCOUNTS.rejected.userId]: {
      id: E2E_ACCOUNTS.rejected.userId,
      name: E2E_ACCOUNTS.rejected.name,
      email: E2E_ACCOUNTS.rejected.email,
      role: 'listener',
      preferredLanguage: 'bn',
      purchasedStoryIds: [],
      storyEntitlements: {},
      membership,
    },
  };

  const affiliateApplications: Record<string, unknown> = {
    app_e2e_approved: {
      id: 'app_e2e_approved',
      userId: E2E_ACCOUNTS.approved.userId,
      firebaseUid: E2E_ACCOUNTS.approved.userId,
      displayName: E2E_ACCOUNTS.approved.name,
      email: E2E_ACCOUNTS.approved.email,
      phone: '9000000001',
      preferredLanguage: 'bn',
      status: 'approved',
      termsAccepted: true,
      termsAcceptedAt: now,
      createdAt: now,
      updatedAt: now,
      reviewedBy: 'e2e-admin',
      reviewedAt: now,
    },
    app_e2e_pending: {
      id: 'app_e2e_pending',
      userId: E2E_ACCOUNTS.pending.userId,
      firebaseUid: E2E_ACCOUNTS.pending.userId,
      displayName: E2E_ACCOUNTS.pending.name,
      email: E2E_ACCOUNTS.pending.email,
      phone: '9000000002',
      preferredLanguage: 'bn',
      status: 'pending',
      termsAccepted: true,
      termsAcceptedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    app_e2e_rejected: {
      id: 'app_e2e_rejected',
      userId: E2E_ACCOUNTS.rejected.userId,
      firebaseUid: E2E_ACCOUNTS.rejected.userId,
      displayName: E2E_ACCOUNTS.rejected.name,
      email: E2E_ACCOUNTS.rejected.email,
      phone: '9000000003',
      preferredLanguage: 'bn',
      status: 'rejected',
      termsAccepted: true,
      termsAcceptedAt: now,
      createdAt: now,
      updatedAt: now,
      reviewedBy: 'e2e-admin',
      reviewedAt: now,
      rejectionReason: 'Demo rejection reason for E2E',
    },
  };

  const affiliates: Record<string, unknown> = {
    [E2E_ACCOUNTS.approved.affiliateId]: {
      affiliateId: E2E_ACCOUNTS.approved.affiliateId,
      userId: E2E_ACCOUNTS.approved.userId,
      firebaseUid: E2E_ACCOUNTS.approved.userId,
      displayName: E2E_ACCOUNTS.approved.name,
      email: E2E_ACCOUNTS.approved.email,
      status: 'active',
      applicationId: 'app_e2e_approved',
      commissionRate: 15,
      createdAt: now,
      updatedAt: now,
      approvedBy: 'e2e-admin',
      approvedAt: now,
      totalClicks: 12,
      totalSales: 1,
      totalCommissionEarned: 150,
      totalCommissionPending: 0,
      totalCommissionAvailable: 150,
      totalWithdrawn: 50,
      phone: '9000000001',
      preferredLanguage: 'bn',
    },
  };

  const affiliateLinks: Record<string, unknown> = {
    afflink_e2e_1: {
      id: 'afflink_e2e_1',
      affiliateId: E2E_ACCOUNTS.approved.affiliateId,
      storyId: 'bn-zamindar-bari',
      shortCode: E2E_ACCOUNTS.approved.shortCode,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      createdBy: E2E_ACCOUNTS.approved.userId,
      clicks: 12,
      uniqueClicks: 10,
      conversions: 1,
    },
  };

  const affiliateCommissions: Record<string, unknown> = {
    affcomm_e2e_1: {
      id: 'affcomm_e2e_1',
      affiliateId: E2E_ACCOUNTS.approved.affiliateId,
      customerId: 'cust_e2e_demo_1',
      orderId: 'GK-E2E-DEMO-1',
      storyId: 'bn-zamindar-bari',
      ticketPrice: 1000,
      commissionRate: 15,
      commissionAmount: 150,
      currency: 'INR',
      paymentVerified: true,
      paymentVerifiedAt: now,
      status: 'available',
      createdAt: now,
      updatedAt: now,
      availableAt: now,
      refundStatus: 'none',
      statusHistory: [
        { status: 'pending', at: now, by: 'e2e-seed', note: 'Demo commission created' },
        { status: 'available', at: now, by: 'e2e-seed', note: 'Demo commission cleared' },
      ],
    },
  };

  const affiliateWithdrawals: Record<string, unknown> = {
    affwd_e2e_1: {
      id: 'affwd_e2e_1',
      affiliateId: E2E_ACCOUNTS.approved.affiliateId,
      amount: 50,
      currency: 'INR',
      payoutMethod: 'upi',
      status: 'paid',
      requestedAt: now,
      updatedAt: now,
      paidAt: now,
      paymentReference: 'E2E-DEMO-PAYOUT',
    },
  };

  return {
    stories: structuredClone(INITIAL_STORIES),
    deletedStoryIds: [],
    categoryToggles: { audio: true, animation: true, films: true },
    users,
    editors: {},
    sessions: {},
    orders: [],
    usedGatewayPaymentIds: [],
    progressByUser: {},
    adSettings: null,
    adDraftSettings: null,
    fcmTokensByUser: {},
    affiliateApplications,
    affiliates,
    affiliateLinks,
    affiliateClicks: [],
    affiliateAttributions: {},
    affiliateCommissions,
    affiliateWithdrawals,
    affiliateSettings: {
      commissionRate: 15,
      minimumWithdrawalAmount: 100,
      commissionClearanceDays: null,
      attributionStorageStrategy: 'server_session',
      selfReferralPrevention: true,
    },
    affiliateShortCodeIndex: { [E2E_ACCOUNTS.approved.shortCode]: 'afflink_e2e_1' },
    affiliateAttributionByCustomer: {},
    affiliatePaymentDetails: {},
    nPassMonthlyPriceInr: 9,
    pricingMigratedTo9: true,
  };
}
