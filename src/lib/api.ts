import axios, { AxiosError } from 'axios';
import type { ApiError, Season, Term } from '../../shared/types.ts';

const SESSION_TOKEN_KEY = 'pw_session_token';

let firebaseBearerToken: string | null = null;
let sessionBearerToken: string | null = (() => {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(SESSION_TOKEN_KEY) : null;
  } catch {
    return null;
  }
})();

export function setFirebaseBearerToken(token: string | null): void {
  firebaseBearerToken = token;
}

export function setSessionBearerToken(token: string | null): void {
  sessionBearerToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        window.sessionStorage.setItem(SESSION_TOKEN_KEY, token);
      } else {
        window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
      }
    }
  } catch {
    // Ignore storage restriction in strict sandboxed iframes; in-memory token still works
  }
}

export const api = axios.create({
  baseURL: '/api/v1',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'pathwise',
  },
});

api.interceptors.request.use((cfg) => {
  cfg.headers['X-Requested-With'] = 'pathwise';
  const token = firebaseBearerToken || sessionBearerToken;
  if (token) {
    cfg.headers.Authorization = `Bearer ${token}`;
  }
  return cfg;
});

api.interceptors.response.use((response) => {
  const body = response.data as { data?: unknown } | null | undefined;
  if (
    !body ||
    typeof body !== 'object' ||
    !('data' in body) ||
    body.data === undefined
  ) {
    return Promise.reject(
      new Error('Received an unexpected non-JSON response from the server. Please refresh and try again.')
    );
  }
  const sessionToken = (body.data as { sessionToken?: unknown } | null)?.sessionToken;
  if (typeof sessionToken === 'string' && sessionToken.length > 0) {
    setSessionBearerToken(sessionToken);
  }
  if (response.config.url?.includes('/auth/logout')) {
    setSessionBearerToken(null);
  }
  return response;
});

export interface ExtractedError {
  message: string;
  code?: string;
  fields?: Record<string, string>;
}

export function extractApiError(err: unknown): ExtractedError {
  if (err instanceof AxiosError && err.response?.data) {
    const payload = err.response.data as Partial<ApiError>;
    if (payload.error) {
      return {
        message: payload.error.message || 'Request failed',
        code: payload.error.code,
        fields: payload.error.fields,
      };
    }
  }
  if (err instanceof Error) {
    return { message: err.message };
  }
  return { message: 'An unexpected error occurred.' };
}

export function formatTerm(term: Term | null | undefined): string {
  if (!term) return '—';
  const map: Record<Season, string> = {
    FALL: 'Fall',
    SPRING: 'Spring',
    SUMMER: 'Summer',
  };
  return `${map[term.season]} ${term.year}`;
}

export function formatTermKeyLabel(termKey: string): string {
  const parts = termKey.split('-');
  if (parts.length !== 2) return termKey;
  const s = parts[0].toUpperCase() as Season;
  const label = s === 'FALL' ? 'Fall' : s === 'SPRING' ? 'Spring' : 'Summer';
  return `${label} ${parts[1]}`;
}
