import { io, Socket } from 'socket.io-client';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
export const WS_BASE =
  process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:4000';
export const MENU_BASE =
  process.env.NEXT_PUBLIC_MENU_URL || 'http://localhost:3001';

export function formatArs(cents: number): string {
  const amount = Math.round(cents / 100);
  return `$${amount.toLocaleString('es-AR')}`;
}

const SESSION_STORAGE_KEYS = [
  'sunnix_portal_session',
  'sunnix_waiter_session',
  'sunnix_cashier_session',
  'sunnix_supervisor_session',
  'sunnix_admin_session',
  'sunnix_kds_cocina_session',
  'sunnix_kds_barra_session',
] as const;

let inFlightRefresh: Promise<string | null> | null = null;

function readStoredSession(): { key: string; data: { accessToken: string; refreshToken: string } } | null {
  if (typeof window === 'undefined') return null;
  for (const key of SESSION_STORAGE_KEYS) {
    const raw = sessionStorage.getItem(key);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as { accessToken?: string; refreshToken?: string };
      if (parsed.accessToken && parsed.refreshToken) {
        return { key, data: parsed as { accessToken: string; refreshToken: string } };
      }
    } catch {
      // Ignore malformed entry
    }
  }
  return null;
}

function updateStoredTokens(newSession: { accessToken: string; refreshToken: string; user: unknown }): void {
  if (typeof window === 'undefined') return;
  const serialized = JSON.stringify(newSession);
  for (const key of SESSION_STORAGE_KEYS) {
    if (sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, serialized);
    }
  }
}

async function tryRefreshAccessToken(): Promise<string | null> {
  if (inFlightRefresh) return inFlightRefresh;

  inFlightRefresh = (async () => {
    const stored = readStoredSession();
    if (!stored) return null;

    const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: stored.data.refreshToken }),
      cache: 'no-store',
    });

    if (!res.ok) return null;

    const refreshed = (await res.json()) as {
      accessToken: string;
      refreshToken: string;
      user: unknown;
    };
    updateStoredTokens(refreshed);
    return refreshed.accessToken;
  })().finally(() => {
    inFlightRefresh = null;
  });

  return inFlightRefresh;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & {
    token?: string;
    sessionToken?: string;
    _retried?: boolean;
  } = {},
): Promise<T> {
  const { token, sessionToken, headers, _retried, ...rest } = options;
  const reqHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string>),
  };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  if (sessionToken) reqHeaders['x-session-token'] = sessionToken;

  const res = await fetch(`${API_BASE}/api/v1${path}`, {
    ...rest,
    headers: reqHeaders,
    cache: 'no-store',
  });

  // Transparent JWT refresh once on 401 for staff requests
  if (
    res.status === 401 &&
    token &&
    !_retried &&
    !path.startsWith('/auth/')
  ) {
    const nextToken = await tryRefreshAccessToken();
    if (nextToken) {
      return apiFetch<T>(path, {
        ...options,
        token: nextToken,
        _retried: true,
      });
    }
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg =
      typeof errBody?.message === 'string'
        ? errBody.message
        : Array.isArray(errBody?.message)
          ? errBody.message.join(', ')
          : `HTTP ${res.status}`;
    throw new Error(msg);
  }

  return res.json() as Promise<T>;
}

export function createRealtimeSocket(): Socket {
  return io(WS_BASE, {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
  });
}

export const ORDER_STATUS_LABEL: Record<string, string> = {
  PENDING_ACCEPTANCE: 'Pendiente de aceptación',
  CONFIRMED: 'Confirmado',
  REJECTED: 'Rechazado',
  IN_PREPARATION: 'Preparando',
  READY: 'Listo',
  PICKED_UP: 'Retirado',
  DELIVERED: 'Entregado',
  CANCELED: 'Cancelado',
};

export const COMANDA_STATUS_LABEL: Record<string, string> = {
  NEW: 'Nuevo',
  IN_PREPARATION: 'En preparación',
  READY: 'Listo',
  PICKED_UP: 'Retirado',
  DELIVERED: 'Entregado',
  CANCELED: 'Cancelado',
};

export const BILL_STATUS_LABEL: Record<string, string> = {
  OPEN: 'Abierta',
  BILL_REQUESTED: 'Esperando cuenta',
  BILL_PRESENTED: 'Pendiente de cobro',
  PARTIAL_PAYMENT: 'Pago parcial',
  PAID: 'Cobrada',
  CLOSED: 'Cerrada',
};

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  CASH: 'Efectivo',
  DEBIT_CARD: 'Tarjeta de débito',
  CREDIT_CARD: 'Tarjeta de crédito / Posnet',
  BANK_TRANSFER: 'Transferencia bancaria',
  DIGITAL_WALLET: 'Billetera virtual',
};
