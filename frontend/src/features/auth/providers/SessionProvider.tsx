import { PropsWithChildren, useEffect, useState, useRef } from 'react';
import { apiClient } from '@/core/api/apiClient';
import { useSessionStore } from '../stores/sessionStore';
import { TokenService } from '../../../core/auth/TokenService';
import { isTokenValid } from '../../../core/auth/jwt';

async function restoreSession() {
  const token = TokenService.getAccessToken();
  const { user, permissions, setSession, clearSession } = useSessionStore.getState();
  if (user && token && isTokenValid(token)) {
    setSession(user, token, permissions);
  } else if (user && TokenService.getCsrfToken()) {
    await apiClient.refresh();
  } else if (user || token) {
    clearSession();
  }
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [initFinished, setInitFinished] = useState(false);
  const initStarted = useRef(false);

  useEffect(() => {
    if (initStarted.current) return;
    initStarted.current = true;
    // The client clears rejected sessions and preserves state on temporary outages.
    void restoreSession().catch(() => undefined).finally(() => setInitFinished(true));
  }, []);

  if (!initFinished) return null;
  return <>{children}</>;
}
