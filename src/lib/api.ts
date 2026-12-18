import { useEffect, useState } from 'react';
import type { AuthInfo, OfflineComplaintDraft, User } from './types';

const API_ORIGIN = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
const API_BASE = `${API_ORIGIN}/api/v1`;

export function apiUrl(path: string): string {
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

let memoryToken: string | null = null;
let inFlightRefresh: Promise<{ token: string; user: User; auth: AuthInfo } | null> | null = null;

const SESSION_HINT_KEY = 'nagarseva_has_session';

// Ensure legacy token is never left in browser storage
try {
  localStorage.removeItem('nagarseva_token');
} catch {
  // ignore
}

export function hasSessionHint(): boolean {
  try {
    return localStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function setAuthToken(token: string | null) {
  memoryToken = token;
  try {
    if (token) localStorage.setItem(SESSION_HINT_KEY, '1');
    else localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // ignore
  }
}

export async function refreshAuthSession(): Promise<{ token: string; user: User; auth: AuthInfo } | null> {
  if (inFlightRefresh) return inFlightRefresh;
  inFlightRefresh = (async () => {
    try {
      const res = await fetch(apiUrl('/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        setAuthToken(null);
        return null;
      }
      const data = (await res.json()) as { token?: string; user?: User; auth?: AuthInfo };
      if (data.token && data.user && data.auth) {
        setAuthToken(data.token);
        return { token: data.token, user: data.user, auth: data.auth };
      }
      setAuthToken(null);
      return null;
    } catch {
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();
  return inFlightRefresh;
}

export async function logoutSession(): Promise<void> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (memoryToken) headers.Authorization = `Bearer ${memoryToken}`;
    await fetch(apiUrl('/auth/logout'), {
      method: 'POST',
      credentials: 'include',
      headers,
    });
  } catch {
    // ignore network failure during logout
  } finally {
    setAuthToken(null);
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
  allowRefreshRetry = true
): Promise<T> {
  const token = getAuthToken();
  const lang = localStorage.getItem('nagarseva_lang') || 'en';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-lang': lang,
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15_000);
  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timeoutId);
      throw new Error('request_aborted');
    }
    options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  let res: Response;
  try {
    res = await fetch(apiUrl(path), {
      ...options,
      signal: controller.signal,
      credentials: 'include',
      headers,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('request_timeout');
    }
    throw new Error(err instanceof Error && err.message ? err.message : 'network_error');
  } finally {
    clearTimeout(timeoutId);
  }

  if (
    res.status === 401 &&
    allowRefreshRetry &&
    token &&
    !path.startsWith('/auth/refresh') &&
    !path.startsWith('/auth/login')
  ) {
    const refreshed = await refreshAuthSession();
    if (refreshed?.token) {
      return apiFetch<T>(path, options, false);
    }
  }

  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const errObj = data as { error?: string; reason?: string; message?: string };
    throw new Error(errObj.error || errObj.reason || errObj.message || `HTTP ${res.status}`);
  }
  return data as T;
}

// Offline complaint drafts (PWA resilience)
const DRAFT_KEY = 'nagarseva_offline_drafts';

export function getOfflineDrafts(): OfflineComplaintDraft[] {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as OfflineComplaintDraft[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineDraft(draft: OfflineComplaintDraft) {
  const all = getOfflineDrafts().filter((d) => d.id !== draft.id);
  all.unshift(draft);
  localStorage.setItem(DRAFT_KEY, JSON.stringify(all.slice(0, 10)));
}

export function removeOfflineDraft(id: string) {
  const next = getOfflineDrafts().filter((d) => d.id !== id);
  localStorage.setItem(DRAFT_KEY, JSON.stringify(next));
}

// Online status hook
export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return isOnline;
}

// PWA Install hook
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);
    setIsIOS(/iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase()));

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return { isInstallable: !!deferredPrompt, isInstalled, isIOS, install };
}

export function connectChannelWebSocket(
  channelType: 'tanker' | 'ticket',
  id: string,
  onMessage: (data: Record<string, unknown>) => void
): () => void {
  if (!getAuthToken()) {
    return () => {};
  }

  let closed = false;
  let ws: WebSocket | null = null;

  const cleanupSocket = () => {
    if (!ws) return;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.close();
    }
    ws = null;
  };

  apiFetch<{ ticket: string }>('/auth/ws-ticket', {
    method: 'POST',
    body: JSON.stringify({ channelType, id }),
  })
    .then((res) => {
      if (closed || !res.ticket) return;
      const target = API_ORIGIN ? new URL(API_ORIGIN) : window.location;
      const proto = target.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(
        `${proto}//${target.host}/ws/${channelType}/${encodeURIComponent(id)}?ticket=${encodeURIComponent(res.ticket)}`
      );
      ws = socket;
      socket.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data) as Record<string, unknown>;
          if (parsed.type === 'session_expired') {
            cleanupSocket();
            return;
          }
          onMessage(parsed);
        } catch {
          // ignore malformed messages
        }
      };
      socket.onerror = () => {
        cleanupSocket();
      };
      socket.onclose = () => {
        if (ws === socket) {
          socket.onmessage = null;
          socket.onerror = null;
          socket.onclose = null;
          ws = null;
        }
      };
    })
    .catch(() => {
      // Expected when user is not authorized for private live updates on a public feed ticket
    });

  return () => {
    closed = true;
    cleanupSocket();
  };
}
