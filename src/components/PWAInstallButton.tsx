import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';
export const PWAInstallButton: React.FC<{
  compact?: boolean;
}> = ({
  compact = false
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    install
  } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Suppress button when already running as an installed PWA
  if (isInstalled) {
    return null;
  }
  if (isInstallable) {
    return <button type="button" onClick={install} className={`inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] hover:brightness-110 text-white font-semibold shadow-sm transition-all cursor-pointer whitespace-nowrap shrink-0 ${compact ? 'h-9 px-2.5 text-xs' : 'px-3.5 py-2 text-xs sm:text-sm'}`} title={"\u0985\u09CD\u09AF\u09BE\u09AA \u09B9\u09BF\u09B8\u09C7\u09AC\u09C7 \u09AB\u09CB\u09A8\u09C7/\u09AA\u09BF\u09B8\u09BF\u09A4\u09C7 \u0987\u09A8\u09B8\u09CD\u099F\u09B2 \u0995\u09B0\u09C1\u09A8"}>
        <Download className="h-3.5 w-3.5" />
        <span className={compact ? 'hidden xl:inline' : ''}>{"\u0985\u09CD\u09AF\u09BE\u09AA \u0987\u09A8\u09B8\u09CD\u099F\u09B2"}</span>
      </button>;
  }
  if (isIOS) {
    return <>
        <button type="button" onClick={() => setShowIOSGuide(true)} className={`inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-[#F5F2EB] font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${compact ? 'h-9 px-2.5 text-xs' : 'px-3 py-1.5 text-xs'}`}>
          <Smartphone className="h-3.5 w-3.5 text-[#EF4444]" />
          <span className={compact ? 'hidden xl:inline' : ''}>{"iOS \u0985\u09CD\u09AF\u09BE\u09AA"}</span>
        </button>

        {showIOSGuide && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#141118] border border-white/10 p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-lg font-bold text-[#F5F2EB]">{"\n                  iPhone / iPad-\u098F \u0987\u09A8\u09B8\u09CD\u099F\u09B2 \u0995\u09B0\u09C1\u09A8\n                "}</h3>
                <button type="button" onClick={() => setShowIOSGuide(false)} className="h-8 w-8 rounded-lg flex items-center justify-center text-[#A69E95] hover:text-white hover:bg-white/10 cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs sm:text-sm text-[#C8BFB5] leading-relaxed">{"\n                \u09E7. Safari \u09AC\u09CD\u09B0\u09BE\u0989\u099C\u09BE\u09B0\u09C7\u09B0 \u09A8\u09BF\u099A\u09C7\u09B0 "}<strong>Share</strong>{" \u09AC\u09BE\u099F\u09A8\u09C7 \u099F\u09CD\u09AF\u09BE\u09AA \u0995\u09B0\u09C1\u09A8\u0964\n                "}<br />{"\n                \u09E8. \u09A8\u09BF\u099A\u09C7 \u09B8\u09CD\u0995\u09CD\u09B0\u09B2 \u0995\u09B0\u09C7 "}<strong>Add to Home Screen</strong>{" \u09A8\u09BF\u09B0\u09CD\u09AC\u09BE\u099A\u09A8 \u0995\u09B0\u09C1\u09A8\u0964\n              "}</p>
              <button type="button" onClick={() => setShowIOSGuide(false)} className="w-full rounded-xl bg-gradient-to-r from-[#DC2626] to-[#EF4444] py-2.5 text-xs font-semibold text-white cursor-pointer">{"\n                \u09AC\u09C1\u099D\u09C7\u099B\u09BF\n              "}</button>
            </div>
          </div>}
      </>;
  }
  return null;
};
export const OfflineIndicator: React.FC<{
  language?: 'bn' | 'hi' | 'en';
}> = ({
  language = 'bn'
}) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return <div className="fixed top-16 right-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600/95 px-3 py-1.5 text-xs font-medium text-white shadow-lg border border-amber-400/40 backdrop-blur-md">
      <WifiOff className="h-3.5 w-3.5 animate-pulse" />
      <span>{"\u0985\u09AB\u09B2\u09BE\u0987\u09A8 \u09AE\u09CB\u09A1 \u2014 \u09B8\u0982\u09B0\u0995\u09CD\u09B7\u09BF\u09A4 \u09A4\u09A5\u09CD\u09AF \u09AC\u09CD\u09AF\u09AC\u09B9\u09C3\u09A4 \u09B9\u099A\u09CD\u099B\u09C7"}</span>
    </div>;
};