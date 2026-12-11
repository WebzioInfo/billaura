import React, { useEffect, useState } from 'react';
import { useNetworkStore } from '@/shared/stores/networkStore';
import { IconWifiOff as WifiOff, IconCircle as ServerCrash, IconCircleCheck as CheckCircle2 } from '@tabler/icons-react';
import { cn } from '@/lib/utils';

export const NetworkProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isOffline, isServerUnreachable, setOfflineStatus, setServerUnreachable } = useNetworkStore();
  const [showRestored, setShowRestored] = useState(false);

  // Track previous state to trigger "Restored" banner
  const [prevOffline, setPrevOffline] = useState(isOffline);
  const [prevUnreachable, setPrevUnreachable] = useState(isServerUnreachable);

  useEffect(() => {
    const handleOnline = () => {
      setOfflineStatus(false);
      setServerUnreachable(false);
    };

    const handleOffline = () => {
      setOfflineStatus(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [setOfflineStatus, setServerUnreachable]);

  useEffect(() => {
    // If we just came back online or server became reachable again
    if ((prevOffline && !isOffline) || (prevUnreachable && !isServerUnreachable)) {
      setShowRestored(true);
      const timer = setTimeout(() => setShowRestored(false), 500);
      setPrevOffline(isOffline);
      setPrevUnreachable(isServerUnreachable);
      return () => clearTimeout(timer);
    }

    setPrevOffline(isOffline);
    setPrevUnreachable(isServerUnreachable);
    return undefined;
  }, [isOffline, isServerUnreachable, prevOffline, prevUnreachable]);

  return (
    <>
      {/* Network Banners (in-flow so top header/buttons are never overlapped) */}
      {(isOffline || isServerUnreachable || showRestored) && (
        <div
          className="w-full z-[100] flex justify-center"
          role="alert"
          aria-live="assertive"
        >
          {isOffline ? (
            <div className="bg-red-500 text-white px-6 py-3 w-full flex items-center justify-center gap-3 shadow-md">
              <WifiOff className="w-5 h-5 animate-pulse" />
              <div className="flex flex-col items-center sm:flex-row sm:gap-2">
                <span className="font-bold">📡 You're Offline</span>
                <span className="text-sm opacity-90 hidden sm:inline">—</span>
                <span className="text-sm opacity-90">Your internet connection appears to be unavailable. Some features may not work until your connection is restored.</span>
              </div>
            </div>
          ) : isServerUnreachable ? (
            <div className="bg-amber-500 text-white px-6 py-3 w-full flex items-center justify-center gap-3 shadow-md">
              <ServerCrash className="w-5 h-5 animate-pulse" />
              <div className="flex flex-col items-center sm:flex-row sm:gap-2">
                <span className="font-bold">Server Connection Lost</span>
                <span className="text-sm opacity-90 hidden sm:inline">—</span>
                <span className="text-sm opacity-90">We couldn't reach the Billzio server. Please wait while we automatically reconnect.</span>
              </div>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="ml-2 px-3 py-1 rounded bg-white/20 hover:bg-white/30 text-white text-xs font-semibold cursor-pointer transition-colors shrink-0"
              >
                Refresh
              </button>
            </div>
          ) : showRestored ? (
            <div className="bg-green-500 text-white px-6 py-2.5 rounded-b-xl shadow-md flex items-center gap-2 transform translate-y-0 animate-in slide-in-from-top fade-in">
              <CheckCircle2 className="w-4 h-4" />
              <span className="text-sm font-semibold">Connection Restored</span>
            </div>
          ) : null}
        </div>
      )}

      {children}
    </>
  );
};
