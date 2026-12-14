export interface HealthResponse {
  nodeName: string;
  localSystemTime: string;
  rawSystemTime: string;
  clockSkewMs: number;
  cloudDbTime: string | null;
  dbReachable: boolean;
}

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  createdAt: string;
}

export interface PeerUser {
  id: number;
  username: string;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
}

export interface MessageItem {
  id: number;
  senderId: number;
  recipientId: number;
  body: string;
  createdAt: string;
}

export interface MessagesResponse {
  messages: MessageItem[];
  cloudDbTime: string;
}

export interface BackupResponse {
  filename: string;
  checksumSha256: string;
  cloudTimestamp: string;
  counts: {
    users: number;
    messages: number;
  };
  bytes: number;
}

export type BackupRequestStatus = 'pending' | 'approved' | 'rejected';

export interface BackupRequestItem {
  id: number;
  userId: number;
  username?: string;
  status: BackupRequestStatus;
  decisionReason: string | null;
  createdAt: string;
  decidedAt: string | null;
  snapshot: BackupResponse | null;
}

export interface RequestBackupResponse {
  request: BackupRequestItem;
  alreadyPending: boolean;
}

export interface LatestBackupRequestResponse {
  request: BackupRequestItem | null;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  body?: unknown;

  constructor(message: string, status: number, code?: string, body?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

export function getDefaultApiUrl(): string {
  const envUrl = (import.meta as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL;
  return (envUrl || 'http://localhost:3001').replace(/\/+$/, '');
}

export function createApiClient(opts?: { baseUrl?: string; fetchImpl?: typeof fetch }) {
  const baseUrl = (opts?.baseUrl ?? getDefaultApiUrl()).replace(/\/+$/, '');
  const fetchFn = opts?.fetchImpl ?? fetch;

  async function requestJson<T>(
    path: string,
    init: RequestInit & { token?: string } = {},
  ): Promise<T> {
    const { token, headers, ...rest } = init;
    const reqHeaders = new Headers(headers);
    if (token) {
      reqHeaders.set('Authorization', `Bearer ${token}`);
    }
    if (rest.body !== undefined && !reqHeaders.has('Content-Type')) {
      reqHeaders.set('Content-Type', 'application/json');
    }

    let res: Response;
    try {
      res = await fetchFn(`${baseUrl}${path}`, {
        ...rest,
        headers: reqHeaders,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      throw new ApiError(msg, 0, 'NETWORK_ERROR');
    }

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const errObj = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
      const msg =
        errObj && typeof errObj.error === 'string'
          ? errObj.error
          : `Request failed (${res.status})`;
      const code = errObj && typeof errObj.code === 'string' ? errObj.code : undefined;
      throw new ApiError(msg, res.status, code, data);
    }

    if (data === null) {
      throw new ApiError('Invalid JSON response', res.status, 'INVALID_JSON');
    }

    return data as T;
  }

  return {
    async getHealth(signal?: AbortSignal): Promise<HealthResponse> {
      let res: Response;
      try {
        res = await fetchFn(`${baseUrl}/health`, { signal });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error';
        throw new ApiError(msg, 0, 'NETWORK_ERROR');
      }

      const data = await res.json().catch(() => null);
      if (
        (res.status === 200 || res.status === 503) &&
        data &&
        typeof data === 'object' &&
        'dbReachable' in data &&
        'nodeName' in data
      ) {
        return data as HealthResponse;
      }

      throw new ApiError(`Invalid health response (${res.status})`, res.status, undefined, data);
    },

    login(identifier: string, password: string): Promise<AuthSession> {
      return requestJson<AuthSession>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
    },

    getMe(token: string, signal?: AbortSignal): Promise<{ user: AuthUser }> {
      return requestJson<{ user: AuthUser }>('/auth/me', {
        method: 'GET',
        token,
        signal,
      });
    },

    getUsers(token: string, signal?: AbortSignal): Promise<{ users: PeerUser[] }> {
      return requestJson<{ users: PeerUser[] }>('/users', {
        method: 'GET',
        token,
        signal,
      });
    },

    getMessages(
      token: string,
      withUserId: number,
      signal?: AbortSignal,
    ): Promise<MessagesResponse> {
      const params = new URLSearchParams({ withUserId: String(withUserId) });
      return requestJson<MessagesResponse>(`/messages?${params.toString()}`, {
        method: 'GET',
        token,
        signal,
      });
    },

    sendMessage(
      token: string,
      recipientId: number,
      body: string,
    ): Promise<{ message: MessageItem }> {
      return requestJson<{ message: MessageItem }>('/messages', {
        method: 'POST',
        token,
        body: JSON.stringify({ recipientId, body }),
      });
    },

    requestUserBackup(token: string): Promise<RequestBackupResponse> {
      return requestJson<RequestBackupResponse>('/backups/request', {
        method: 'POST',
        token,
        body: JSON.stringify({}),
      });
    },

    getLatestBackupRequest(
      token: string,
      signal?: AbortSignal,
    ): Promise<LatestBackupRequestResponse> {
      return requestJson<LatestBackupRequestResponse>('/backups/requests/latest', {
        method: 'GET',
        token,
        signal,
      });
    },
  };
}

export const api = createApiClient();

export const SESSION_KEY = 'wa-sister.session';

export function loadSession(): AuthSession | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (
      parsed &&
      typeof parsed.token === 'string' &&
      parsed.user &&
      typeof parsed.user.id === 'number'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSession(session: AuthSession): void {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.removeItem(SESSION_KEY);
}
