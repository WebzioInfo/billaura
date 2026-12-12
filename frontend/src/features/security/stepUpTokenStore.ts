// In-memory only store for short-lived step-up tokens (never persisted to localStorage/sessionStorage).
let currentStepUpToken: string | null = null;
let currentStepUpScope: string | null = null;

export const stepUpTokenStore = {
  set(token: string, scope: string) {
    currentStepUpToken = token;
    currentStepUpScope = scope;
  },
  get(scope?: string): string | null {
    if (!currentStepUpToken) return null;
    if (scope && currentStepUpScope !== scope) return null;
    return currentStepUpToken;
  },
  clear() {
    currentStepUpToken = null;
    currentStepUpScope = null;
  },
};
