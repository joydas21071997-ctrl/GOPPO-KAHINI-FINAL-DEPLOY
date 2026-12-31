import type { Language } from '../types/content';
import type {
  AffiliateStatus,
  CommissionStatus,
  RefundReversalStatus,
  WithdrawalStatus,
} from '../types/affiliate';

export interface AffiliateTranslationSet {
  brandTitle: string;
  brandSubtitle: string;
  demoBanner: string;
  previewModeLabel: string;
  previewModes: {
    public: string;
    draft: string;
    pending: string;
    under_review: string;
    approved: string;
    rejected: string;
    suspended: string;
  };
  previewReset: string;
  common: {
    bangla: string;
    hindi: string;
    all: string;
    save: string;
    cancel: string;
    close: string;
    copy: string;
    copied: string;
    share: string;
    whatsapp: string;
    facebook: string;
    telegram: string;
    twitter: string;
    edit: string;
    submit: string;
    backToLanding: string;
    goToLogin: string;
    joinCta: string;
    viewStatus: string;
    commissionRateTag: string;
  };
  statuses: Record<AffiliateStatus, string>;
  commissionStatuses: Record<CommissionStatus, string>;
  refundStatuses: Record<RefundReversalStatus, string>;
  withdrawalStatuses: Record<WithdrawalStatus, string>;
  tabs: {
    landing: string;
    register: string;
    status: string;
    dashboard: string;
    links: string;
    commissions: string;
    payments: string;
    withdraw: string;
    profile: string;
  };
  landing: {
    heroTitle: string;
    heroSubtitle: string;
    primaryCta: string;
    secondaryCta: string;
    highlights: Array<{ label: string; value: string }>;
    whatTitle: string;
    whatBody: string;
    howTitle: string;
    howSteps: Array<{ step: string; title: string; detail: string }>;
    rulesTitle: string;
    rules: string[];
    promoteStoriesTitle: string;
    promoteStoriesBody: string;
    exampleLinkLabel: string;
    exampleLinkNote: string;
    approvalNoteTitle: string;
    approvalNoteBody: string;
  };
  register: {
    heading: string;
    subheading: string;
    authRequiredTitle: string;
    authRequiredBody: string;
    authRequiredButton: string;
    alreadyActiveTitle: string;
    alreadyActiveBody: string;
    openDashboardBtn: string;
    submittedExactMessage: string;
    submittedSubnote: string;
    fullNameLabel: string;
    fullNamePlaceholder: string;
    emailLabel: string;
    emailPlaceholder: string;
    mobileLabel: string;
    mobilePlaceholder: string;
    languageLabel: string;
    socialLabel: string;
    socialPlaceholder: string;
    paymentMethodLabel: string;
    methodUpi: string;
    methodBank: string;
    upiLabel: string;
    upiPlaceholder: string;
    bankHolderLabel: string;
    bankNumberLabel: string;
    bankIfscLabel: string;
    bankNameLabel: string;
    termsLabel: string;
    saveDraftBtn: string;
    submitAppBtn: string;
    draftSavedMsg: string;
    errors: {
      fullNameRequired: string;
      emailInvalid: string;
      mobileInvalid: string;
      upiInvalid: string;
      bankIncomplete: string;
      termsRequired: string;
    };
  };
  statusPage: {
    heading: string;
    notAppliedTitle: string;
    notAppliedBody: string;
    submittedDateLabel: string;
    approvedDateLabel: string;
    affiliateIdLabel: string;
    assignedAfterApproval: string;
    reasonLabel: string;
    draftTitle: string;
    draftBody: string;
    continueAppBtn: string;
    pendingTitle: string;
    pendingBody: string;
    pendingLockNote: string;
    underReviewTitle: string;
    underReviewBody: string;
    approvedTitle: string;
    approvedBody: string;
    openDashboardBtn: string;
    openLinksBtn: string;
    rejectedTitle: string;
    rejectedBody: string;
    suspendedTitle: string;
    suspendedBody: string;
  };
  dashboard: {
    heading: string;
    subheading: string;
    affiliateIdLabel: string;
    commissionRuleNote: string;
    metrics: {
      totalClicks: string;
      uniqueClicks: string;
      referredCustomers: string;
      eligibleSales: string;
      conversionRate: string;
      pendingEarnings: string;
      availableEarnings: string;
      lifetimeEarnings: string;
    };
    quickLinksBtn: string;
    quickWithdrawBtn: string;
    recentActivityTitle: string;
    emptyActivity: string;
  };
  links: {
    heading: string;
    subheading: string;
    pickerTitle: string;
    pickerPlaceholder: string;
    generateBtn: string;
    alreadyExistsMsg: string;
    generatedMsg: string;
    securityNote: string;
    tableTitle: string;
    emptyTable: string;
    shareMessagePrefix: string;
    cols: {
      story: string;
      shortLink: string;
      createdAt: string;
      totalClicks: string;
      uniqueClicks: string;
      eligibleSales: string;
      conversionRate: string;
      status: string;
      actions: string;
    };
    statusActive: string;
    statusPaused: string;
  };
  commissions: {
    heading: string;
    subheading: string;
    empty: string;
    rulesTitle: string;
    rules: string[];
    cols: {
      story: string;
      ticketPrice: string;
      rate: string;
      amount: string;
      date: string;
      commissionStatus: string;
      refundStatus: string;
    };
  };
  withdraw: {
    heading: string;
    subheading: string;
    availableLabel: string;
    pendingExcludedNote: string;
    minPolicyLabel: string;
    minNotConfigured: string;
    amountLabel: string;
    amountPlaceholder: string;
    methodLabel: string;
    detailsLabel: string;
    submitBtn: string;
    successMsg: string;
    missingBannerExact: string;
    missingBannerSub: string;
    goToPaymentsBtn: string;
    historyTitle: string;
    emptyHistory: string;
    cols: {
      requestId: string;
      amount: string;
      method: string;
      destination: string;
      date: string;
      status: string;
    };
    errors: {
      amountInvalid: string;
      exceedsAvailable: string;
      belowAdminMin: string;
      missingDetails: string;
    };
  };
  payments: {
    heading: string;
    subheading: string;
    privacyNote: string;
    preferredLabel: string;
    notAddedYet: string;
    upiSectionTitle: string;
    bankSectionTitle: string;
    addEditBtn: string;
    saveBtn: string;
    savedMsg: string;
    savedSummaryTitle: string;
    accountMaskedLabel: string;
    clearUpiBtn: string;
    clearBankBtn: string;
    errors: {
      upiInvalid: string;
      bankIncomplete: string;
      preferredMissing: string;
    };
  };
  profile: {
    heading: string;
    subheading: string;
    affiliateIdLabel: string;
    accountStatusLabel: string;
    emailLabel: string;
    fullNameLabel: string;
    mobileLabel: string;
    languageLabel: string;
    socialLabel: string;
    paymentMethodLabel: string;
    savedMsg: string;
  };
  admin: {
    heading: string;
    subheading: string;
    demoNote: string;
    tabs: {
      overview: string;
      affiliates: string;
      storyStats: string;
      withdrawals: string;
      commissions: string;
      settings: string;
    };
    metrics: {
      totalAffiliates: string;
      pendingQueue: string;
      eligibleSales: string;
      commissionRate: string;
      pendingLiability: string;
      availableLiability: string;
      totalPaidOut: string;
      minWithdrawal: string;
    };
    notSet: string;
    searchPlaceholder: string;
    noMatches: string;
    cols: {
      affiliate: string;
      contact: string;
      payment: string;
      performance: string;
      earnings: string;
      status: string;
      actions: string;
      story: string;
      linksCount: string;
      totalClicks: string;
      uniqueClicks: string;
      sales: string;
      amount: string;
      requested: string;
    };
    actions: {
      viewDetails: string;
      underReview: string;
      approve: string;
      reject: string;
      suspend: string;
      reactivate: string;
      markPaid: string;
      saveSettings: string;
      clearMin: string;
    };
    detailsModal: {
      title: string;
      socialLabel: string;
      noneProvided: string;
      termsAccepted: string;
      appliedAt: string;
      approvedAt: string;
      reasonInputLabel: string;
      reasonPlaceholder: string;
    };
    settings: {
      title: string;
      subtitle: string;
      rateLabel: string;
      minWithdrawLabel: string;
      minWithdrawPlaceholder: string;
      minWithdrawHint: string;
      savedMsg: string;
      rateError: string;
      minError: string;
    };
    actionUpdatedPrefix: string;
  };
}

const bn: AffiliateTranslationSet = {
  brandTitle: 'Goppo Kahini অ্যাফিলিয়েট প্রোগ্রাম',
  brandSubtitle: 'প্রথম যোগ্য স্টোরি টিকিট বিক্রয়ে ১৫% কমিশন · বাংলা ও হিন্দি পার্টনার পোর্টাল',
  demoBanner:
    'ডেমো প্রিভিউ মোড: নিচের সকল পরিসংখ্যান, ক্লিক, কমিশন ও উত্তোলন তথ্য নমুনা ডেটা। ব্যাকএন্ড ইন্টিগ্রেশন সম্পন্ন হলে আসল হিসাব দেখানো হবে।',
  previewModeLabel: 'প্রিভিউ অবস্থা (ডেমো):',
  previewModes: {
    public: 'পাবলিক / আবেদন করেননি',
    draft: 'ড্রাফট',
    pending: 'অপেক্ষমাণ (Pending)',
    under_review: 'পর্যালোচনাধীন',
    approved: 'অনুমোদিত (Active Demo)',
    rejected: 'প্রত্যাখ্যাত',
    suspended: 'স্থগিত',
  },
  previewReset: 'ডেমো রিসেট',
  common: {
    bangla: 'বাংলা',
    hindi: 'हिंदी',
    all: 'সবগুলো',
    save: 'সংরক্ষণ করুন',
    cancel: 'বাতিল',
    close: 'বন্ধ করুন',
    copy: 'কপি করুন',
    copied: 'কপি হয়েছে',
    share: 'শেয়ার করুন',
    whatsapp: 'WhatsApp',
    facebook: 'Facebook',
    telegram: 'Telegram',
    twitter: 'X',
    edit: 'সম্পাদনা করুন',
    submit: 'জমা দিন',
    backToLanding: 'প্রোগ্রাম বিবরণে ফিরুন',
    goToLogin: 'লগইন / অ্যাকাউন্টে যান',
    joinCta: 'অ্যাফিলিয়েট প্রোগ্রামে যোগ দিন',
    viewStatus: 'আবেদনের অবস্থা দেখুন',
    commissionRateTag: '১৫% কমিশন',
  },
  statuses: {
    draft: 'ড্রাফট',
    pending: 'অপেক্ষমাণ',
    under_review: 'পর্যালোচনাধীন',
    approved: 'অনুমোদিত',
    rejected: 'প্রত্যাখ্যাত',
    suspended: 'স্থগিত',
  },
  commissionStatuses: {
    pending: 'অপেক্ষমাণ',
    approved: 'অনুমোদিত',
    available: 'উত্তোলনযোগ্য',
    reversed: 'রিভার্সড',
  },
  refundStatuses: {
    none: 'নেই',
    refunded: 'রিফান্ড হয়েছে',
    reversed: 'রিভার্সড',
  },
  withdrawalStatuses: {
    pending: 'অপেক্ষমাণ',
    under_review: 'পর্যালোচনাধীন',
    approved: 'অনুমোদিত',
    rejected: 'প্রত্যাখ্যাত',
    paid: 'পরিশোধিত',
  },
  tabs: {
    landing: 'প্রোগ্রাম পরিচিতি',
    register: 'আবেদন ফর্ম',
    status: 'আবেদনের অবস্থা',
    dashboard: 'ড্যাশবোর্ড',
    links: 'আমার স্টোরি লিংক',
    commissions: 'কমিশন ইতিহাস',
    payments: 'পেমেন্টের তথ্য',
    withdraw: 'উত্তোলন',
    profile: 'প্রোফাইল',
  },
  landing: {
    heroTitle: 'Goppo Kahini-এর গল্প শেয়ার করুন, প্রতি যোগ্য বিক্রয়ে ১৫% আয় করুন',
    heroSubtitle:
      'বাংলা ও হিন্দি অডিও স্টোরির জন্য স্বচ্ছ পার্টনার প্রোগ্রাম। অ্যাডমিন অনুমোদনের পর প্রতিটি গল্পের জন্য আলাদা শর্ট রেফারেল লিংক তৈরি করে আয় শুরু করুন।',
    primaryCta: 'অ্যাফিলিয়েট প্রোগ্রামে যোগ দিন',
    secondaryCta: 'আবেদনের অবস্থা দেখুন',
    highlights: [
      { label: 'যোগ্য কমিশন হার', value: '১৫%' },
      { label: 'কমিশনের ধরন', value: 'প্রতি গ্রাহকে একবার' },
      { label: 'লিংক ফরম্যাট', value: 'গল্পভিত্তিক শর্ট লিংক' },
      { label: 'অনুমোদন প্রক্রিয়া', value: 'অ্যাডমিন যাচাইকরণ' },
    ],
    whatTitle: 'অ্যাফিলিয়েট প্রোগ্রাম কী?',
    whatBody:
      'এটি একটি আমন্ত্রণ-ও-অনুমোদনভিত্তিক পার্টনার প্রোগ্রাম। আপনি আপনার YouTube, Instagram, Facebook, Telegram বা WhatsApp কমিউনিটিতে Goppo Kahini-এর পছন্দের গল্পগুলো শেয়ার করে প্রথম যোগ্য স্টোরি টিকিট বিক্রয়ের উপর ১৫% কমিশন অর্জন করতে পারবেন। সাধারণ লগইন করা ব্যবহারকারীরা স্বয়ংক্রিয়ভাবে অ্যাফিলিয়েট হন না।',
    howTitle: 'কীভাবে কাজ করে',
    howSteps: [
      {
        step: '০১',
        title: 'আবেদন জমা দিন',
        detail: 'লগইন করে আলাদা আবেদন ফর্মে নাম, যোগাযোগ ও সোশ্যাল প্রোফাইল দিয়ে আবেদন করুন। অনুমোদনের আগে কোনো পেমেন্ট তথ্য নেওয়া হয় না।',
      },
      {
        step: '০২',
        title: 'অ্যাডমিন পর্যালোচনা ও অনুমোদন',
        detail: 'আবেদনটি Pending / Under Review অবস্থায় যাবে। যাচাই শেষে অনুমোদিত হলে ইউনিক Affiliate ID দেওয়া হবে।',
      },
      {
        step: '০৩',
        title: 'গল্পভিত্তিক শর্ট লিংক তৈরি করুন',
        detail: 'প্রকাশিত গল্পের তালিকা থেকে যেকোনো গল্প বেছে নিয়ে নিজস্ব শর্ট লিংক তৈরি ও শেয়ার করুন।',
      },
      {
        step: '০৪',
        title: 'কমিশন ট্র্যাক ও উত্তোলন করুন',
        detail: 'শুধুমাত্র ব্যাকএন্ড-যাচাইকৃত প্রথম যোগ্য টিকিট ক্রয়ে ১৫% কমিশন যুক্ত হয় এবং উত্তোলন অনুরোধ করা যায়।',
      },
    ],
    rulesTitle: 'মূল কমিশন নীতিমালা',
    rules: [
      'শুধুমাত্র রেফারকৃত গ্রাহকের প্রথম যোগ্য সফল Story Ticket ক্রয়ে ১৫% কমিশন প্রযোজ্য।',
      'একই গ্রাহকের পরবর্তী ক্রয়ে অতিরিক্ত কমিশন দেওয়া হবে না।',
      'N Pass ক্রয় কমিশনের আওতাভুক্ত নয়।',
      'Pending বা Failed পেমেন্ট কমিশনের জন্য যোগ্য নয়।',
      'রিফান্ড হলে সংশ্লিষ্ট কমিশন রিভার্স করা হবে।',
      'শুধুমাত্র ব্যাকএন্ড-যাচাইকৃত Cashfree পেমেন্টই চূড়ান্ত হিসেবে গণ্য হবে।',
    ],
    promoteStoriesTitle: 'আলাদা আলাদা গল্প প্রমোট করুন',
    promoteStoriesBody:
      'অনুমোদিত অ্যাফিলিয়েটরা প্রকাশিত প্রতিটি গল্পের জন্য আলাদা ইউনিক শর্ট লিংক তৈরি করতে পারেন। এতে কোনো ইন্টারনাল ডেটাবেস ID দেখানো হয় না এবং প্রতিটি লিংকের ক্লিক, ইউনিক ক্লিক ও বিক্রয় আলাদাভাবে দেখা যায়।',
    exampleLinkLabel: 'উদাহরণ শর্ট লিংক (নমুনা)',
    exampleLinkNote: 'উপরের লিংকটি কেবল উদাহরণের জন্য দেখানো হয়েছে।',
    approvalNoteTitle: 'গুরুত্বপূর্ণ অনুমোদন নোট',
    approvalNoteBody:
      'Goppo Kahini-এর সাধারণ অ্যাকাউন্ট তৈরি বা লগইন করলে কেউ অ্যাফিলিয়েট হয়ে যান না। আবেদন জমা দেওয়ার পর অ্যাডমিন অনুমোদন না দেওয়া পর্যন্ত কোনো রেফারেল লিংক বা ড্যাশবোর্ড সক্রিয় হয় না।',
  },
  register: {
    heading: 'অ্যাফিলিয়েট আবেদন ফর্ম',
    subheading: 'আবেদন জমা দেওয়ার পর সেটি অ্যাডমিন পর্যালোচনার তালিকায় যাবে।',
    authRequiredTitle: 'আবেদন করার আগে লগইন করুন',
    authRequiredBody:
      'অ্যাফিলিয়েট আবেদন জমা দিতে আপনার Goppo Kahini অ্যাকাউন্টে লগইন থাকা বাধ্যতামূলক। লগইন করলেই স্বয়ংক্রিয়ভাবে অ্যাফিলিয়েট অ্যাক্সেস চালু হবে না।',
    authRequiredButton: 'লগইন / রেজিস্ট্রেশন পেজে যান',
    alreadyActiveTitle: 'আপনার অ্যাফিলিয়েট অ্যাকাউন্ট ইতিমধ্যে সক্রিয়',
    alreadyActiveBody: 'আপনি সরাসরি ড্যাশবোর্ড ও গল্পভিত্তিক শর্ট লিংক ব্যবহার করতে পারেন।',
    openDashboardBtn: 'ড্যাশবোর্ড খুলুন',
    submittedExactMessage: 'Your Affiliate Application has been submitted and is under review.',
    submittedSubnote:
      'আপনার অ্যাফিলিয়েট আবেদন সফলভাবে জমা হয়েছে এবং পর্যালোচনাধীন রয়েছে। অ্যাডমিন অনুমোদন দিলে আপনার Affiliate ID ও ড্যাশবোর্ড চালু হবে।',
    fullNameLabel: 'পূর্ণ নাম *',
    fullNamePlaceholder: 'আপনার পূর্ণ নাম লিখুন',
    emailLabel: 'ইমেইল ঠিকানা *',
    emailPlaceholder: 'you@example.com',
    mobileLabel: 'মোবাইল নম্বর *',
    mobilePlaceholder: '১০ সংখ্যার মোবাইল নম্বর',
    languageLabel: 'পছন্দের ভাষা *',
    socialLabel: 'প্রমোশনাল / সোশ্যাল মিডিয়া তথ্য (ঐচ্ছিক)',
    socialPlaceholder: 'YouTube চ্যানেল, Instagram, Facebook পেজ বা Telegram গ্রুপ লিংক',
    paymentMethodLabel: 'পেমেন্ট মাধ্যম *',
    methodUpi: 'UPI আইডি',
    methodBank: 'ব্যাংক অ্যাকাউন্ট',
    upiLabel: 'UPI আইডি *',
    upiPlaceholder: 'example@okaxis',
    bankHolderLabel: 'অ্যাকাউন্ট হোল্ডারের নাম *',
    bankNumberLabel: 'ব্যাংক অ্যাকাউন্ট নম্বর *',
    bankIfscLabel: 'IFSC কোড *',
    bankNameLabel: 'ব্যাংকের নাম *',
    termsLabel:
      'আমি Goppo Kahini অ্যাফিলিয়েট প্রোগ্রামের শর্তাবলী এবং ১৫% এককালীন যোগ্য কমিশন নীতিমালায় সম্মত।',
    saveDraftBtn: 'ড্রাফট সংরক্ষণ করুন',
    submitAppBtn: 'আবেদন জমা দিন',
    draftSavedMsg: 'আপনার আবেদনটি ড্রাফট হিসেবে সংরক্ষিত হয়েছে।',
    errors: {
      fullNameRequired: 'পূর্ণ নাম প্রদান করা আবশ্যক।',
      emailInvalid: 'সঠিক ইমেইল ঠিকানা লিখুন।',
      mobileInvalid: 'সঠিক ১০ সংখ্যার মোবাইল নম্বর লিখুন।',
      upiInvalid: 'সঠিক UPI আইডি লিখুন (যেমন name@okaxis)।',
      bankIncomplete: 'ব্যাংক অ্যাকাউন্টের সকল আবশ্যিক তথ্য পূরণ করুন।',
      termsRequired: 'আবেদন জমা দিতে শর্তাবলীতে সম্মতি দিন।',
    },
  },
  statusPage: {
    heading: 'অ্যাফিলিয়েট আবেদনের অবস্থা',
    notAppliedTitle: 'এখনো কোনো আবেদন জমা দেওয়া হয়নি',
    notAppliedBody: 'অ্যাফিলিয়েট হতে আলাদা আবেদন ফর্ম পূরণ করে অ্যাডমিন অনুমোদনের জন্য জমা দিন।',
    submittedDateLabel: 'জমার তারিখ',
    approvedDateLabel: 'অনুমোদনের তারিখ',
    affiliateIdLabel: 'Affiliate ID',
    assignedAfterApproval: 'অনুমোদনের পর নির্ধারিত হবে',
    reasonLabel: 'অ্যাডমিন নোট / কারণ',
    draftTitle: 'আপনার আবেদন এখনো ড্রাফট অবস্থায় রয়েছে',
    draftBody: 'পর্যালোচনার জন্য পাঠাতে আবেদনটি সম্পূর্ণ করে জমা দিন।',
    continueAppBtn: 'আবেদন সম্পূর্ণ করুন',
    pendingTitle: 'আপনার আবেদনটি অনুমোদনের অপেক্ষায় রয়েছে',
    pendingBody:
      'Your Affiliate Application has been submitted and is under review. অ্যাডমিন দল তথ্য যাচাই শেষ করলে এখানেই আপডেট পাবেন।',
    pendingLockNote:
      'নিরাপত্তা নীতির কারণে আবেদন অনুমোদিত না হওয়া পর্যন্ত কোনো রেফারেল লিংক, সক্রিয় টুল বা উত্তোলনযোগ্য ব্যালেন্স প্রদর্শিত হবে না।',
    underReviewTitle: 'আপনার আবেদনটি পর্যালোচনাধীন (Under Review)',
    underReviewBody:
      'অ্যাডমিন টিম আপনার যোগাযোগ ও পেমেন্ট তথ্য যাচাই করছে। অনুমোদন সম্পন্ন হলে ড্যাশবোর্ড ও শর্ট লিংক স্বয়ংক্রিয়ভাবে খুলে যাবে।',
    approvedTitle: 'স্বাগতম! আপনার অ্যাফিলিয়েট অ্যাকাউন্ট অনুমোদিত হয়েছে',
    approvedBody:
      'আপনার ড্যাশবোর্ড এবং গল্পভিত্তিক শর্ট রেফারেল লিংক তৈরি করার সুবিধা এখন সক্রিয়।',
    openDashboardBtn: 'ড্যাশবোর্ডে যান',
    openLinksBtn: 'আমার স্টোরি লিংক খুলুন',
    rejectedTitle: 'আপনার আবেদনটি প্রত্যাখ্যাত হয়েছে',
    rejectedBody: 'বর্তমানে এই অ্যাকাউন্টের জন্য অ্যাফিলিয়েট সুবিধা বন্ধ রয়েছে।',
    suspendedTitle: 'আপনার অ্যাফিলিয়েট অ্যাকাউন্ট স্থগিত করা হয়েছে',
    suspendedBody: 'নীতিমালা পর্যালোচনার কারণে সকল সক্রিয় রেফারেল ও উত্তোলন সুবিধা সাময়িকভাবে বন্ধ আছে।',
  },
  dashboard: {
    heading: 'অ্যাফিলিয়েট ড্যাশবোর্ড',
    subheading: 'অনুমোদিত পার্টনার হিসেবে আপনার সামগ্রিক পারফরম্যান্স সারসংক্ষেপ।',
    affiliateIdLabel: 'Affiliate ID',
    commissionRuleNote: 'কমিশন হার: প্রথম যোগ্য সফল Story Ticket ক্রয়ে ১৫% এককালীন কমিশন',
    metrics: {
      totalClicks: 'মোট ক্লিক',
      uniqueClicks: 'ইউনিক ক্লিক',
      referredCustomers: 'রেফারকৃত গ্রাহক',
      eligibleSales: 'যোগ্য বিক্রয়',
      conversionRate: 'কনভার্সন রেট',
      pendingEarnings: 'অপেক্ষমাণ আয়',
      availableEarnings: 'উত্তোলনযোগ্য আয়',
      lifetimeEarnings: 'মোট আজীবন আয়',
    },
    quickLinksBtn: 'আমার স্টোরি লিংক তৈরি করুন',
    quickWithdrawBtn: 'উত্তোলন অনুরোধ করুন',
    recentActivityTitle: 'সাম্প্রতিক কার্যক্রম',
    emptyActivity: 'এখনো কোনো সাম্প্রতিক কার্যক্রম নেই।',
  },
  links: {
    heading: 'আমার স্টোরি লিংক (My Story Links)',
    subheading: 'প্রকাশিত গল্প নির্বাচন করে প্রতিটি গল্পের জন্য আলাদা ইউনিক শর্ট রেফারেল লিংক তৈরি করুন।',
    pickerTitle: 'নতুন গল্পভিত্তিক শর্ট লিংক তৈরি করুন',
    pickerPlaceholder: 'প্রকাশিত গল্প নির্বাচন করুন...',
    generateBtn: 'শর্ট লিংক তৈরি করুন',
    alreadyExistsMsg: 'এই গল্পের জন্য আপনার একটি শর্ট লিংক ইতিমধ্যেই তৈরি রয়েছে।',
    generatedMsg: 'নতুন ইউনিক শর্ট রেফারেল লিংক সফলভাবে তৈরি হয়েছে।',
    securityNote: 'পাবলিক লিংকে কোনো ইন্টারনাল ডেটাবেস ID প্রকাশ করা হয় না। ফরম্যাট: goppokahini.in/r/<shortCode>',
    tableTitle: 'তৈরি করা শর্ট লিংকের তালিকা',
    emptyTable: 'এখনো কোনো স্টোরি শর্ট লিংক তৈরি করা হয়নি।',
    shareMessagePrefix: 'Goppo Kahini-তে এই চমৎকার গল্পটি শুনুন:',
    cols: {
      story: 'গল্পের শিরোনাম',
      shortLink: 'শর্ট রেফারেল লিংক',
      createdAt: 'তৈরির তারিখ',
      totalClicks: 'মোট ক্লিক',
      uniqueClicks: 'ইউনিক ক্লিক',
      eligibleSales: 'যোগ্য বিক্রয়',
      conversionRate: 'কনভার্সন',
      status: 'অবস্থা',
      actions: 'কপি ও শেয়ার',
    },
    statusActive: 'সক্রিয়',
    statusPaused: 'বিরত',
  },
  commissions: {
    heading: 'কমিশন ইতিহাস',
    subheading: 'গল্পভিত্তিক ১৫% কমিশন এবং রিফান্ড/রিভার্সাল স্ট্যাটাস।',
    empty: 'এখনো কোনো কমিশন রেকর্ড পাওয়া যায়নি।',
    rulesTitle: 'কমিশন হিসাবের নিয়মাবলী',
    rules: [
      'রেফারকৃত গ্রাহকের কেবল প্রথম যোগ্য সফল Story Ticket ক্রয়ে ১৫% কমিশন পাওয়া যাবে।',
      'একই গ্রাহকের পরবর্তী ক্রয়ে কোনো অতিরিক্ত কমিশন যুক্ত হবে না।',
      'N Pass ক্রয় এই প্রোগ্রামের বাইরে থাকবে।',
      'Pending বা Failed পেমেন্ট কমিশনের জন্য যোগ্য নয়।',
      'গ্রাহক রিফান্ড নিলে সংশ্লিষ্ট কমিশন রিভার্স করা হবে।',
      'শুধু ব্যাকএন্ড-যাচাইকৃত Cashfree পেমেন্টেই চূড়ান্ত কমিশন অনুমোদিত হয়।',
    ],
    cols: {
      story: 'গল্পের নাম',
      ticketPrice: 'টিকিট মূল্য',
      rate: 'হার',
      amount: 'কমিশন',
      date: 'ক্রয়ের তারিখ',
      commissionStatus: 'কমিশন অবস্থা',
      refundStatus: 'রিফান্ড / রিভার্সাল',
    },
  },
  withdraw: {
    heading: 'উত্তোলন ব্যবস্থাপনা',
    subheading: 'শুধুমাত্র অনুমোদিত উত্তোলনযোগ্য ব্যালেন্স থেকে অনুরোধ পাঠান।',
    availableLabel: 'উত্তোলনযোগ্য ব্যালেন্স',
    pendingExcludedNote: 'অপেক্ষমাণ (Pending) কমিশন উত্তোলনযোগ্য ব্যালেন্সে অন্তর্ভুক্ত করা হয় না।',
    minPolicyLabel: 'ন্যূনতম উত্তোলন সীমা',
    minNotConfigured: 'অ্যাডমিন কর্তৃক এখনো নির্ধারিত হয়নি',
    amountLabel: 'উত্তোলনের পরিমাণ (INR) *',
    amountPlaceholder: 'পরিমাণ লিখুন',
    methodLabel: 'পেমেন্ট মাধ্যম',
    detailsLabel: 'পেমেন্ট তথ্য',
    submitBtn: 'উত্তোলন অনুরোধ জমা দিন',
    successMsg: 'উত্তোলন অনুরোধ সফলভাবে জমা হয়েছে এবং Pending অবস্থায় রয়েছে।',
    missingBannerExact: 'Please add your payment details before submitting a withdrawal request.',
    missingBannerSub: 'উত্তোলন অনুরোধ পাঠানোর আগে ব্যক্তিগত "পেমেন্টের তথ্য" সেকশনে আপনার UPI অথবা ব্যাংক তথ্য যুক্ত করুন।',
    goToPaymentsBtn: 'পেমেন্টের তথ্য যোগ করুন',
    historyTitle: 'উত্তোলন অনুরোধের ইতিহাস',
    emptyHistory: 'এখনো কোনো উত্তোলন অনুরোধ নেই।',
    cols: {
      requestId: 'রিকোয়েস্ট ID',
      amount: 'পরিমাণ',
      method: 'মাধ্যম',
      destination: 'পেমেন্ট তথ্য',
      date: 'তারিখ',
      status: 'অবস্থা',
    },
    errors: {
      amountInvalid: 'সঠিক ধনাত্মক টাকার পরিমাণ লিখুন।',
      exceedsAvailable: 'অনুরোধকৃত পরিমাণ উত্তোলনযোগ্য ব্যালেন্সের চেয়ে বেশি হতে পারবে না।',
      belowAdminMin: 'অ্যাডমিন নির্ধারিত ন্যূনতম উত্তোলন সীমা:',
      missingDetails: 'Please add your payment details before submitting a withdrawal request.',
    },
  },
  payments: {
    heading: 'পেমেন্টের তথ্য (Payment Details)',
    subheading: 'অনুমোদিত অ্যাকাউন্ট মালিকের ব্যক্তিগত উত্তোলন তথ্য — এখানে UPI ও ব্যাংক তথ্য যোগ বা সম্পাদনা করুন।',
    privacyNote: 'গোপনীয়তা নোট: আপনার UPI ও ব্যাংক তথ্য ব্যাকএন্ডে এনক্রিপ্ট করে সংরক্ষণ করা হয় এবং শুধু আপনি ও অনুমোদিত অ্যাডমিন দেখতে পারেন। ব্যাংক অ্যাকাউন্ট নম্বর ড্যাশবোর্ডে মাস্ক করে দেখানো হয়।',
    preferredLabel: 'পছন্দের উত্তোলন মাধ্যম',
    notAddedYet: 'এখনো যুক্ত করা হয়নি',
    upiSectionTitle: 'UPI পেমেন্ট',
    bankSectionTitle: 'ব্যাংক ট্রান্সফার',
    addEditBtn: 'পেমেন্ট তথ্য যোগ / সম্পাদনা করুন',
    saveBtn: 'পেমেন্ট তথ্য সংরক্ষণ করুন',
    savedMsg: 'আপনার পেমেন্ট তথ্য সফলভাবে সংরক্ষিত হয়েছে।',
    savedSummaryTitle: 'সংরক্ষিত পেমেন্ট মাধ্যম (মাস্কড প্রিভিউ)',
    accountMaskedLabel: 'অ্যাকাউন্ট নম্বর (মাস্কড)',
    clearUpiBtn: 'UPI সরান',
    clearBankBtn: 'ব্যাংক তথ্য সরান',
    errors: {
      upiInvalid: 'সঠিক UPI আইডি লিখুন (যেমন name@okaxis)।',
      bankIncomplete: 'ব্যাংক অ্যাকাউন্টের সকল তথ্য (হোল্ডারের নাম, নম্বর, IFSC ও ব্যাংকের নাম) পূরণ করুন।',
      preferredMissing: 'পছন্দের উত্তোলন মাধ্যম হিসেবে নির্বাচন করার আগে তার তথ্য পূরণ করুন।',
    },
  },
  profile: {
    heading: 'অ্যাফিলিয়েট প্রোফাইল',
    subheading: 'আপনার ব্যক্তিগত, যোগাযোগ ও পেমেন্ট তথ্য পরিচালনা করুন।',
    affiliateIdLabel: 'Affiliate ID',
    accountStatusLabel: 'অ্যাকাউন্ট অবস্থা',
    emailLabel: 'ইমেইল',
    fullNameLabel: 'পূর্ণ নাম',
    mobileLabel: 'মোবাইল নম্বর',
    languageLabel: 'পছন্দের ভাষা',
    socialLabel: 'প্রমোশনাল / সোশ্যাল মিডিয়া তথ্য',
    paymentMethodLabel: 'পেমেন্ট মাধ্যম',
    savedMsg: 'প্রোফাইল তথ্য সফলভাবে আপডেট হয়েছে।',
  },
  admin: {
    heading: 'অ্যাফিলিয়েট ম্যানেজমেন্ট (Admin Studio)',
    subheading: 'আবেদন অনুমোদন, গল্পভিত্তিক রেফারেল পরিসংখ্যান, কমিশন দায় ও উত্তোলন পরিচালনা।',
    demoNote: 'ডেমো স্টোর মোড: এই পরিবর্তনগুলো শুধু বর্তমান ব্রাউজার প্রিভিউতে সংরক্ষিত হচ্ছে (কোনো Firestore রাইট নয়)।',
    tabs: {
      overview: 'সারসংক্ষেপ',
      affiliates: 'আবেদন ও অ্যাফিলিয়েট',
      storyStats: 'গল্পভিত্তিক পরিসংখ্যান',
      withdrawals: 'উত্তোলন অনুরোধ',
      commissions: 'কমিশন ও রিফান্ড',
      settings: 'নীতিমালা সেটিংস',
    },
    metrics: {
      totalAffiliates: 'মোট অ্যাকাউন্ট',
      pendingQueue: 'অপেক্ষমাণ / পর্যালোচনায়',
      eligibleSales: 'মোট যোগ্য বিক্রয়',
      commissionRate: 'কমিশন হার',
      pendingLiability: 'অপেক্ষমাণ দায়',
      availableLiability: 'উত্তোলনযোগ্য দায়',
      totalPaidOut: 'মোট পরিশোধিত',
      minWithdrawal: 'ন্যূনতম উত্তোলন',
    },
    notSet: 'নির্ধারিত নয়',
    searchPlaceholder: 'নাম, ইমেইল বা Affiliate ID খুঁজুন...',
    noMatches: 'কোনো তথ্য পাওয়া যায়নি।',
    cols: {
      affiliate: 'অ্যাফিলিয়েট',
      contact: 'যোগাযোগ',
      payment: 'পেমেন্ট তথ্য',
      performance: 'ক্লিক / বিক্রয়',
      earnings: 'উত্তোলনযোগ্য / মোট',
      status: 'অবস্থা',
      actions: 'পদক্ষেপ',
      story: 'গল্পের শিরোনাম',
      linksCount: 'মোট লিংক',
      totalClicks: 'মোট ক্লিক',
      uniqueClicks: 'ইউনিক ক্লিক',
      sales: 'যোগ্য বিক্রয়',
      amount: 'পরিমাণ',
      requested: 'তারিখ',
    },
    actions: {
      viewDetails: 'বিস্তারিত',
      underReview: 'পর্যালোচনায় নিন',
      approve: 'অনুমোদন',
      reject: 'প্রত্যাখ্যান',
      suspend: 'স্থগিত',
      reactivate: 'পুনরায় সক্রিয়',
      markPaid: 'পরিশোধিত চিহ্নিত করুন',
      saveSettings: 'সেটিংস সংরক্ষণ করুন',
      clearMin: 'সীমা সরান',
    },
    detailsModal: {
      title: 'আবেদনের বিস্তারিত তথ্য',
      socialLabel: 'সোশ্যাল / প্রমোশনাল তথ্য',
      noneProvided: 'উল্লেখ করা হয়নি',
      termsAccepted: 'শর্তাবলী সম্মতি',
      appliedAt: 'আবেদনের তারিখ',
      approvedAt: 'অনুমোদনের তারিখ',
      reasonInputLabel: 'স্ট্যাটাস নোট / কারণ (ঐচ্ছিক)',
      reasonPlaceholder: 'প্রত্যাখ্যান বা স্থগিত করার কারণ লিখুন...',
    },
    settings: {
      title: 'কমিশন ও উত্তোলন কনফিগারেশন',
      subtitle: 'ন্যূনতম উত্তোলন সীমা কখনো কোডে ফিক্স করা হয় না — অ্যাডমিন এখান থেকে নির্ধারণ করবেন।',
      rateLabel: 'কমিশন শতাংশ (%)',
      minWithdrawLabel: 'ন্যূনতম উত্তোলন পরিমাণ (INR, ঐচ্ছিক)',
      minWithdrawPlaceholder: 'খালি রাখলে কোনো ন্যূনতম সীমা থাকবে না',
      minWithdrawHint: 'ফাঁকা রেখে সংরক্ষণ করলে ন্যূনতম সীমা "নির্ধারিত নয়" হিসেবে দেখাবে।',
      savedMsg: 'নীতিমালা সেটিংস সফলভাবে আপডেট হয়েছে।',
      rateError: 'কমিশন হার ১% থেকে ৫০%-এর মধ্যে হতে হবে।',
      minError: 'ন্যূনতম উত্তোলন সীমা অবশ্যই ধনাত্মক সংখ্যা হতে হবে।',
    },
    actionUpdatedPrefix: 'আপডেট হয়েছে:',
  },
};

const hi: AffiliateTranslationSet = {
  brandTitle: 'Goppo Kahini एफिलिएट प्रोग्राम',
  brandSubtitle: 'पहली पात्र स्टोरी टिकट बिक्री पर 15% कमीशन · बांग्ला और हिंदी पार्टनर पोर्टल',
  demoBanner:
    'डेमो प्रीव्यू मोड: नीचे दिए गए सभी आंकड़े, क्लिक, कमीशन और निकासी रिकॉर्ड नमूना डेटा हैं। बैकएंड एकीकरण के बाद वास्तविक डेटा दिखाया जाएगा।',
  previewModeLabel: 'प्रीव्यू स्थिति (डेमो):',
  previewModes: {
    public: 'पब्लिक / आवेदन नहीं',
    draft: 'ड्राफ्ट',
    pending: 'लंबित (Pending)',
    under_review: 'समीक्षाधीन',
    approved: 'स्वीकृत (Active Demo)',
    rejected: 'अस्वीकृत',
    suspended: 'निलंबित',
  },
  previewReset: 'डेमो रीसेट',
  common: {
    bangla: 'বাংলা',
    hindi: 'हिंदी',
    all: 'सभी',
    save: 'सहेजें',
    cancel: 'रद्द करें',
    close: 'बंद करें',
    copy: 'कॉपी करें',
    copied: 'कॉपी हो गया',
    share: 'शेयर करें',
    whatsapp: 'WhatsApp',
    facebook: 'Facebook',
    telegram: 'Telegram',
    twitter: 'X',
    edit: 'संपादित करें',
    submit: 'सबमिट करें',
    backToLanding: 'प्रोग्राम विवरण पर लौटें',
    goToLogin: 'लॉगिन / अकाउंट पर जाएं',
    joinCta: 'एफिलिएट प्रोग्राम से जुड़ें',
    viewStatus: 'आवेदन स्थिति देखें',
    commissionRateTag: '15% कमीशन',
  },
  statuses: {
    draft: 'ड्राफ्ट',
    pending: 'लंबित',
    under_review: 'समीक्षाधीन',
    approved: 'स्वीकृत',
    rejected: 'अस्वीकृत',
    suspended: 'निलंबित',
  },
  commissionStatuses: {
    pending: 'लंबित',
    approved: 'स्वीकृत',
    available: 'उपलब्ध',
    reversed: 'रिवर्सड',
  },
  refundStatuses: {
    none: 'कोई नहीं',
    refunded: 'रिफ़ंडेड',
    reversed: 'रिवर्सड',
  },
  withdrawalStatuses: {
    pending: 'लंबित',
    under_review: 'समीक्षाधीन',
    approved: 'स्वीकृत',
    rejected: 'अस्वीकृत',
    paid: 'भुगतान हो गया',
  },
  tabs: {
    landing: 'प्रोग्राम जानकारी',
    register: 'आवेदन फ़ॉर्म',
    status: 'आवेदन स्थिति',
    dashboard: 'डैशबोर्ड',
    links: 'मेरे स्टोरी लिंक',
    commissions: 'कमीशन इतिहास',
    payments: 'भुगतान विवरण',
    withdraw: 'निकासी',
    profile: 'प्रोफ़ाइल',
  },
  landing: {
    heroTitle: 'Goppo Kahini की कहानियाँ शेयर करें, हर पात्र बिक्री पर 15% कमाएं',
    heroSubtitle:
      'बांग्ला और हिंदी ऑडियो कहानियों के लिए पारदर्शी पार्टनर प्रोग्राम। एडमिन स्वीकृति के बाद प्रत्येक कहानी के लिए अलग शॉर्ट रेफ़रल लिंक बनाएं।',
    primaryCta: 'एफिलिएट प्रोग्राम से जुड़ें',
    secondaryCta: 'आवेदन स्थिति देखें',
    highlights: [
      { label: 'पात्र कमीशन दर', value: '15%' },
      { label: 'कमीशन प्रकार', value: 'प्रति ग्राहक एक बार' },
      { label: 'लिंक फ़ॉर्मेट', value: 'स्टोरी शॉर्ट लिंक' },
      { label: 'स्वीकृति प्रक्रिया', value: 'एडमिन सत्यापन' },
    ],
    whatTitle: 'एफिलिएट प्रोग्राम क्या है?',
    whatBody:
      'यह एक अनुमोदन-आधारित पार्टनर प्रोग्राम है। आप अपने YouTube, Instagram, Facebook, Telegram या WhatsApp समुदाय में Goppo Kahini की कहानियाँ शेयर करके पहली पात्र स्टोरी टिकट बिक्री पर 15% कमीशन पा सकते हैं। सामान्य लॉगिन उपयोगकर्ता अपने आप एफिलिएट नहीं बनते।',
    howTitle: 'यह कैसे काम करता है',
    howSteps: [
      {
        step: '01',
        title: 'आवेदन जमा करें',
        detail: 'लॉगिन करके अलग आवेदन फ़ॉर्म में नाम, संपर्क और सोशल प्रोफ़ाइल भरें। स्वीकृति से पहले कोई भुगतान विवरण नहीं लिया जाता।',
      },
      {
        step: '02',
        title: 'एडमिन समीक्षा और स्वीकृति',
        detail: 'आवेदन Pending / Under Review स्थिति में जाएगा। स्वीकृति के बाद यूनिक Affiliate ID मिलेगी।',
      },
      {
        step: '03',
        title: 'स्टोरी-विशिष्ट शॉर्ट लिंक बनाएं',
        detail: 'प्रकाशित कहानियों की सूची से किसी भी कहानी का अलग शॉर्ट लिंक बनाकर शेयर करें।',
      },
      {
        step: '04',
        title: 'कमीशन ट्रैक करें और निकालें',
        detail: 'सिर्फ़ बैकएंड-सत्यापित पहली पात्र टिकट बिक्री पर 15% कमीशन जुड़ता है और निकासी अनुरोध किया जा सकता है।',
      },
    ],
    rulesTitle: 'मुख्य कमीशन नियम',
    rules: [
      'रेफ़र किए गए ग्राहक की केवल पहली पात्र सफल Story Ticket खरीद पर 15% कमीशन मिलता है।',
      'उसी ग्राहक की अगली खरीद पर अतिरिक्त कमीशन नहीं दिया जाता।',
      'N Pass खरीद कमीशन से बाहर है।',
      'Pending या Failed भुगतान कमीशन के लिए पात्र नहीं हैं।',
      'रिफ़ंड होने पर संबंधित कमीशन रिवर्स कर दिया जाएगा।',
      'केवल बैकएंड-सत्यापित Cashfree भुगतान ही अंतिम रूप से मान्य होंगे।',
    ],
    promoteStoriesTitle: 'अलग-अलग कहानियाँ प्रमोट करें',
    promoteStoriesBody:
      'स्वीकृत एफिलिएट हर प्रकाशित कहानी के लिए अलग यूनिक शॉर्ट लिंक बना सकते हैं। सार्वजनिक URL में कोई आंतरिक डेटाबेस ID नहीं दिखती।',
    exampleLinkLabel: 'उदाहरण शॉर्ट लिंक (नमूना)',
    exampleLinkNote: 'ऊपर दिया गया लिंक केवल उदाहरण के लिए है।',
    approvalNoteTitle: 'महत्वपूर्ण स्वीकृति सूचना',
    approvalNoteBody:
      'सामान्य Goppo Kahini अकाउंट बनाना या लॉगिन करना किसी को एफिलिएट नहीं बनाता। एडमिन स्वीकृति से पहले कोई रेफ़रल लिंक या डैशबोर्ड सक्रिय नहीं होता।',
  },
  register: {
    heading: 'एफिलिएट आवेदन फ़ॉर्म',
    subheading: 'सबमिट करने के बाद आवेदन एडमिन समीक्षा कतार में जुड़ जाएगा।',
    authRequiredTitle: 'आवेदन करने से पहले लॉगिन करें',
    authRequiredBody:
      'एफिलिएट आवेदन जमा करने के लिए आपका Goppo Kahini अकाउंट में लॉगिन होना आवश्यक है। लॉगिन से एफिलिएट सुविधा अपने आप चालू नहीं होती।',
    authRequiredButton: 'लॉगिन / रजिस्ट्रेशन पेज पर जाएं',
    alreadyActiveTitle: 'आपका एफिलिएट अकाउंट पहले से सक्रिय है',
    alreadyActiveBody: 'आप सीधे डैशबोर्ड और स्टोरी-विशिष्ट शॉर्ट लिंक का उपयोग कर सकते हैं।',
    openDashboardBtn: 'डैशबोर्ड खोलें',
    submittedExactMessage: 'Your Affiliate Application has been submitted and is under review.',
    submittedSubnote:
      'आपका एफिलिएट आवेदन सफलतापूर्वक जमा हो गया है और समीक्षाधीन है। एडमिन स्वीकृति के बाद Affiliate ID और डैशबोर्ड सक्रिय होगा।',
    fullNameLabel: 'पूरा नाम *',
    fullNamePlaceholder: 'अपना पूरा नाम लिखें',
    emailLabel: 'ईमेल पता *',
    emailPlaceholder: 'you@example.com',
    mobileLabel: 'मोबाइल नंबर *',
    mobilePlaceholder: '10 अंकों का मोबाइल नंबर',
    languageLabel: 'पसंदीदा भाषा *',
    socialLabel: 'प्रमोशनल / सोशल मीडिया विवरण (वैकल्पिक)',
    socialPlaceholder: 'YouTube चैनल, Instagram, Facebook पेज या Telegram ग्रुप लिंक',
    paymentMethodLabel: 'भुगतान माध्यम *',
    methodUpi: 'UPI आईडी',
    methodBank: 'बैंक अकाउंट',
    upiLabel: 'UPI आईडी *',
    upiPlaceholder: 'example@okaxis',
    bankHolderLabel: 'खाताधारक का नाम *',
    bankNumberLabel: 'बैंक खाता संख्या *',
    bankIfscLabel: 'IFSC कोड *',
    bankNameLabel: 'बैंक का नाम *',
    termsLabel:
      'मैं Goppo Kahini एफिलिएट प्रोग्राम की शर्तों और 15% एकमुश्त पात्र कमीशन नीति से सहमत हूँ।',
    saveDraftBtn: 'ड्राफ्ट सहेजें',
    submitAppBtn: 'आवेदन सबमिट करें',
    draftSavedMsg: 'आपका आवेदन ड्राफ्ट के रूप में सहेजा गया।',
    errors: {
      fullNameRequired: 'पूरा नाम दर्ज करना आवश्यक है।',
      emailInvalid: 'सही ईमेल पता दर्ज करें।',
      mobileInvalid: 'सही 10 अंकों का मोबाइल नंबर दर्ज करें।',
      upiInvalid: 'सही UPI आईडी दर्ज करें (जैसे name@okaxis)।',
      bankIncomplete: 'बैंक खाते के सभी आवश्यक विवरण भरें।',
      termsRequired: 'आवेदन सबमिट करने के लिए शर्तों से सहमति दें।',
    },
  },
  statusPage: {
    heading: 'एफिलिएट आवेदन स्थिति',
    notAppliedTitle: 'अभी कोई आवेदन जमा नहीं हुआ है',
    notAppliedBody: 'एफिलिएट बनने के लिए अलग आवेदन फ़ॉर्म भरें और एडमिन स्वीकृति के लिए भेजें।',
    submittedDateLabel: 'सबमिट तिथि',
    approvedDateLabel: 'स्वीकृति तिथि',
    affiliateIdLabel: 'Affiliate ID',
    assignedAfterApproval: 'स्वीकृति के बाद जारी होगी',
    reasonLabel: 'एडमिन नोट / कारण',
    draftTitle: 'आपका आवेदन अभी ड्राफ्ट अवस्था में है',
    draftBody: 'समीक्षा के लिए भेजने हेतु आवेदन पूरा कर सबमिट करें।',
    continueAppBtn: 'आवेदन पूरा करें',
    pendingTitle: 'आपका आवेदन स्वीकृति की प्रतीक्षा में है',
    pendingBody:
      'Your Affiliate Application has been submitted and is under review. एडमिन टीम द्वारा सत्यापन पूरा होने पर यहीं अपडेट दिखेगा।',
    pendingLockNote:
      'सुरक्षा नीति के अनुसार स्वीकृति मिलने तक कोई रेफ़रल लिंक, सक्रिय टूल या निकासी योग्य बैलेंस नहीं दिखाया जाता।',
    underReviewTitle: 'आपका आवेदन समीक्षाधीन है (Under Review)',
    underReviewBody:
      'एडमिन टीम आपके संपर्क और भुगतान विवरणों की जांच कर रही है। स्वीकृति के बाद डैशबोर्ड और शॉर्ट लिंक स्वतः खुल जाएंगे।',
    approvedTitle: 'स्वागत है! आपका एफिलिएट अकाउंट स्वीकृत हो गया है',
    approvedBody: 'आपका डैशबोर्ड और स्टोरी-विशिष्ट शॉर्ट रेफ़रल लिंक सुविधा अब सक्रिय है।',
    openDashboardBtn: 'डैशबोर्ड पर जाएं',
    openLinksBtn: 'मेरे स्टोरी लिंक खोलें',
    rejectedTitle: 'आपका आवेदन अस्वीकार कर दिया गया है',
    rejectedBody: 'फ़िलहाल इस अकाउंट के लिए एफिलिएट सुविधाएँ बंद हैं।',
    suspendedTitle: 'आपका एफिलिएट अकाउंट निलंबित कर दिया गया है',
    suspendedBody: 'नीति समीक्षा के कारण सभी सक्रिय रेफ़रल और निकासी सुविधाएँ अस्थायी रूप से रोकी गई हैं।',
  },
  dashboard: {
    heading: 'एफिलिएट डैशबोर्ड',
    subheading: 'स्वीकृत पार्टनर के रूप में आपका प्रदर्शन सारांश।',
    affiliateIdLabel: 'Affiliate ID',
    commissionRuleNote: 'कमीशन दर: पहली पात्र सफल Story Ticket खरीद पर 15% एकमुश्त कमीशन',
    metrics: {
      totalClicks: 'कुल क्लिक',
      uniqueClicks: 'यूनिक क्लिक',
      referredCustomers: 'रेफ़र किए ग्राहक',
      eligibleSales: 'पात्र बिक्री',
      conversionRate: 'कन्वर्ज़न दर',
      pendingEarnings: 'लंबित कमाई',
      availableEarnings: 'उपलब्ध कमाई',
      lifetimeEarnings: 'कुल आजीवन कमाई',
    },
    quickLinksBtn: 'मेरे स्टोरी लिंक बनाएं',
    quickWithdrawBtn: 'निकासी अनुरोध करें',
    recentActivityTitle: 'हाल की गतिविधि',
    emptyActivity: 'अभी कोई हालिया गतिविधि नहीं है।',
  },
  links: {
    heading: 'मेरे स्टोरी लिंक (My Story Links)',
    subheading: 'प्रकाशित कहानी चुनकर हर कहानी के लिए अलग यूनिक शॉर्ट रेफ़रल लिंक बनाएं।',
    pickerTitle: 'नया स्टोरी-विशिष्ट शॉर्ट लिंक बनाएं',
    pickerPlaceholder: 'प्रकाशित कहानी चुनें...',
    generateBtn: 'शॉर्ट लिंक बनाएं',
    alreadyExistsMsg: 'इस कहानी के लिए आपका शॉर्ट लिंक पहले से बना हुआ है।',
    generatedMsg: 'नया यूनिक शॉर्ट रेफ़रल लिंक सफलतापूर्वक बना।',
    securityNote: 'सार्वजनिक लिंक में कोई आंतरिक डेटाबेस ID नहीं दिखाई जाती। फ़ॉर्मेट: goppokahini.in/r/<shortCode>',
    tableTitle: 'बनाए गए शॉर्ट लिंक की सूची',
    emptyTable: 'अभी कोई स्टोरी शॉर्ट लिंक नहीं बनाया गया है।',
    shareMessagePrefix: 'Goppo Kahini पर यह शानदार कहानी सुनें:',
    cols: {
      story: 'कहानी का शीर्षक',
      shortLink: 'शॉर्ट रेफ़रल लिंक',
      createdAt: 'बनाने की तिथि',
      totalClicks: 'कुल क्लिक',
      uniqueClicks: 'यूनिक क्लिक',
      eligibleSales: 'पात्र बिक्री',
      conversionRate: 'कन्वर्ज़न',
      status: 'स्थिति',
      actions: 'कॉपी और शेयर',
    },
    statusActive: 'सक्रिय',
    statusPaused: 'रुका हुआ',
  },
  commissions: {
    heading: 'कमीशन इतिहास',
    subheading: 'स्टोरी-वार 15% कमीशन और रिफ़ंड/रिवर्सल स्थिति।',
    empty: 'अभी कोई कमीशन रिकॉर्ड नहीं मिला।',
    rulesTitle: 'कमीशन गणना के नियम',
    rules: [
      'रेफ़र किए गए ग्राहक की केवल पहली पात्र सफल Story Ticket खरीद पर 15% कमीशन मिलता है।',
      'उसी ग्राहक की अगली खरीद पर कोई अतिरिक्त कमीशन नहीं जुड़ता।',
      'N Pass खरीद इस प्रोग्राम से बाहर है।',
      'Pending या Failed भुगतान पात्र नहीं हैं।',
      'रिफ़ंड होने पर संबंधित कमीशन रिवर्स कर दिया जाएगा।',
      'केवल बैकएंड-सत्यापित Cashfree भुगतान ही कमीशन के लिए मान्य होते हैं।',
    ],
    cols: {
      story: 'कहानी का नाम',
      ticketPrice: 'टिकट मूल्य',
      rate: 'दर',
      amount: 'कमीशन',
      date: 'खरीद तिथि',
      commissionStatus: 'कमीशन स्थिति',
      refundStatus: 'रिफ़ंड / रिवर्सल',
    },
  },
  withdraw: {
    heading: 'निकासी प्रबंधन',
    subheading: 'केवल स्वीकृत उपलब्ध बैलेंस से निकासी अनुरोध भेजें।',
    availableLabel: 'उपलब्ध बैलेंस',
    pendingExcludedNote: 'लंबित (Pending) कमीशन निकासी योग्य बैलेंस में शामिल नहीं किया जाता।',
    minPolicyLabel: 'न्यूनतम निकासी सीमा',
    minNotConfigured: 'एडमिन द्वारा अभी तय नहीं की गई है',
    amountLabel: 'निकासी राशि (INR) *',
    amountPlaceholder: 'राशि दर्ज करें',
    methodLabel: 'भुगतान माध्यम',
    detailsLabel: 'भुगतान विवरण',
    submitBtn: 'निकासी अनुरोध सबमिट करें',
    successMsg: 'निकासी अनुरोध सफलतापूर्वक सबमिट हुआ और Pending स्थिति में है।',
    missingBannerExact: 'Please add your payment details before submitting a withdrawal request.',
    missingBannerSub: 'निकासी अनुरोध भेजने से पहले निजी "भुगतान विवरण" सेक्शन में अपना UPI या बैंक विवरण जोड़ें।',
    goToPaymentsBtn: 'भुगतान विवरण जोड़ें',
    historyTitle: 'निकासी अनुरोध इतिहास',
    emptyHistory: 'अभी कोई निकासी अनुरोध नहीं है।',
    cols: {
      requestId: 'अनुरोध ID',
      amount: 'राशि',
      method: 'माध्यम',
      destination: 'भुगतान विवरण',
      date: 'तिथि',
      status: 'स्थिति',
    },
    errors: {
      amountInvalid: 'सही धनात्मक राशि दर्ज करें।',
      exceedsAvailable: 'अनुरोध राशि उपलब्ध बैलेंस से अधिक नहीं हो सकती।',
      belowAdminMin: 'एडमिन द्वारा निर्धारित न्यूनतम निकासी सीमा:',
      missingDetails: 'Please add your payment details before submitting a withdrawal request.',
    },
  },
  payments: {
    heading: 'भुगतान विवरण (Payment Details)',
    subheading: 'स्वीकृत अकाउंट मालिक की निजी निकासी जानकारी — यहाँ UPI और बैंक विवरण जोड़ें या बदलें।',
    privacyNote: 'गोपनीयता सूचना: आपकी UPI और बैंक जानकारी बैकएंड में एन्क्रिप्ट करके सहेजी जाती है और केवल आप तथा अधिकृत एडमिन ही देख सकते हैं। डैशबोर्ड में बैंक खाता संख्या मास्क करके दिखाई जाती है।',
    preferredLabel: 'पसंदीदा निकासी माध्यम',
    notAddedYet: 'अभी नहीं जोड़ा गया',
    upiSectionTitle: 'UPI भुगतान',
    bankSectionTitle: 'बैंक ट्रांसफर',
    addEditBtn: 'भुगतान विवरण जोड़ें / संपादित करें',
    saveBtn: 'भुगतान विवरण सहेजें',
    savedMsg: 'आपका भुगतान विवरण सफलतापूर्वक सहेजा गया।',
    savedSummaryTitle: 'सहेजा गया भुगतान माध्यम (मास्क्ड प्रीव्यू)',
    accountMaskedLabel: 'खाता संख्या (मास्क्ड)',
    clearUpiBtn: 'UPI हटाएं',
    clearBankBtn: 'बैंक विवरण हटाएं',
    errors: {
      upiInvalid: 'सही UPI आईडी दर्ज करें (जैसे name@okaxis)।',
      bankIncomplete: 'बैंक खाते के सभी विवरण (खाताधारक नाम, खाता संख्या, IFSC और बैंक नाम) भरें।',
      preferredMissing: 'पसंदीदा निकासी माध्यम चुनने से पहले उसका विवरण भरें।',
    },
  },
  profile: {
    heading: 'एफिलिएट प्रोफ़ाइल',
    subheading: 'अपना व्यक्तिगत, संपर्क और भुगतान विवरण प्रबंधित करें।',
    affiliateIdLabel: 'Affiliate ID',
    accountStatusLabel: 'अकाउंट स्थिति',
    emailLabel: 'ईमेल',
    fullNameLabel: 'पूरा नाम',
    mobileLabel: 'मोबाइल नंबर',
    languageLabel: 'पसंदीदा भाषा',
    socialLabel: 'प्रमोशनल / सोशल मीडिया विवरण',
    paymentMethodLabel: 'भुगतान माध्यम',
    savedMsg: 'प्रोफ़ाइल विवरण सफलतापूर्वक अपडेट हुए।',
  },
  admin: {
    heading: 'एफिलिएट प्रबंधन (Admin Studio)',
    subheading: 'आवेदन स्वीकृति, स्टोरी-वार रेफ़रल आंकड़े, कमीशन देयता और निकासी नियंत्रण।',
    demoNote: 'डेमो स्टोर मोड: ये परिवर्तन केवल वर्तमान ब्राउज़र प्रीव्यू में सहेजे जाते हैं (कोई Firestore राइट नहीं)।',
    tabs: {
      overview: 'सारांश',
      affiliates: 'आवेदन व एफिलिएट',
      storyStats: 'स्टोरी-वार आंकड़े',
      withdrawals: 'निकासी अनुरोध',
      commissions: 'कमीशन व रिफ़ंड',
      settings: 'नीति सेटिंग्स',
    },
    metrics: {
      totalAffiliates: 'कुल अकाउंट',
      pendingQueue: 'लंबित / समीक्षाधीन',
      eligibleSales: 'कुल पात्र बिक्री',
      commissionRate: 'कमीशन दर',
      pendingLiability: 'लंबित देयता',
      availableLiability: 'उपलब्ध देयता',
      totalPaidOut: 'कुल भुगतान',
      minWithdrawal: 'न्यूनतम निकासी',
    },
    notSet: 'निर्धारित नहीं',
    searchPlaceholder: 'नाम, ईमेल या Affiliate ID खोजें...',
    noMatches: 'कोई परिणाम नहीं मिला।',
    cols: {
      affiliate: 'एफिलिएट',
      contact: 'संपर्क',
      payment: 'भुगतान विवरण',
      performance: 'क्लिक / बिक्री',
      earnings: 'उपलब्ध / कुल',
      status: 'स्थिति',
      actions: 'कार्रवाई',
      story: 'कहानी का शीर्षक',
      linksCount: 'कुल लिंक',
      totalClicks: 'कुल क्लिक',
      uniqueClicks: 'यूनिक क्लिक',
      sales: 'पात्र बिक्री',
      amount: 'राशि',
      requested: 'तिथि',
    },
    actions: {
      viewDetails: 'विवरण',
      underReview: 'समीक्षा में लें',
      approve: 'स्वीकृत करें',
      reject: 'अस्वीकार',
      suspend: 'निलंबित',
      reactivate: 'पुनः सक्रिय',
      markPaid: 'भुगतान चिह्नित करें',
      saveSettings: 'सेटिंग्स सहेजें',
      clearMin: 'सीमा हटाएं',
    },
    detailsModal: {
      title: 'आवेदन का पूरा विवरण',
      socialLabel: 'सोशल / प्रमोशनल विवरण',
      noneProvided: 'उल्लेख नहीं किया गया',
      termsAccepted: 'शर्तों की स्वीकृति',
      appliedAt: 'आवेदन तिथि',
      approvedAt: 'स्वीकृति तिथि',
      reasonInputLabel: 'स्थिति नोट / कारण (वैकल्पिक)',
      reasonPlaceholder: 'अस्वीकार या निलंबित करने का कारण लिखें...',
    },
    settings: {
      title: 'कमीशन और निकासी कॉन्फ़िगरेशन',
      subtitle: 'न्यूनतम निकासी राशि कोड में तय नहीं की गई है — एडमिन इसे यहाँ से नियंत्रित करेंगे।',
      rateLabel: 'कमीशन प्रतिशत (%)',
      minWithdrawLabel: 'न्यूनतम निकासी राशि (INR, वैकल्पिक)',
      minWithdrawPlaceholder: 'खाली रखने पर कोई न्यूनतम सीमा नहीं होगी',
      minWithdrawHint: 'खाली सहेजने पर न्यूनतम सीमा "निर्धारित नहीं" दिखेगी।',
      savedMsg: 'नीति सेटिंग्स सफलतापूर्वक सहेजी गईं।',
      rateError: 'कमीशन दर 1% से 50% के बीच होनी चाहिए।',
      minError: 'न्यूनतम निकासी राशि धनात्मक संख्या होनी चाहिए।',
    },
    actionUpdatedPrefix: 'अपडेट हुआ:',
  },
};

const en: AffiliateTranslationSet = {
  "brandTitle": "Goppo Kahini Affiliate Program",
  "brandSubtitle": "15% commission on the sale of the first eligible Story Ticket · Bengali and Hindi Partner Portal",
  "demoBanner": "Demo Preview Mode: All the statistics, clicks, commissions, and withdrawal information below are sample data. The actual account will be displayed once the backend integration is completed.",
  "previewModeLabel": "Preview status (Demo):",
  "previewModes": {
    "public": "Public / Did not apply",
    "draft": "Drafts",
    "pending": "Pending",
    "under_review": "Under review",
    "approved": "Approved (Active Demo)",
    "rejected": "Denied",
    "suspended": "Suspended"
  },
  "previewReset": "Demo Reset",
  "common": {
    "bangla": "Bangla",
    "hindi": "Hindi",
    "all": "All",
    "save": "Save",
    "cancel": "Cancel",
    "close": "Close",
    "copy": "Copy",
    "copied": "Copied",
    "share": "Share",
    "whatsapp": "WhatsApp",
    "facebook": "Facebook",
    "telegram": "Telegram",
    "twitter": "X",
    "edit": "Edit Announcements",
    "submit": "SUBMIT",
    "backToLanding": "Go back to program details",
    "goToLogin": "Log in / Go to Account",
    "joinCta": "Join the Affiliate Program",
    "viewStatus": "View application status",
    "commissionRateTag": "15% commission"
  },
  "statuses": {
    "draft": "Drafts",
    "pending": "Waiting",
    "under_review": "Under review",
    "approved": "Approved",
    "rejected": "Denied",
    "suspended": "Suspended"
  },
  "commissionStatuses": {
    "pending": "Waiting",
    "approved": "Approved",
    "available": "Removable",
    "reversed": "Reversed"
  },
  "refundStatuses": {
    "none": "Don't love me because my family Not have",
    "refunded": "Refunded",
    "reversed": "Reversed"
  },
  "withdrawalStatuses": {
    "pending": "Waiting",
    "under_review": "Under review",
    "approved": "Approved",
    "rejected": "Denied",
    "paid": "Paid"
  },
  "tabs": {
    "landing": "Program Overview",
    "register": "Application Form",
    "status": "Application Status",
    "dashboard": "Dashboard",
    "links": "My Story Link",
    "commissions": "Commission History",
    "payments": "PAYMENT INFORMATION",
    "withdraw": "_Raise",
    "profile": "Not Queried"
  },
  "landing": {
    "heroTitle": "Share Goppo Kahini's story, earn 15% on every eligible sale",
    "heroSubtitle": "Transparent partner program for Bengali and Hindi audio stories. Start earning by creating separate short referral links for each story after admin approval.",
    "primaryCta": "Join the Affiliate Program",
    "secondaryCta": "View application status",
    "highlights": [
      {
        "label": "Eligible commission rate",
        "value": "15"
      },
      {
        "label": "Type of commission",
        "value": "Once per customer"
      },
      {
        "label": "Link Format",
        "value": "Story-based short links"
      },
      {
        "label": "Approval Process",
        "value": "Admin Verification"
      }
    ],
    "whatTitle": "What is an affiliate program?",
    "whatBody": "This is an invitation- and approval-based partner program. You can earn a 15% commission on the first eligible story ticket sale by sharing Goppo Kahini's favorite stories in your YouTube, Instagram, Facebook, Telegram, or WhatsApp community. Regular logged-in users do not automatically become affiliates.",
    "howTitle": "HOW IT WORKS",
    "howSteps": [
      {
        "step": "01",
        "title": "Submit application",
        "detail": "Log in and apply using your name, contact details, and social media profiles in a separate application form. No payment information is collected before approval."
      },
      {
        "step": "02",
        "title": "Admin Review and Approval",
        "detail": "The application will be in Pending / Under Review status. If approved after verification, a unique Affiliate ID will be provided."
      },
      {
        "step": "03",
        "title": "Create story-based short links",
        "detail": "Choose any story from the list of published stories and create and share your own short link."
      },
      {
        "step": "04",
        "title": "Track and withdraw commissions",
        "detail": "Only the first eligible ticket purchase that is backend-verified is eligible for a 15% commission, which can then be requested for withdrawal."
      }
    ],
    "rulesTitle": "Basic Commission Policy",
    "rules": [
      "15% commission applies only to the first eligible successful Story Ticket purchase by the referred customer.",
      "No additional commission will be paid on the next purchase by the same customer.",
      "N Pass is not covered by the Purchase Commission.",
      "Pending or Failed payments are not eligible for commission.",
      "If refunded, the corresponding commission will be reversed.",
      "Only backend-verified Cashfree payments will be considered final."
    ],
    "promoteStoriesTitle": "Promote separate stories",
    "promoteStoriesBody": "Approved affiliates can create separate unique short links for each published story. It does not display any internal database ID, and the clicks, unique clicks, and sales for each link can be viewed separately.",
    "exampleLinkLabel": "Example Short Link (Sample)",
    "exampleLinkNote": "The above link is shown only as an example.",
    "approvalNoteTitle": "Important Approval Note",
    "approvalNoteBody": "Creating a regular account or logging in to Goppo Kahini does not make someone an affiliate. No referral link or dashboard is activated until the admin approves it after the application is submitted."
  },
  "register": {
    "heading": "Affiliate Application Form",
    "subheading": "After submitting the application, it will be added to the admin review list.",
    "authRequiredTitle": "Log in before applying",
    "authRequiredBody": "You must be logged in to your Goppo Kahini account to submit an affiliate application. Affiliate access will not be automatically enabled upon logging in.",
    "authRequiredButton": "Go to the Login / Registration page",
    "alreadyActiveTitle": "Your affiliate account is already active",
    "alreadyActiveBody": "You can directly use the dashboard and story-based short links.",
    "openDashboardBtn": "Open the dashboard",
    "submittedExactMessage": "Your Affiliate Application has been submitted and is under review.",
    "submittedSubnote": "Your affiliate application has been successfully submitted and is under review. Your Affiliate ID and dashboard will be activated once approved by the admin.",
    "fullNameLabel": "Full Name",
    "fullNamePlaceholder": "Enter your full name",
    "emailLabel": "Email Address",
    "emailPlaceholder": "you@example.com",
    "mobileLabel": "Mobile Number *",
    "mobilePlaceholder": "10-digit mobile number",
    "languageLabel": "Preferred language",
    "socialLabel": "Promotional / Social Media Information (Optional)",
    "socialPlaceholder": "Links to YouTube channels, Instagram, Facebook pages, or Telegram groups",
    "paymentMethodLabel": "Payment Method *",
    "methodUpi": "UPI ID",
    "methodBank": "Bank Account",
    "upiLabel": "UPI ID *",
    "upiPlaceholder": "example@okaxis",
    "bankHolderLabel": "Accountholder Name: <x id=\"1\"/>",
    "bankNumberLabel": "Bank Account",
    "bankIfscLabel": "IFSC Code",
    "bankNameLabel": "Bank name",
    "termsLabel": "I agree to the terms and conditions of the Goppo Kahini Affiliate Program and the 15% one-time eligible commission policy.",
    "saveDraftBtn": "Save draft",
    "submitAppBtn": "Submit application",
    "draftSavedMsg": "Your application has been saved as a draft.",
    "errors": {
      "fullNameRequired": "Must provide full name",
      "emailInvalid": "Enter a valid email address.",
      "mobileInvalid": "Enter a valid 10-digit mobile number.",
      "upiInvalid": "Enter the correct UPI ID (e.g., name@okaxis).",
      "bankIncomplete": "Fill in all the required information for the bank account.",
      "termsRequired": "Agree to the terms and conditions to submit the application."
    }
  },
  "statusPage": {
    "heading": "Status of Affiliate Application",
    "notAppliedTitle": "No application has been submitted yet",
    "notAppliedBody": "Fill out a separate application form to become an affiliate and submit it for admin approval.",
    "submittedDateLabel": "Submission Date",
    "approvedDateLabel": "Date Authorised",
    "affiliateIdLabel": "Affiliate ID",
    "assignedAfterApproval": "Will be determined after approval",
    "reasonLabel": "Admin Note / Reason",
    "draftTitle": "Your application is still in draft status.",
    "draftBody": "Complete the application and submit it for review.",
    "continueAppBtn": "Complete the application",
    "pendingTitle": "Your request is pending approval",
    "pendingBody": "Your Affiliate Application has been submitted and is under review. You will get updates here once the admin team finishes verifying the information.",
    "pendingLockNote": "Due to security policies, no referral links, active tools, or withdrawable balances will be displayed until the application is approved.",
    "underReviewTitle": "Your application is under review",
    "underReviewBody": "The admin team is verifying your contact and payment information. Once the approval is completed, the dashboard and short link will open automatically.",
    "approvedTitle": "Welcome! Your affiliate account has been approved.",
    "approvedBody": "The feature to create your dashboard and story-based short referral links is now active.",
    "openDashboardBtn": "Visit Dashboard",
    "openLinksBtn": "Open my story link",
    "rejectedTitle": "Your application has been rejected.",
    "rejectedBody": "Affiliate benefits are currently suspended for this account.",
    "suspendedTitle": "Your affiliate account has been suspended",
    "suspendedBody": "All active referrals and withdrawal facilities are temporarily suspended due to policy review."
  },
  "dashboard": {
    "heading": "Affiliate Dashboard",
    "subheading": "Summary of your overall performance as an approved partner.",
    "affiliateIdLabel": "Affiliate ID",
    "commissionRuleNote": "Commission rate: 15% one-time commission on the first eligible successful Story Ticket purchase",
    "metrics": {
      "totalClicks": "Total Clicks",
      "uniqueClicks": "Unique Click",
      "referredCustomers": "Referred customer",
      "eligibleSales": "Qualified sales",
      "conversionRate": "Conversion Rate",
      "pendingEarnings": "Accrued income",
      "availableEarnings": "Withdrawable income",
      "lifetimeEarnings": "Total lifetime income"
    },
    "quickLinksBtn": "Create my story link",
    "quickWithdrawBtn": "Request a withdrawal",
    "recentActivityTitle": "Recent Activities",
    "emptyActivity": "There are no recent activities yet."
  },
  "links": {
    "heading": "My Story Links",
    "subheading": "Select published stories and create a unique short referral link for each story.",
    "pickerTitle": "Create new story-based short links",
    "pickerPlaceholder": "Select published stories...",
    "generateBtn": "Create a short link",
    "alreadyExistsMsg": "You already have a short link created for this story.",
    "generatedMsg": "The new unique short referral link has been created successfully.",
    "securityNote": "No internal database ID is disclosed in the public link. Format: goppokahini.in/r/<shortCode>",
    "tableTitle": "List of created short links",
    "emptyTable": "No short link for the story has been created yet.",
    "shareMessagePrefix": "Listen to this wonderful story on Goppo Kahini:",
    "cols": {
      "story": "Title of the story",
      "shortLink": "Short Referral Link",
      "createdAt": "Date Created",
      "totalClicks": "Total clicks",
      "uniqueClicks": "Unique click",
      "eligibleSales": "Eligible sales",
      "conversionRate": "Conversion",
      "status": "State",
      "actions": "Copy and Share"
    },
    "statusActive": "Active",
    "statusPaused": "Suspended"
  },
  "commissions": {
    "heading": "Commission History",
    "subheading": "15% commission based on the story and refund/reversal status.",
    "empty": "No commission records have been found yet.",
    "rulesTitle": "Rules for commission calculation",
    "rules": [
      "A 15% commission will be earned only on the first eligible successful Story Ticket purchase by the referred customer.",
      "No additional commission will be added to the next purchase by the same customer.",
      "The purchase of N Pass will be outside the scope of this program.",
      "Pending or Failed payments are not eligible for commission.",
      "If the customer receives a refund, the corresponding commission will be reversed.",
      "Final commission is approved only for backend-verified Cashfree payments."
    ],
    "cols": {
      "story": "Title of the story",
      "ticketPrice": "Ticket price",
      "rate": "Rate",
      "amount": "Commission",
      "date": "Date of purchase",
      "commissionStatus": "Commission status",
      "refundStatus": "Refund / Reversal"
    }
  },
  "withdraw": {
    "heading": "Lifting management",
    "subheading": "Send requests only from the approved withdrawable balance.",
    "availableLabel": "Withdrawable balance",
    "pendingExcludedNote": "Pending commissions are not included in the withdrawable balance.",
    "minPolicyLabel": "Minimum withdrawal limit",
    "minNotConfigured": "Not yet determined by the admin",
    "amountLabel": "Withdrawal Amount (INR) *",
    "amountPlaceholder": "Enter Quantity",
    "methodLabel": "Payment method",
    "detailsLabel": "Payment Information",
    "submitBtn": "Submit a withdrawal request",
    "successMsg": "The withdrawal request has been successfully submitted and is in Pending status.",
    "missingBannerExact": "Please add your payment details before submitting a withdrawal request.",
    "missingBannerSub": "Add your UPI or bank details in the \"Payment Information\" section before sending a withdrawal request.",
    "goToPaymentsBtn": "Add payment information",
    "historyTitle": "Withdrawal request history",
    "emptyHistory": "There are no withdrawal requests yet.",
    "cols": {
      "requestId": "Request ID",
      "amount": "Quantity",
      "method": "Medium",
      "destination": "Payment Information",
      "date": "Date",
      "status": "State"
    },
    "errors": {
      "amountInvalid": "Enter the correct positive amount.",
      "exceedsAvailable": "The requested amount cannot exceed the withdrawable balance.",
      "belowAdminMin": "Admin-set minimum withdrawal limit:",
      "missingDetails": "Please add your payment details before submitting a withdrawal request."
    }
  },
  "payments": {
    "heading": "Payment Details",
    "subheading": "Personal withdrawal information of the authorized account holder — Add or edit UPI and bank information here.",
    "privacyNote": "Privacy Note: Your UPI and bank information is encrypted and stored in the backend, and only you and authorized admins can view it. The bank account number is shown masked on the dashboard.",
    "preferredLabel": "Preferred withdrawal method",
    "notAddedYet": "Not added yet",
    "upiSectionTitle": "UPI Payment",
    "bankSectionTitle": "Bank transfer",
    "addEditBtn": "Add / Edit Payment Information",
    "saveBtn": "Save payment information",
    "savedMsg": "Your payment information has been successfully saved.",
    "savedSummaryTitle": "Saved Payment Method (Masked Preview)",
    "accountMaskedLabel": "Account Number (Masked)",
    "clearUpiBtn": "Remove UPI",
    "clearBankBtn": "Remove bank information",
    "errors": {
      "upiInvalid": "Enter the correct UPI ID (e.g., name@okaxis).",
      "bankIncomplete": "Fill in all the details of the bank account (holder's name, number, IFSC and bank name).",
      "preferredMissing": "Fill in its details before selecting it as the preferred withdrawal method."
    }
  },
  "profile": {
    "heading": "Affiliate Profile",
    "subheading": "Manage your personal, contact, and payment information.",
    "affiliateIdLabel": "Affiliate ID",
    "accountStatusLabel": "Account Status",
    "emailLabel": "Email",
    "fullNameLabel": "Full Name",
    "mobileLabel": "Mobile Number",
    "languageLabel": "Preferred language",
    "socialLabel": "Promotional / Social Media Information",
    "paymentMethodLabel": "Payment Method",
    "savedMsg": "Profile information has been successfully updated."
  },
  "admin": {
    "heading": "Affiliate Management (Admin Studio)",
    "subheading": "Approval of applications, story-based referral statistics, commission liabilities and withdrawal management.",
    "demoNote": "Demo Store Mode: These changes are only being saved in the current browser preview (no Firestore writes).",
    "tabs": {
      "overview": "Overview",
      "affiliates": "Application and Affiliates",
      "storyStats": "Story-based statistics",
      "withdrawals": "Withdrawal request",
      "commissions": "Commission and Refund",
      "settings": "Policy Settings"
    },
    "metrics": {
      "totalAffiliates": "Total Accounts",
      "pendingQueue": "Pending / Under Review",
      "eligibleSales": "Total eligible sales",
      "commissionRate": "Commission rate",
      "pendingLiability": "Contingent liabilities",
      "availableLiability": "Contingent liabilities",
      "totalPaidOut": "Total Paid",
      "minWithdrawal": "Minimum withdrawal"
    },
    "notSet": "Not specified",
    "searchPlaceholder": "Search by name, email, or Affiliate ID...",
    "noMatches": "No information was found.",
    "cols": {
      "affiliate": "Affiliate",
      "contact": "Communication",
      "payment": "Payment Information",
      "performance": "Clicks / Sales",
      "earnings": "Withdrawable / Total",
      "status": "State",
      "actions": "Action",
      "story": "Title of the story",
      "linksCount": "Total Links",
      "totalClicks": "Total Clicks",
      "uniqueClicks": "Unique click",
      "sales": "Eligible sales",
      "amount": "Quantity",
      "requested": "Date"
    },
    "actions": {
      "viewDetails": "Details",
      "underReview": "Take it for review",
      "approve": "Accept",
      "reject": "& Reject",
      "suspend": "& URL:",
      "reactivate": "Re-activate",
      "markPaid": "Mark as paid",
      "saveSettings": "Save settings",
      "clearMin": "Remove Limits"
    },
    "detailsModal": {
      "title": "Application Details",
      "socialLabel": "Social / Promotional Information",
      "noneProvided": "Invalid `role` specified.",
      "termsAccepted": "Agreement to the Terms and Conditions",
      "appliedAt": "Application Date",
      "approvedAt": "Date Authorised",
      "reasonInputLabel": "Status Note / Reason (Optional)",
      "reasonPlaceholder": "Enter the reason for rejection or suspension..."
    },
    "settings": {
      "title": "Commission and Withdrawal Configuration",
      "subtitle": "The minimum withdrawal limit is never fixed in the code — the admin will set it from here.",
      "rateLabel": "Commission percentage (%)",
      "minWithdrawLabel": "Minimum withdrawal amount (INR, optional)",
      "minWithdrawPlaceholder": "If left blank, there will be no minimum limit",
      "minWithdrawHint": "If left blank and saved, the minimum limit will be shown as \"not set.\"",
      "savedMsg": "Policy settings have been successfully updated.",
      "rateError": "The commission rate must be between 1% and 50%.",
      "minError": "The minimum withdrawal limit must be a positive number."
    },
    "actionUpdatedPrefix": "has updated the"
  }
};

export const AFFILIATE_TRANSLATIONS: Record<Language, AffiliateTranslationSet> = { bn, hi, en };
