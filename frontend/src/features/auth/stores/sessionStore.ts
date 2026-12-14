import { lockInternal } from '../../security/internalAccess';
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Permission, SessionState, SessionUser } from "../types";
import { TokenService } from "../../../core/auth/TokenService";

interface SessionStore extends SessionState {
  accessToken: string | null;
  setSession: (user: SessionUser | null, accessToken?: string | null, permissions?: Permission[]) => void;
  setLoading: (isLoading: boolean) => void;
  clearSession: () => void;
}

export const useSessionStore = create<SessionStore>()(
  persist(
    (set, get) => ({
      user: null,
      accessToken: null,
      permissions: [],
      isLoading: false,
      isAuthenticated: false,
      setSession: (user, accessToken, providedPermissions) => {
        if (!user) return get().clearSession();
        const previous = get();
        const sameAccount = previous.user?.id === user.id &&
          previous.user.companyId === user.companyId && previous.user.tenantId === user.tenantId;
        if (!sameAccount) lockInternal(false);
        const permissions = providedPermissions ?? (sameAccount ? previous.permissions : []);
        localStorage.setItem('billaura_user', JSON.stringify(user));
        const tenant = user.tenantId || user.companyId;
        if (tenant) localStorage.setItem('billaura_tenant', JSON.stringify({ id: tenant }));
        else localStorage.removeItem('billaura_tenant');
        localStorage.setItem('billaura_permissions', JSON.stringify(permissions));

        set((state) => ({
          user,
          accessToken: accessToken !== undefined ? accessToken : state.accessToken,
          permissions,
          isAuthenticated: Boolean(user),
          isLoading: false,
        }));
      },
      setLoading: (isLoading) => set({ isLoading }),
      clearSession: () => {
        lockInternal(false);
        TokenService.clearTokens();
        localStorage.removeItem('billaura_user');
        localStorage.removeItem('billaura_tenant');
        localStorage.removeItem('billaura_permissions');
        
        set({
          user: null,
          accessToken: null,
          permissions: [],
          isAuthenticated: false,
          isLoading: false,
        });
      },
    }),
    {
      name: 'billaura_session', // unique name
      storage: createJSONStorage(() => localStorage),
      // We don't need to persist isLoading or accessToken (TokenService handles it)
      partialize: (state) => ({ 
        user: state.user, 
        permissions: state.permissions, 
        isAuthenticated: state.isAuthenticated 
      }),
    }
  )
);
