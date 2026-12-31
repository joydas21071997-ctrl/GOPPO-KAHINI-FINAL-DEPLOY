import type { Language } from '../types/content';

export type PolicyTabKey = 'about' | 'terms' | 'privacy' | 'refund' | 'copyright' | 'contact';

export interface PolicySection {
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface PolicyDocument {
  id: PolicyTabKey;
  label: string;
  title: string;
  lastUpdated: string;
  intro: string;
  sections: PolicySection[];
}

export const POLICIES: Record<Language, Record<PolicyTabKey, PolicyDocument>> = {
  bn: {
    about: {
      id: 'about',
      label: 'আমাদের সম্পর্কে',
      title: 'আমাদের সম্পর্কে — Goppo Kahini (JD Productions)',
      lastUpdated: 'মার্চ ২০২৬',
      intro: 'Goppo Kahini (goppokahini.in) একটি আধুনিক ডিজিটাল অডিও স্টোরিটেলিং ও বিনোদন প্ল্যাটফর্ম, যা JD Productions (Sole Proprietorship, স্বত্বাধিকারী: Joy Das)-এর মালিকানাধীন ও পরিচালিত।',
      sections: [
        {
          title: '১. আইনি সত্তা ও মালিকানা (Legal Entity & Ownership)',
          paragraphs: [
            'Goppo Kahini (goppokahini.in) সম্পূর্ণভাবে JD Productions-এর একটি উদ্যোগ। এটি ভারত সরকারের আইন অনুযায়ী বর্ধমান, পশ্চিমবঙ্গ থেকে পরিচালিত একটি নিবন্ধিত একক মালিকানাধীন প্রতিষ্ঠান (Sole Proprietorship)।',
            'আমাদের প্ল্যাটফর্মের সমস্ত কনটেন্ট প্রযোজনা, প্রযুক্তিগত উন্নয়ন ও আর্থিক ব্যবস্থাপনা সরাসরি এই প্রতিষ্ঠানের মাধ্যমে পরিচালিত হয়।'
          ],
          bullets: [
            'আইনি প্রতিষ্ঠানের নাম (Legal Entity): JD Productions (Sole Proprietorship)',
            'স্বত্বাধিকারী (Proprietor): Joy Das',
            'নিবন্ধিত ঠিকানা (Address): Bardhaman, West Bengal, India',
            'অফিসিয়াল ওয়েবসাইট (Website): https://goppokahini.in',
            'সহায়তা ইমেইল (Support Email): hello@goppokahini.in'
          ]
        },
        {
          title: '২. আমাদের লক্ষ্য ও পরিবেশনা (Our Mission & Content)',
          paragraphs: [
            'গল্প শোনা এবং দেখার চিরন্তন আনন্দকে আধুনিক সিনেমাটিক সাউন্ড ডিজাইন, দক্ষ বাচিকশিল্পীদের কণ্ঠ এবং মূলধারার ভিজ্যুয়াল স্টোরিটেলিংয়ের সাথে যুক্ত করাই আমাদের মূল উদ্দেশ্য।',
            'আমরা বাঙালি ও হিন্দিভাষী শ্রোতাদের জন্য মৌলিক অতিপ্রাকৃত রহস্য (Supernatural Horror), লোকজ থ্রিলার (Folklore Thrillers), গ্রামীণ পারিবারিক নাটক, মৌলিক অডিও সিরিজ, অ্যানিমেশন এবং স্বাধীন শর্ট ফিল্ম নিয়মিত প্রযোজনা ও প্রকাশ করে থাকি।'
          ]
        },
        {
          title: '৩. সহজ ও স্বচ্ছ মূল্যতালিকা (Transparent Pricing & Access Model)',
          paragraphs: [
            'Goppo Kahini-তে অ্যাকাউন্ট খোলা এবং ফ্রি গল্প ও প্রতিটি গল্পের ট্রেলার উপভোগ করা সম্পূর্ণ বিনামূল্যে।',
            'কোনো বাধ্যতামূলক মাসিক সাবস্ক্রিপশন ছাড়াই শ্রোতারা পছন্দের প্রিমিয়াম গল্প বা সিরিজের মাত্র ₹৯ (INR) মূল্যের একক ডিজিটাল স্টোরি ও অডিও-ভিজ্যুয়াল অ্যাক্সেস পাস (Digital Story & Audio-Visual Access Pass) সংগ্রহ করে সম্পূর্ণ বিজ্ঞাপন-মুক্ত স্ট্রিমিং উপভোগ করতে পারেন।'
          ],
          bullets: [
            'ডিজিটাল স্টোরি ও অডিও-ভিজ্যুয়াল পাস মূল্য: ₹৯ (INR) প্রতি পাস / পর্ব অ্যাক্সেস।',
            'কোনো গোপন চার্জ বা স্বয়ংক্রিয় মাসিক নবায়ন নেই।',
            'মোবাইল, ট্যাবলেট ও ডেস্কটপ বান্ধব PWA ওয়েব প্লেয়ার।'
          ]
        }
      ]
    },
    terms: {
      id: 'terms',
      label: 'ব্যবহারের শর্তাবলী',
      title: 'Goppo Kahini ব্যবহারের সাধারণ শর্তাবলী ও নিয়মাবলী (Terms of Service)',
      lastUpdated: 'মার্চ ২০২৬',
      intro: 'Goppo Kahini (goppokahini.in) প্ল্যাটফর্মে আপনাকে স্বাগতম। এই প্ল্যাটফর্ম ব্যবহারের মাধ্যমে আপনি নিম্নলিখিত নিয়ম ও শর্তাবলীতে পূর্ণ সম্মতি জানাচ্ছেন।',
      sections: [
        {
          title: '১. প্ল্যাটফর্মের মালিকানা ও সেবার আওতা (Ownership & Platform Scope)',
          paragraphs: [
            'Goppo Kahini (goppokahini.in) প্ল্যাটফর্মটি JD Productions (Sole Proprietorship, স্বত্বাধিকারী: Joy Das), Bardhaman, West Bengal, India কর্তৃক সম্পূর্ণভাবে মালিকানাধীন ও পরিচালিত।',
            'প্ল্যাটফর্মটি ব্যবহারের জন্য ব্যবহারকারীকে একটি বৈধ ইমেইল অ্যাকাউন্ট দিয়ে সাইন-ইন করতে হবে এবং ব্যবহারকারী তার অ্যাকাউন্টের নিরাপত্তা রক্ষার জন্য এককভাবে দায়ী থাকবেন।'
          ],
          bullets: [
            'প্ল্যাটফর্মে যেকোনো অননুমোদিত কারিগরি হস্তক্ষেপ বা অনৈতিক অ্যাক্সেস সম্পূর্ণ নিষিদ্ধ।',
            'একাধিক ডিভাইসে একযোগে সন্দেহজনক কার্যকলাপ শনাক্ত হলে অ্যাকাউন্ট সাময়িক স্থগিত হতে পারে।'
          ]
        },
        {
          title: '২. ডিজিটাল অ্যাক্সেস পাস ও লাইসেন্স (Digital Access Pass & ₹9 Pricing)',
          paragraphs: [
            'প্ল্যাটফর্মের প্রতিটি প্রিমিয়াম গল্প বা পর্বের ডিজিটাল অ্যাক্সেস পাস (Digital Story & Audio-Visual Access Pass)-এর স্ট্যান্ডার্ড মূল্য ₹৯ (INR) ধার্য করা হয়েছে।',
            'পাস ক্রয়ের মাধ্যমে গ্রাহককে কেবল ব্যক্তিগত, অবাণিজ্যিক এবং অ-হস্তান্তরযোগ্য ডিজিটাল স্ট্রিমিং লাইসেন্স প্রদান করা হয়। কনটেন্টের কোনো মালিকানা গ্রাহকের নিকট হস্তান্তর হয় না।'
          ],
          bullets: [
            'অননুমোদিত স্ক্রিন/অডিও রেকর্ডিং, ডাউনলোড, পুনঃবিক্রয় বা সোশ্যাল মিডিয়ায় পুনঃপ্রচার আইনত দণ্ডনীয়।',
            'জনসাধারণের স্থানে বাণিজ্যিক উদ্দেশ্যে মাইক বা সাউন্ড সিস্টেমে বাজানো নিষিদ্ধ।'
          ]
        },
        {
          title: '৩. আরবিআই অনুমোদিত পেমেন্ট গেটওয়ে (RBI-Authorized Payment Gateways)',
          paragraphs: [
            'Goppo Kahini-তে সমস্ত অনলাইন পেমেন্ট ভারতীয় রিজার্ভ ব্যাংক (RBI) অনুমোদিত বিশ্বস্ত তৃতীয় পক্ষের পেমেন্ট গেটওয়ে ও এগ্রিগেটর (যেমন Cashfree Payments / Razorpay)-এর মাধ্যমে সম্পূর্ণ সুরক্ষিতভাবে পরিচালিত হয়।',
            'আমরা কোনো গ্রাহকের ডেবিট/ক্রেডিট কার্ড নম্বর, সিভিভি (CVV), নেটব্যাঙ্কিং পাসওয়ার্ড বা ইউপিআই পিন (UPI PIN) সংগ্রহ, প্রসেস বা নিজেদের সার্ভারে সংরক্ষণ করি না। সকল লেনদেন সরাসরি ব্যাংকিং সিকিউরিটি প্রটোকল ও ২৫৬-বিট SSL এনক্রিপশনে সম্পন্ন হয়।'
          ]
        },
        {
          title: '৪. মেধাস্বত্ব ও বৌদ্ধিক সম্পত্তি (Intellectual Property of JD Productions)',
          paragraphs: [
            'প্ল্যাটফর্মের সমস্ত মৌলিক অডিও কাহিনী, চিত্রনাট্য, কণ্ঠস্বর, শব্দ পরিকল্পনা (Sound Design), মিউজিক ট্র্যাক, অ্যানিমেশন এবং ভিজ্যুয়াল কনটেন্ট JD Productions (Proprietor: Joy Das)-এর একক মেধাস্বত্ব। যেকোনো পাইরেসি বা কপিরাইট লঙ্ঘনের ক্ষেত্রে উপযুক্ত আইনি ব্যবস্থা গ্রহণ করা হবে।'
          ]
        }
      ]
    },
    privacy: {
      id: 'privacy',
      label: 'গোপনীয়তা নীতি',
      title: 'গোপনীয়তা ও তথ্য সুরক্ষা নীতি (Privacy Policy)',
      lastUpdated: 'মার্চ ২০২৬',
      intro: 'JD Productions-এর পরিচালিত Goppo Kahini (goppokahini.in)-এ আপনার ব্যক্তিগত তথ্যের গোপনীয়তা রক্ষা করা আমাদের অন্যতম প্রধান দায়িত্ব।',
      sections: [
        {
          title: '১. আমরা যে তথ্য সংগ্রহ করি (Information We Collect)',
          paragraphs: [
            'আমরা কেবলমাত্র প্ল্যাটফর্ম সেবা সচল রাখা ও অর্ডার ব্যবস্থাপনার জন্য প্রয়োজনীয় নূন্যতম তথ্য সংগ্রহ করি:'
          ],
          bullets: [
            'অ্যাকাউন্ট তথ্য: আপনার নাম, ইমেইল ঠিকানা এবং পছন্দের ভাষা (বাংলা বা হিন্দি)।',
            'লেনদেন তথ্য: ডিজিটাল পাস বা টিকিট অর্ডারের রেফারেন্স আইডি, ক্রয়ের তারিখ ও স্ট্যাটাস।',
            'প্লেব্যাক অগ্রগতি: আপনার সুবিধার্থে গল্প বা পর্বের শোনার সময়সীমা যাতে আপনি পরে সেখান থেকেই শুনতে পারেন।'
          ]
        },
        {
          title: '২. পেমেন্ট তথ্যের গোপনীয়তা ও আরবিআই গেটওয়ে (Payment Security & RBI Gateways)',
          paragraphs: [
            'Goppo Kahini কোনো ধরনের সংবেদনশীল পেমেন্ট ডেটা যেমন কার্ড নম্বর, এক্সপায়ারি ডেট, CVV, নেটব্যাঙ্কিং লগইন বা UPI পিন নিজেদের সার্ভারে বা ডাটাবেজে সংরক্ষণ করে না।',
            'সমস্ত পেমেন্ট আরবিআই (RBI) অনুমোদিত লাইসেন্সধারী তৃতীয় পক্ষের নিরাপদ পেমেন্ট গেটওয়ে (Cashfree Payments / Razorpay)-এর মাধ্যমে সরাসরি ব্যাংকিং নেটওয়ার্কে এনক্রিপ্টেড পদ্ধতিতে সম্পন্ন হয়।'
          ]
        },
        {
          title: '৩. তথ্যের ব্যবহার ও গোপনীয়তা (Data Confidentiality)',
          paragraphs: [
            'সংগৃহীত তথ্য কেবলমাত্র আপনার অ্যাকাউন্টে কনটেন্ট আনলক রাখা, শোনার অগ্রগতি সংরক্ষণ করা এবং প্ল্যাটফর্মের পারফরম্যান্স উন্নয়নে ব্যবহৃত হয়।',
            'আমরা কখনোই কোনো তৃতীয় পক্ষের বিজ্ঞাপনদাতা বা এজেন্সির কাছে আপনার ব্যক্তিগত তথ্য বিক্রয়, ভাড়া বা হস্তান্তর করি না।'
          ]
        },
        {
          title: '৪. আইনি সত্তা ও যোগাযোগ (Operating Entity & Data Rights)',
          paragraphs: [
            'প্ল্যাটফর্মটি JD Productions (Proprietor: Joy Das), Bardhaman, West Bengal, India কর্তৃক পরিচালিত। যেকোনো তথ্যের জন্য বা ডেটা মুছে ফেলার অনুরোধে যোগাযোগ করুন: hello@goppokahini.in।'
          ]
        }
      ]
    },
    refund: {
      id: 'refund',
      label: 'রিফান্ড ও বাতিলকরণ নীতি',
      title: 'রিফান্ড ও বাতিলকরণ নীতি (Refund & Cancellation Policy)',
      lastUpdated: 'মার্চ ২০২৬',
      intro: 'Goppo Kahini (goppokahini.in) তাৎক্ষণিক ডিজিটাল স্ট্রিমিং কনটেন্ট সরবরাহ করে। ডিজিটাল পণ্যের প্রকৃতি অনুযায়ী আমাদের রিফান্ড ও বাতিলকরণ নীতিমালা নিম্নরূপ:',
      sections: [
        {
          title: '১. ডিজিটাল কনটেন্টের চূড়ান্ত বিক্রয় (Final Purchase Notice)',
          paragraphs: [
            'Goppo Kahini-তে প্রতিটি ডিজিটাল স্টোরি ও অডিও-ভিজ্যুয়াল অ্যাক্সেস পাস (Digital Story & Audio-Visual Access Pass, মূল্য ₹৯) সফল পেমেন্টের সাথে সাথেই গ্রাহকের অ্যাকাউন্টে ডিজিটাল মাধ্যমে অবিলম্বে সক্রিয় ও উন্মুক্ত হয়ে যায়।',
            'যেহেতু কনটেন্ট তাৎক্ষণিকভাবে ডিজিটাল স্ট্রিমিংয়ের মাধ্যমে প্রদান করা হয়, সেহেতু একবার সফলভাবে ক্রয় ও অ্যাক্সেস উন্মুক্ত হওয়ার পর কোনো প্রকার বাতিলকরণ (Cancellation), রিটার্ন (Return) বা রিফান্ড (Refund) গ্রহণযোগ্য নয়। সকল সফল ক্রয় চূড়ান্ত (Final Purchase) হিসেবে গণ্য হবে।'
          ]
        },
        {
          title: '২. কোনো স্বয়ংক্রিয় রিনিউয়াল বা সাবস্ক্রিপশন নেই (No Auto-Debit / Recurring Charge)',
          paragraphs: [
            'Goppo Kahini-তে কোনো প্রকার অটো-ডেবিট বা লুকানো মাসিক সাবস্ক্রিপশন চার্জ নেই। গ্রাহক শুধুমাত্র তার নির্বাচিত গল্প বা পর্বের একক ₹৯ মূল্যের টিকিট স্বেচ্ছায় ক্রয় করেন।'
          ]
        },
        {
          title: '৩. অসফল বা অতিরিক্ত লেনদেন নিষ্পত্তি (Failed Transaction Resolution)',
          paragraphs: [
            'যদি কোনো প্রযুক্তিগত ত্রুটি, সার্ভার টাইমআউট বা ব্যাংক নেটওয়ার্ক সমস্যার কারণে আপনার ব্যাংক অ্যাকাউন্ট বা পেমেন্ট মাধ্যম থেকে টাকা কেটে নেওয়া হয় কিন্তু ডিজিটাল অ্যাক্সেস সক্রিয় না হয়, তবে ব্যাংকিং ও গেটওয়ের নিয়ম অনুযায়ী আগামী ৫ থেকে ৭ কার্যদিবসের (5–7 business days) মধ্যে টাকা স্বয়ংক্রিয়ভাবে আপনার মূল ব্যাংক/পেমেন্ট অ্যাকাউন্টে ফেরত (Reversed/Refunded) চলে আসবে।'
          ],
          bullets: [
            'যদি ৫–৭ কার্যদিবসের মধ্যে টাকা ফেরত না আসে, তবে পেমেন্টের ট্রানজ্যাকশন আইডি (Transaction / Order ID) সহ hello@goppokahini.in-এ ইমেইল করুন।',
            'আমাদের সাপোর্ট টিম সর্বোচ্চ ২৪ থেকে ৪৮ ঘণ্টার মধ্যে প্রতিটি অভিযোগ অনুসন্ধান করে দ্রুত সমাধানের ব্যবস্থা করবে।'
          ]
        }
      ]
    },
    copyright: {
      id: 'copyright',
      label: 'কনটেন্ট ও কপিরাইট নীতি',
      title: 'মেধাস্বত্ব ও ডিজিটাল কপিরাইট সুরক্ষা নীতি (Copyright Policy)',
      lastUpdated: 'মার্চ ২০২৬',
      intro: 'Goppo Kahini প্ল্যাটফর্মের প্রতিটি সৃষ্টি—গল্পের চিত্রনাট্য, বাচিকশিল্পীদের কণ্ঠ, আবহসংগীত, ধ্বনি নকশা এবং শিল্পকর্ম—JD Productions (Proprietor: Joy Das)-এর কপিরাইট আইন দ্বারা পূর্ণভাবে সংরক্ষিত।',
      sections: [
        {
          title: '১. মালিকানা ও স্বত্বাধিকার (Ownership & Intellectual Property)',
          paragraphs: [
            'প্ল্যাটফর্মে প্রদর্শিত সকল মৌলিক বাংলা ও হিন্দি অডিও কাহিনী, অ্যানিমেশন এবং ফিল্ম JD Productions এবং এর চুক্তিবদ্ধ রচয়িতা, শিল্পী ও প্রযোজকদের একক মেধাস্বত্ব।',
            'কোনো ব্যক্তি বা প্রতিষ্ঠান প্ল্যাটফর্মের উপাদান কোনোভাবে কপি, ডাব, রি-মিক্স বা ইউটিউব/সোশ্যাল মিডিয়ায় প্রচার করতে পারবেন না।'
          ]
        },
        {
          title: '২. পাইরেসি ও বেআইনি কার্যকলাপ প্রতিরোধ (Anti-Piracy Policy)',
          paragraphs: [
            'JD Productions পাইরেসি ও বৌদ্ধিক সম্পত্তি চুরির বিরুদ্ধে কঠোর নীতি অনুসরণ করে। ডিজিটাল ওয়াটারমার্কিং এবং স্ট্রিম ট্র্যাকিং ব্যবস্থার মাধ্যমে পাইরেটেড কপি শনাক্ত করা হয়।'
          ],
          bullets: [
            'টেলিগ্রাম, ফেসবুক বা অন্য কোনো মাধ্যমে পাইরেটেড লিংক শেয়ারকারীদের বিরুদ্ধে কপিরাইট লঙ্ঘনের আইনি ব্যবস্থা নেওয়া হবে।',
            'পাইরেটেড কার্যকলাপে জড়িত থাকা অ্যাকাউন্টসমূহ কোনো ক্ষতিপূরণ ব্যতিরেকে স্থায়ীভাবে বাতিল করা হবে।'
          ]
        },
        {
          title: '৩. কপিরাইট লঙ্ঘন সংক্রান্ত অভিযোগ (DMCA / Infringement Notice)',
          paragraphs: [
            'যদি কোনো কপিরাইট স্বত্বাধিকারী মনে করেন যে তাদের কোনো কাজ উপযুক্ত অনুমতি ছাড়া প্রদর্শিত হয়েছে, তবে উপযুক্ত প্রমাণসহ আমাদের ইমেইলে (hello@goppokahini.in) যোগাযোগ করার অনুরোধ করা হচ্ছে।'
          ]
        }
      ]
    },
    contact: {
      id: 'contact',
      label: 'সহায়তা ও যোগাযোগ',
      title: 'সহায়তা ও অফিসিয়াল যোগাযোগ (Contact Us)',
      lastUpdated: 'মার্চ ২০২৬',
      intro: 'যেকোনো প্রযুক্তিগত সহায়তা, টিকিট বা পেমেন্ট সংক্রান্ত সমস্যা, অথবা আইনি ও ব্যবসায়িক যোগাযোগের জন্য আমাদের সাপোর্ট ডেস্কে যোগাযোগ করুন।',
      sections: [
        {
          title: '১. আইনি সত্তা ও যোগাযোগের তথ্য (Legal Entity & Contact Info)',
          paragraphs: [
            'আমাদের প্ল্যাটফর্ম পরিচালনাকারী আইনি প্রতিষ্ঠান ও যোগাযোগের সার্বিক বিবরণ নিম্নরূপ:'
          ],
          bullets: [
            'আইনি প্রতিষ্ঠান (Legal Entity): JD Productions (Proprietor: Joy Das)',
            'অফিসিয়াল ওয়েবসাইট (Website): goppokahini.in (https://goppokahini.in)',
            'সহায়তা ইমেইল (Support Email): hello@goppokahini.in',
            'নিবন্ধিত ঠিকানা (Address): Bardhaman, West Bengal, India',
            'সহায়তার সময়সূচি (Support Hours): সোমবার থেকে শনিবার, সকাল ১০:০০ – সন্ধ্যা ৬:০০ IST (Monday to Saturday, 10:00 AM – 6:00 PM IST)'
          ]
        },
        {
          title: '২. গ্রাহক সহায়তা ও অভিযোগ প্রতিকার (Customer Support & Grievance)',
          paragraphs: [
            'যেকোনো অনুসন্ধানের জন্য আমাদের সাপোর্ট টিমে ইমেইল করুন। সাধারণ কার্যদিবসে আমরা ২৪ ঘণ্টার মধ্যে উত্তর প্রদান করি এবং সর্বোচ্চ ২-৩ কার্যদিবসের মধ্যে অভিযোগ নিষ্পত্তি নিশ্চিত করি।'
          ]
        },
        {
          title: '৩. ব্যর্থ লেনদেন অনুসন্ধান (Failed Transaction Inquiries)',
          paragraphs: [
            'পেমেন্ট সম্পন্ন করার পর কোনো কারণে কনটেন্ট সক্রিয় না হলে লেনদেনের রেফারেন্স/ট্রানজ্যাকশন আইডি সহ hello@goppokahini.in-এ ইমেইল পাঠালে আমাদের টিম অবিলম্বে তা ব্যাংক ও গেটওয়ের সাথে যাচাই করে সমাধান করে দেবে।'
          ]
        }
      ]
    }
  },
  en: {
    about: {
      id: 'about',
      label: 'About Us',
      title: 'About Us — Goppo Kahini (JD Productions)',
      lastUpdated: 'March 2026',
      intro: 'Goppo Kahini (goppokahini.in) is a modern digital audio storytelling and entertainment platform owned and operated by JD Productions (Sole Proprietorship, Proprietor: Joy Das).',
      sections: [
        {
          title: '1. Legal Entity & Ownership',
          paragraphs: [
            'Goppo Kahini (goppokahini.in) is fully an initiative of JD Productions. It is a registered sole proprietorship operated from Bardhaman, West Bengal, under Indian law.',
            'All content production, technical development and financial management of our platform are carried out through this entity.'
          ],
          bullets: [
            'Legal entity: JD Productions (Sole Proprietorship)',
            'Proprietor: Joy Das',
            'Registered address: Bardhaman, West Bengal, India',
            'Official website: https://goppokahini.in',
            'Support email: hello@goppokahini.in'
          ]
        },
        {
          title: '2. Our Mission & Content',
          paragraphs: [
            'Our core purpose is to combine the timeless joy of listening to and watching stories with modern cinematic sound design, skilled voice artists and mainstream visual storytelling.',
            'We regularly produce and publish original supernatural horror, folklore thrillers, rural family dramas, original audio series, animation and independent short films for Bengali and Hindi listeners.'
          ]
        },
        {
          title: '3. Transparent Pricing & Access Model',
          paragraphs: [
            'Creating an account and enjoying free stories and trailers of every story on Goppo Kahini is completely free.',
            'Without any mandatory monthly subscription, listeners can purchase a single digital story and audio-visual access pass for their chosen premium story or series at only ₹9 (INR) and enjoy fully ad-free streaming.'
          ],
          bullets: [
            'Digital story and audio-visual pass price: ₹9 (INR) per pass / episode access.',
            'No hidden charges or automatic monthly renewal.',
            'Mobile, tablet and desktop friendly PWA web player.'
          ]
        }
      ]
    },
    terms: {
      id: 'terms',
      label: 'Terms of Service',
      title: 'Goppo Kahini Terms of Service and General Rules',
      lastUpdated: 'March 2026',
      intro: 'Welcome to the Goppo Kahini (goppokahini.in) platform. By using this platform, you fully agree to the following rules and terms.',
      sections: [
        {
          title: '1. Ownership & Platform Scope',
          paragraphs: [
            'The Goppo Kahini (goppokahini.in) platform is fully owned and operated by JD Productions (Sole Proprietorship, Proprietor: Joy Das), Bardhaman, West Bengal, India.',
            'To use the platform, the user must sign in with a valid email account and is solely responsible for the security of that account.'
          ],
          bullets: [
            'Any unauthorized technical interference or unethical access to the platform is strictly prohibited.',
            'If suspicious activity is detected across multiple devices at the same time, the account may be temporarily suspended.'
          ]
        },
        {
          title: '2. Digital Access Pass & License (₹9 Pricing)',
          paragraphs: [
            'The standard price of a digital access pass (Digital Story & Audio-Visual Access Pass) for each premium story or episode on the platform is ₹9 (INR).',
            'The pass grants the customer a personal, non-commercial and non-transferable digital streaming license only. No ownership of the content is transferred to the customer.'
          ],
          bullets: [
            'Unauthorized screen/audio recording, downloading, resale or re-broadcast on social media is legally punishable.',
            'Playing content through speakers or sound systems for commercial purposes in public places is prohibited.'
          ]
        },
        {
          title: '3. RBI-Authorized Payment Gateways',
          paragraphs: [
            'All online payments on Goppo Kahini are processed securely through trusted third-party payment gateways and aggregators authorized by the Reserve Bank of India (RBI), such as Cashfree Payments / Razorpay.',
            'We do not collect, process or store any customer debit/credit card number, CVV, net-banking password or UPI PIN on our own servers. All transactions are completed directly through banking security protocols and 256-bit SSL encryption.'
          ]
        },
        {
          title: '4. Intellectual Property of JD Productions',
          paragraphs: [
            'All original audio stories, screenplays, voices, sound design, music tracks, animation and visual content on the platform are the sole intellectual property of JD Productions (Proprietor: Joy Das). Appropriate legal action will be taken in case of piracy or copyright infringement.'
          ]
        }
      ]
    },
    privacy: {
      id: 'privacy',
      label: 'Privacy Policy',
      title: 'Privacy & Data Protection Policy',
      lastUpdated: 'March 2026',
      intro: 'Protecting your personal information on Goppo Kahini (goppokahini.in), operated by JD Productions, is one of our primary responsibilities.',
      sections: [
        {
          title: '1. Information We Collect',
          paragraphs: [
            'We collect only the minimum information necessary to keep platform services running and to manage orders:'
          ],
          bullets: [
            'Account information: your name, email address and preferred language (Bengali or Hindi).',
            'Transaction information: reference ID, purchase date and status of digital pass or ticket orders.',
            'Playback progress: listening position of stories or episodes so you can resume later.'
          ]
        },
        {
          title: '2. Payment Security & RBI Gateways',
          paragraphs: [
            'Goppo Kahini does not store any sensitive payment data such as card number, expiry date, CVV, net-banking login or UPI PIN on our servers or database.',
            'All payments are completed directly through the encrypted banking network of RBI-authorized licensed third-party payment gateways (Cashfree Payments / Razorpay).'
          ]
        },
        {
          title: '3. Data Confidentiality',
          paragraphs: [
            'Collected information is used only to keep content unlocked in your account, to save listening progress and to improve platform performance.',
            'We never sell, rent or transfer your personal information to any third-party advertiser or agency.'
          ]
        },
        {
          title: '4. Operating Entity & Data Rights',
          paragraphs: [
            'The platform is operated by JD Productions (Proprietor: Joy Das), Bardhaman, West Bengal, India. For any information or data deletion request, contact: hello@goppokahini.in.'
          ]
        }
      ]
    },
    refund: {
      id: 'refund',
      label: 'Refund & Cancellation Policy',
      title: 'Refund & Cancellation Policy',
      lastUpdated: 'March 2026',
      intro: 'Goppo Kahini (goppokahini.in) provides instant digital streaming content. Our refund and cancellation policy is as follows, in line with the nature of digital products:',
      sections: [
        {
          title: '1. Final Purchase Notice',
          paragraphs: [
            'Each digital story and audio-visual access pass (Digital Story & Audio-Visual Access Pass, price ₹9) on Goppo Kahini becomes digitally activated and unlocked in the customer\'s account immediately upon successful payment.',
            'Because content is delivered instantly through digital streaming, no cancellation, return or refund is accepted once a purchase is successful and access is unlocked. All successful purchases are treated as final.'
          ]
        },
        {
          title: '2. No Auto-Debit or Recurring Charge',
          paragraphs: [
            'There is no auto-debit or hidden monthly subscription charge on Goppo Kahini. The customer voluntarily purchases only the selected story or episode ticket at the single price of ₹9.'
          ]
        },
        {
          title: '3. Failed Transaction Resolution',
          paragraphs: [
            'If money is debited from your bank account or payment method due to a technical error, server timeout or bank network issue, but digital access is not activated, the money will be automatically reversed/refunded to your original bank/payment account within the next 5 to 7 business days, as per banking and gateway rules.'
          ],
          bullets: [
            'If the money is not refunded within 5-7 business days, email hello@goppokahini.in with the transaction / order ID.',
            'Our support team investigates each complaint and arranges a quick resolution within a maximum of 24 to 48 hours.'
          ]
        }
      ]
    },
    copyright: {
      id: 'copyright',
      label: 'Content & Copyright Policy',
      title: 'Copyright & Digital Copyright Protection Policy',
      lastUpdated: 'March 2026',
      intro: 'Every creation on the Goppo Kahini platform — story screenplay, voice artists\' voices, background music, sound design and artwork — is fully protected by the copyright of JD Productions (Proprietor: Joy Das).',
      sections: [
        {
          title: '1. Ownership & Intellectual Property',
          paragraphs: [
            'All original Bengali and Hindi audio stories, animation and films displayed on the platform are the sole intellectual property of JD Productions and its contracted writers, artists and producers.',
            'No person or organization may copy, dub, remix or promote platform material on YouTube or social media in any way.'
          ]
        },
        {
          title: '2. Anti-Piracy Policy',
          paragraphs: [
            'JD Productions follows a strict policy against piracy and intellectual property theft. Pirated copies are detected through digital watermarking and stream tracking.'
          ],
          bullets: [
            'Legal action for copyright infringement will be taken against those who share pirated links on Telegram, Facebook or any other medium.',
            'Accounts involved in pirated activity will be permanently terminated without any compensation.'
          ]
        },
        {
          title: '3. DMCA / Infringement Notice',
          paragraphs: [
            'If any copyright owner believes their work has been displayed without proper permission, they are requested to contact us by email at hello@goppokahini.in with appropriate evidence.'
          ]
        }
      ]
    },
    contact: {
      id: 'contact',
      label: 'Help & Contact',
      title: 'Help & Official Contact (Contact Us)',
      lastUpdated: 'March 2026',
      intro: 'Contact our support desk for any technical help, ticket or payment issue, or legal and business communication.',
      sections: [
        {
          title: '1. Legal Entity & Contact Info',
          paragraphs: [
            'The overall details of the legal entity operating our platform and its contact information are as follows:'
          ],
          bullets: [
            'Legal entity: JD Productions (Proprietor: Joy Das)',
            'Official website: goppokahini.in (https://goppokahini.in)',
            'Support email: hello@goppokahini.in',
            'Registered address: Bardhaman, West Bengal, India',
            'Support hours: Monday to Saturday, 10:00 AM – 6:00 PM IST'
          ]
        },
        {
          title: '2. Customer Support & Grievance',
          paragraphs: [
            'Email our support team for any inquiry. We respond within 24 hours on regular working days and ensure grievance resolution within a maximum of 2-3 working days.'
          ]
        },
        {
          title: '3. Failed Transaction Inquiries',
          paragraphs: [
            'If content is not activated for any reason after completing payment, send an email to hello@goppokahini.in with the transaction/reference ID. Our team will immediately verify it with the bank and gateway and resolve it.'
          ]
        }
      ]
    }
  },

  hi: {
    about: {
      id: 'about',
      label: 'हमारे बारे में',
      title: 'हमारे बारे में — Goppo Kahini (JD Productions)',
      lastUpdated: 'मार्च 2026',
      intro: 'Goppo Kahini (goppokahini.in) एक आधुनिक डिजिटल ऑडियो स्टोरीटेलिंग और मनोरंजन मंच है, जिसका स्वामित्व एवं संचालन JD Productions (Sole Proprietorship, प्रोपराइटर: Joy Das) द्वारा किया जाता है।',
      sections: [
        {
          title: '1. विधिक इकाई एवं स्वामित्व (Legal Entity & Ownership)',
          paragraphs: [
            'Goppo Kahini (goppokahini.in) पूरी तरह से JD Productions का उपक्रम है। यह भारत सरकार के नियमों के अंतर्गत बर्धमान, पश्चिम बंगाल से संचालित एक पंजीकृत एकल स्वामित्व संस्था (Sole Proprietorship) है।',
            'प्लेटफ़ॉर्म की सभी सामग्री, तकनीकी बुनियादी ढांचा और भुगतान प्रक्रियाएँ इसी संस्था के तहत प्रबंधित होती हैं।'
          ],
          bullets: [
            'विधिक इकाई (Legal Entity): JD Productions (Sole Proprietorship)',
            'प्रोपराइटर (Proprietor): Joy Das',
            'पंजीकृत पता (Address): Bardhaman, West Bengal, India',
            'वेबसाइट (Website): https://goppokahini.in',
            'सहायता ईमेल (Support Email): hello@goppokahini.in'
          ]
        },
        {
          title: '2. हमारा दृष्टिकोण एवं सामग्री (Our Mission & Content)',
          paragraphs: [
            'सिनेमाई साउंड डिज़ाइन, अनुभवी वॉयस आर्टिस्ट और मौलिक कथानक के माध्यम से कहानियों को जीवंत बनाना हमारा प्रमुख लक्ष्य है।',
            'हम बंगाली और हिंदी श्रोताओं के लिए अलौकिक रहस्य (Supernatural Horror), लोक थ्रिलर (Folklore Thrillers), पारिवारिक ड्रामा, एनिमेशन और लघु फ़िल्में नियमित रूप से प्रस्तुत करते हैं।'
          ]
        },
        {
          title: '3. सरल एवं पारदर्शी मूल्य निर्धारण (Transparent Pricing & Access Model)',
          paragraphs: [
            'Goppo Kahini पर अकाउंट बनाना, मुफ़्त कहानियाँ और हर कहानी का ट्रेलर सुनना पूरी तरह निःशुल्क है।',
            'बिना किसी अनिवार्य मासिक सदस्यता के आप अपनी पसंदीदा प्रीमियम कहानी या सीरीज़ का केवल ₹9 (INR) का एकल डिजिटल स्टोरी एवं ऑडियो-विजुअल एक्सेस पास (Digital Story & Audio-Visual Access Pass) लेकर विज्ञापन-मुक्त सुन सकते हैं।'
          ],
          bullets: [
            'स्टैंडर्ड मूल्य: ₹9 (INR) प्रति पास / एपिसोड एक्सेस।',
            'कोई गुप्त शुल्क या स्वतः नवीनीकरण (Auto-Debit) नहीं।',
            'वेब एवं PWA पर सहज और त्वरित प्लेबैक अनुभव।'
          ]
        }
      ]
    },
    terms: {
      id: 'terms',
      label: 'उपयोग की शर्तें',
      title: 'Goppo Kahini उपयोग की सामान्य शर्तें और नियम (Terms of Service)',
      lastUpdated: 'मार्च 2026',
      intro: 'Goppo Kahini (goppokahini.in) में आपका स्वागत है। इस प्लेटफ़ॉर्म का उपयोग करके आप निम्नलिखित नियमों और शर्तों से पूर्णतः सहमत होते हैं।',
      sections: [
        {
          title: '1. प्लेटफ़ॉर्म स्वामित्व एवं सेवा दायरा (Ownership & Scope)',
          paragraphs: [
            'Goppo Kahini (goppokahini.in) प्लेटफ़ॉर्म JD Productions (Sole Proprietorship, प्रोपराइटर: Joy Das), Bardhaman, West Bengal, India के पूर्ण स्वामित्व और नियंत्रण में संचालित है।',
            'प्लेटफ़ॉर्म का उपयोग करने के लिए उपयोगकर्ता को एक वैध ईमेल पते के साथ साइन-इन करना आवश्यक है। उपयोगकर्ता अपने खाते की गोपनीयता के लिए स्वयं उत्तरदायी होंगे।'
          ],
          bullets: [
            'प्लेटफ़ॉर्म पर किसी भी अनधिकृत या अनुचित उपयोग पर पूर्ण प्रतिबंध है।',
            'संदिग्ध गतिविधि पाए जाने पर खाता अस्थायी रूप से निलंबित किया जा सकता है।'
          ]
        },
        {
          title: '2. डिजिटल एक्सेस पास एवं लाइसेंस (Digital Access Pass & ₹9 Pricing)',
          paragraphs: [
            'प्रीमियम कहानियों के लिए \'Digital Story & Audio-Visual Access Pass\' का मूल्य ₹9 (INR) प्रति पास निर्धारित है।',
            'पास की ख़रीद उपयोगकर्ता को केवल व्यक्तिगत और गैर-व्यावसायिक सुनने के उद्देश्य से सीमित, गैर-हस्तांतरणीय डिजिटल स्ट्रीमिंग लाइसेंस प्रदान करती है।'
          ],
          bullets: [
            'सामग्री की अनधिकृत रिकॉर्डिंग, डाउनलोड, पुनर्विक्रय या सोशल मीडिया पर साझा करना कानूनी अपराध है।',
            'व्यावसायिक मंचों या लाउडस्पीकर पर प्रसारण प्रतिबंधित है।'
          ]
        },
        {
          title: '3. आरबीआई अधिकृत भुगतान गेटवे (RBI-Authorized Payment Gateways)',
          paragraphs: [
            'Goppo Kahini पर सभी ऑनलाइन भुगतान भारतीय रिज़र्व बैंक (RBI) द्वारा अधिकृत सुरक्षित पेमेंट गेटवे (जैसे Cashfree Payments / Razorpay) के माध्यम से संसाधित होते हैं।',
            'हम किसी भी उपयोगकर्ता के कार्ड नंबर, CVV, नेटबैंकिंग पासवर्ड या UPI पिन को अपने सर्वर पर संग्रहीत नहीं करते हैं। सभी लेनदेन 256-बिट SSL एन्क्रिप्शन के साथ सीधे बैंकिंग नेटवर्क द्वारा संचालित होते हैं।'
          ]
        },
        {
          title: '4. बौद्धिक संपदा (Intellectual Property of JD Productions)',
          paragraphs: [
            'प्लेटफ़ॉर्म पर उपलब्ध सभी कहानियाँ, आवाज़, संगीत, पटकथा और दृश्य कलाकृतियाँ JD Productions (Proprietor: Joy Das) की विशेष बौद्धिक संपदा हैं। किसी भी उल्लंघन पर कानूनी कार्रवाई की जाएगी।'
          ]
        }
      ]
    },
    privacy: {
      id: 'privacy',
      label: 'गोपनीयता नीति',
      title: 'गोपनीयता और डेटा संरक्षण नीति (Privacy Policy)',
      lastUpdated: 'मार्च 2026',
      intro: 'JD Productions द्वारा संचालित Goppo Kahini (goppokahini.in) आपकी व्यक्तिगत जानकारी की सुरक्षा के प्रति पूर्णतः प्रतिबद्ध है।',
      sections: [
        {
          title: '1. हम कौन सी जानकारी एकत्र करते हैं (Information We Collect)',
          paragraphs: [
            'हम केवल सेवा संचालन और ऑर्डर प्रबंधन के लिए आवश्यक न्यूनतम डेटा एकत्र करते हैं:'
          ],
          bullets: [
            'खाता जानकारी: आपका नाम, ईमेल पता और पसंदीदा भाषा (बंगाली या हिंदी)।',
            'लेनदेन विवरण: डिजिटल पास और टिकट का ऑर्डर आईडी, तारीख और स्थिति।',
            'सुनने की प्रगति: ऑडियो प्रगति का रिकॉर्ड ताकि आप वहीं से दोबारा सुन सकें।'
          ]
        },
        {
          title: '2. भुगतान सुरक्षा एवं आरबीआई गेटवे (Payment Security & RBI Gateways)',
          paragraphs: [
            'Goppo Kahini किसी भी प्रकार के संवेदनशील भुगतान डेटा (जैसे कार्ड नंबर, CVV, नेटबैंकिंग क्रेडेंशियल या UPI पिन) को संग्रहीत नहीं करता है।',
            'सभी भुगतान आरबीआई (RBI) अधिकृत तीसरे पक्ष के गेटवे (Cashfree Payments / Razorpay) द्वारा सीधे एन्क्रिप्टेड माध्यम से पूरे किए जाते हैं।'
          ]
        },
        {
          title: '3. डेटा गोपनीयता (Data Confidentiality)',
          paragraphs: [
            'एकत्रित डेटा का उपयोग केवल आपके खाते में सामग्री अनलॉक रखने और अनुभव को बेहतर बनाने के लिए किया जाता है। हम आपका व्यक्तिगत डेटा किसी भी तीसरे पक्ष या विज्ञापन एजेंसी को कभी नहीं बेचते हैं।'
          ]
        },
        {
          title: '4. विधिक इकाई एवं अधिकार (Entity & Data Rights)',
          paragraphs: [
            'प्लेटफ़ॉर्म JD Productions (Proprietor: Joy Das), Bardhaman, West Bengal, India द्वारा संचालित है। डेटा हटाने या किसी भी सहायता के लिए संपर्क करें: hello@goppokahini.in।'
          ]
        }
      ]
    },
    refund: {
      id: 'refund',
      label: 'रिफंड और रद्दीकरण नीति',
      title: 'रिफंड एवं रद्दीकरण नीति (Refund & Cancellation Policy)',
      lastUpdated: 'मार्च 2026',
      intro: 'Goppo Kahini (goppokahini.in) तत्काल डिजिटल स्ट्रीमिंग सेवाएँ प्रदान करता है। डिजिटल उत्पाद की प्रकृति के अनुसार हमारी रिफंड नीति निम्नवत है:',
      sections: [
        {
          title: '1. डिजिटल सामग्री की अंतिम ख़रीद (Final Purchase Notice)',
          paragraphs: [
            'Goppo Kahini पर प्रत्येक डिजिटल स्टोरी एवं ऑडियो-विजुअल एक्सेस पास (मूल्य ₹9) सफल भुगतान के तुरंत बाद उपयोगकर्ता के खाते में डिजिटल रूप से सक्रिय हो जाता है।',
            'चूँकि डिजिटल सामग्री तत्काल उपलब्ध करा दी जाती है, अतः एक बार सफल ख़रीद और सामग्री अनलॉक होने के बाद कोई रद्दीकरण (Cancellation), रिटर्न (Return) या रिफंड (Refund) स्वीकार्य नहीं है। सभी सफल ख़रीद अंतिम (Final Purchase) मानी जाती हैं।'
          ]
        },
        {
          title: '2. कोई स्वचालित मासिक सदस्यता नहीं (No Auto-Debit)',
          paragraphs: [
            'Goppo Kahini में कोई आवर्ती शुल्क या ऑटो-डेबिट नहीं है। आप केवल अपनी चुनी हुई कहानी के लिए एकल ₹9 टिकट ख़रीदते हैं।'
          ]
        },
        {
          title: '3. विफल लेनदेन निपटान (Failed Transaction Resolution)',
          paragraphs: [
            'यदि तकनीकी समस्या या नेटवर्क विफलता के कारण आपके बैंक/UPI से पैसे कट जाते हैं लेकिन सामग्री अनलॉक नहीं होती है, तो बैंकिंग नियमानुसार 5 से 7 कार्यदिवसों (5–7 business days) के भीतर राशि आपके मूल खाते में स्वतः वापस (Refunded) आ जाएगी।'
          ],
          bullets: [
            'यदि 5-7 कार्यदिवसों में राशि वापस नहीं आती है, तो ट्रांज़ैक्शन आईडी सहित hello@goppokahini.in पर लिखें।',
            'हमारी सहायता टीम 24 से 48 घंटों में प्रत्येक मामले की समीक्षा करके त्वरित समाधान प्रदान करेगी।'
          ]
        }
      ]
    },
    copyright: {
      id: 'copyright',
      label: 'कॉपीराइट और बौद्धिक संपदा',
      title: 'कंटेंट और डिजिटल कॉपीराइट संरक्षण नीति (Copyright Policy)',
      lastUpdated: 'मार्च 2026',
      intro: 'Goppo Kahini पर उपलब्ध सभी सामग्री—कहानियाँ, आवाज़, संगीत, पटकथा और कलाकृतियाँ—JD Productions (Proprietor: Joy Das) के कॉपीराइट कानूनों द्वारा सुरक्षित हैं।',
      sections: [
        {
          title: '1. स्वामित्व और बौद्धिक संपदा (Ownership)',
          paragraphs: [
            'Goppo Kahini की सभी मूल हिंदी और बंगाली कहानियाँ, एनिमेशन और फ़िल्में JD Productions और संबंधित रचनाकारों की विशेष बौद्धिक संपदा हैं।',
            'किसी भी सामग्री की अनधिकृत रिकॉर्डिंग, डबिंग या सोशल मीडिया पर पुनः अपलोड करना पूरी तरह वर्जित है।'
          ]
        },
        {
          title: '2. पाइरेसी के विरुद्ध कड़े कदम (Anti-Piracy)',
          paragraphs: [
            'डिजिटल ऑडियो सुरक्षा और ट्रैकिंग के माध्यम से अवैध वितरण की निगरानी की जाती है। उल्लंघन करने वालों के खिलाफ कॉपीराइट कानून के तहत उचित कानूनी कार्रवाई की जाएगी।'
          ]
        },
        {
          title: '3. कॉपीराइट शिकायत सूचना (DMCA / Infringement)',
          paragraphs: [
            'यदि किसी कॉपीराइट धारक को लगता है कि उनकी सामग्री बिना उचित अनुमति के प्रदर्शित हुई है, तो कृपया साक्ष्य के साथ hello@goppokahini.in पर संपर्क करें।'
          ]
        }
      ]
    },
    contact: {
      id: 'contact',
      label: 'सहायता और संपर्क',
      title: 'ग्राहक सहायता एवं विधिक संपर्क (Contact Us)',
      lastUpdated: 'मार्च 2026',
      intro: 'किसी भी तकनीकी समस्या, भुगतान या विधिक सहायता के लिए हमारी समर्पित सहायता टीम से संपर्क करें।',
      sections: [
        {
          title: '1. विधिक इकाई एवं संपर्क विवरण (Legal Entity & Contact Info)',
          paragraphs: [
            'प्लेटफ़ॉर्म संचालक इकाई और संपर्क विवरण निम्न प्रकार हैं:'
          ],
          bullets: [
            'विधिक संस्था (Legal Entity): JD Productions (Proprietor: Joy Das)',
            'आधिकारिक वेबसाइट (Website): goppokahini.in (https://goppokahini.in)',
            'सहायता ईमेल (Support Email): hello@goppokahini.in',
            'पंजीकृत पता (Address): Bardhaman, West Bengal, India',
            'सहायता समय (Support Hours): सोमवार से शनिवार, सुबह 10:00 बजे से शाम 6:00 बजे IST (Monday to Saturday, 10:00 AM – 6:00 PM IST)'
          ]
        },
        {
          title: '2. ग्राहक सहायता एवं शिकायत निवारण (Customer Support & Grievance)',
          paragraphs: [
            'किसी भी प्रश्न या समस्या के लिए हमें ईमेल करें। हम सामान्य कार्यदिवस में 24 घंटे के भीतर उत्तर देते हैं और 2-3 कार्यदिवसों में समाधान सुनिश्चित करते हैं।'
          ]
        },
        {
          title: '3. विफल लेनदेन पूछताछ (Failed Transaction Inquiries)',
          paragraphs: [
            'भुगतान के बाद कंटेंट अनलॉक न होने पर अपने ट्रांज़ैक्शन आईडी सहित hello@goppokahini.in पर संपर्क करें। हमारी टीम त्वरित सत्यापन करेगी।'
          ]
        }
      ]
    }
 }
} as any;
