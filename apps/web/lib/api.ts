export interface ApiErrorResponse {
  statusCode: number;
  message: string | string[];
  error?: string;
  timestamp?: string;
  path?: string;
  correlationId?: string;
}

export class ApiError extends Error {
  statusCode: number;
  correlationId?: string;
  details?: any;

  constructor(statusCode: number, message: string, correlationId?: string, details?: any) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.correlationId = correlationId;
    this.details = details;
  }
}

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:3001` : 'http://localhost:3001');

export function getApiUrl(endpoint: string): string {
  if (endpoint.startsWith('http')) return endpoint;
  return `${API_BASE_URL.replace(/\/$/, '')}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
}

export function getAuthHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined'
    ? (localStorage.getItem('rjpos_access_token') || localStorage.getItem('rjpos_token') || '')
    : '';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  if (typeof window !== 'undefined') {
    const storedSelected = localStorage.getItem('rjpos_selected_outlet_ids');
    if (storedSelected) {
      try {
        const parsed = JSON.parse(storedSelected);
        if (Array.isArray(parsed) && parsed.length > 0) {
          headers['X-Selected-Outlet-Ids'] = parsed.join(',');
        }
      } catch {}
    }
    const storedOutlet = localStorage.getItem('rjpos_active_outlet');
    if (storedOutlet) {
      try {
        const parsed = JSON.parse(storedOutlet);
        if (parsed?.id) {
          headers['X-Outlet-Id'] = parsed.id;
        }
      } catch {}
    }
  }

  return headers;
}

export async function apiClient<T = any>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const url = getApiUrl(endpoint);
  
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  // Attach JWT token, Device token, and Active Outlet/Warehouse context from localStorage
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('rjpos_access_token') || localStorage.getItem('rjpos_token');
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    const deviceToken = localStorage.getItem('rjpos_device_token');
    if (deviceToken && !headers.has('X-Device-Token')) {
      headers.set('X-Device-Token', deviceToken);
    }
    const storedOutlet = localStorage.getItem('rjpos_active_outlet');
    if (storedOutlet && !headers.has('X-Outlet-Id')) {
      try {
        const parsed = JSON.parse(storedOutlet);
        if (parsed?.id) {
          headers.set('X-Outlet-Id', parsed.id);
        }
      } catch {}
    }
    const storedWarehouse = localStorage.getItem('rjpos_active_warehouse');
    if (storedWarehouse && !headers.has('X-Warehouse-Id')) {
      try {
        const parsed = JSON.parse(storedWarehouse);
        if (parsed?.id) {
          headers.set('X-Warehouse-Id', parsed.id);
        }
      } catch {}
    }
    const storedSelected = localStorage.getItem('rjpos_selected_outlet_ids');
    if (storedSelected && !headers.has('X-Selected-Outlet-Ids')) {
      try {
        const parsed = JSON.parse(storedSelected);
        if (Array.isArray(parsed) && parsed.length > 0) {
          headers.set('X-Selected-Outlet-Ids', parsed.join(','));
        }
      } catch {}
    }
  }

  // Generate trace correlation ID
  const correlationId = `req_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
  if (!headers.has('X-Correlation-ID')) {
    headers.set('X-Correlation-ID', correlationId);
  }

  try {
    const response = await fetch(url, {
      ...options,
      headers,

    });

    // Handle 204 No Content
    if (response.status === 204) {
      return {} as T;
    }

    const contentType = response.headers.get('content-type');
    const isJson = contentType && contentType.includes('application/json');

    if (!response.ok) {
      let errorMessage = `Request failed with status ${response.status}`;
      let errorData: any = null;

      if (isJson) {
        errorData = await response.json();
        if (errorData.message) {
          errorMessage = Array.isArray(errorData.message)
            ? errorData.message.join(', ')
            : errorData.message;
        }
      } else {
        errorMessage = await response.text();
      }

      // If 401 Unauthorized, notify or clear session if client-side
      if (response.status === 401 && typeof window !== 'undefined') {
        if (!endpoint.includes('/auth/login')) {
          localStorage.removeItem('rjpos_access_token');
          localStorage.removeItem('rjpos_user');
          if (window.location.pathname !== '/login') {
            window.location.href = '/login';
          }
        }
      }

      throw new ApiError(response.status, errorMessage, errorData?.correlationId || correlationId, errorData);
    }

    return isJson ? ((await response.json()) as T) : ((await response.text()) as unknown as T);
  } catch (error: any) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(500, error.message || 'Network connection error. Please ensure API server is running.', correlationId);
  }
}

export const api = {
  get: <T = any>(endpoint: string, options?: RequestInit) =>
    apiClient<T>(endpoint, { ...options, method: 'GET' }),

  post: <T = any>(endpoint: string, body?: any, options?: RequestInit) =>
    apiClient<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  put: <T = any>(endpoint: string, body?: any, options?: RequestInit) =>
    apiClient<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  patch: <T = any>(endpoint: string, body?: any, options?: RequestInit) =>
    apiClient<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),

  delete: <T = any>(endpoint: string, options?: RequestInit) =>
    apiClient<T>(endpoint, { ...options, method: 'DELETE' }),
};
