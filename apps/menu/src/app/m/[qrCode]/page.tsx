'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  BellRing,
  CreditCard,
  Flame,
  ReceiptText,
  ShoppingBag,
  UtensilsCrossed,
} from 'lucide-react';
import { toast } from 'sonner';
import { SocketEvents } from '@sunnix/shared';
import {
  apiFetch,
  BILL_STATUS_LABEL,
  createRealtimeSocket,
  formatArs,
  ORDER_STATUS_LABEL,
} from '@/lib/api';

interface ProductDto {
  id: string;
  name: string;
  description: string | null;
  imageUrl?: string | null;
  priceCents: number;
  isAvailable: boolean;
  prepStation: { id: string; name: string; type: string };
}

interface CategoryDto {
  id: string;
  name: string;
  products: ProductDto[];
}

interface OrderItemDto {
  id: string;
  productId: string;
  productNameSnapshot: string;
  unitPriceCents: number;
  quantity: number;
  notes: string | null;
  status: string;
  cancelReason: string | null;
}

interface OrderDto {
  id: string;
  orderNumber: number;
  status: string;
  rejectionReason: string | null;
  subtotalCents: number;
  items: OrderItemDto[];
}

interface QrPayload {
  organization: { id: string; name: string };
  branch: { id: string; name: string; currency: string; requireSessionPin: boolean };
  table: {
    id: string;
    number: string;
    occupancyStatus: string;
    sector: { name: string };
    assignedWaiter: { fullName: string } | null;
  };
  session: {
    id: string;
    sessionToken: string;
    requiresPin: boolean;
    guestCount: number;
    assignedWaiter: { fullName: string } | null;
    bill: { subtotalCents: number; totalCents: number; paidCents: number; status: string } | null;
    attentionRequests: Array<{
      id: string;
      reason: string | null;
      status: string;
    }>;
    orders: OrderDto[];
  } | null;
  menu: CategoryDto[];
}

interface CartEntry {
  product: ProductDto;
  quantity: number;
  notes: string;
}

interface OutOfStockNotice {
  orderItemId: string;
  productName: string;
  alternatives: Array<{ id: string; name: string; priceCents: number }>;
}

function resolveProductImage(product: { name: string; imageUrl?: string | null }): string {
  if (product.imageUrl) return product.imageUrl;
  const n = product.name.toLowerCase();
  if (n.includes('bife') || n.includes('asado') || n.includes('parrilla')) {
    return '/images/bife.jpg';
  }
  if (n.includes('milanesa') || n.includes('papa')) return '/images/milanesa.jpg';
  if (n.includes('coca') || n.includes('bebida') || n.includes('agua') || n.includes('cerveza')) {
    return '/images/bebida.jpg';
  }
  return '/images/bife.jpg';
}

function resolveCategoryImage(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('bebida')) return '/images/bebida.jpg';
  if (n.includes('entrada') || n.includes('guarnic')) return '/images/milanesa.jpg';
  return '/images/bife.jpg';
}

const COOKING_POINTS = ['Jugoso', 'A punto', 'Cocido'] as const;
const CALL_REASONS = [
  'Atención general',
  'Cubiertos / Servilletas',
  'Aderezos / Limón',
  'Hielo / Vasos',
  'Consulta sobre la carta',
] as const;

export default function ClientQrPortalPage() {
  const params = useParams<{ qrCode: string }>();
  const qrCode = params.qrCode;

  const [data, setData] = useState<QrPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'menu' | 'orders' | 'waiter' | 'bill'>('menu');
  const [activeCategoryId, setActiveCategoryId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedProduct, setSelectedProduct] = useState<ProductDto | null>(null);
  const [detailQty, setDetailQty] = useState(1);
  const [detailCookingPoint, setDetailCookingPoint] = useState<string>('');
  const [detailNotes, setDetailNotes] = useState('');

  const [cartOpen, setCartOpen] = useState(false);
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [sessionPin, setSessionPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [outOfStock, setOutOfStock] = useState<OutOfStockNotice | null>(null);
  const [callingWaiter, setCallingWaiter] = useState(false);
  const [pendingBillWarning, setPendingBillWarning] = useState<
    Array<{ orderNumber: number; status: string }> | null
  >(null);

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<QrPayload>(`/public/qr/${qrCode}`);
      setData(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar la mesa');
    } finally {
      setLoading(false);
    }
  }, [qrCode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const sessionId = data?.session?.id;
    if (!sessionId) return;

    const socket = createRealtimeSocket();
    const joinAndSync = () => {
      socket.emit('join.session', { sessionId });
      loadData();
    };

    socket.on('connect', joinAndSync);
    socket.on(SocketEvents.ORDER_SUBMITTED, loadData);
    socket.on(SocketEvents.ORDER_ACCEPTED, loadData);
    socket.on(SocketEvents.ORDER_REJECTED, loadData);
    socket.on(SocketEvents.COMANDA_STATUS_CHANGED, loadData);
    socket.on(SocketEvents.PRODUCT_AVAILABILITY_CHANGED, loadData);
    socket.on(SocketEvents.ATTENTION_REQUESTED, loadData);
    socket.on(SocketEvents.ATTENTION_UPDATED, loadData);
    socket.on(SocketEvents.BILL_REQUESTED, loadData);
    socket.on(SocketEvents.BILL_UPDATED, loadData);
    socket.on(SocketEvents.TABLE_CLOSED, loadData);
    socket.on(SocketEvents.ITEM_OUT_OF_STOCK, (notice: OutOfStockNotice) => {
      setOutOfStock(notice);
      loadData();
    });

    return () => {
      socket.disconnect();
    };
  }, [data?.session?.id, loadData]);

  const cartItemCount = useMemo(
    () => cart.reduce((sum, e) => sum + e.quantity, 0),
    [cart],
  );
  const cartTotalCents = useMemo(
    () => cart.reduce((sum, e) => sum + e.product.priceCents * e.quantity, 0),
    [cart],
  );

  const openProductDetail = (product: ProductDto) => {
    if (!product.isAvailable) return;
    setSelectedProduct(product);
    setDetailQty(1);
    setDetailCookingPoint('');
    setDetailNotes('');
  };

  const addFromDetail = () => {
    if (!selectedProduct) return;
    const composedNotes = [detailCookingPoint, detailNotes.trim()]
      .filter(Boolean)
      .join(' · ');
    setCart((prev) => {
      const existing = prev.find(
        (e) => e.product.id === selectedProduct.id && e.notes === composedNotes,
      );
      if (existing) {
        return prev.map((e) =>
          e === existing ? { ...e, quantity: e.quantity + detailQty } : e,
        );
      }
      return [...prev, { product: selectedProduct, quantity: detailQty, notes: composedNotes }];
    });
    setSelectedProduct(null);
    toast.success(`${selectedProduct.name} agregado al pedido`);
  };

  const quickAdd = (product: ProductDto) => {
    if (!product.isAvailable) return;
    setCart((prev) => {
      const existing = prev.find((e) => e.product.id === product.id && e.notes === '');
      if (existing) {
        return prev.map((e) =>
          e === existing ? { ...e, quantity: e.quantity + 1 } : e,
        );
      }
      return [...prev, { product, quantity: 1, notes: '' }];
    });
    toast.success(`${product.name} agregado`);
  };

  const updateCartQty = (idx: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((e, i) => (i === idx ? { ...e, quantity: e.quantity + delta } : e))
        .filter((e) => e.quantity > 0),
    );
  };

  const submitOrder = async (replacement?: {
    productId: string;
    replacesOrderItemId: string;
  }) => {
    if (!data?.session) return;
    setSubmitting(true);
    setFeedback(null);
    setError(null);

    try {
      const items = replacement
        ? [
            {
              productId: replacement.productId,
              quantity: 1,
              replacesOrderItemId: replacement.replacesOrderItemId,
            },
          ]
        : cart.map((entry) => ({
            productId: entry.product.id,
            quantity: entry.quantity,
            notes: entry.notes.trim() || undefined,
          }));

      if (data.session.requiresPin && !/^\d{4}$/.test(sessionPin.trim())) {
        setError('Ingresá el PIN de 4 dígitos de tu mesa (pedíselo al mozo).');
        setSubmitting(false);
        return;
      }

      await apiFetch(`/public/qr/${qrCode}/orders`, {
        method: 'POST',
        sessionToken: data.session.sessionToken,
        body: JSON.stringify({
          idempotencyKey: crypto.randomUUID(),
          ...(data.session.requiresPin
            ? { sessionPin: sessionPin.trim() }
            : {}),
          items,
        }),
      });

      if (replacement) {
        setOutOfStock(null);
        setFeedback('Reemplazo enviado al mozo para confirmación.');
      } else {
        setCart([]);
        setCartOpen(false);
        setActiveTab('orders');
        setFeedback('Pedido enviado correctamente. Pendiente de confirmación del mozo.');
      }
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar el pedido');
    } finally {
      setSubmitting(false);
    }
  };

  const callWaiter = async (reason = 'Atención general') => {
    if (!data?.session) return;
    setCallingWaiter(true);
    setError(null);
    try {
      await apiFetch(`/public/qr/${qrCode}/attention`, {
        method: 'POST',
        sessionToken: data.session.sessionToken,
        body: JSON.stringify({ reason }),
      });
      setFeedback(`Llamado enviado (${reason}). Tu mozo ya fue notificado.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo llamar al mozo');
    } finally {
      setCallingWaiter(false);
    }
  };

  const requestBill = async (acknowledgePendingOrders = false) => {
    if (!data?.session) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{
        requiresConfirmation: boolean;
        pendingOrders: Array<{ orderNumber: number; status: string }>;
      }>(`/public/qr/${qrCode}/request-bill`, {
        method: 'POST',
        sessionToken: data.session.sessionToken,
        body: JSON.stringify({ acknowledgePendingOrders }),
      });
      if (res.requiresConfirmation) {
        setPendingBillWarning(res.pendingOrders);
      } else {
        setPendingBillWarning(null);
        setFeedback('Cuenta solicitada correctamente. Tu mozo se acercará en breve.');
        await loadData();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo pedir la cuenta');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md items-center justify-center px-4">
        <p className="text-sm text-[#9A989E]">Cargando tu mesa...</p>
      </main>
    );
  }

  if (error && !data) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md items-center justify-center px-4">
        <div className="rounded-3xl bg-[#18181B] p-6 text-center">
          <p className="text-sm font-medium text-[#F5F2EB]">{error}</p>
        </div>
      </main>
    );
  }

  if (!data) return null;

  const allProducts = data.menu.flatMap((c) => c.products);
  const featuredProduct =
    allProducts.find((p) => p.name.toLowerCase().includes('bife') && p.isAvailable) ??
    allProducts.find((p) => p.isAvailable) ??
    null;

  const filteredCategories = data.menu
    .filter((c) => activeCategoryId === 'ALL' || c.id === activeCategoryId)
    .map((c) => ({
      ...c,
      products: c.products.filter(
        (p) =>
          !searchQuery.trim() ||
          p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          (p.description ?? '').toLowerCase().includes(searchQuery.toLowerCase()),
      ),
    }))
    .filter((c) => c.products.length > 0);

  return (
    <div className="mx-auto min-h-screen max-w-md bg-[#0E0E10] pb-28">
      {/* Top Bar */}
      <header className="px-5 pt-6 pb-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-b from-[#D92B2B] to-[#9E1B1B] shadow-md shadow-[#C8232C]/30">
              <span className="font-display text-sm font-bold text-white">A</span>
            </div>
            <div>
              <p className="font-display text-sm font-bold tracking-[0.14em] text-[#F5F2EB]">
                ARGENTO
              </p>
              <p className="text-xs text-[#9A989E]">
                Mesa {data.table.number} · {data.table.sector.name}
              </p>
            </div>
          </div>

          <button
            onClick={() => setActiveTab('orders')}
            className="relative flex h-10 w-10 items-center justify-center rounded-full bg-[#18181B] text-[#F5F2EB]"
            aria-label="Ver estado de pedidos"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" />
            </svg>
            {data.session && data.session.orders.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#C8232C] text-[10px] font-bold text-white">
                {data.session.orders.length}
              </span>
            )}
          </button>
        </div>

        <div className="mt-5">
          <h1 className="text-2xl font-bold tracking-tight text-[#F5F2EB]">
            ¡Bienvenidos, Mesa {data.table.number}!
          </h1>
          <p className="mt-1 text-sm text-[#9A989E]">
            {data.session
              ? `Atiende ${data.session.assignedWaiter?.fullName ?? 'tu mozo'} · ${data.session.guestCount} comensales`
              : 'Parrilla & Restaurante · El fuego nos reúne'}
          </p>
        </div>
      </header>

      {!data.session ? (
        <section className="mx-5 mt-4 rounded-3xl bg-[#18181B] p-7 text-center">
          <h2 className="text-lg font-bold text-[#F5F2EB]">
            Mesa aún no habilitada
          </h2>
          <p className="mt-2 text-sm text-[#9A989E]">
            Avisale a tu mozo para abrir la Mesa {data.table.number} y empezar a
            pedir desde tu celular sin esperas.
          </p>
          <button
            onClick={loadData}
            className="mt-5 w-full rounded-2xl bg-gradient-to-r from-[#D92B2B] to-[#B91C1C] py-3 text-sm font-semibold text-white"
          >
            Actualizar estado
          </button>
        </section>
      ) : (
        <div className="px-5">
          {/* Out of Stock Alert */}
          {outOfStock && (
            <section className="mb-5 rounded-3xl border border-[#C8232C]/50 bg-[#18181B] p-5">
              <p className="text-sm font-bold text-[#F87171]">
                Novedad sobre tu pedido
              </p>
              <p className="mt-1 text-sm text-[#F5F2EB]">
                {outOfStock.productName} se encuentra agotado y fue descontado de
                tu cuenta.
              </p>
              {outOfStock.alternatives.length > 0 && (
                <div className="mt-4 space-y-2">
                  <p className="text-xs text-[#9A989E]">
                    Elegí otro plato de reemplazo:
                  </p>
                  {outOfStock.alternatives.map((alt) => (
                    <div
                      key={alt.id}
                      className="flex items-center justify-between rounded-2xl bg-[#222227] px-3.5 py-2.5"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#F5F2EB]">
                          {alt.name}
                        </p>
                        <p className="text-xs font-semibold text-[#C89B54]">
                          {formatArs(alt.priceCents)}
                        </p>
                      </div>
                      <button
                        disabled={submitting}
                        onClick={() =>
                          submitOrder({
                            productId: alt.id,
                            replacesOrderItemId: outOfStock.orderItemId,
                          })
                        }
                        className="rounded-xl bg-[#C8232C] px-3.5 py-1.5 text-xs font-semibold text-white"
                      >
                        Elegir
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <button
                onClick={() => setOutOfStock(null)}
                className="mt-3 text-xs text-[#9A989E] underline"
              >
                Cerrar aviso
              </button>
            </section>
          )}

          {feedback && (
            <div className="mb-4 rounded-2xl bg-emerald-950/60 px-4 py-3 text-xs font-medium text-emerald-300">
              {feedback}
            </div>
          )}
          {error && (
            <div className="mb-4 rounded-2xl bg-[#C8232C]/20 px-4 py-3 text-xs font-medium text-red-300">
              {error}
            </div>
          )}

          {/* TAB 1: CARTA */}
          {activeTab === 'menu' && (
            <div className="space-y-6">
              {/* Search Bar */}
              <div className="relative">
                <svg
                  className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#9A989E]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0Z" />
                </svg>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar cortes, minutas, bebidas..."
                  className="w-full rounded-2xl bg-[#18181B] py-3.5 pr-4 pl-11 text-sm text-[#F5F2EB] placeholder:text-[#9A989E] focus:ring-1 focus:ring-[#C8232C] focus:outline-none"
                />
              </div>

              {/* Visual Category Tiles */}
              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#F5F2EB]">
                    Categorías
                  </h2>
                  <button
                    onClick={() => setActiveCategoryId('ALL')}
                    className="text-xs font-semibold text-[#C8232C]"
                  >
                    Ver todo
                  </button>
                </div>
                <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
                  <button
                    onClick={() => setActiveCategoryId('ALL')}
                    className={`flex h-24 w-24 shrink-0 flex-col items-start justify-between rounded-2xl p-3 text-left transition-transform active:scale-95 ${
                      activeCategoryId === 'ALL'
                        ? 'bg-gradient-to-b from-[#D92B2B] to-[#9E1B1B] text-white shadow-lg shadow-[#C8232C]/25'
                        : 'bg-[#18181B] text-[#F5F2EB]'
                    }`}
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15">
                      <Flame className="h-4 w-4 text-white" />
                    </span>
                    <span className="text-xs font-semibold leading-tight">
                      Todo el menú
                    </span>
                  </button>

                  {data.menu.map((cat) => {
                    const active = activeCategoryId === cat.id;
                    return (
                      <button
                        key={cat.id}
                        onClick={() => setActiveCategoryId(cat.id)}
                        className={`relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl text-left transition-transform active:scale-95 ${
                          active
                            ? 'ring-2 ring-[#C8232C]'
                            : 'bg-[#18181B]'
                        }`}
                      >
                        <img
                          src={resolveCategoryImage(cat.name)}
                          alt={cat.name}
                          className="h-full w-full object-cover opacity-70"
                        />
                        <div
                          className={`absolute inset-0 ${
                            active
                              ? 'bg-gradient-to-t from-[#9E1B1B]/95 via-[#9E1B1B]/40 to-transparent'
                              : 'bg-gradient-to-t from-black/90 via-black/35 to-transparent'
                          }`}
                        />
                        <span className="absolute right-2.5 bottom-2.5 left-2.5 text-xs font-semibold leading-tight text-white">
                          {cat.name.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Featured Steak Hero Card */}
              {featuredProduct && !searchQuery && activeCategoryId === 'ALL' && (
                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-base font-bold text-[#F5F2EB]">
                      Recomendado de la parrilla
                    </h2>
                    <span className="text-xs font-semibold text-[#C89B54]">
                      Fuego vivo
                    </span>
                  </div>
                  <div
                    onClick={() => openProductDetail(featuredProduct)}
                    className="relative h-56 cursor-pointer overflow-hidden rounded-3xl bg-[#18181B] shadow-xl"
                  >
                    <img
                      src={resolveProductImage(featuredProduct)}
                      alt={featuredProduct.name}
                      className="h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0E0E10] via-[#0E0E10]/35 to-transparent" />
                    <span className="absolute top-3.5 left-3.5 rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-[#F5F2EB] backdrop-blur-md">
                      Corte destacado
                    </span>
                    <div className="absolute right-4 bottom-4 left-4">
                      <h3 className="text-lg font-bold text-white">
                        {featuredProduct.name}
                      </h3>
                      <div className="mt-1.5 flex items-center justify-between text-xs text-[#D4D4D8]">
                        <span>{featuredProduct.prepStation.name} · ARGENTO</span>
                        <span className="rounded-full bg-[#C8232C] px-3 py-1 text-xs font-bold text-white">
                          {formatArs(featuredProduct.priceCents)}
                        </span>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* Dish List */}
              <section className="space-y-6">
                {filteredCategories.map((cat) => (
                  <div key={cat.id}>
                    <h2 className="mb-3 text-sm font-bold text-[#F5F2EB]">
                      {cat.name}
                    </h2>
                    <div className="space-y-3">
                      {cat.products.map((product) => (
                        <div
                          key={product.id}
                          onClick={() => openProductDetail(product)}
                          className={`flex cursor-pointer items-center gap-3.5 rounded-2xl bg-[#18181B] p-3 transition-colors hover:bg-[#222227] ${
                            !product.isAvailable ? 'opacity-45' : ''
                          }`}
                        >
                          <img
                            src={resolveProductImage(product)}
                            alt={product.name}
                            className="h-20 w-20 shrink-0 rounded-xl object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-[#F5F2EB]">
                              {product.name}
                            </p>
                            {product.description && (
                              <p className="mt-0.5 line-clamp-2 text-xs text-[#9A989E]">
                                {product.description}
                              </p>
                            )}
                            <div className="mt-2 flex items-center justify-between">
                              <span className="text-sm font-bold text-[#C89B54]">
                                {formatArs(product.priceCents)}
                              </span>
                              {product.isAvailable ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    quickAdd(product);
                                  }}
                                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#C8232C] text-base font-bold text-white hover:bg-[#DC2626]"
                                  aria-label={`Agregar ${product.name}`}
                                >
                                  +
                                </button>
                              ) : (
                                <span className="rounded-lg bg-[#222227] px-2 py-1 text-[11px] font-medium text-[#9A989E]">
                                  Agotado
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            </div>
          )}

          {/* TAB 2: MIS PEDIDOS */}
          {activeTab === 'orders' && (
            <section className="space-y-3">
              <h2 className="text-base font-bold text-[#F5F2EB]">
                Pedidos de la Mesa {data.table.number}
              </h2>
              {data.session.orders.length === 0 ? (
                <div className="rounded-3xl bg-[#18181B] p-6 text-center text-sm text-[#9A989E]">
                  Todavía no enviaste pedidos en esta mesa.
                </div>
              ) : (
                data.session.orders.map((ord) => (
                  <div
                    key={ord.id}
                    className="rounded-2xl bg-[#18181B] p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-[#F5F2EB]">
                        Pedido #{String(ord.orderNumber).padStart(3, '0')}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          ord.status === 'DELIVERED'
                            ? 'bg-emerald-950 text-emerald-400'
                            : ord.status === 'REJECTED' || ord.status === 'CANCELED'
                              ? 'bg-[#C8232C]/20 text-red-400'
                              : 'bg-[#C8232C]/15 text-[#F87171]'
                        }`}
                      >
                        {ORDER_STATUS_LABEL[ord.status] ?? ord.status}
                      </span>
                    </div>
                    <ul className="mt-3 space-y-1.5 text-xs text-[#9A989E]">
                      {ord.items.map((item) => (
                        <li
                          key={item.id}
                          className={`flex justify-between ${
                            item.status === 'CANCELED' ? 'line-through opacity-50' : ''
                          }`}
                        >
                          <span>
                            {item.quantity} × {item.productNameSnapshot}
                            {item.notes ? ` (${item.notes})` : ''}
                          </span>
                          <span className="font-semibold text-[#F5F2EB]">
                            {formatArs(item.unitPriceCents * item.quantity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {ord.rejectionReason && (
                      <p className="mt-2 text-xs text-red-400">
                        Motivo: {ord.rejectionReason}
                      </p>
                    )}
                  </div>
                ))
              )}
            </section>
          )}

          {/* TAB 3: LLAMAR AL MOZO */}
          {activeTab === 'waiter' && (
            <section className="space-y-4">
              <div className="rounded-3xl bg-[#18181B] p-5">
                <h2 className="text-base font-bold text-[#F5F2EB]">
                  Llamar a {data.session.assignedWaiter?.fullName ?? 'tu mozo'}
                </h2>
                <p className="mt-1 text-xs text-[#9A989E]">
                  Elegí el motivo para que venga preparado directo a la Mesa{' '}
                  {data.table.number}.
                </p>

                {data.session.attentionRequests?.[0] && (
                  <div className="mt-4 rounded-2xl bg-[#C8232C]/15 px-4 py-3 text-xs font-semibold text-[#F87171]">
                    {data.session.attentionRequests[0].status === 'ACKNOWLEDGED'
                      ? 'Tu mozo confirmó el llamado y ya va en camino.'
                      : `Solicitud activa: ${data.session.attentionRequests[0].reason || 'Atención general'}`}
                  </div>
                )}

                <div className="mt-4 space-y-2.5">
                  {CALL_REASONS.map((reason) => (
                    <button
                      key={reason}
                      disabled={callingWaiter}
                      onClick={() => callWaiter(reason)}
                      className="flex w-full items-center justify-between rounded-2xl bg-[#222227] px-4 py-3.5 text-sm font-medium text-[#F5F2EB] transition-colors hover:bg-[#C8232C] disabled:opacity-50"
                    >
                      <span>{reason}</span>
                      <span className="text-xs opacity-70">Enviar →</span>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* TAB 4: CUENTA */}
          {activeTab === 'bill' && (
            <section className="space-y-4">
              <div className="rounded-3xl bg-[#18181B] p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#F5F2EB]">
                    Cuenta de Mesa {data.table.number}
                  </h2>
                  <span className="rounded-full bg-[#222227] px-3 py-1 text-xs font-semibold text-[#C89B54]">
                    {BILL_STATUS_LABEL[data.session.bill?.status ?? 'OPEN']}
                  </span>
                </div>

                <div className="mt-5 flex items-baseline justify-between border-y border-[#27272C] py-4">
                  <span className="text-sm text-[#9A989E]">
                    Total confirmado
                  </span>
                  <span className="text-3xl font-bold text-[#F5F2EB]">
                    {formatArs(data.session.bill?.totalCents ?? 0)}
                  </span>
                </div>

                {pendingBillWarning && (
                  <div className="mt-4 rounded-2xl bg-[#222227] p-4">
                    <p className="text-xs font-bold text-[#F87171]">
                      Tenés {pendingBillWarning.length} pedido(s) aún en curso
                    </p>
                    <p className="mt-1 text-xs text-[#9A989E]">
                      ¿Querés pedir la cuenta de todos modos?
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        disabled={submitting}
                        onClick={() => requestBill(true)}
                        className="flex-1 rounded-xl bg-[#C8232C] py-2 text-xs font-bold text-white"
                      >
                        Sí, pedir cuenta
                      </button>
                      <button
                        onClick={() => setPendingBillWarning(null)}
                        className="flex-1 rounded-xl bg-[#18181B] py-2 text-xs text-[#9A989E]"
                      >
                        Esperar
                      </button>
                    </div>
                  </div>
                )}

                <button
                  disabled={
                    submitting ||
                    data.session.bill?.status === 'BILL_REQUESTED' ||
                    data.session.bill?.status === 'BILL_PRESENTED' ||
                    data.session.bill?.status === 'PAID'
                  }
                  onClick={() => requestBill(false)}
                  className="mt-5 w-full rounded-2xl bg-gradient-to-r from-[#D92B2B] to-[#B91C1C] py-3.5 text-sm font-bold text-white shadow-lg shadow-[#C8232C]/25 disabled:opacity-50"
                >
                  {data.session.bill && data.session.bill.status !== 'OPEN'
                    ? BILL_STATUS_LABEL[data.session.bill.status]
                    : 'Pedir la cuenta'}
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Dish Detail Bottom Sheet */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm"
          onClick={() => setSelectedProduct(null)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-t-3xl bg-[#18181B]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-56 w-full">
              <img
                src={resolveProductImage(selectedProduct)}
                alt={selectedProduct.name}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#18181B] via-transparent to-black/30" />
              <button
                onClick={() => setSelectedProduct(null)}
                className="absolute top-4 left-4 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-sm text-white backdrop-blur-md"
              >
                ✕
              </button>
            </div>

            <div className="px-5 pb-6">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-xl font-bold text-[#F5F2EB]">
                  {selectedProduct.name}
                </h3>
                <span className="text-lg font-bold text-[#C89B54]">
                  {formatArs(selectedProduct.priceCents)}
                </span>
              </div>
              {selectedProduct.description && (
                <p className="mt-1.5 text-sm text-[#9A989E]">
                  {selectedProduct.description}
                </p>
              )}

              {selectedProduct.prepStation.type !== 'BAR' && (
                <div className="mt-4">
                  <p className="mb-2 text-xs font-semibold text-[#9A989E]">
                    Punto de cocción (opcional)
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {COOKING_POINTS.map((pt) => (
                      <button
                        key={pt}
                        type="button"
                        onClick={() =>
                          setDetailCookingPoint(detailCookingPoint === pt ? '' : pt)
                        }
                        className={`rounded-xl py-2 text-xs font-semibold transition-colors ${
                          detailCookingPoint === pt
                            ? 'bg-[#C8232C] text-white'
                            : 'bg-[#222227] text-[#9A989E]'
                        }`}
                      >
                        {pt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-4">
                <input
                  type="text"
                  value={detailNotes}
                  onChange={(e) => setDetailNotes(e.target.value)}
                  placeholder="Observaciones (ej. sin sal, sin limón, con hielo...)"
                  className="w-full rounded-2xl bg-[#222227] px-4 py-3 text-xs text-[#F5F2EB] placeholder:text-[#9A989E] focus:ring-1 focus:ring-[#C8232C] focus:outline-none"
                />
              </div>

              <div className="mt-5 flex items-center gap-3">
                <div className="flex items-center gap-3 rounded-2xl bg-[#222227] px-3 py-2.5">
                  <button
                    onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                    className="h-7 w-7 rounded-lg bg-[#18181B] text-sm font-bold text-white"
                  >
                    -
                  </button>
                  <span className="w-5 text-center text-sm font-bold text-white">
                    {detailQty}
                  </span>
                  <button
                    onClick={() => setDetailQty((q) => q + 1)}
                    className="h-7 w-7 rounded-lg bg-[#18181B] text-sm font-bold text-white"
                  >
                    +
                  </button>
                </div>

                <button
                  onClick={addFromDetail}
                  className="flex-1 rounded-2xl bg-gradient-to-r from-[#D92B2B] to-[#B91C1C] py-3.5 text-sm font-bold text-white shadow-lg shadow-[#C8232C]/25"
                >
                  Agregar · {formatArs(selectedProduct.priceCents * detailQty)}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cart Drawer Sheet */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm"
          onClick={() => setCartOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-[#18181B] p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-lg font-bold text-[#F5F2EB]">
                Tu pedido · Mesa {data.table.number}
              </h3>
              <button
                onClick={() => setCartOpen(false)}
                className="text-sm text-[#9A989E]"
              >
                Cerrar
              </button>
            </div>

            {cart.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#9A989E]">
                Tu carrito está vacío. Elegí platos desde la carta.
              </p>
            ) : (
              <>
                <div className="max-h-72 space-y-2.5 overflow-y-auto py-2">
                  {cart.map((entry, idx) => (
                    <div
                      key={`${entry.product.id}-${idx}`}
                      className="flex items-center justify-between gap-3 rounded-2xl bg-[#222227] p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#F5F2EB]">
                          {entry.product.name}
                        </p>
                        {entry.notes && (
                          <p className="text-xs text-[#9A989E]">{entry.notes}</p>
                        )}
                        <p className="mt-0.5 text-xs font-bold text-[#C89B54]">
                          {formatArs(entry.product.priceCents * entry.quantity)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => updateCartQty(idx, -1)}
                          className="h-7 w-7 rounded-lg bg-[#18181B] text-xs font-bold text-white"
                        >
                          -
                        </button>
                        <span className="w-4 text-center text-xs font-bold text-white">
                          {entry.quantity}
                        </span>
                        <button
                          onClick={() => updateCartQty(idx, 1)}
                          className="h-7 w-7 rounded-lg bg-[#18181B] text-xs font-bold text-white"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#27272C] pt-3">
                  <span className="text-sm text-[#9A989E]">Total del pedido</span>
                  <span className="text-xl font-bold text-[#F5F2EB]">
                    {formatArs(cartTotalCents)}
                  </span>
                </div>

                {data.session?.requiresPin && (
                  <div className="mt-4">
                    <label className="mb-1.5 block text-xs font-medium text-[#9A989E]">
                      PIN de seguridad de la mesa (4 dígitos)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={sessionPin}
                      onChange={(e) =>
                        setSessionPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder="Ej. 4821"
                      className="w-full rounded-2xl bg-[#222227] px-4 py-3 text-center text-base font-bold tracking-[0.35em] text-[#F5F2EB] placeholder:tracking-normal placeholder:font-normal placeholder:text-[#9A989E] focus:ring-1 focus:ring-[#C8232C] focus:outline-none"
                    />
                  </div>
                )}

                <button
                  disabled={submitting}
                  onClick={() => submitOrder()}
                  className="mt-4 w-full rounded-2xl bg-gradient-to-r from-[#D92B2B] to-[#B91C1C] py-3.5 text-sm font-bold text-white shadow-lg shadow-[#C8232C]/25 disabled:opacity-50"
                >
                  {submitting ? 'Enviando pedido...' : 'Confirmar pedido'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Floating Bottom Navigation Bar */}
      {data.session && (
        <nav className="fixed right-0 bottom-0 left-0 z-40 mx-auto max-w-md border-t border-[#27272C] bg-[#141417]/95 px-4 pt-2 pb-4 backdrop-blur-md">
          <div className="grid grid-cols-5 items-center">
            <button
              onClick={() => setActiveTab('menu')}
              className={`flex flex-col items-center gap-1 text-[11px] font-medium ${
                activeTab === 'menu' ? 'text-[#C8232C]' : 'text-[#9A989E]'
              }`}
            >
              <UtensilsCrossed className="h-5 w-5" />
              <span>Carta</span>
            </button>
            <button
              onClick={() => setActiveTab('orders')}
              className={`flex flex-col items-center gap-1 text-[11px] font-medium ${
                activeTab === 'orders' ? 'text-[#C8232C]' : 'text-[#9A989E]'
              }`}
            >
              <ReceiptText className="h-5 w-5" />
              <span>Pedidos</span>
            </button>

            <div className="flex justify-center">
              <button
                onClick={() => setCartOpen(true)}
                className="relative -mt-7 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-b from-[#D92B2B] to-[#9E1B1B] text-white shadow-lg shadow-[#C8232C]/40 transition-transform active:scale-95"
                aria-label="Abrir carrito"
              >
                <ShoppingBag className="h-6 w-6" />
                {cartItemCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#C89B54] text-[11px] font-bold text-[#0E0E10]">
                    {cartItemCount}
                  </span>
                )}
              </button>
            </div>

            <button
              onClick={() => setActiveTab('waiter')}
              className={`flex flex-col items-center gap-1 text-[11px] font-medium ${
                activeTab === 'waiter' ? 'text-[#C8232C]' : 'text-[#9A989E]'
              }`}
            >
              <BellRing className="h-5 w-5" />
              <span>Mozo</span>
            </button>
            <button
              onClick={() => setActiveTab('bill')}
              className={`flex flex-col items-center gap-1 text-[11px] font-medium ${
                activeTab === 'bill' ? 'text-[#C8232C]' : 'text-[#9A989E]'
              }`}
            >
              <CreditCard className="h-5 w-5" />
              <span>Cuenta</span>
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
