import { lookups, lookupResource, lookupWritten } from './lookupCache';
import { lockInternal, useInternalAccess } from '../../features/security/internalAccess';
import axios, { AxiosError, AxiosInstance, AxiosRequestConfig } from "axios";
import { useSessionStore } from "../../features/auth/stores/sessionStore";
import { env } from "../../config/env";
import { TokenService } from "../auth/TokenService";
import { useNetworkStore } from "../../store/networkStore";
import { logApiRequest, logApiResponse, logApiError } from "../utils/apiLogger";

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  data: T;
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
    totalItems?: number;
    [key: string]: any;
  };
}

export interface ApiClientOptions {
  baseURL: string;
  onUnauthorized?: () => void;
  refreshSession?: () => Promise<void>;
}

export interface RequestOptions extends AxiosRequestConfig {
  signal?: AbortSignal;
}

export class ApiClient {
  private readonly instance: AxiosInstance;
  private refreshPromise: Promise<void> | null = null;
  constructor(private readonly options: ApiClientOptions) {
    this.instance = axios.create({
      baseURL: options.baseURL,
      timeout: 30_000,
      withCredentials: true,
      headers: {
        Accept: "application/json",
        "Cache-Control": "no-cache, no-store, must-revalidate",
        Pragma: "no-cache",
        Expires: "0",
      },
    });

    // Request interceptor to inject Authorization and Company headers
    this.instance.interceptors.request.use(
      async (config) => {
        (config as any)._startTime = Date.now();

        if (this.refreshPromise && !config.url?.includes('/auth/')) {
          await this.refreshPromise;
        }
        const token = TokenService.getAccessToken();
        if (token) config.headers.Authorization = `Bearer ${token}`;
        const csrfToken = TokenService.getCsrfToken();
        if (csrfToken && config.headers) {
          config.headers["X-CSRF-Token"] = csrfToken;
        }

        const companyId = useSessionStore.getState().user?.companyId;
        if (companyId && config.headers) {
          config.headers['x-company-id'] = companyId;
          config.headers['x-tenant-id'] = companyId;
        }

        const internal = useInternalAccess.getState();
        if (internal.token && Date.now() < internal.expires && !/^(?:[a-z]+:|\/\/|\/auth\/)/i.test(config.url || '')) {
          config.headers['x-internal-token'] = internal.token;
        } else {
          delete config.headers['x-internal-token'];
        }
        // Log outgoing API Request
        if (!config.headers['x-internal-token']) logApiRequest(config);
        
        return config;
      },
      (error) => {
        logApiError(error);
        return Promise.reject(error);
      },
    );

    // Response interceptor to handle token rotation on 401s and network failures
    this.instance.interceptors.response.use(
      (response) => {
        if (['post','put','patch','delete'].includes(response.config.method ?? '') &&
            response.data?.success !== false) lookupWritten(response.config.url || '');
        // Log incoming API Response
        if (!response.config.headers['x-internal-token']) logApiResponse(response as any);

        // Clear server unreachable state if a request succeeds
        const { isServerUnreachable, setServerUnreachable } = useNetworkStore.getState();
        if (isServerUnreachable) {
          setServerUnreachable(false);
        }
        return response;
      },
      async (error: AxiosError) => {
        // Log API Error
        logApiError(error);

        const originalRequest = error.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined;

        // Offline / Network Error detection
        if (!error.response) {
          const networkErrors = ['ERR_NETWORK', 'ECONNREFUSED', 'ETIMEDOUT', 'ERR_CONNECTION_REFUSED', 'ERR_INTERNET_DISCONNECTED'];
          if (networkErrors.includes(error.code || '') || error.message.includes('Network Error') || error.message.includes('Failed to fetch')) {
            useNetworkStore.getState().setServerUnreachable(true);
            
            // Create a user-friendly error response
            const friendlyError = new Error("We couldn't reach the Bill Aura server. Please check your connection or wait for auto-reconnect.");
            (friendlyError as any).response = { data: { message: friendlyError.message } };
            return Promise.reject(friendlyError);
          }
        }

        if (error.response?.status === 403 && originalRequest?.headers?.['x-internal-token'] &&
            (error.response.data as any)?.message === 'Internal access expired') lockInternal();
        if (error.response?.status !== 401 || !originalRequest || originalRequest._retry) {
          return Promise.reject(error);
        }

        if (originalRequest.url?.includes('/security/verify')) throw error;
        // Authentication errors belong to the form that submitted the credentials.
        if (/\/auth\/(login|refresh|register|verify-email)(?:[?/]|$)/.test(originalRequest.url || '')) {
          throw error;
        }
        originalRequest._retry = true;
        const current = TokenService.getAccessToken();
        if (!current) throw error;
        // A late 401 may refer to a token that another request already rotated.
        if (originalRequest.headers?.Authorization === `Bearer ${current}`) {
          await this.refresh();
        }
        return this.instance.request(originalRequest);
      },
    );
  }

  setUnauthorizedHandler(onUnauthorized: () => void) {
    this.options.onUnauthorized = onUnauthorized;
  }

  setRefreshSessionHandler(refreshSession: () => Promise<void>) {
    this.options.refreshSession = refreshSession;
  }

  private unwrap<T>(responseData: any): T {
    if (responseData && typeof responseData === 'object' && 'success' in responseData && 'data' in responseData) {
      const payload = responseData.data;
      if (payload && typeof payload === 'object' && payload !== null) {
        if (Array.isArray(payload)) {
          if (!('data' in payload)) {
            Object.defineProperty(payload, 'data', {
              get() { return this; },
              enumerable: false,
              configurable: true
            });
          }
          if (!('items' in payload)) {
            Object.defineProperty(payload, 'items', {
              get() { return this; },
              enumerable: false,
              configurable: true
            });
          }
        } else if (
          Array.isArray(payload.items) &&
          !('id' in payload) &&
          ('total' in payload || 'totalItems' in payload || 'totalPages' in payload || 'page' in payload)
        ) {
          if (!('data' in payload)) {
            Object.defineProperty(payload, 'data', {
              get() { return this.items; },
              enumerable: false,
              configurable: true
            });
          }
        } else if (!('data' in payload)) {
          Object.defineProperty(payload, 'data', {
            get() { return this; },
            enumerable: false,
            configurable: true
          });
        }

        if (!('meta' in payload)) {
          Object.defineProperty(payload, 'meta', {
            value: responseData.meta,
            enumerable: false,
            writable: true,
            configurable: true
          });
        }
      }
      return payload as T;
    }
    return responseData as T;
  }

  async get<TData = any>(url: string, config?: RequestOptions): Promise<TData> {
    const load = async () => (await this.instance.get(url, config)).data;
    const { user } = useSessionStore.getState();
    const company = user?.companyId || user?.tenantId;
    // Preserve cancellation, custom headers and explicit refresh requests.
    if (!company || !user?.id || !lookupResource(url) || Object.keys(config ?? {}).some(k => k !== 'params')) {
      return this.unwrap<TData>(await load());
    }
    const internal = useInternalAccess.getState();
    if (internal.token && internal.expires <= Date.now()) {
      lockInternal();
      throw new Error('Internal access expired');
    }
    const scope = JSON.stringify([company, user.tenantId, user.id, internal.expires]);
    const key = this.instance.getUri({ url, params: config?.params });
    return this.unwrap<TData>(await lookups.read(scope, url, key, load));
  }

  async post<TData = any, TBody = unknown>(
    url: string,
    body?: TBody,
    config?: RequestOptions,
  ): Promise<TData> {
    const response = await this.instance.post(url, body, config);
    return this.unwrap<TData>(response.data);
  }

  async put<TData = any, TBody = unknown>(
    url: string,
    body?: TBody,
    config?: RequestOptions,
  ): Promise<TData> {
    const response = await this.instance.put(url, body, config);
    return this.unwrap<TData>(response.data);
  }

  async patch<TData = any, TBody = unknown>(
    url: string,
    body?: TBody,
    config?: RequestOptions,
  ): Promise<TData> {
    const response = await this.instance.patch(url, body, config);
    return this.unwrap<TData>(response.data);
  }

  async delete<TData = any>(url: string, config?: RequestOptions): Promise<TData> {
    const response = await this.instance.delete(url, config);
    return this.unwrap<TData>(response.data);
  }

  async refresh() {
    if (!this.options.refreshSession) {
      throw new Error("Session refresh is not configured");
    }

    this.refreshPromise ??= this.options.refreshSession().catch((error) => {
      if ([400, 401, 403].includes(error.response?.status)) this.options.onUnauthorized?.();
      throw error;
    }).finally(() => {
      this.refreshPromise = null;
    });

    return this.refreshPromise;
  }
}

export const apiClient = new ApiClient({
  baseURL: env.API_BASE_URL,
  refreshSession: async () => {
    const previous = TokenService.getAccessToken();
    const response = await axios.post(
      `${env.API_BASE_URL}/auth/refresh`,
      {},
      {
        timeout: 30_000,
        withCredentials: true,
        headers: { "X-CSRF-Token": TokenService.getCsrfToken() ?? "" },
      },
    );
    const payload = response.data?.data ?? response.data;
    if (!payload?.accessToken || !payload.user) throw new Error("Invalid session response");
    if (previous !== TokenService.getAccessToken()) throw new Error("Session changed during refresh");
    TokenService.setTokens(payload.accessToken, payload.csrfToken);
    useSessionStore.getState().setSession(payload.user, payload.accessToken, payload.permissions);
  },
  onUnauthorized: () => {
    TokenService.clearTokens();
    useSessionStore.getState().clearSession();
  }
});

/**
 * Safely extracts an array from any API response, handling nested `{ data }` envelopes
 * and returning an empty array `[]` as a fallback if the data is missing or malformed.
 */
export function ensureArray<T = any>(data: any): T[] {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.items)) return data.items;
  if (Array.isArray(data.data)) return data.data;
  if (Array.isArray(data.rows)) return data.rows;
  if (data.data && typeof data.data === 'object') {
    if (Array.isArray(data.data.items)) return data.data.items;
    if (Array.isArray(data.data.data)) return data.data.data;
  }
  return [];
}
