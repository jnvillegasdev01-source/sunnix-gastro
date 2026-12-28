'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { SocketEvents } from '@sunnix/shared';
import { toast } from 'sonner';
import { PortalShell } from '@/components/PortalShell';
import { StaffLoginCard, StaffSession } from '@/components/StaffLoginCard';
import { playAlertSound } from '@/lib/alerts';
import {
  apiFetch,
  BILL_STATUS_LABEL,
  COMANDA_STATUS_LABEL,
  createRealtimeSocket,
  formatArs,
  MENU_BASE,
} from '@/lib/api';

interface TableRow {
  id: string;
  number: string;
  capacity: number;
  qrCode: string;
  occupancyStatus: string;
  sector: { name: string };
  sessions: Array<{
    id: string;
    guestCount: number;
    sessionPin: string | null;
    bill: { totalCents: number; status: string } | null;
  }>;
}

interface OrderRow {
  id: string;
  orderNumber: number;
  status: string;
  subtotalCents: number;
  tableSession: { diningTable: { number: string } };
  items: Array<{
    id: string;
    quantity: number;
    productNameSnapshot: string;
    notes: string | null;
  }>;
  comandas: Array<{
    id: string;
    comandaNumber: number;
    status: string;
    prepStation: { name: string };
  }>;
}

interface AttentionRow {
  id: string;
  reason: string | null;
  status: string;
  tableSession: { diningTable: { number: string } };
}

interface BillRow {
  id: string;
  status: string;
  totalCents: number;
  paidCents: number;
  tableSession: { diningTable: { number: string } };
}

const STORAGE_KEY = 'sunnix_waiter_session';

export default function WaiterPortalPage() {
  const [session, setSession] = useState<StaffSession | null>(null);
  const [tables, setTables] = useState<TableRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [attentions, setAttentions] = useState<AttentionRow[]>([]);
  const [bills, setBills] = useState<BillRow[]>([]);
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

  const loadData = useCallback(async () => {
    if (!session) return;
    try {
      const [t, o, a, b] = await Promise.all([
        apiFetch<TableRow[]>('/sessions/tables', { token: session.accessToken }),
        apiFetch<OrderRow[]>('/orders', { token: session.accessToken }),
        apiFetch<AttentionRow[]>('/attention', { token: session.accessToken }),
        apiFetch<BillRow[]>('/bills', { token: session.accessToken }),
      ]);
      setTables(t);
      setOrders(o);
      setAttentions(a);
      setBills(b);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar salón');
    }
  }, [session]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!session?.user.branchId) return;
    const socket = createRealtimeSocket();
    const joinAndSync = () => {
      socket.emit('join.waiter', {
        branchId: session.user.branchId,
        userId: session.user.sub,
      });
      socket.emit('join.supervisor', { branchId: session.user.branchId });
      loadData();
    };
    socket.on('connect', joinAndSync);
    socket.on(SocketEvents.TABLE_OPENED, loadData);
    socket.on(SocketEvents.ORDER_SUBMITTED, (ord: { orderNumber?: number; tableSession?: { diningTable?: { number?: string } } }) => {
      playAlertSound('urgent');
      toast.warning(
        `Nuevo pedido #${ord?.orderNumber ?? ''} · Mesa ${ord?.tableSession?.diningTable?.number ?? ''}`,
      );
      void loadData();
    });
    socket.on(SocketEvents.ORDER_ACCEPTED, loadData);
    socket.on(SocketEvents.ORDER_REJECTED, loadData);
    socket.on(SocketEvents.COMANDA_STATUS_CHANGED, (c: { status?: string; comandaNumber?: number; prepStation?: { name?: string }; order?: { tableSession?: { diningTable?: { number?: string } } } }) => {
      if (c?.status === 'READY') {
        playAlertSound('urgent');
        toast.success(
          `Comanda lista en ${c?.prepStation?.name ?? 'sector'} · Mesa ${c?.order?.tableSession?.diningTable?.number ?? ''}`,
        );
      }
      void loadData();
    });
    socket.on(SocketEvents.ITEM_OUT_OF_STOCK, (notice: { productName?: string; tableNumber?: string }) => {
      playAlertSound('order');
      toast.error(`Producto agotado: ${notice?.productName ?? ''} (Mesa ${notice?.tableNumber ?? ''})`);
      void loadData();
    });
    socket.on(SocketEvents.ATTENTION_REQUESTED, (att: { reason?: string; tableSession?: { diningTable?: { number?: string } } }) => {
      playAlertSound('urgent');
      toast.warning(
        `Mesa ${att?.tableSession?.diningTable?.number ?? ''} te llama: ${att?.reason || 'Atención general'}`,
      );
      void loadData();
    });
    socket.on(SocketEvents.ATTENTION_UPDATED, loadData);
    socket.on(SocketEvents.BILL_REQUESTED, () => {
      playAlertSound('order');
      toast.info('Una mesa solicitó la cuenta');
      void loadData();
    });
    socket.on(SocketEvents.BILL_UPDATED, loadData);
    socket.on(SocketEvents.TABLE_CLOSED, loadData);
    return () => {
      socket.disconnect();
    };
  }, [session, loadData]);

  const openTable = async (diningTableId: string) => {
    if (!session) return;
    setBusyId(diningTableId);
    try {
      const opened = await apiFetch<{ sessionPin?: string | null }>(
        '/sessions/open',
        {
          method: 'POST',
          token: session.accessToken,
          body: JSON.stringify({ diningTableId, guestCount: 4 }),
        },
      );
      if (opened?.sessionPin) {
        toast.success(`Mesa abierta · PIN de sesión: ${opened.sessionPin}`, {
          duration: 8000,
        });
      }
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al abrir mesa');
    } finally {
      setBusyId(null);
    }
  };

  const acceptOrder = async (orderId: string) => {
    if (!session) return;
    setBusyId(orderId);
    try {
      await apiFetch(`/orders/${orderId}/accept`, {
        method: 'POST',
        token: session.accessToken,
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al aceptar pedido');
    } finally {
      setBusyId(null);
    }
  };

  const rejectOrder = async (orderId: string) => {
    if (!session) return;
    const reason = window.prompt('Motivo del rechazo:', 'Sin disponibilidad en salón');
    if (!reason) return;
    setBusyId(orderId);
    try {
      await apiFetch(`/orders/${orderId}/reject`, {
        method: 'POST',
        token: session.accessToken,
        body: JSON.stringify({ reason }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al rechazar pedido');
    } finally {
      setBusyId(null);
    }
  };

  const advanceComanda = async (
    comandaId: string,
    status: 'PICKED_UP' | 'DELIVERED',
  ) => {
    if (!session) return;
    setBusyId(comandaId);
    try {
      await apiFetch(`/kitchen/comandas/${comandaId}/status`, {
        method: 'PATCH',
        token: session.accessToken,
        body: JSON.stringify({ status }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al actualizar comanda');
    } finally {
      setBusyId(null);
    }
  };

  const updateAttention = async (
    requestId: string,
    status: 'ACKNOWLEDGED' | 'RESOLVED',
  ) => {
    if (!session) return;
    setBusyId(requestId);
    try {
      await apiFetch(`/attention/${requestId}/status`, {
        method: 'PATCH',
        token: session.accessToken,
        body: JSON.stringify({ status }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al actualizar llamado');
    } finally {
      setBusyId(null);
    }
  };

  const presentBill = async (billId: string) => {
    if (!session) return;
    setBusyId(billId);
    try {
      await apiFetch(`/bills/${billId}/present`, {
        method: 'POST',
        token: session.accessToken,
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al presentar cuenta');
    } finally {
      setBusyId(null);
    }
  };

  if (!session) {
    return (
      <StaffLoginCard
        title="02 · Salón y Mozos"
        defaultEmail="martin@argento.com"
        onAuthenticated={handleAuth}
      />
    );
  }

  const pendingOrders = orders.filter((o) => o.status === 'PENDING_ACCEPTANCE');
  const readyOrPickedComandas = orders.flatMap((ord) =>
    ord.comandas
      .filter((c) => c.status === 'READY' || c.status === 'PICKED_UP')
      .map((c) => ({
        ...c,
        orderNumber: ord.orderNumber,
        tableNumber: ord.tableSession.diningTable.number,
      })),
  );
  const requestedBills = bills.filter(
    (b) => b.status === 'BILL_REQUESTED' || b.status === 'BILL_PRESENTED',
  );
  const filteredTables = tables.filter(
    (t) =>
      !search.trim() ||
      t.number.includes(search.trim()) ||
      t.sector.name.toLowerCase().includes(search.toLowerCase()),
  );

  const rightPanel = (
    <div className="space-y-4 rounded-3xl border border-[#27272E] bg-[#18181C] p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-[#F5F2EB]">
          Cola en vivo
        </h2>
        <span className="rounded-full bg-[#C8232C]/20 px-2.5 py-0.5 text-xs font-bold text-[#F87171]">
          {pendingOrders.length + attentions.length + requestedBills.length} activas
        </span>
      </div>

      {/* Attention Calls */}
      {attentions.map((att) => (
        <div
          key={att.id}
          className="rounded-2xl border border-[#C8232C]/60 bg-[#C8232C]/10 p-4"
        >
          <p className="text-sm font-bold text-[#F5F2EB]">
            🔔 Mesa {att.tableSession.diningTable.number} te llama
          </p>
          <p className="mt-0.5 text-xs text-[#9A989E]">
            {att.reason || 'Solicitud de atención'}
          </p>
          <div className="mt-3 flex gap-2">
            {att.status === 'PENDING' && (
              <button
                disabled={busyId === att.id}
                onClick={() => updateAttention(att.id, 'ACKNOWLEDGED')}
                className="flex-1 rounded-xl bg-[#C8232C] py-2 text-xs font-bold text-white"
              >
                Voy a la mesa
              </button>
            )}
            <button
              disabled={busyId === att.id}
              onClick={() => updateAttention(att.id, 'RESOLVED')}
              className="flex-1 rounded-xl bg-[#212127] py-2 text-xs font-semibold text-emerald-400"
            >
              Atendida
            </button>
          </div>
        </div>
      ))}

      {/* Pending Acceptance Orders */}
      {pendingOrders.map((ord) => (
        <div
          key={ord.id}
          className="rounded-2xl border border-[#27272E] bg-[#141417] p-4"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-[#F5F2EB]">
              Mesa {ord.tableSession.diningTable.number} · #{String(ord.orderNumber).padStart(3, '0')}
            </span>
            <span className="text-xs font-bold text-[#C89B54]">
              {formatArs(ord.subtotalCents)}
            </span>
          </div>
          <ul className="my-2.5 space-y-1 border-y border-[#27272E] py-2 text-xs text-[#9A989E]">
            {ord.items.map((item) => (
              <li key={item.id}>
                {item.quantity} × {item.productNameSnapshot}
                {item.notes ? ` (${item.notes})` : ''}
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-2 gap-2">
            <button
              disabled={busyId === ord.id}
              onClick={() => acceptOrder(ord.id)}
              className="rounded-xl bg-[#C8232C] py-2 text-xs font-bold text-white hover:bg-[#DC2626]"
            >
              Aceptar
            </button>
            <button
              disabled={busyId === ord.id}
              onClick={() => rejectOrder(ord.id)}
              className="rounded-xl border border-[#27272E] py-2 text-xs font-semibold text-[#9A989E] hover:text-white"
            >
              Rechazar
            </button>
          </div>
        </div>
      ))}

      {/* Requested Bills */}
      {requestedBills.map((b) => (
        <div
          key={b.id}
          className="rounded-2xl border border-dashed border-[#27272E] bg-[#141417] p-4"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-[#F5F2EB]">
              💳 Mesa {b.tableSession.diningTable.number}
            </span>
            <span className="text-xs font-bold text-[#C89B54]">
              {formatArs(b.totalCents)}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#9A989E]">
            {BILL_STATUS_LABEL[b.status] ?? b.status}
          </p>
          <div className="mt-3">
            {b.status === 'BILL_REQUESTED' ? (
              <button
                disabled={busyId === b.id}
                onClick={() => presentBill(b.id)}
                className="w-full rounded-xl bg-[#C8232C] py-2 text-xs font-bold text-white"
              >
                Entregar cuenta
              </button>
            ) : (
              <Link
                href="/cashier"
                className="block w-full rounded-xl border border-[#C89B54]/50 py-2 text-center text-xs font-semibold text-[#C89B54]"
              >
                Ir a cobro →
              </Link>
            )}
          </div>
        </div>
      ))}

      {pendingOrders.length === 0 &&
        attentions.length === 0 &&
        requestedBills.length === 0 && (
          <p className="py-6 text-center text-xs text-[#9A989E]">
            Todo al día. Sin pedidos ni llamados pendientes.
          </p>
        )}
    </div>
  );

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
      searchPlaceholder="Buscar mesa o sector..."
      rightPanel={rightPanel}
    >
      {error && (
        <div className="mb-4 rounded-xl bg-[#C8232C]/20 px-4 py-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Ready / Picked Comandas */}
      {readyOrPickedComandas.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-3 text-sm font-bold text-emerald-400">
            Listo para retirar / entregar ({readyOrPickedComandas.length})
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {readyOrPickedComandas.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between rounded-2xl border border-emerald-800/50 bg-[#18181C] p-4"
              >
                <div>
                  <p className="text-sm font-bold text-[#F5F2EB]">
                    Mesa {c.tableNumber} · {c.prepStation.name}
                  </p>
                  <p className="text-xs text-[#9A989E]">
                    Comanda #{String(c.comandaNumber).padStart(3, '0')} ·{' '}
                    {COMANDA_STATUS_LABEL[c.status]}
                  </p>
                </div>
                {c.status === 'READY' ? (
                  <button
                    disabled={busyId === c.id}
                    onClick={() => advanceComanda(c.id, 'PICKED_UP')}
                    className="rounded-xl bg-[#C8232C] px-3.5 py-2 text-xs font-bold text-white"
                  >
                    Retirar
                  </button>
                ) : (
                  <button
                    disabled={busyId === c.id}
                    onClick={() => advanceComanda(c.id, 'DELIVERED')}
                    className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-black"
                  >
                    Entregado
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tables Grid */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h1 className="text-lg font-bold text-[#F5F2EB]">Mesas del salón</h1>
          <span className="text-xs text-[#9A989E]">
            {tables.filter((t) => t.sessions.length > 0).length} / {tables.length}{' '}
            ocupadas
          </span>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredTables.map((t) => {
            const activeSession = t.sessions[0];
            return (
              <div
                key={t.id}
                className={`rounded-2xl border p-4 transition-all ${
                  activeSession
                    ? 'border-[#C8232C]/60 bg-[#18181C]'
                    : 'border-[#27272E] bg-[#141417]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-base font-bold text-[#F5F2EB]">
                    Mesa {t.number}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      activeSession
                        ? 'bg-[#C8232C]/20 text-[#F87171]'
                        : 'bg-[#212127] text-[#9A989E]'
                    }`}
                  >
                    {activeSession ? 'Ocupada' : 'Libre'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#9A989E]">
                  {t.sector.name} · Cap. {t.capacity}
                </p>

                {activeSession ? (
                  <div className="mt-4 space-y-2 border-t border-[#27272E] pt-3">
                    {activeSession.sessionPin && (
                      <div className="flex items-center justify-between rounded-lg bg-[#C89B54]/10 px-2.5 py-1 text-[11px]">
                        <span className="text-[#9A989E]">PIN mesa</span>
                        <span className="font-bold tracking-widest text-[#C89B54]">
                          {activeSession.sessionPin}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-[#C89B54]">
                        {formatArs(activeSession.bill?.totalCents ?? 0)}
                      </span>
                      <a
                        href={`${MENU_BASE}/m/${t.qrCode}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg bg-[#212127] px-2.5 py-1 text-xs font-semibold text-[#F5F2EB] hover:bg-[#C8232C]"
                      >
                        Ver QR →
                      </a>
                    </div>
                  </div>
                ) : (
                  <button
                    disabled={busyId === t.id}
                    onClick={() => openTable(t.id)}
                    className="mt-4 w-full rounded-xl bg-[#C8232C] py-2 text-xs font-bold text-white transition-colors hover:bg-[#DC2626] disabled:opacity-50"
                  >
                    Abrir mesa
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </PortalShell>
  );
}
