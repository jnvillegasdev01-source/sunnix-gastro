'use client';

import { useEffect, useState } from 'react';
import { Bell, BellOff, Volume2, VolumeX } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  isPushSubscribed,
  isPushSupported,
  isSoundEnabled,
  playAlertSound,
  registerServiceWorker,
  setSoundEnabled,
  subscribeToPush,
  unsubscribeFromPush,
} from '@/lib/alerts';

export function NotificationsControl({ accessToken }: { accessToken: string }) {
  const [soundOn, setSoundOn] = useState(true);
  const [pushOn, setPushOn] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSoundOn(isSoundEnabled());
    setPushSupported(isPushSupported());
    void registerServiceWorker().catch(() => undefined);
    void isPushSubscribed().then(setPushOn).catch(() => undefined);
  }, []);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) {
      playAlertSound('order');
      toast.success('Alertas sonoras activadas');
    } else {
      toast.message('Alertas sonoras silenciadas');
    }
  };

  const togglePush = async () => {
    setBusy(true);
    try {
      if (pushOn) {
        await unsubscribeFromPush(accessToken);
        setPushOn(false);
        toast.message('Notificaciones push desactivadas');
      } else {
        await subscribeToPush(accessToken);
        setPushOn(true);
        playAlertSound('order');
        toast.success('Notificaciones push activadas en este dispositivo');
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'No se pudieron configurar las notificaciones push',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      <Button
        variant={soundOn ? 'gold' : 'outline'}
        size="icon"
        onClick={toggleSound}
        title={soundOn ? 'Silenciar alertas sonoras' : 'Activar alertas sonoras'}
        aria-label={soundOn ? 'Silenciar alertas sonoras' : 'Activar alertas sonoras'}
      >
        {soundOn ? (
          <Volume2 className="h-4 w-4" />
        ) : (
          <VolumeX className="h-4 w-4" />
        )}
      </Button>

      {pushSupported && (
        <Button
          variant={pushOn ? 'default' : 'outline'}
          size="icon"
          disabled={busy}
          onClick={togglePush}
          title={
            pushOn
              ? 'Notificaciones push activas (clic para desactivar)'
              : 'Activar notificaciones push en segundo plano'
          }
          aria-label={
            pushOn
              ? 'Desactivar notificaciones push'
              : 'Activar notificaciones push'
          }
        >
          {pushOn ? (
            <Bell className="h-4 w-4" />
          ) : (
            <BellOff className="h-4 w-4" />
          )}
        </Button>
      )}
    </div>
  );
}
