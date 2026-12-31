import React from 'react';
import { FileText, HelpCircle, Info, Key, Mail, RotateCcw, Scale, ShieldCheck } from 'lucide-react';
import type { Language } from '../types/content';
import type { UIStrings } from '../i18n/translations';
import { GoppoKahiniLogo } from './GoppoKahiniLogo';
import { getRoutePath, type ActiveRoute, type InfoPageKey } from '../utils/routes';
import type { PolicyTabKey } from '../data/policyData';

interface FooterProps {
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  t: UIStrings;
  onNavigate: (route: ActiveRoute) => void;
  onOpenPolicy?: (tab: PolicyTabKey) => void;
}

export const Footer: React.FC<FooterProps> = ({
  language,
  onChangeLanguage,
  t,
  onNavigate,
}) => {
  const handleRouteLink = (e: React.MouseEvent, route: ActiveRoute) => {
    e.preventDefault();
    onNavigate(route);
  };

  const navigateInfoPage = (e: React.MouseEvent, page: InfoPageKey) => {
    e.preventDefault();
    onNavigate({ view: 'page', page });
  };

  return (
    <footer className="mt-20 border-t border-white/[0.06] bg-gradient-to-b from-[#0C0A0E] via-[#09080B] to-[#050406]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 space-y-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-10">
          {/* Brand & About Column (4 cols) */}
          <div className="lg:col-span-4 space-y-4">
            <GoppoKahiniLogo onClick={() => onNavigate({ view: 'home', category: 'audio' })} />
            <p className="text-xs sm:text-sm text-[#9E968F] leading-relaxed max-w-sm">
              {t.footer.aboutText}
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.03] border border-white/[0.06] text-[11px] text-[#A69E95] font-mono-num">
                <ShieldCheck className="h-3.5 w-3.5 text-[#EF4444]" />
                <span>{language === 'en' ? 'Digital Copyright Protected' : language === 'bn' ? 'ডিজিটাল কপিরাইট সুরক্ষিত' : 'डिजिटल कॉपीराइट सुरक्षित'}</span>
              </span>
              <a
                href="/affiliate/register"
                onClick={(e) => handleRouteLink(e, { view: 'affiliate', tab: 'register' })}
                className="inline-flex items-center px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#8B2EFF] to-[#5B16C9] hover:from-[#9C4AFF] hover:to-[#6B26DF] text-white text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
              >
                {language === 'en' ? 'Join Affiliate Program' : language === 'hi' ? 'एफिलिएट प्रोग्राम से जुड़ें' : 'অ্যাফিলিয়েট প্রোগ্রামে যোগ দিন'}
              </a>
            </div>
          </div>

          {/* Core Categories & Navigation (2 cols) */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-semibold text-[#EF4444] tracking-wider uppercase">
              {language === 'en' ? 'Categories & Navigation' : language === 'bn' ? 'বিভাগ ও নেভিগেশন' : 'श्रेणियाँ एवं नेविगेशन'}
            </h3>
            <ul className="space-y-2.5 text-xs sm:text-sm text-[#9E968F]">
              <li>
                <a
                  href="/stories"
                  onClick={(e) => handleRouteLink(e, { view: 'all_stories', category: 'all' })}
                  className="hover:text-[#F5F2EB] transition-colors cursor-pointer inline-block"
                >
                  {t.nav.stories}
                </a>
              </li>
              <li>
                <a
                  href="/audio-series"
                  onClick={(e) => handleRouteLink(e, { view: 'all_stories', category: 'audio' })}
                  className="hover:text-[#F5F2EB] transition-colors cursor-pointer inline-block"
                >
                  {t.nav.audio}
                </a>
              </li>
              <li>
                <a
                  href="/videos"
                  onClick={(e) => handleRouteLink(e, { view: 'all_stories', category: 'videos' })}
                  className="hover:text-[#F5F2EB] transition-colors cursor-pointer inline-block"
                >
                  {t.nav.animation}
                </a>
              </li>
              <li>
                <a
                  href="/free-stories"
                  onClick={(e) => handleRouteLink(e, { view: 'all_stories', category: 'free' })}
                  className="hover:text-emerald-300 transition-colors cursor-pointer text-emerald-400 inline-block"
                >
                  {t.nav.free}
                </a>
              </li>
              <li>
                <a
                  href="/premium"
                  onClick={(e) => handleRouteLink(e, { view: 'all_stories', category: 'premium' })}
                  className="hover:text-[#F5F2EB] transition-colors cursor-pointer text-[#EF4444] inline-block"
                >
                  {t.nav.premium}
                </a>
              </li>
              <li>
                <a
                  href="/library"
                  onClick={(e) => handleRouteLink(e, { view: 'library', initialTab: 'my_stories' })}
                  className="hover:text-[#F5F2EB] transition-colors cursor-pointer inline-block"
                >
                  {t.nav.library}
                </a>
              </li>
              <li>
                <a
                  href="/account"
                  onClick={(e) => handleRouteLink(e, { view: 'library', initialTab: 'account' })}
                  className="hover:text-[#F5F2EB] transition-colors cursor-pointer inline-block"
                >
                  {t.nav.loginRegister}
                </a>
              </li>
              <li>
                <a
                  href="/affiliate"
                  onClick={(e) => handleRouteLink(e, { view: 'affiliate', tab: 'landing' })}
                  className="text-[#C490FF] hover:text-[#F2C94C] transition-colors cursor-pointer inline-block font-medium"
                >
                  {language === 'en' ? 'Affiliate Program (15%)' : language === 'hi' ? 'एफिलिएट प्रोग्राम (15%)' : 'অ্যাফিলিয়েট প্রোগ্রাম (১৫%)'}
                </a>
              </li>
            </ul>
          </div>

          {/* Legal & Policy Pages (3 cols) - Direct dedicated URL links */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="text-xs font-semibold text-[#EF4444] tracking-wider uppercase flex items-center gap-1.5">
              <Scale className="h-3.5 w-3.5" />
              <span>{language === 'en' ? 'Legal & Policies' : language === 'bn' ? 'আইনি ও নীতিমালা' : 'विधिक एवं नीतियां'}</span>
            </h3>
            <ul className="space-y-2.5 text-xs sm:text-sm text-[#9E968F]">
              <li>
                <a
                  href={getRoutePath({ view: 'page', page: 'about' })}
                  onClick={(e) => navigateInfoPage(e, 'about')}
                  className="hover:text-red-400 transition-colors text-left flex items-center gap-2 cursor-pointer"
                >
                  <Info className="h-3.5 w-3.5 text-[#A69E95] shrink-0" />
                  <span>{language === 'en' ? 'About Us (About Us)' : language === 'bn' ? 'আমাদের সম্পর্কে (About Us)' : 'हमारे बारे में (About Us)'}</span>
                </a>
              </li>
              <li>
                <a
                  href={getRoutePath({ view: 'page', page: 'terms' })}
                  onClick={(e) => navigateInfoPage(e, 'terms')}
                  className="hover:text-red-400 transition-colors text-left flex items-center gap-2 cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5 text-[#A69E95] shrink-0" />
                  <span>{language === 'en' ? 'Terms of Service (Terms of Service)' : language === 'bn' ? 'ব্যবহারের শর্তাবলী (Terms of Service)' : 'उपयोग की शर्तें (Terms of Service)'}</span>
                </a>
              </li>
              <li>
                <a
                  href={getRoutePath({ view: 'page', page: 'privacy' })}
                  onClick={(e) => navigateInfoPage(e, 'privacy')}
                  className="hover:text-red-400 transition-colors text-left flex items-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#A69E95] shrink-0" />
                  <span>{language === 'en' ? 'Privacy Policy (Privacy Policy)' : language === 'bn' ? 'গোপনীয়তা নীতি (Privacy Policy)' : 'गोपनीयता नीति (Privacy Policy)'}</span>
                </a>
              </li>
              <li>
                <a
                  href={getRoutePath({ view: 'page', page: 'refund' })}
                  onClick={(e) => navigateInfoPage(e, 'refund')}
                  className="hover:text-red-400 transition-colors text-left flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#A69E95] shrink-0" />
                  <span>{language === 'en' ? 'Refund and Cancellation Policy (Refund Policy)' : language === 'bn' ? 'রিফান্ড ও বাতিলকরণ নীতি (Refund Policy)' : 'रिफंड एवं रद्दीकरण (Refund Policy)'}</span>
                </a>
              </li>
              <li>
                <a
                  href={getRoutePath({ view: 'page', page: 'copyright' })}
                  onClick={(e) => navigateInfoPage(e, 'copyright')}
                  className="hover:text-red-400 transition-colors text-left flex items-center gap-2 cursor-pointer"
                >
                  <HelpCircle className="h-3.5 w-3.5 text-[#A69E95] shrink-0" />
                  <span>{language === 'en' ? 'Copyright Policy' : language === 'bn' ? 'মেধাস্বত্ব ও কপিরাইট নীতি' : 'कॉपीराइट नीति'}</span>
                </a>
              </li>
              <li>
                <a
                  href={getRoutePath({ view: 'page', page: 'contact' })}
                  onClick={(e) => navigateInfoPage(e, 'contact')}
                  className="hover:text-red-400 transition-colors text-left flex items-center gap-2 cursor-pointer"
                >
                  <Mail className="h-3.5 w-3.5 text-[#A69E95] shrink-0" />
                  <span>{language === 'en' ? 'Help and Contact (Contact Us)' : language === 'bn' ? 'সহায়তা ও যোগাযোগ (Contact Us)' : 'सहायता और संपर्क (Contact Us)'}</span>
                </a>
              </li>
            </ul>
          </div>

          {/* Content Protection & Compliance Notice (3 cols) */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="text-xs font-semibold text-[#EF4444] tracking-wider uppercase">
              {t.footer.protectionHeading}
            </h3>
            <p className="text-xs text-[#9E968F] leading-relaxed">
              {t.footer.protectionNotice}
            </p>
            <div className="p-3 rounded-xl bg-gradient-to-b from-white/[0.03] to-transparent border border-white/[0.05] text-[11px] text-[#A69E95] space-y-1">
              <p className="font-semibold text-[#F5F2EB]">
                {language === 'en' ? 'Customer Support Desk (Customer Support)' : language === 'bn' ? 'গ্রাহক সহায়তা ডেস্ক (Customer Support)' : 'ग्राहक सहायता डेस्क (Customer Support)'}
              </p>
              <a
                href="/contact"
                onClick={(e) => navigateInfoPage(e, 'contact')}
                className="block font-mono-num text-[#EF4444] hover:underline"
              >
                hello@goppokahini.in
              </a>
              <p>{language === 'en' ? 'Mon - Sat: 10:00 AM - 6:00 PM IST' : language === 'bn' ? 'সোম - শনি: সকাল ১০:০০ - সন্ধ্যা ৬:০০ IST' : 'सोम - शनि: सुबह 10:00 - शाम 6:00 IST'}</p>
            </div>
          </div>
        </div>

        {/* Sole Proprietorship & Payment Gateway Compliance Section */}
        <div className="pt-8 border-t border-white/[0.08] space-y-4">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-[#9E968F]">
            <p className="text-center md:text-left leading-relaxed text-[#D5CEC5]">
              © 2026 goppokahini.in | A unit of JD Productions. All rights reserved.
            </p>
          </div>

          {/* Bottom Bar: Language Selector & Discreet Admin Key */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#8C847C] pt-2 border-t border-white/[0.04]">
            <p className="text-[11px] text-[#7A736C]">
              {language === 'en' ? 'Digital Content Streaming and Single Access Pass Platform · RBI-Approved Secure Payment Gateway' : language === 'bn'
                ? 'ডিজিটাল কনটেন্ট স্ট্রিমিং ও একক অ্যাক্সেস পাস প্ল্যাটফর্ম · আরবিআই অনুমোদিত পেমেন্ট গেটওয়ে সুরক্ষিত'
                : 'डिजिटल कंटेंट स्ट्रीमिंग एवं एकल एक्सेस पास प्लेटफ़ॉर्म · आरबीआई अधिकृत पेमेंट गेटवे सुरक्षित'}
            </p>
            <div className="flex items-center gap-3">
              <span className="text-[#6D6660]">{t.switchLanguagePrompt}:</span>
              <button
                type="button"
                onClick={() => onChangeLanguage('bn')}
                className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                  language === 'bn'
                    ? 'bg-red-500/20 text-red-300 font-semibold border border-red-500/30'
                    : 'hover:text-[#F5F2EB]'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => onChangeLanguage('hi')}
                className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                  language === 'hi'
                    ? 'bg-red-500/20 text-red-300 font-semibold border border-red-500/30'
                    : 'hover:text-[#F5F2EB]'
                }`}
              >
                हिंदी
              </button>
              <button
                type="button"
                onClick={() => onChangeLanguage('en')}
                className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                  language === 'en'
                    ? 'bg-red-500/20 text-red-300 font-semibold border border-red-500/30'
                    : 'hover:text-[#F5F2EB]'
                }`}
              >
                English
              </button>

              {/* Small discreet key icon for instant Admin Panel entrance requested by user */}
              <span className="text-white/10" aria-hidden="true">·</span>
              <a
                href="/admin"
                onClick={(e) => handleRouteLink(e, { view: 'admin' })}
                title={language === 'en' ? 'Admin Studio (Admin Studio)' : language === 'bn' ? 'এডমিন স্টুডিও (Admin Studio)' : 'एडमिन स्टूडियो'}
                className="inline-flex items-center justify-center h-6 w-6 rounded text-[#6D6660] hover:text-[#EF4444] hover:bg-white/[0.06] transition-colors cursor-pointer"
                aria-label="Admin Studio Key"
              >
                <Key className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};
