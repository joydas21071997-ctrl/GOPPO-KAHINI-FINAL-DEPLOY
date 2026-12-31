import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { AFFILIATE_TRANSLATIONS } from '../i18n/affiliateTranslations';
import { formatInr, maskBankAccountNumber, roundInr } from '../data/affiliateDemoData';
import {
  clearAffiliateCommission,
  emptyAffiliateSettings,
  fetchAdminAffiliateData,
  fetchAdminAffiliatePaymentDetails,
  reviewAffiliateApplication,
  reviewAffiliateWithdrawal,
  updateAffiliateSettingsApi,
  type AdminAffiliateData,
} from '../services/affiliateApi';
import type {
  AffiliateAccount,
  AffiliateStatus,
  CommissionStatus,
  WithdrawalStatus,
} from '../types/affiliate';
import type { Language } from '../types/content';

interface AdminAffiliatePanelProps {
  language: Language;
  onChangeLanguage?: (lang: Language) => void;
  authToken?: string | null;
}

const ADMIN_AFF_STATUS_COLOR: Record<AffiliateStatus, string> = {
  draft: 'text-[#C8BEE0]',
  pending: 'text-[#F2C94C]',
  under_review: 'text-[#C490FF]',
  approved: 'text-emerald-400',
  rejected: 'text-red-400',
  suspended: 'text-orange-400',
};

const ADMIN_WD_STATUS_COLOR: Record<WithdrawalStatus, string> = {
  pending: 'text-[#F2C94C]',
  under_review: 'text-[#C490FF]',
  approved: 'text-sky-300',
  rejected: 'text-red-400',
  paid: 'text-emerald-400',
};

const ADMIN_COM_STATUS_COLOR: Record<CommissionStatus, string> = {
  pending: 'text-[#F2C94C]',
  approved: 'text-[#C490FF]',
  available: 'text-emerald-400',
  reversed: 'text-red-400',
};

export const AdminAffiliatePanel: React.FC<AdminAffiliatePanelProps> = ({
  language,
  onChangeLanguage,
  authToken = null,
}) => {
  const s = AFFILIATE_TRANSLATIONS[language];
  const [data, setData] = useState<AdminAffiliateData>(() => ({
    accounts: [],
    links: [],
    commissions: [],
    withdrawals: [],
    settings: emptyAffiliateSettings(),
  }));
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [subTab, setSubTab] = useState<
    'overview' | 'affiliates' | 'storyStats' | 'withdrawals' | 'commissions' | 'settings'
  >('overview');
  const [affStatusFilter, setAffStatusFilter] = useState<'all' | AffiliateStatus>('all');
  const [wdStatusFilter, setWdStatusFilter] = useState<'all' | WithdrawalStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAffiliate, setSelectedAffiliate] = useState<AffiliateAccount | null>(null);
  const [reasonNote, setReasonNote] = useState('');
  const [rateInput, setRateInput] = useState('15');
  const [minWithdrawInput, setMinWithdrawInput] = useState('');
  const [clearanceDaysInput, setClearanceDaysInput] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const refreshAdmin = useCallback(async () => {
    const { data: next, error } = await fetchAdminAffiliateData({ token: authToken, stories: [] });
    setData(next);
    setRateInput(String(next.settings.commissionRatePercent));
    setMinWithdrawInput(
      typeof next.settings.minWithdrawalInr === 'number'
        ? String(next.settings.minWithdrawalInr)
        : '',
    );
    setClearanceDaysInput(
      typeof next.settings.commissionClearanceDays === 'number'
        ? String(next.settings.commissionClearanceDays)
        : '',
    );
    if (error) setFeedback({ kind: 'error', text: error });
    setLoading(false);
  }, [authToken]);

  useEffect(() => {
    void refreshAdmin();
  }, [refreshAdmin]);

  const summary = useMemo(() => {
    let pendingQueue = 0;
    let eligibleSales = 0;
    let pendingLiability = 0;
    let availableLiability = 0;
    let totalPaidOut = 0;
    for (const a of data.accounts) {
      if (a.status === 'pending' || a.status === 'under_review') pendingQueue += 1;
      eligibleSales += a.eligibleSalesInr;
      pendingLiability += a.pendingEarningsInr;
      availableLiability += a.availableEarningsInr;
      totalPaidOut += a.paidOutInr;
    }
    return {
      totalAffiliates: data.accounts.length,
      pendingQueue,
      eligibleSales: roundInr(eligibleSales),
      pendingLiability: roundInr(pendingLiability),
      availableLiability: roundInr(availableLiability),
      totalPaidOut: roundInr(totalPaidOut),
    };
  }, [data.accounts]);

  const filteredAffiliates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.accounts.filter((a) => {
      if (affStatusFilter !== 'all' && a.status !== affStatusFilter) return false;
      if (q) {
        return (
          a.fullName.toLowerCase().includes(q) ||
          a.email.toLowerCase().includes(q) ||
          (a.affiliateId || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.accounts, affStatusFilter, searchQuery]);

  const storyStats = useMemo(() => {
    const map = new Map<
      string,
      {
        storyId: string;
        titleBn: string;
        titleHi: string;
        linksCount: number;
        totalClicks: number;
        uniqueClicks: number;
        eligibleSales: number;
      }
    >();
    for (const lnk of data.links) {
      const existing = map.get(lnk.storyId);
      if (existing) {
        existing.linksCount += 1;
        existing.totalClicks += lnk.totalClicks;
        existing.uniqueClicks += lnk.uniqueClicks;
        existing.eligibleSales += lnk.eligibleSales;
      } else {
        map.set(lnk.storyId, {
          storyId: lnk.storyId,
          titleBn: lnk.storyTitleBn,
          titleHi: lnk.storyTitleHi,
          linksCount: 1,
          totalClicks: lnk.totalClicks,
          uniqueClicks: lnk.uniqueClicks,
          eligibleSales: lnk.eligibleSales,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalClicks - a.totalClicks);
  }, [data.links]);

  const filteredWithdrawals = useMemo(() => {
    if (wdStatusFilter === 'all') return data.withdrawals;
    return data.withdrawals.filter((w) => w.status === wdStatusFilter);
  }, [data.withdrawals, wdStatusFilter]);

  const openAffiliateDetails = async (account: AffiliateAccount) => {
    setSelectedAffiliate(account);
    setReasonNote(account.statusReason || '');
    if (!authToken || !account.affiliateId) return;
    const res = await fetchAdminAffiliatePaymentDetails(authToken, account.affiliateId);
    if (res.ok && res.paymentDetails) {
      const details = res.paymentDetails;
      setSelectedAffiliate((prev) =>
        prev && prev.id === account.id ? { ...prev, paymentDetails: details } : prev,
      );
    }
  };

  const handleAffiliateAction = async (
    id: string,
    nextStatus: AffiliateStatus,
    reason?: string,
  ) => {
    if (!authToken) {
      setFeedback({ kind: 'error', text: 'Admin authentication required.' });
      return;
    }
    const current = data.accounts.find((a) => a.id === id);
    let action: 'approve' | 'reject' | 'suspend' | 'reactivate' | 'under_review' | null = null;
    if (nextStatus === 'approved') {
      action = current?.status === 'suspended' ? 'reactivate' : 'approve';
    } else if (nextStatus === 'rejected') {
      action = 'reject';
    } else if (nextStatus === 'suspended') {
      action = 'suspend';
    } else if (nextStatus === 'under_review') {
      action = 'under_review';
    }
    if (!action) return;
    setActionBusy(true);
    try {
      const res = await reviewAffiliateApplication(authToken, id, action, reason);
      if (!res.ok) {
        setFeedback({ kind: 'error', text: res.error || 'Action failed.' });
        return;
      }
      setFeedback({
        kind: 'success',
        text: `${s.admin.actionUpdatedPrefix} ${id} → ${s.statuses[nextStatus]}`,
      });
      if (selectedAffiliate?.id === id) {
        setSelectedAffiliate(null);
        setReasonNote('');
      }
      await refreshAdmin();
    } finally {
      setActionBusy(false);
    }
  };

  const handleWithdrawalAction = async (id: string, nextStatus: WithdrawalStatus) => {
    if (!authToken) {
      setFeedback({ kind: 'error', text: 'Admin authentication required.' });
      return;
    }
    const action =
      nextStatus === 'approved'
        ? 'approve'
        : nextStatus === 'rejected'
          ? 'reject'
          : nextStatus === 'paid'
            ? 'paid'
            : null;
    if (!action) return;
    setActionBusy(true);
    try {
      const res = await reviewAffiliateWithdrawal(authToken, id, action);
      if (!res.ok) {
        setFeedback({ kind: 'error', text: res.error || 'Action failed.' });
        return;
      }
      setFeedback({
        kind: 'success',
        text: `${s.admin.actionUpdatedPrefix} ${id} → ${s.withdrawalStatuses[nextStatus]}`,
      });
      await refreshAdmin();
    } finally {
      setActionBusy(false);
    }
  };

  const handleClearCommission = async (commissionId: string) => {
    if (!authToken) {
      setFeedback({ kind: 'error', text: 'Admin authentication required.' });
      return;
    }
    setActionBusy(true);
    try {
      const res = await clearAffiliateCommission(authToken, commissionId);
      if (!res.ok) {
        setFeedback({ kind: 'error', text: res.error || 'Commission could not be cleared.' });
        return;
      }
      setFeedback({
        kind: 'success',
        text: language === 'en' ? 'Commission cleared.' : language === 'hi' ? 'कमीशन क्लीयर हो गया।' : 'কমিশন ক্লিয়ার হয়েছে।',
      });
      await refreshAdmin();
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      setFeedback({ kind: 'error', text: 'Admin authentication required.' });
      return;
    }
    const rate = Number(rateInput);
    if (!Number.isFinite(rate) || rate < 1 || rate > 50) {
      setFeedback({ kind: 'error', text: s.admin.settings.rateError });
      return;
    }
    const trimmedMin = minWithdrawInput.trim();
    let parsedMin: number | null = null;
    if (trimmedMin !== '') {
      const m = Number(trimmedMin);
      if (!Number.isFinite(m) || m <= 0) {
        setFeedback({ kind: 'error', text: s.admin.settings.minError });
        return;
      }
      parsedMin = roundInr(m);
    }
    const trimmedClearance = clearanceDaysInput.trim();
    let parsedClearanceDays: number | null = null;
    if (trimmedClearance !== '') {
      const d = Number(trimmedClearance);
      if (!Number.isFinite(d) || d <= 0 || !Number.isInteger(d)) {
        setFeedback({
          kind: 'error',
          text:
            language === 'en'
              ? 'Clearance days must be a positive integer.'
              : language === 'hi'
                ? 'क्लीयरेंस दिन सकारात्मक पूर्णांक होने चाहिए।'
                : 'ক্লিয়ারেন্স দিন ধনাত্মক পূর্ণসংখ্যা হতে হবে।',
        });
        return;
      }
      parsedClearanceDays = d;
    }
    setActionBusy(true);
    try {
      const res = await updateAffiliateSettingsApi(authToken, {
        commissionRatePercent: roundInr(rate),
        minWithdrawalInr: parsedMin,
        commissionClearanceDays: parsedClearanceDays,
      });
      if (!res.ok) {
        setFeedback({ kind: 'error', text: res.error || 'Settings could not be saved.' });
        return;
      }
      setFeedback({ kind: 'success', text: s.admin.settings.savedMsg });
      await refreshAdmin();
    } finally {
      setActionBusy(false);
    }
  };

  const surfaceClass = 'rounded-2xl bg-[#120C1F]/95 border border-white/[0.08]';

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-br from-[#1B1033] via-[#120C1F] to-[#0B0712] border border-[#8B2EFF]/30 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-editorial text-xl sm:text-2xl font-bold text-white">
              {s.admin.heading}
            </h2>
            <p className="text-xs sm:text-sm text-[#BFB5D6]">{s.admin.subheading}</p>
          </div>
          {onChangeLanguage && (
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0B0712] border border-white/[0.1] self-start">
              <button
                type="button"
                onClick={() => onChangeLanguage('bn')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  language === 'bn' ? 'bg-[#8B2EFF] text-white' : 'text-[#C8BEE0] hover:text-white'
                }`}
              >
                {s.common.bangla}
              </button>
              <button
                type="button"
                onClick={() => onChangeLanguage('hi')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  language === 'hi' ? 'bg-[#8B2EFF] text-white' : 'text-[#C8BEE0] hover:text-white'
                }`}
              >
                {s.common.hindi}
              </button>
              <button
                type="button"
                onClick={() => onChangeLanguage('en')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  language === 'en' ? 'bg-[#8B2EFF] text-white' : 'text-[#C8BEE0] hover:text-white'
                }`}
              >
                English
              </button>
            </div>
          )}
        </div>
        {loading && (
          <div
            role="status"
            className="px-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs text-[#C8BEE0]"
          >
            {language === 'en' ? 'Loading affiliate data...' : language === 'hi' ? 'एफिलिएट डेटा लोड हो रहा है...' : 'অ্যাফিলিয়েট তথ্য লোড হচ্ছে...'}
          </div>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-2 ${
            feedback.kind === 'success'
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
              : 'bg-red-500/12 border-red-500/35 text-red-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-bold px-2 py-0.5 rounded bg-white/[0.08] cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-white/[0.08] pb-1">
        {(
          [
            { id: 'overview', label: s.admin.tabs.overview },
            { id: 'affiliates', label: `${s.admin.tabs.affiliates} (${data.accounts.length})` },
            { id: 'storyStats', label: s.admin.tabs.storyStats },
            { id: 'withdrawals', label: `${s.admin.tabs.withdrawals} (${data.withdrawals.length})` },
            { id: 'commissions', label: s.admin.tabs.commissions },
            { id: 'settings', label: s.admin.tabs.settings },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`min-h-[40px] px-4 py-2 rounded-t-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer border-b-2 transition-colors ${
              subTab === tab.id
                ? 'bg-[#8B2EFF]/15 text-white border-[#8B2EFF]'
                : 'text-[#C8BEE0] border-transparent hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {subTab === 'overview' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            { label: s.admin.metrics.totalAffiliates, value: String(summary.totalAffiliates), color: 'text-white' },
            { label: s.admin.metrics.pendingQueue, value: String(summary.pendingQueue), color: 'text-[#F2C94C]' },
            { label: s.admin.metrics.eligibleSales, value: formatInr(summary.eligibleSales), color: 'text-[#C490FF]' },
            { label: s.admin.metrics.commissionRate, value: `${data.settings.commissionRatePercent}%`, color: 'text-[#C490FF]' },
            { label: s.admin.metrics.pendingLiability, value: formatInr(summary.pendingLiability), color: 'text-[#F2C94C]' },
            { label: s.admin.metrics.availableLiability, value: formatInr(summary.availableLiability), color: 'text-emerald-400' },
            { label: s.admin.metrics.totalPaidOut, value: formatInr(summary.totalPaidOut), color: 'text-white' },
            {
              label: s.admin.metrics.minWithdrawal,
              value:
                typeof data.settings.minWithdrawalInr === 'number'
                  ? formatInr(data.settings.minWithdrawalInr)
                  : s.admin.notSet,
              color: 'text-[#F2C94C]',
            },
          ].map((m) => (
            <div key={m.label} className={`${surfaceClass} p-4 sm:p-5 space-y-1.5`}>
              <p className="text-xs text-[#BFB5D6]">{m.label}</p>
              <p className={`text-xl sm:text-2xl font-bold font-mono-num ${m.color}`}>{m.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* APPLICATIONS & AFFILIATES */}
      {subTab === 'affiliates' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'pending', 'under_review', 'approved', 'rejected', 'suspended', 'draft'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setAffStatusFilter(st)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                    affStatusFilter === st
                      ? 'bg-[#8B2EFF] border-[#8B2EFF] text-white'
                      : 'bg-[#0B0712] border-white/[0.1] text-[#C8BEE0]'
                  }`}
                >
                  {st === 'all' ? s.common.all : s.statuses[st]}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="h-4 w-4 text-[#9689B3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={s.admin.searchPlaceholder}
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#0B0712] border border-white/[0.12] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#8B2EFF]"
              />
            </div>
          </div>

          <div className={`${surfaceClass} overflow-hidden`}>
            {filteredAffiliates.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#BFB5D6]">{s.admin.noMatches}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-[#BFB5D6] bg-[#0B0712]/60">
                      <th className="py-3 px-4 font-medium">{s.admin.cols.affiliate}</th>
                      <th className="py-3 px-4 font-medium">{s.admin.cols.contact}</th>
                      <th className="py-3 px-4 font-medium text-right">{s.admin.cols.earnings}</th>
                      <th className="py-3 px-4 font-medium">{s.admin.cols.status}</th>
                      <th className="py-3 px-4 font-medium text-right">{s.admin.cols.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredAffiliates.map((a) => (
                      <tr key={a.id} className="hover:bg-white/[0.025]">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-white">{a.fullName}</p>
                          <p className="text-[11px] font-mono-num text-[#9689B3]">
                            {a.affiliateId || s.statusPage.assignedAfterApproval}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#D6CDEA]">
                          <p className="font-mono-num">{a.email}</p>
                          <p className="font-mono-num text-[#9689B3]">{a.mobile}</p>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono-num text-xs">
                          <span className="text-emerald-400">{formatInr(a.availableEarningsInr)}</span>
                          <span className="text-white/30"> / </span>
                          <span className="text-[#F2C94C]">{formatInr(a.lifetimeCommissionInr)}</span>
                        </td>
                        <td className={`py-3.5 px-4 text-xs font-semibold ${ADMIN_AFF_STATUS_COLOR[a.status]}`}>
                          {s.statuses[a.status]}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openAffiliateDetails(a)}
                              className="px-2.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white cursor-pointer whitespace-nowrap"
                            >
                              {s.admin.actions.viewDetails}
                            </button>
                            {(a.status === 'pending' || a.status === 'under_review') && (
                              <>
                                {a.status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={() => handleAffiliateAction(a.id, 'under_review')}
                                    className="px-2.5 py-1.5 rounded-lg bg-[#8B2EFF]/25 hover:bg-[#8B2EFF]/40 border border-[#8B2EFF]/40 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                                  >
                                    {s.admin.actions.underReview}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleAffiliateAction(a.id, 'approved')}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-xs font-semibold text-emerald-200 cursor-pointer whitespace-nowrap"
                                >
                                  {s.admin.actions.approve}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAffiliateAction(a.id, 'rejected')}
                                  className="px-2.5 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/35 border border-red-500/35 text-xs font-semibold text-red-200 cursor-pointer whitespace-nowrap"
                                >
                                  {s.admin.actions.reject}
                                </button>
                              </>
                            )}
                            {a.status === 'approved' && (
                              <button
                                type="button"
                                onClick={() => handleAffiliateAction(a.id, 'suspended')}
                                className="px-2.5 py-1.5 rounded-lg bg-orange-600/20 hover:bg-orange-600/35 border border-orange-500/35 text-xs font-semibold text-orange-200 cursor-pointer whitespace-nowrap"
                              >
                                {s.admin.actions.suspend}
                              </button>
                            )}
                            {(a.status === 'suspended' || a.status === 'rejected') && (
                              <button
                                type="button"
                                onClick={() => handleAffiliateAction(a.id, 'approved')}
                                className="px-2.5 py-1.5 rounded-lg bg-[#8B2EFF]/25 hover:bg-[#8B2EFF]/40 border border-[#8B2EFF]/45 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                              >
                                {s.admin.actions.reactivate}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STORY-WISE REFERRAL STATS */}
      {subTab === 'storyStats' && (
        <div className={`${surfaceClass} overflow-hidden`}>
          {storyStats.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#BFB5D6]">{s.admin.noMatches}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-[#BFB5D6] bg-[#0B0712]/60">
                    <th className="py-3 px-4 font-medium">{s.admin.cols.story}</th>
                    <th className="py-3 px-4 font-medium text-right">{s.admin.cols.linksCount}</th>
                    <th className="py-3 px-4 font-medium text-right">{s.admin.cols.totalClicks}</th>
                    <th className="py-3 px-4 font-medium text-right">{s.admin.cols.uniqueClicks}</th>
                    <th className="py-3 px-4 font-medium text-right">{s.admin.cols.sales}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {storyStats.map((st) => (
                    <tr key={st.storyId} className="hover:bg-white/[0.025]">
                      <td className="py-3.5 px-4 font-medium text-white">
                        {language === 'hi' ? st.titleHi : st.titleBn}
                      </td>
                      <td className="py-3.5 px-4 font-mono-num text-xs text-right text-[#C490FF]">
                        {st.linksCount}
                      </td>
                      <td className="py-3.5 px-4 font-mono-num text-xs text-right text-white">
                        {st.totalClicks}
                      </td>
                      <td className="py-3.5 px-4 font-mono-num text-xs text-right text-[#E5DCF5]">
                        {st.uniqueClicks}
                      </td>
                      <td className="py-3.5 px-4 font-mono-num text-xs text-right font-bold text-emerald-400">
                        {st.eligibleSales}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* WITHDRAWAL MANAGEMENT */}
      {subTab === 'withdrawals' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'pending', 'under_review', 'approved', 'rejected', 'paid'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setWdStatusFilter(st)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                  wdStatusFilter === st
                    ? 'bg-[#8B2EFF] border-[#8B2EFF] text-white'
                    : 'bg-[#0B0712] border-white/[0.1] text-[#C8BEE0]'
                }`}
              >
                {st === 'all' ? s.common.all : s.withdrawalStatuses[st]}
              </button>
            ))}
          </div>

          <div className={`${surfaceClass} overflow-hidden`}>
            {filteredWithdrawals.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#BFB5D6]">{s.admin.noMatches}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-[#BFB5D6] bg-[#0B0712]/60">
                      <th className="py-3 px-4 font-medium">{s.withdraw.cols.requestId}</th>
                      <th className="py-3 px-4 font-medium">{s.admin.cols.affiliate}</th>
                      <th className="py-3 px-4 font-medium text-right">{s.admin.cols.amount}</th>
                      <th className="py-3 px-4 font-medium">{s.admin.cols.payment}</th>
                      <th className="py-3 px-4 font-medium">{s.admin.cols.requested}</th>
                      <th className="py-3 px-4 font-medium">{s.admin.cols.status}</th>
                      <th className="py-3 px-4 font-medium text-right">{s.admin.cols.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredWithdrawals.map((w) => (
                      <tr key={w.id} className="hover:bg-white/[0.025]">
                        <td className="py-3.5 px-4 font-mono-num text-xs text-[#E5DCF5]">{w.id}</td>
                        <td className="py-3.5 px-4 font-medium text-white">{w.affiliateName}</td>
                        <td className="py-3.5 px-4 text-right font-mono-num font-bold text-[#F2C94C]">
                          {formatInr(w.amountInr)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#D6CDEA]">
                          {w.paymentMethod.toUpperCase()} · {w.destinationSummary}
                        </td>
                        <td className="py-3.5 px-4 font-mono-num text-xs text-[#D6CDEA]">
                          {w.requestedAt}
                        </td>
                        <td className={`py-3.5 px-4 text-xs font-semibold ${ADMIN_WD_STATUS_COLOR[w.status]}`}>
                          {s.withdrawalStatuses[w.status]}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {w.status === 'pending' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleWithdrawalAction(w.id, 'approved')}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-xs font-semibold text-emerald-200 cursor-pointer whitespace-nowrap"
                                >
                                  {s.admin.actions.approve}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleWithdrawalAction(w.id, 'rejected')}
                                  className="px-2.5 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/35 border border-red-500/35 text-xs font-semibold text-red-200 cursor-pointer whitespace-nowrap"
                                >
                                  {s.admin.actions.reject}
                                </button>
                              </>
                            )}
                            {w.status === 'approved' && (
                              <button
                                type="button"
                                onClick={() => handleWithdrawalAction(w.id, 'paid')}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 text-xs font-semibold text-emerald-200 cursor-pointer whitespace-nowrap"
                              >
                                {s.admin.actions.markPaid}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* COMMISSION & REFUND HISTORY */}
      {subTab === 'commissions' && (
        <div className={`${surfaceClass} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs text-[#BFB5D6] bg-[#0B0712]/60">
                  <th className="py-3 px-4 font-medium">{s.commissions.cols.story}</th>
                  <th className="py-3 px-4 font-medium text-right">{s.commissions.cols.ticketPrice}</th>
                  <th className="py-3 px-4 font-medium text-right">{s.commissions.cols.rate}</th>
                  <th className="py-3 px-4 font-medium text-right">{s.commissions.cols.amount}</th>
                  <th className="py-3 px-4 font-medium">{s.commissions.cols.date}</th>
                  <th className="py-3 px-4 font-medium">{s.commissions.cols.commissionStatus}</th>
                  <th className="py-3 px-4 font-medium">{s.commissions.cols.refundStatus}</th>
                  <th className="py-3 px-4 font-medium text-right">
                    {language === 'en' ? 'Action' : language === 'hi' ? 'कार्रवाई' : 'অ্যাকশন'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {data.commissions.map((c) => (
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
                    <td className={`py-3.5 px-4 text-xs font-semibold ${ADMIN_COM_STATUS_COLOR[c.commissionStatus]}`}>
                      {s.commissionStatuses[c.commissionStatus]}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#BFB5D6]">
                      {s.refundStatuses[c.refundStatus]}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {c.commissionStatus === 'pending' && c.refundStatus !== 'reversed' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleClearCommission(c.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-xs font-semibold text-emerald-200 cursor-pointer whitespace-nowrap disabled:opacity-50"
                        >
                          {language === 'en' ? 'Clear Commission' : language === 'hi' ? 'कमीशन क्लियर करें' : 'কমিশন ক্লিয়ার করুন'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SETTINGS: COMMISSION RATE & CONFIGURABLE MIN WITHDRAWAL */}
      {subTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className={`${surfaceClass} p-5 sm:p-6 space-y-5 max-w-xl`}>
          <div className="space-y-1">
            <h3 className="font-editorial text-lg font-bold text-white">{s.admin.settings.title}</h3>
            <p className="text-xs text-[#BFB5D6]">{s.admin.settings.subtitle}</p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="admin-aff-rate" className="block text-xs font-medium text-[#D6CDEA]">
              {s.admin.settings.rateLabel}
            </label>
            <input
              id="admin-aff-rate"
              type="number"
              min="1"
              max="50"
              step="0.5"
              value={rateInput}
              onChange={(e) => setRateInput(e.target.value)}
              className="w-full max-w-[220px] h-11 px-3.5 rounded-xl bg-[#0B0712] border border-white/[0.12] text-base font-bold font-mono-num text-[#F2C94C] focus:outline-none focus:border-[#8B2EFF]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="admin-min-wd" className="block text-xs font-medium text-[#D6CDEA]">
              {s.admin.settings.minWithdrawLabel}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="admin-min-wd"
                type="number"
                min="1"
                step="1"
                value={minWithdrawInput}
                onChange={(e) => setMinWithdrawInput(e.target.value)}
                placeholder={s.admin.settings.minWithdrawPlaceholder}
                className="flex-1 min-w-[220px] h-11 px-3.5 rounded-xl bg-[#0B0712] border border-white/[0.12] text-sm font-mono-num text-white placeholder:text-white/35 focus:outline-none focus:border-[#8B2EFF]"
              />
              {minWithdrawInput && (
                <button
                  type="button"
                  onClick={() => setMinWithdrawInput('')}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-white/[0.06] text-xs text-[#E5DCF5] cursor-pointer"
                >
                  {s.admin.actions.clearMin}
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#9689B3]">{s.admin.settings.minWithdrawHint}</p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="admin-clearance-days" className="block text-xs font-medium text-[#D6CDEA]">
              {language === 'en'
                ? 'Commission clearance days (empty = manual clearance only)'
                : language === 'hi'
                  ? 'कमीशन क्लीयरेंस दिन (खाली = केवल मैनुअल क्लीयरेंस)'
                  : 'কমিশন ক্লিয়ারেন্স দিন (খালি = শুধু ম্যানুয়াল ক্লিয়ারেন্স)'}
            </label>
            <input
              id="admin-clearance-days"
              type="number"
              min="1"
              step="1"
              value={clearanceDaysInput}
              onChange={(e) => setClearanceDaysInput(e.target.value)}
              placeholder={language === 'en' ? 'e.g. 7' : language === 'hi' ? 'जैसे 7' : 'যেমন 7'}
              className="w-full max-w-[220px] h-11 px-3.5 rounded-xl bg-[#0B0712] border border-white/[0.12] text-sm font-mono-num text-white placeholder:text-white/35 focus:outline-none focus:border-[#8B2EFF]"
            />
            <p className="text-[11px] text-[#9689B3]">
              {language === 'en'
                ? 'Leave empty until the business-approved period is set. Default policy: no automatic clearance.'
                : language === 'hi'
                  ? 'बिज़नेस द्वारा स्वीकृत अवधि तय होने तक खाली रखें। डिफ़ॉल्ट नीति: कोई स्वतः क्लीयरेंस नहीं।'
                  : 'ব্যবসায়িকভাবে অনুমোদিত সময়সীমা ঠিক না হওয়া পর্যন্ত খালি রাখুন। ডিফল্ট নীতি: কোনো স্বয়ংক্রিয় ক্লিয়ারেন্স নেই।'}
            </p>
          </div>

          <button
            type="submit"
            disabled={actionBusy}
            className="min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] hover:from-[#9A47FF] hover:to-[#6A24DE] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
          >
            {s.admin.actions.saveSettings}
          </button>
        </form>
      )}

      {/* Application Details Modal */}
      {selectedAffiliate && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedAffiliate(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[#120C1F] border border-[#8B2EFF]/35 p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
              <h3 className="font-editorial text-lg font-bold text-white">
                {s.admin.detailsModal.title}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedAffiliate(null)}
                className="h-8 w-8 rounded-lg bg-white/[0.06] flex items-center justify-center text-white cursor-pointer"
                aria-label={s.common.close}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs sm:text-sm">
              <div>
                <p className="text-[#9689B3]">{s.profile.fullNameLabel}</p>
                <p className="text-white font-semibold">{selectedAffiliate.fullName}</p>
              </div>
              <div>
                <p className="text-[#9689B3]">{s.profile.accountStatusLabel}</p>
                <p className={`font-semibold ${ADMIN_AFF_STATUS_COLOR[selectedAffiliate.status]}`}>
                  {s.statuses[selectedAffiliate.status]}
                </p>
              </div>
              <div>
                <p className="text-[#9689B3]">{s.profile.emailLabel}</p>
                <p className="font-mono-num text-[#E5DCF5] break-all">{selectedAffiliate.email}</p>
              </div>
              <div>
                <p className="text-[#9689B3]">{s.profile.mobileLabel}</p>
                <p className="font-mono-num text-[#E5DCF5]">{selectedAffiliate.mobile}</p>
              </div>
              <div>
                <p className="text-[#9689B3]">{s.admin.detailsModal.appliedAt}</p>
                <p className="font-mono-num text-[#E5DCF5]">{selectedAffiliate.appliedAt}</p>
              </div>
              <div>
                <p className="text-[#9689B3]">{s.admin.detailsModal.termsAccepted}</p>
                <p className="text-emerald-400 font-medium">
                  {selectedAffiliate.termsAccepted ? `Yes · ${selectedAffiliate.termsAcceptedAt || selectedAffiliate.appliedAt}` : 'No'}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-[#9689B3]">{s.admin.detailsModal.socialLabel}</p>
                <p className="text-[#E5DCF5]">
                  {selectedAffiliate.socialDetails || s.admin.detailsModal.noneProvided}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-[#9689B3]">{s.admin.cols.payment}</p>
                <p className="font-mono-num text-white">
                  {selectedAffiliate.paymentDetails.method === 'upi' &&
                  selectedAffiliate.paymentDetails.upiId
                    ? `UPI · ${selectedAffiliate.paymentDetails.upiId}`
                    : selectedAffiliate.paymentDetails.method === 'bank' &&
                        selectedAffiliate.paymentDetails.bank.accountNumber
                      ? `${selectedAffiliate.paymentDetails.bank.bankName} · ${maskBankAccountNumber(selectedAffiliate.paymentDetails.bank.accountNumber)} · ${selectedAffiliate.paymentDetails.bank.ifscCode}`
                      : s.payments.notAddedYet}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="admin-reason" className="block text-xs text-[#D6CDEA]">
                {s.admin.detailsModal.reasonInputLabel}
              </label>
              <input
                id="admin-reason"
                type="text"
                value={reasonNote}
                onChange={(e) => setReasonNote(e.target.value)}
                placeholder={s.admin.detailsModal.reasonPlaceholder}
                className="w-full h-10 px-3 rounded-xl bg-[#090611] border border-white/[0.12] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#8B2EFF]"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() => handleAffiliateAction(selectedAffiliate.id, 'under_review', reasonNote)}
                className="px-3.5 py-2 rounded-xl bg-[#8B2EFF]/25 border border-[#8B2EFF]/45 text-xs font-semibold text-white cursor-pointer"
              >
                {s.admin.actions.underReview}
              </button>
              <button
                type="button"
                onClick={() => handleAffiliateAction(selectedAffiliate.id, 'approved', '')}
                className="px-3.5 py-2 rounded-xl bg-emerald-600/25 border border-emerald-500/45 text-xs font-semibold text-emerald-200 cursor-pointer"
              >
                {s.admin.actions.approve}
              </button>
              <button
                type="button"
                onClick={() => handleAffiliateAction(selectedAffiliate.id, 'rejected', reasonNote)}
                className="px-3.5 py-2 rounded-xl bg-red-600/25 border border-red-500/45 text-xs font-semibold text-red-200 cursor-pointer"
              >
                {s.admin.actions.reject}
              </button>
              <button
                type="button"
                onClick={() => handleAffiliateAction(selectedAffiliate.id, 'suspended', reasonNote)}
                className="px-3.5 py-2 rounded-xl bg-orange-600/25 border border-orange-500/45 text-xs font-semibold text-orange-200 cursor-pointer"
              >
                {s.admin.actions.suspend}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
