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
  private isRefreshing = false;
  private failedQueue: Array<{ resolve: (token: string | null) => void; reject: (err: any) => void }> = [];

  private processQueue(error: any, token: string | null = null) {
    this.failedQueue.forEach((prom) => {
      if (error) {
        prom.reject(error);
      } else {
        prom.resolve(token);
      }
    });
    this.failedQueue = [];
  }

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

        if (this.isRefreshing && !config.url?.includes('/auth/refresh')) {
          const newToken = await new Promise<string | null>((resolve, reject) => {
            this.failedQueue.push({ resolve, reject });
          });
          if (newToken && config.headers) {
            config.headers.Authorization = `Bearer ${newToken}`;
          }
        } else {
          const token = TokenService.getAccessToken();
          if (token && config.headers) {
            config.headers.Authorization = `Bearer ${token}`;
          }
        }
        
        const csrfToken = TokenService.getCsrfToken();
        if (csrfToken && config.headers) {
          config.headers["X-CSRF-Token"] = csrfToken;
        }

        const companyId = useSessionStore.getState().user?.companyId;
        if (companyId && config.headers) {
          config.headers['x-company-id'] = companyId;
          config.headers['x-tenant-id'] = companyId;
        }

        // Log outgoing API Request
        logApiRequest(config);
        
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
        // Log incoming API Response
        logApiResponse(response as any);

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

        if (error.response?.status !== 401 || !originalRequest || originalRequest._retry) {
          return Promise.reject(error);
        }

        // Prevent infinite loops: If the request that failed with 401 was the refresh token request itself,
        // do not attempt to refresh again. Just reject.
        if (originalRequest.url?.includes('/auth/refresh')) {
          return Promise.reject(error);
        }

        if (this.isRefreshing) {
          return new Promise((resolve, reject) => {
            this.failedQueue.push({
              resolve: (token: string | null) => {
                if (originalRequest.headers) {
                  originalRequest.headers.Authorization = `Bearer ${token}`;
                }
                resolve(this.instance.request(originalRequest));
              },
              reject: (err: any) => {
                reject(err);
              }
            });
          });
        }

        originalRequest._retry = true;
        this.isRefreshing = true;

        return new Promise((resolve, reject) => {
          this.refresh()
            .then(() => {
              const newToken = TokenService.getAccessToken();
              if (newToken && originalRequest.headers) {
                originalRequest.headers.Authorization = `Bearer ${newToken}`;
              }
              this.processQueue(null, newToken);
              resolve(this.instance.request(originalRequest));
            })
            .catch((refreshError) => {
              this.processQueue(refreshError, null);
              this.options.onUnauthorized?.();
              reject(refreshError);
            })
            .finally(() => {
              this.isRefreshing = false;
            });
        });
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
    const response = await this.instance.get(url, config);
    return this.unwrap<TData>(response.data);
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

  private async refresh() {
    if (!this.options.refreshSession) {
      throw new Error("Session refresh is not configured");
    }

    this.refreshPromise ??= this.options.refreshSession().finally(() => {
      this.refreshPromise = null;
    });

    return this.refreshPromise;
  }
}

export const apiClient = new ApiClient({
  baseURL: env.API_BASE_URL,
  refreshSession: async () => {
    try {
      const storedRefreshToken = TokenService.getRefreshToken();
      if (!storedRefreshToken) {
        throw new Error("No refresh token available");
      }
      const response = await axios.post(
        `${env.API_BASE_URL}/auth/refresh`,
        { refreshToken: storedRefreshToken }, // Send stored refresh token as well
        {
          withCredentials: true,
          headers: { "X-CSRF-Token": TokenService.getCsrfToken() ?? "" },
        },
      );
      
      const payload = response.data?.data || response.data;
      const { accessToken, refreshToken, user } = payload;
      if (accessToken && user) {
        TokenService.setTokens(accessToken, refreshToken);
        useSessionStore.getState().setSession(user, accessToken);
      } else {
        throw new Error("Invalid response format");
      }
    } catch (err: any) {
      // Intelligently handle network failures
      if (err.response && (err.response.status === 401 || err.response.status === 403 || err.response.status === 400)) {
        TokenService.clearTokens();
        useSessionStore.getState().clearSession();
      } else if (!err.response) {
        // Network error (no response)
        // Preserve the session state so a temporary network outage can recover.
      } else {
        TokenService.clearTokens();
        useSessionStore.getState().clearSession();
      }
      throw err;
    }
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
