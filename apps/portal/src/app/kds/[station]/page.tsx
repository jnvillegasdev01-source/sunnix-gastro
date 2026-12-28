'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { SocketEvents } from '@sunnix/shared';
import { PortalShell } from '@/components/PortalShell';
import { StaffLoginCard, StaffSession } from '@/components/StaffLoginCard';
import {
  apiFetch,
  COMANDA_STATUS_LABEL,
  createRealtimeSocket,
} from '@/lib/api';

interface StationDto {
  id: string;
  name: string;
  type: string;
}

interface ComandaRow {
  id: string;
  comandaNumber: number;
  status: string;
  receivedAt: string;
  order: {
    orderNumber: number;
    tableSession: { diningTable: { number: string } };
  };
  items: Array<{
    id: string;
    status: string;
    orderItem: {
      id: string;
      quantity: number;
      productNameSnapshot: string;
      notes: string | null;
      status: string;
    };
  }>;
}

interface MenuResponse {
  categories: Array<{
    id: string;
    name: string;
    products: Array<{
      id: string;
      name: string;
      isAvailable: boolean;
      prepStation: { id: string; name: string };
    }>;
  }>;
}

export default function KdsStationPage() {
  const params = useParams<{ station: string }>();
  const stationSlug = (params.station || 'cocina').toLowerCase();
  const storageKey = `sunnix_kds_${stationSlug}_session`;

  const [session, setSession] = useState<StaffSession | null>(null);
  const [station, setStation] = useState<StationDto | null>(null);
  const [comandas, setComandas] = useState<ComandaRow[]>([]);
  const [stationProducts, setStationProducts] = useState<
    Array<{ id: string; name: string; isAvailable: boolean }>
  >([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const raw =
      sessionStorage.getItem(storageKey) ??
      sessionStorage.getItem('sunnix_portal_session');
    if (raw) {
      try {
        setSession(JSON.parse(raw) as StaffSession);
      } catch {
        sessionStorage.removeItem(storageKey);
      }
    }
  }, [storageKey]);

  const handleAuth = (s: StaffSession) => {
    sessionStorage.setItem(storageKey, JSON.stringify(s));
    setSession(s);
  };

  const loadStationAndComandas = useCallback(async () => {
    if (!session) return;
    try {
      const stations = await apiFetch<StationDto[]>('/kitchen/stations', {
        token: session.accessToken,
      });
      const matched =
        stations.find(
          (st) =>
            st.name.toLowerCase() === stationSlug ||
            st.type.toLowerCase() === stationSlug,
        ) ?? stations[0];

      if (!matched) {
        setError('No se encontró la estación de preparación');
        return;
      }
      setStation(matched);

      const [cList, menu] = await Promise.all([
        apiFetch<ComandaRow[]>(`/kitchen/stations/${matched.id}/comandas`, {
          token: session.accessToken,
        }),
        apiFetch<MenuResponse>('/catalog/menu', { token: session.accessToken }),
      ]);
      setComandas(cList);

      const prods = menu.categories
        .flatMap((c) => c.products)
        .filter((p) => p.prepStation.id === matched.id)
        .map((p) => ({ id: p.id, name: p.name, isAvailable: p.isAvailable }));
      setStationProducts(prods);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar comandas');
    }
  }, [session, stationSlug]);

  useEffect(() => {
    loadStationAndComandas();
  }, [loadStationAndComandas]);

  useEffect(() => {
    if (!session?.user.branchId || !station?.id) return;
    const socket = createRealtimeSocket();
    const joinAndSync = () => {
      socket.emit('join.station', {
        branchId: session.user.branchId,
        stationId: station.id,
      });
      loadStationAndComandas();
    };
    socket.on('connect', joinAndSync);
    socket.on(SocketEvents.COMANDA_CREATED, loadStationAndComandas);
    socket.on(SocketEvents.COMANDA_STATUS_CHANGED, loadStationAndComandas);
    socket.on(SocketEvents.PRODUCT_AVAILABILITY_CHANGED, loadStationAndComandas);
    return () => {
      socket.disconnect();
    };
  }, [session, station?.id, loadStationAndComandas]);

  const setComandaStatus = async (
    comandaId: string,
    status: 'IN_PREPARATION' | 'READY',
  ) => {
    if (!session) return;
    setBusyId(comandaId);
    try {
      await apiFetch(`/kitchen/comandas/${comandaId}/status`, {
        method: 'PATCH',
        token: session.accessToken,
        body: JSON.stringify({ status }),
      });
      await loadStationAndComandas();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cambiar estado');
    } finally {
      setBusyId(null);
    }
  };

  const markOutOfStock = async (orderItemId: string) => {
    if (!session) return;
    setBusyId(orderItemId);
    try {
      await apiFetch(`/kitchen/order-items/${orderItemId}/out-of-stock`, {
        method: 'POST',
        token: session.accessToken,
        body: JSON.stringify({
          reason: `Producto agotado en ${station?.name ?? 'sector'}`,
          markProductUnavailable: true,
        }),
      });
      await loadStationAndComandas();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al marcar agotado');
    } finally {
      setBusyId(null);
    }
  };

  const toggleProduct = async (productId: string, current: boolean) => {
    if (!session) return;
    setBusyId(productId);
    try {
      await apiFetch(`/catalog/products/${productId}/availability`, {
        method: 'PATCH',
        token: session.accessToken,
        body: JSON.stringify({ isAvailable: !current }),
      });
      await loadStationAndComandas();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al actualizar stock');
    } finally {
      setBusyId(null);
    }
  };

  if (!session) {
    return (
      <StaffLoginCard
        title={`KDS · ${stationSlug === 'barra' ? 'Barra' : 'Cocina'}`}
        defaultEmail={
          stationSlug === 'barra' ? 'barra@argento.com' : 'cocina@argento.com'
        }
        onAuthenticated={handleAuth}
      />
    );
  }

  const stockPanel = (
    <div className="rounded-3xl border border-[#27272E] bg-[#18181C] p-5">
      <h2 className="text-base font-bold text-[#F5F2EB]">
        Stock rápido · {station?.name ?? stationSlug}
      </h2>
      <p className="mt-1 text-xs text-[#9A989E]">
        Tocá un producto para marcarlo agotado o disponible en toda la carta QR.
      </p>
      <div className="mt-4 space-y-2">
        {stationProducts.map((p) => (
          <button
            key={p.id}
            disabled={busyId === p.id}
            onClick={() => toggleProduct(p.id, p.isAvailable)}
            className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors ${
              p.isAvailable
                ? 'border-[#27272E] bg-[#141417] text-[#F5F2EB] hover:border-emerald-700'
                : 'border-[#C8232C]/60 bg-[#C8232C]/15 text-[#F87171]'
            }`}
          >
            <span>{p.name}</span>
            <span>{p.isAvailable ? 'Disponible' : 'Agotado'}</span>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <PortalShell
      session={session}
      onLogout={() => {
        sessionStorage.removeItem(storageKey);
        sessionStorage.removeItem('sunnix_portal_session');
        setSession(null);
      }}
      rightPanel={stockPanel}
    >
      {error && (
        <div className="mb-4 rounded-xl bg-[#C8232C]/20 px-4 py-3 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-bold text-[#F5F2EB]">
          Comandas en {station?.name ?? stationSlug} ({comandas.length})
        </h1>
      </div>

      {comandas.length === 0 ? (
        <div className="rounded-2xl border border-[#27272E] bg-[#18181C] p-6 text-sm text-[#9A989E]">
          Sin comandas pendientes en {station?.name ?? stationSlug}.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {comandas.map((c) => (
            <div
              key={c.id}
              className="flex flex-col justify-between rounded-2xl border border-[#27272E] bg-[#18181C] p-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-lg font-bold text-[#F5F2EB]">
                    Mesa {c.order.tableSession.diningTable.number}
                  </span>
                  <span className="rounded-full bg-[#C8232C]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#F87171]">
                    {COMANDA_STATUS_LABEL[c.status] ?? c.status}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#9A989E]">
                  Comanda #{String(c.comandaNumber).padStart(3, '0')} · Pedido #
                  {String(c.order.orderNumber).padStart(3, '0')}
                </p>

                <ul className="my-4 space-y-2 border-y border-[#27272E] py-3">
                  {c.items.map((ci) => (
                    <li
                      key={ci.id}
                      className="flex items-start justify-between gap-2 text-sm"
                    >
                      <div
                        className={
                          ci.orderItem.status === 'CANCELED'
                            ? 'line-through text-[#9A989E]'
                            : 'text-[#F5F2EB]'
                        }
                      >
                        <span className="font-semibold">
                          {ci.orderItem.quantity} ×{' '}
                          {ci.orderItem.productNameSnapshot}
                        </span>
                        {ci.orderItem.notes && (
                          <p className="text-xs text-[#C89B54]">
                            Nota: {ci.orderItem.notes}
                          </p>
                        )}
                      </div>
                      {ci.orderItem.status !== 'CANCELED' &&
                        c.status !== 'READY' &&
                        c.status !== 'PICKED_UP' && (
                          <button
                            disabled={busyId === ci.orderItem.id}
                            onClick={() => markOutOfStock(ci.orderItem.id)}
                            className="shrink-0 rounded-lg border border-[#C8232C]/50 px-2 py-0.5 text-[10px] font-semibold text-[#F87171] hover:bg-[#C8232C]/20"
                          >
                            Agotado
                          </button>
                        )}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                {c.status === 'NEW' && (
                  <button
                    disabled={busyId === c.id}
                    onClick={() => setComandaStatus(c.id, 'IN_PREPARATION')}
                    className="w-full rounded-xl bg-[#C8232C] py-2.5 text-xs font-bold text-white hover:bg-[#DC2626] disabled:opacity-50"
                  >
                    Iniciar preparación
                  </button>
                )}
                {c.status === 'IN_PREPARATION' && (
                  <button
                    disabled={busyId === c.id}
                    onClick={() => setComandaStatus(c.id, 'READY')}
                    className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-black disabled:opacity-50"
                  >
                    Marcar Listo
                  </button>
                )}
                {(c.status === 'READY' || c.status === 'PICKED_UP') && (
                  <p className="text-center text-xs font-medium text-emerald-400">
                    Esperando retiro/entrega del mozo
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </PortalShell>
  );
}
