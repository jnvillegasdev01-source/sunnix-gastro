'use client';

import { useCallback, useEffect, useState } from 'react';
import { PaymentMethod, SocketEvents } from '@sunnix/shared';
import { PortalShell } from '@/components/PortalShell';
import { StaffLoginCard, StaffSession } from '@/components/StaffLoginCard';
import {
  apiFetch,
  BILL_STATUS_LABEL,
  createRealtimeSocket,
  formatArs,
  PAYMENT_METHOD_LABEL,
} from '@/lib/api';

interface BillDetail {
  id: string;
  status: string;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  paidCents: number;
  payments: Array<{
    id: string;
    method: string;
    amountCents: number;
    paidAt: string;
  }>;
  tableSession: {
    id: string;
    guestCount: number;
    diningTable: { id: string; number: string; occupancyStatus: string };
    assignedWaiter: { fullName: string } | null;
  };
}

const STORAGE_KEY = 'sunnix_cashier_session';

export default function CashierPortalPage() {
  const [session, setSession] = useState<StaffSession | null>(null);
  const [bills, setBills] = useState<BillDetail[]>([]);
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [cashAmount, setCashAmount] = useState('');
  const [cardAmount, setCardAmount] = useState('');
  const [transferAmount, setTransferAmount] = useState('');
  const [walletAmount, setWalletAmount] = useState('');
  const [splitCount, setSplitCount] = useState(2);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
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

  const loadBills = useCallback(async () => {
    if (!session) return;
    try {
      const list = await apiFetch<BillDetail[]>('/bills', {
        token: session.accessToken,
      });
      setBills(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar cuentas');
    }
  }, [session]);

  useEffect(() => {
    loadBills();
  }, [loadBills]);

  useEffect(() => {
    if (!session?.user.branchId) return;
    const socket = createRealtimeSocket();
    const joinAndSync = () => {
      socket.emit('join.cashier', { branchId: session.user.branchId });
      loadBills();
    };
    socket.on('connect', joinAndSync);
    socket.on(SocketEvents.BILL_REQUESTED, loadBills);
    socket.on(SocketEvents.BILL_UPDATED, loadBills);
    socket.on(SocketEvents.TABLE_CLOSED, loadBills);
    socket.on(SocketEvents.ORDER_ACCEPTED, loadBills);
    return () => {
      socket.disconnect();
    };
  }, [session, loadBills]);

  const filteredBills = bills.filter(
    (b) =>
      !search.trim() ||
      b.tableSession.diningTable.number.includes(search.trim()),
  );
  const selectedBill =
    filteredBills.find((b) => b.id === selectedBillId) ?? filteredBills[0] ?? null;

  useEffect(() => {
    if (selectedBill) {
      setSplitCount(Math.max(1, selectedBill.tableSession.guestCount));
    }
  }, [selectedBill?.id, selectedBill?.tableSession.guestCount]);

  const parseArsToCents = (raw: string) => {
    const num = Number(raw.replace(/[^\d.]/g, ''));
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : 0;
  };

  const incomingCents =
    parseArsToCents(cashAmount) +
    parseArsToCents(cardAmount) +
    parseArsToCents(transferAmount) +
    parseArsToCents(walletAmount);

  const remainingCents = selectedBill
    ? Math.max(0, selectedBill.totalCents - selectedBill.paidCents)
    : 0;
  const projectedRemaining = Math.max(0, remainingCents - incomingCents);

  const submitPayments = async () => {
    if (!session || !selectedBill) return;
    const entries: Array<{ method: PaymentMethod; amountCents: number }> = [];
    if (parseArsToCents(cashAmount) > 0) {
      entries.push({ method: PaymentMethod.CASH, amountCents: parseArsToCents(cashAmount) });
    }
    if (parseArsToCents(cardAmount) > 0) {
      entries.push({
        method: PaymentMethod.CREDIT_CARD,
        amountCents: parseArsToCents(cardAmount),
      });
    }
    if (parseArsToCents(transferAmount) > 0) {
      entries.push({
        method: PaymentMethod.BANK_TRANSFER,
        amountCents: parseArsToCents(transferAmount),
      });
    }
    if (parseArsToCents(walletAmount) > 0) {
      entries.push({
        method: PaymentMethod.DIGITAL_WALLET,
        amountCents: parseArsToCents(walletAmount),
      });
    }
    if (entries.length === 0) return;

    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/bills/${selectedBill.id}/payments`, {
        method: 'POST',
        token: session.accessToken,
        body: JSON.stringify({ payments: entries }),
      });
      setCashAmount('');
      setCardAmount('');
      setTransferAmount('');
      setWalletAmount('');
      setFeedback('Pago registrado correctamente.');
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al registrar cobro');
    } finally {
      setBusy(false);
    }
  };

  const closeAndRelease = async (markNeedsCleaning: boolean) => {
    if (!session || !selectedBill) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/bills/${selectedBill.id}/close-table`, {
        method: 'POST',
        token: session.accessToken,
        body: JSON.stringify({ markNeedsCleaning }),
      });
      setFeedback(
        `Mesa ${selectedBill.tableSession.diningTable.number} cerrada y liberada.`,
      );
      setSelectedBillId(null);
      await loadBills();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cerrar mesa');
    } finally {
      setBusy(false);
    }
  };

  if (!session) {
    return (
      <StaffLoginCard
        title="05 · Caja y Cobros"
        defaultEmail="caja@argento.com"
        onAuthenticated={handleAuth}
      />
    );
  }

  const invoicePanel = selectedBill ? (
    <div className="rounded-3xl border border-[#27272E] bg-[#18181C] p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-[#F5F2EB]">
          Cuenta · Mesa {selectedBill.tableSession.diningTable.number}
        </h2>
        <span className="rounded-full bg-[#C8232C]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#F87171]">
          {BILL_STATUS_LABEL[selectedBill.status] ?? selectedBill.status}
        </span>
      </div>

      {/* Dashed Payment Summary (matching Figma Invoice card) */}
      <div className="mt-4 rounded-2xl border border-dashed border-[#27272E] bg-[#141417] p-4 text-sm">
        <div className="flex justify-between text-xs text-[#9A989E]">
          <span>Subtotal</span>
          <span className="text-[#F5F2EB]">
            {formatArs(selectedBill.subtotalCents)}
          </span>
        </div>
        {selectedBill.discountCents > 0 && (
          <div className="mt-1.5 flex justify-between text-xs text-[#9A989E]">
            <span>Descuento</span>
            <span className="text-emerald-400">
              -{formatArs(selectedBill.discountCents)}
            </span>
          </div>
        )}
        <div className="mt-1.5 flex justify-between text-xs text-[#9A989E]">
          <span>Ya cobrado</span>
          <span className="text-[#F5F2EB]">
            {formatArs(selectedBill.paidCents)}
          </span>
        </div>
        <div className="mt-3 flex justify-between border-t border-[#27272E] pt-3 text-base font-bold">
          <span className="text-[#F5F2EB]">Total a cobrar</span>
          <span className="text-[#C89B54]">
            {formatArs(selectedBill.totalCents)}
          </span>
        </div>
      </div>

      {/* Equal Split Calculator */}
      <div className="mt-4 flex items-center justify-between rounded-xl bg-[#141417] px-3.5 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-[#9A989E]">
          <span>Dividir en</span>
          <input
            type="number"
            min={1}
            max={30}
            value={splitCount}
            onChange={(e) =>
              setSplitCount(Math.max(1, Number(e.target.value) || 1))
            }
            className="w-12 rounded-lg border border-[#27272E] bg-[#0E0E10] py-1 text-center text-white"
          />
        </div>
        <span className="font-bold text-[#C89B54]">
          {formatArs(Math.ceil(selectedBill.totalCents / splitCount))} c/u
        </span>
      </div>

      {/* Payment Methods Grid */}
      {remainingCents > 0 && (
        <div className="mt-4 space-y-2.5">
          <p className="text-xs font-semibold text-[#9A989E]">
            Medios de pago (combinables)
          </p>
          {[
            { label: 'Efectivo', val: cashAmount, set: setCashAmount },
            { label: 'Tarjeta / Posnet', val: cardAmount, set: setCardAmount },
            { label: 'Transferencia', val: transferAmount, set: setTransferAmount },
            { label: 'Billetera virtual', val: walletAmount, set: setWalletAmount },
          ].map((field) => (
            <div key={field.label} className="flex items-center justify-between gap-3">
              <label className="text-xs text-[#F5F2EB]">{field.label}</label>
              <input
                type="number"
                min={0}
                placeholder="0"
                value={field.val}
                onChange={(e) => field.set(e.target.value)}
                className="w-32 rounded-xl border border-[#27272E] bg-[#0E0E10] px-3 py-1.5 text-right text-xs text-white focus:border-[#C8232C] focus:outline-none"
              />
            </div>
          ))}

          <div className="flex justify-between pt-2 text-xs">
            <span className="text-[#9A989E]">Saldo restante</span>
            <span
              className={`font-bold ${
                projectedRemaining === 0 ? 'text-emerald-400' : 'text-[#F87171]'
              }`}
            >
              {formatArs(projectedRemaining)}
            </span>
          </div>

          <button
            disabled={busy || incomingCents <= 0}
            onClick={submitPayments}
            className="mt-2 w-full rounded-xl bg-gradient-to-r from-[#D92B2B] to-[#B91C1C] py-3 text-sm font-bold text-white shadow-lg shadow-[#C8232C]/25 disabled:opacity-50"
          >
            Registrar cobro
          </button>
        </div>
      )}

      {/* Recorded Payments */}
      {selectedBill.payments.length > 0 && (
        <div className="mt-4 border-t border-[#27272E] pt-3">
          <p className="mb-1.5 text-[11px] font-semibold text-[#9A989E]">
            Pagos registrados
          </p>
          <ul className="space-y-1 text-xs">
            {selectedBill.payments.map((p) => (
              <li key={p.id} className="flex justify-between text-[#9A989E]">
                <span>{PAYMENT_METHOD_LABEL[p.method] ?? p.method}</span>
                <span className="font-semibold text-[#F5F2EB]">
                  {formatArs(p.amountCents)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Close & Release */}
      {remainingCents === 0 && (
        <div className="mt-5 space-y-2 border-t border-[#27272E] pt-4">
          <button
            disabled={busy}
            onClick={() => closeAndRelease(false)}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-black disabled:opacity-50"
          >
            Cerrar y liberar mesa
          </button>
          <button
            disabled={busy}
            onClick={() => closeAndRelease(true)}
            className="w-full rounded-xl border border-[#27272E] py-2 text-xs font-semibold text-[#9A989E] hover:text-white"
          >
            Cerrar (Pendiente de limpieza)
          </button>
        </div>
      )}
    </div>
  ) : null;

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
      searchPlaceholder="Buscar cuenta por número de mesa..."
      rightPanel={invoicePanel}
    >
      {feedback && (
        <div className="mb-4 rounded-xl bg-emerald-950/60 px-4 py-3 text-xs text-emerald-300">
          {feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-xl bg-[#C8232C]/20 px-4 py-3 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-bold text-[#F5F2EB]">
          Cuentas activas ({filteredBills.length})
        </h1>
      </div>

      {filteredBills.length === 0 ? (
        <div className="rounded-2xl border border-[#27272E] bg-[#18181C] p-6 text-sm text-[#9A989E]">
          No hay cuentas abiertas en este momento.
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredBills.map((b) => {
            const active = selectedBill?.id === b.id;
            return (
              <button
                key={b.id}
                onClick={() => setSelectedBillId(b.id)}
                className={`rounded-2xl border p-4 text-left transition-all ${
                  active
                    ? 'border-[#C8232C] bg-[#18181C] shadow-lg shadow-[#C8232C]/10'
                    : 'border-[#27272E] bg-[#141417] hover:border-[#3A3A44]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-base font-bold text-[#F5F2EB]">
                    Mesa {b.tableSession.diningTable.number}
                  </span>
                  <span className="rounded-full bg-[#C8232C]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#F87171]">
                    {BILL_STATUS_LABEL[b.status] ?? b.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#9A989E]">
                  {b.tableSession.guestCount} comensales ·{' '}
                  {b.tableSession.assignedWaiter?.fullName ?? 'Mozo'}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-[#27272E] pt-3 text-xs">
                  <span className="font-bold text-[#C89B54]">
                    {formatArs(b.totalCents)}
                  </span>
                  <span className="text-[#9A989E]">
                    Saldo: {formatArs(Math.max(0, b.totalCents - b.paidCents))}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </PortalShell>
  );
}
