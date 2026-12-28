import { apiFetch } from './api';

const SOUND_PREF_KEY = 'sunnix_sound_enabled';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

export function isSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  return localStorage.getItem(SOUND_PREF_KEY) !== 'false';
}

export function setSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
}

/**
 * Plays a synthesized chime using Web Audio API (no external MP3 files required).
 */
export function playAlertSound(kind: 'order' | 'urgent' = 'order'): void {
  if (!isSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const tones =
    kind === 'urgent'
      ? [
          { freq: 880, start: 0, dur: 0.14 },
          { freq: 1108.73, start: 0.17, dur: 0.14 },
          { freq: 880, start: 0.34, dur: 0.22 },
        ]
      : [
          { freq: 659.25, start: 0, dur: 0.16 },
          { freq: 987.77, start: 0.18, dur: 0.24 },
        ];

  for (const t of tones) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'urgent' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(t.freq, now + t.start);
    gain.gain.setValueAtTime(0.001, now + t.start);
    gain.gain.exponentialRampToValueAtTime(0.18, now + t.start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + t.start + t.dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + t.start);
    osc.stop(now + t.start + t.dur + 0.02);
  }
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  return navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer;
}

export async function isPushSubscribed(): Promise<boolean> {
  if (!isPushSupported()) return false;
  const reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg) return false;
  const sub = await reg.pushManager.getSubscription();
  return Boolean(sub);
}

export async function subscribeToPush(accessToken: string): Promise<void> {
  if (!isPushSupported()) {
    throw new Error('Tu navegador no soporta notificaciones Web Push.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Permiso de notificaciones denegado por el navegador.');
  }

  const { enabled, publicKey } = await apiFetch<{
    enabled: boolean;
    publicKey: string | null;
  }>('/notifications/vapid-public-key');

  if (!enabled || !publicKey) {
    throw new Error('Las claves VAPID no están configuradas en el servidor.');
  }

  const reg = (await registerServiceWorker()) ?? (await navigator.serviceWorker.ready);
  await navigator.serviceWorker.ready;

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('No se pudo obtener una suscripción push válida.');
  }

  await apiFetch('/notifications/subscribe', {
    method: 'POST',
    token: accessToken,
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: {
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      },
      userAgent: navigator.userAgent,
    }),
  });
}

export async function unsubscribeFromPush(accessToken: string): Promise<void> {
  if (!isPushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg) return;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;

  await apiFetch('/notifications/unsubscribe', {
    method: 'POST',
    token: accessToken,
    body: JSON.stringify({ endpoint: sub.endpoint }),
  }).catch(() => undefined);

  await sub.unsubscribe();
}
