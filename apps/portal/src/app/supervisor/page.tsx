'use client';

import { useCallback, useEffect, useState } from 'react';
import { SocketEvents } from '@sunnix/shared';
import { toast } from 'sonner';
import { PortalShell } from '@/components/PortalShell';
import { StaffLoginCard, StaffSession } from '@/components/StaffLoginCard';
import { playAlertSound } from '@/lib/alerts';
import {
  apiFetch,
  BILL_STATUS_LABEL,
  createRealtimeSocket,
  formatArs,
} from '@/lib/api';

interface SupervisorOverview {
  tables: Array<{
    id: string;
    number: string;
    capacity: number;
    occupancyStatus: string;
    sector: { name: string };
    assignedWaiter: { id: string; fullName: string } | null;
    sessions: Array<{
      id: string;
      guestCount: number;
      bill: { status: string; totalCents: number } | null;
      orders: Array<{ id: string; status: string }>;
      attentionRequests: Array<{ id: string; status: string }>;
    }>;
  }>;
  alerts: Array<{
    id: string;
    type: string;
    tableNumber: string;
    title: string;
    detail: string;
    elapsedSec: number;
  }>;
  waiters: Array<{
    id: string;
    fullName: string;
    assignedTableCount: number;
    occupiedTableCount: number;
    pendingOrders: number;
    activeCalls: number;
  }>;
}

const STORAGE_KEY = 'sunnix_supervisor_session';

export default function SupervisorPortalPage() {
  const [session, setSession] = useState<StaffSession | null>(null);
  const [overview, setOverview] = useState<SupervisorOverview | null>(null);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const raw =
      sessionStorage.getItem(STORAGE_KEY) ??
      sessionStorage.getItem('sunnix_portal_session');
    if (raw) {
      try {
        setSession(JSON.parse(raw) as StaffSession);
      } catch {
        sessionStorage.removeItem(STORAGE_KEY);
      }
    }
  }, []);

  const handleAuth = (s: StaffSession) => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    setSession(s);
  };

  const loadOverview = useCallback(async () => {
    if (!session) return;
    try {
      const data = await apiFetch<SupervisorOverview>('/supervisor/overview', {
        token: session.accessToken,
      });
      setOverview(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error al cargar supervisión',
      );
    }
  }, [session]);

  useEffect(() => {
    loadOverview();
    const timer = setInterval(loadOverview, 15000);
    return () => clearInterval(timer);
  }, [loadOverview]);

  useEffect(() => {
    if (!session?.user.branchId) return;
    const socket = createRealtimeSocket();
    const joinAndSync = () => {
      socket.emit('join.supervisor', { branchId: session.user.branchId });
      loadOverview();
    };
    socket.on('connect', joinAndSync);
    socket.on(SocketEvents.TABLE_OPENED, loadOverview);
    socket.on(SocketEvents.TABLE_CLOSED, loadOverview);
    socket.on(SocketEvents.TABLE_REASSIGNED, loadOverview);
    socket.on(SocketEvents.ORDER_SUBMITTED, () => {
      playAlertSound('order');
      toast.info('Nuevo pedido recibido en salón');
      void loadOverview();
    });
    socket.on(SocketEvents.ORDER_ACCEPTED, loadOverview);
    socket.on(SocketEvents.COMANDA_STATUS_CHANGED, loadOverview);
    socket.on(SocketEvents.ATTENTION_REQUESTED, (att: { tableSession?: { diningTable?: { number?: string } } }) => {
      playAlertSound('urgent');
      toast.warning(`Mesa ${att?.tableSession?.diningTable?.number ?? ''} solicitó al mozo`);
      void loadOverview();
    });
    socket.on(SocketEvents.ATTENTION_UPDATED, loadOverview);
    socket.on(SocketEvents.BILL_REQUESTED, () => {
      playAlertSound('order');
      toast.info('Solicitud de cuenta en salón');
      void loadOverview();
    });
    socket.on(SocketEvents.BILL_UPDATED, loadOverview);
    return () => {
      socket.disconnect();
    };
  }, [session, loadOverview]);

  const reassignWaiter = async (tableId: string, waiterId: string) => {
    if (!session || !waiterId) return;
    setBusyId(tableId);
    try {
      await apiFetch(`/supervisor/tables/${tableId}/reassign`, {
        method: 'POST',
        token: session.accessToken,
        body: JSON.stringify({ waiterId }),
      });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al reasignar mozo');
    } finally {
      setBusyId(null);
    }
  };

  if (!session) {
    return (
      <StaffLoginCard
        title="06 · Supervisor de salón"
        defaultEmail="supervisor@argento.com"
        onAuthenticated={handleAuth}
      />
    );
  }

  const alertsPanel = overview ? (
    <div className="space-y-4 rounded-3xl border border-[#27272E] bg-[#18181C] p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-[#F5F2EB]">
          Alertas operativas
        </h2>
        <span className="rounded-full bg-[#C8232C]/20 px-2.5 py-0.5 text-xs font-bold text-[#F87171]">
          {overview.alerts.length}
        </span>
      </div>

      {overview.alerts.length === 0 ? (
        <p className="rounded-2xl bg-emerald-950/40 px-4 py-3 text-xs text-emerald-400">
          Sin demoras fuera de SLA en este momento.
        </p>
      ) : (
        <div className="space-y-2.5">
          {overview.alerts.map((al) => (
            <div
              key={al.id}
              className="rounded-2xl border border-[#C8232C]/50 bg-[#C8232C]/10 p-3.5"
            >
              <p className="text-xs font-bold text-[#F5F2EB]">{al.title}</p>
              <p className="mt-0.5 text-[11px] text-[#9A989E]">{al.detail}</p>
            </div>
          ))}
        </div>
      )}

      <div className="border-t border-[#27272E] pt-4">
        <h3 className="mb-2.5 text-xs font-bold text-[#9A989E]">
          Carga por mozo
        </h3>
        <div className="space-y-2">
          {overview.waiters.map((w) => (
            <div
              key={w.id}
              className="rounded-xl bg-[#141417] px-3.5 py-2.5 text-xs"
            >
              <p className="font-bold text-[#F5F2EB]">{w.fullName}</p>
              <p className="mt-0.5 text-[#9A989E]">
                Mesas: {w.occupiedTableCount}/{w.assignedTableCount} · Pedidos:{' '}
                {w.pendingOrders} · Llamados: {w.activeCalls}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  ) : null;

  const filteredTables =
    overview?.tables.filter(
      (t) =>
        !search.trim() ||
        t.number.includes(search.trim()) ||
        t.sector.name.toLowerCase().includes(search.toLowerCase()),
    ) ?? [];

  return (
    <PortalShell
      session={session}
      onLogout={() => {
        sessionStorage.removeItem(STORAGE_KEY);
        sessionStorage.removeItem('sunnix_portal_session');
        setSession(null);
      }}
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder="Buscar mesa en el salón..."
      rightPanel={alertsPanel}
    >
      {error && (
        <div className="mb-4 rounded-xl bg-[#C8232C]/20 px-4 py-3 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-bold text-[#F5F2EB]">
          Mapa del salón en vivo
        </h1>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {filteredTables.map((t) => {
          const sess = t.sessions[0];
          const hasCall = (sess?.attentionRequests.length ?? 0) > 0;
          const pendingCount =
            sess?.orders.filter((o) => o.status === 'PENDING_ACCEPTANCE')
              .length ?? 0;

          return (
            <div
              key={t.id}
              className={`rounded-2xl border p-4 ${
                hasCall
                  ? 'border-[#C8232C] bg-[#C8232C]/15'
                  : sess
                    ? 'border-[#C8232C]/50 bg-[#18181C]'
                    : 'border-[#27272E] bg-[#141417]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-[#F5F2EB]">
                  Mesa {t.number}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                    sess
                      ? 'bg-[#C8232C]/20 text-[#F87171]'
                      : 'bg-[#212127] text-[#9A989E]'
                  }`}
                >
                  {sess
                    ? BILL_STATUS_LABEL[sess.bill?.status ?? 'OPEN']
                    : 'Libre'}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#9A989E]">
                {t.sector.name} ·{' '}
                {sess
                  ? `${sess.guestCount} com. · ${formatArs(sess.bill?.totalCents ?? 0)}`
                  : `Cap. ${t.capacity}`}
              </p>
              {pendingCount > 0 && (
                <p className="mt-1 text-xs font-semibold text-[#C89B54]">
                  {pendingCount} pedido(s) sin aceptar
                </p>
              )}
              {hasCall && (
                <p className="mt-1 text-xs font-semibold text-[#F87171]">
                  🔔 Llamando al mozo
                </p>
              )}

              <div className="mt-3">
                <select
                  disabled={busyId === t.id}
                  value={t.assignedWaiter?.id ?? ''}
                  onChange={(e) => reassignWaiter(t.id, e.target.value)}
                  className="w-full rounded-xl border border-[#27272E] bg-[#0E0E10] px-2.5 py-1.5 text-xs text-[#F5F2EB]"
                >
                  <option value="">Sin asignar</option>
                  {overview?.waiters.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.fullName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </PortalShell>
  );
}
