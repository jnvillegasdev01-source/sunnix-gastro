'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Clock,
  Copy,
  CreditCard,
  DollarSign,
  ExternalLink,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Settings2,
  Timer,
  TrendingUp,
  UserPlus,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { PortalShell } from '@/components/PortalShell';
import { StaffLoginCard, StaffSession } from '@/components/StaffLoginCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  apiFetch,
  formatArs,
  MENU_BASE,
  PAYMENT_METHOD_LABEL,
} from '@/lib/api';

interface ProductItem {
  id: string;
  name: string;
  priceCents: number;
  isAvailable: boolean;
  prepStation: { id: string; name: string };
}

interface AdminBootstrap {
  branch: { id: string; name: string };
  sectors: Array<{ id: string; name: string }>;
  stations: Array<{ id: string; name: string; type: string }>;
  tables: Array<{
    id: string;
    number: string;
    capacity: number;
    qrCode: string;
    sector: { name: string };
  }>;
  categories: Array<{
    id: string;
    name: string;
    products: ProductItem[];
  }>;
  staff: Array<{
    id: string;
    email: string;
    fullName: string;
    role: string;
  }>;
  slaConfig: {
    orderAcceptMaxSec: number;
    kitchenPrepMaxSec: number;
    barPrepMaxSec: number;
    pickupMaxSec: number;
    attentionCallMaxSec: number;
    billDeliveryMaxSec: number;
    billPaymentMaxSec: number;
  } | null;
}

interface ReportsDashboard {
  salesTodayCents: number;
  collectedTodayCents: number;
  pendingCollectionCents: number;
  guestsServedToday: number;
  averageTicketCents: number;
  averagePrepMinutes: number;
  qrOrderPercentage: number;
  occupancyPercentage: number;
  paymentBreakdown: Array<{ method: string; amountCents: number }>;
  topProducts: Array<{ name: string; quantity: number; revenueCents: number }>;
  hourlySales?: Array<{ hour: string; salesCents: number }>;
}

const STORAGE_KEY = 'sunnix_admin_session';

const SAMPLE_HOURLY_SALES = [
  { hour: '12 h', sales: 180000 },
  { hour: '13 h', sales: 350000 },
  { hour: '14 h', sales: 220000 },
  { hour: '15 h', sales: 95000 },
  { hour: '20 h', sales: 280000 },
  { hour: '21 h', sales: 450000 },
  { hour: '22 h', sales: 615000 },
  { hour: '23 h', sales: 295000 },
];

const SAMPLE_PAYMENTS = [
  { name: 'Tarjetas', value: 50, color: '#C8232C' },
  { name: 'Efectivo', value: 25, color: '#C89B54' },
  { name: 'Transferencias', value: 20, color: '#10B981' },
  { name: 'Billeteras', value: 5, color: '#3B82F6' },
];

const PIE_COLORS = ['#C8232C', '#C89B54', '#10B981', '#3B82F6', '#8B5CF6'];

export default function AdminPortalPage() {
  const [session, setSession] = useState<StaffSession | null>(null);
  const [tab, setTab] = useState<'dashboard' | 'menu' | 'tables' | 'staff' | 'sla'>(
    'dashboard',
  );
  const [bootstrap, setBootstrap] = useState<AdminBootstrap | null>(null);
  const [dashboard, setDashboard] = useState<ReportsDashboard | null>(null);
  const [search, setSearch] = useState('');

  // Dialogs
  const [productDialogOpen, setProductDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [editPriceArs, setEditPriceArs] = useState('');
  const [tableDialogOpen, setTableDialogOpen] = useState(false);
  const [qrPreviewTable, setQrPreviewTable] = useState<{
    number: string;
    qrCode: string;
    sector: { name: string };
  } | null>(null);
  const [staffDialogOpen, setStaffDialogOpen] = useState(false);

  // Forms
  const [staffFullName, setStaffFullName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState('WAITER');
  const [staffKdsPin, setStaffKdsPin] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodCategoryId, setProdCategoryId] = useState('');
  const [prodStationId, setProdStationId] = useState('');

  const [tableNumber, setTableNumber] = useState('');
  const [tableCapacity, setTableCapacity] = useState('4');
  const [tableSectorId, setTableSectorId] = useState('');

  const [slaForm, setSlaForm] = useState({
    orderAcceptMaxSec: 180,
    kitchenPrepMaxSec: 1500,
    barPrepMaxSec: 420,
    pickupMaxSec: 180,
    attentionCallMaxSec: 300,
    billDeliveryMaxSec: 300,
    billPaymentMaxSec: 600,
  });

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

  const loadAll = useCallback(async () => {
    if (!session) return;
    try {
      const [b, d] = await Promise.all([
        apiFetch<AdminBootstrap>('/admin/bootstrap', {
          token: session.accessToken,
        }),
        apiFetch<ReportsDashboard>('/reports/dashboard', {
          token: session.accessToken,
        }),
      ]);
      setBootstrap(b);
      setDashboard(d);
      if (b.categories[0] && !prodCategoryId) setProdCategoryId(b.categories[0].id);
      if (b.stations[0] && !prodStationId) setProdStationId(b.stations[0].id);
      if (b.sectors[0] && !tableSectorId) setTableSectorId(b.sectors[0].id);
      if (b.slaConfig) setSlaForm(b.slaConfig);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al cargar panel');
    }
  }, [session, prodCategoryId, prodStationId, tableSectorId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      await apiFetch('/admin/products', {
        method: 'POST',
        token: session.accessToken,
        body: JSON.stringify({
          categoryId: prodCategoryId,
          prepStationId: prodStationId,
          name: prodName,
          priceCents: Math.round(Number(prodPrice) * 100),
          isAvailable: true,
        }),
      });
      setProdName('');
      setProdPrice('');
      setProductDialogOpen(false);
      toast.success('Producto agregado a la carta');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al crear producto');
    }
  };

  const handleUpdatePrice = async (e: FormEvent) => {
    e.preventDefault();
    if (!session || !editingProduct) return;
    try {
      await apiFetch(`/admin/products/${editingProduct.id}`, {
        method: 'PATCH',
        token: session.accessToken,
        body: JSON.stringify({
          priceCents: Math.round(Number(editPriceArs) * 100),
        }),
      });
      setEditingProduct(null);
      toast.success('Precio actualizado (pedidos previos conservan su precio)');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al actualizar precio');
    }
  };

  const toggleAvailability = async (product: ProductItem, next: boolean) => {
    if (!session) return;
    try {
      await apiFetch(`/catalog/products/${product.id}/availability`, {
        method: 'PATCH',
        token: session.accessToken,
        body: JSON.stringify({ isAvailable: next }),
      });
      toast.success(
        `${product.name}: ${next ? 'Disponible en carta' : 'Marcado como agotado'}`,
      );
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al cambiar stock');
    }
  };

  const handleCreateTable = async (e: FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      await apiFetch('/admin/tables', {
        method: 'POST',
        token: session.accessToken,
        body: JSON.stringify({
          sectorId: tableSectorId,
          number: tableNumber,
          capacity: Number(tableCapacity) || 4,
        }),
      });
      setTableNumber('');
      setTableDialogOpen(false);
      toast.success('Mesa creada con código QR único');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al crear mesa');
    }
  };

  const handleSaveSla = async (e: FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      await apiFetch('/admin/sla-config', {
        method: 'PATCH',
        token: session.accessToken,
        body: JSON.stringify(slaForm),
      });
      toast.success('Umbrales de alertas SLA guardados');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al guardar alertas');
    }
  };

  const handleCreateStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      await apiFetch('/admin/staff', {
        method: 'POST',
        token: session.accessToken,
        body: JSON.stringify({
          fullName: staffFullName,
          email: staffEmail,
          password: staffPassword,
          role: staffRole,
          ...(staffKdsPin.trim() ? { kdsPin: staffKdsPin.trim() } : {}),
        }),
      });
      setStaffFullName('');
      setStaffEmail('');
      setStaffPassword('');
      setStaffKdsPin('');
      setStaffDialogOpen(false);
      toast.success('Usuario creado correctamente');
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al crear usuario');
    }
  };

  if (!session) {
    return (
      <StaffLoginCard
        title="07 · Administración"
        defaultEmail="admin@argento.com"
        onAuthenticated={handleAuth}
      />
    );
  }

  const allFlatProducts =
    bootstrap?.categories.flatMap((c) =>
      c.products.map((p) => ({ ...p, categoryName: c.name })),
    ) ?? [];
  const filteredProducts = allFlatProducts.filter(
    (p) =>
      !search.trim() ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.categoryName.toLowerCase().includes(search.toLowerCase()),
  );

  const hasLiveHourly = (dashboard?.hourlySales?.length ?? 0) > 0;
  const hourlyData = hasLiveHourly
    ? dashboard!.hourlySales!.map((h) => ({
        hour: h.hour,
        sales: Math.round(h.salesCents / 100),
      }))
    : SAMPLE_HOURLY_SALES;

  const hasLivePayments = (dashboard?.paymentBreakdown.length ?? 0) > 0;
  const pieData = hasLivePayments
    ? dashboard!.paymentBreakdown.map((p, idx) => ({
        name: PAYMENT_METHOD_LABEL[p.method] ?? p.method,
        value: Math.round(p.amountCents / 100),
        color: PIE_COLORS[idx % PIE_COLORS.length],
      }))
    : SAMPLE_PAYMENTS;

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
      searchPlaceholder="Buscar en carta o mesas..."
    >
      {/* Header + Shadcn Tabs */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#F5F2EB]">
            {bootstrap?.branch.name ?? 'ARGENTO · Casa Central'}
          </h1>
          <p className="mt-0.5 text-xs text-[#9A989E]">
            Panel gerencial, carta digital, mesas QR y alertas SLA
          </p>
        </div>

        <TabsList>
          <TabsTrigger
            active={tab === 'dashboard'}
            onClick={() => setTab('dashboard')}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Resumen
          </TabsTrigger>
          <TabsTrigger active={tab === 'menu'} onClick={() => setTab('menu')}>
            <UtensilsCrossed className="h-3.5 w-3.5" />
            Carta ({allFlatProducts.length})
          </TabsTrigger>
          <TabsTrigger
            active={tab === 'tables'}
            onClick={() => setTab('tables')}
          >
            <QrCode className="h-3.5 w-3.5" />
            Mesas ({bootstrap?.tables.length ?? 0})
          </TabsTrigger>
          <TabsTrigger active={tab === 'staff'} onClick={() => setTab('staff')}>
            <Users className="h-3.5 w-3.5" />
            Personal ({bootstrap?.staff.length ?? 0})
          </TabsTrigger>
          <TabsTrigger active={tab === 'sla'} onClick={() => setTab('sla')}>
            <Settings2 className="h-3.5 w-3.5" />
            Alertas SLA
          </TabsTrigger>
        </TabsList>
      </div>

      {/* TAB 1: DASHBOARD COMERCIAL */}
      {tab === 'dashboard' && dashboard && (
        <div className="space-y-6">
          {/* 8 KPI Cards with lucide icons */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: 'Ventas del día',
                value: formatArs(dashboard.salesTodayCents),
                icon: DollarSign,
                highlight: true,
              },
              {
                label: 'Total cobrado',
                value: formatArs(dashboard.collectedTodayCents),
                icon: CreditCard,
              },
              {
                label: 'Pendiente de cobro',
                value: formatArs(dashboard.pendingCollectionCents),
                icon: Receipt,
              },
              {
                label: 'Comensales atendidos',
                value: String(dashboard.guestsServedToday),
                icon: Users,
              },
              {
                label: 'Ticket promedio',
                value: formatArs(dashboard.averageTicketCents),
                icon: TrendingUp,
              },
              {
                label: 'Preparación promedio',
                value: `${dashboard.averagePrepMinutes} min`,
                icon: Timer,
              },
              {
                label: 'Pedidos por QR',
                value: `${dashboard.qrOrderPercentage}%`,
                icon: QrCode,
              },
              {
                label: 'Ocupación actual',
                value: `${dashboard.occupancyPercentage}%`,
                icon: Clock,
              },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <Card
                  key={kpi.label}
                  className={
                    kpi.highlight
                      ? 'border-[#C8232C]/60 bg-gradient-to-br from-[#C8232C]/15 to-[#18181C] p-5'
                      : 'p-5'
                  }
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#9A989E]">
                      {kpi.label}
                    </span>
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                        kpi.highlight
                          ? 'bg-[#C8232C] text-white'
                          : 'bg-[#212127] text-[#C89B54]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                  <p className="mt-3 text-2xl font-bold text-[#F5F2EB]">
                    {kpi.value}
                  </p>
                </Card>
              );
            })}
          </section>

          {/* Interactive Charts Row */}
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Bar Chart: Ventas por horario */}
            <Card className="p-5 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-[#F5F2EB]">
                    Distribución de ventas por horario
                  </h2>
                  <p className="text-xs text-[#9A989E]">
                    Franjas pico de almuerzo y cena
                  </p>
                </div>
                <Badge variant={hasLiveHourly ? 'success' : 'gold'}>
                  {hasLiveHourly ? 'En vivo' : 'Demo'}
                </Badge>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hourlyData}>
                    <XAxis
                      dataKey="hour"
                      stroke="#9A989E"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#9A989E"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(v) => `$${Math.round(v / 1000)}k`}
                    />
                    <Tooltip
                      cursor={{ fill: '#212127' }}
                      contentStyle={{
                        backgroundColor: '#141417',
                        borderColor: '#27272E',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: '#F5F2EB',
                      }}
                      formatter={(val) => [
                        `$${Number(val ?? 0).toLocaleString('es-AR')}`,
                        'Ventas',
                      ]}
                    />
                    <Bar
                      dataKey="sales"
                      fill="#C8232C"
                      radius={[8, 8, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* Donut Chart: Cobros por medio de pago */}
            <Card className="p-5 lg:col-span-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-[#F5F2EB]">
                    Cobros por medio de pago
                  </h2>
                  <p className="text-xs text-[#9A989E]">
                    {hasLivePayments
                      ? 'Datos en vivo de hoy'
                      : 'Vista previa (sin cobros hoy)'}
                  </p>
                </div>
                <Badge variant={hasLivePayments ? 'success' : 'gold'}>
                  {hasLivePayments ? 'En vivo' : 'Demo'}
                </Badge>
              </div>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={80}
                      paddingAngle={3}
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141417',
                        borderColor: '#27272E',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap justify-center gap-3 text-xs">
                {pieData.map((item) => (
                  <div key={item.name} className="flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-[#9A989E]">{item.name}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: CARTA Y PRECIOS (Shadcn Table + Live Switch + Modal) */}
      {tab === 'menu' && bootstrap && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#27272E] p-5">
            <div>
              <h2 className="text-sm font-bold text-[#F5F2EB]">
                Carta digital de ARGENTO
              </h2>
              <p className="text-xs text-[#9A989E]">
                Los cambios de disponibilidad se reflejan al instante en todas
                las mesas QR.
              </p>
            </div>
            <Button onClick={() => setProductDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Nuevo producto
            </Button>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Producto</TableHead>
                <TableHead>Categoría</TableHead>
                <TableHead>Sector KDS</TableHead>
                <TableHead>Precio</TableHead>
                <TableHead>Disponible</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredProducts.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-semibold">{p.name}</TableCell>
                  <TableCell>
                    <Badge variant="muted">{p.categoryName}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="gold">{p.prepStation.name}</Badge>
                  </TableCell>
                  <TableCell className="font-bold text-[#C89B54]">
                    {formatArs(p.priceCents)}
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={p.isAvailable}
                      onCheckedChange={(v) => toggleAvailability(p, v)}
                      ariaLabel={`Disponibilidad de ${p.name}`}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingProduct(p);
                        setEditPriceArs(String(Math.round(p.priceCents / 100)));
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Precio
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* TAB 3: MESAS Y QR */}
      {tab === 'tables' && bootstrap && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#F5F2EB]">
              Mesas configuradas ({bootstrap.tables.length})
            </h2>
            <Button onClick={() => setTableDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              Nueva mesa
            </Button>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {bootstrap.tables.map((t) => {
              const qrUrl = `${MENU_BASE}/m/${t.qrCode}`;
              return (
                <Card key={t.id} className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-base font-bold text-[#F5F2EB]">
                      Mesa {t.number}
                    </span>
                    <Badge variant="muted">Cap. {t.capacity}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-[#9A989E]">
                    {t.sector.name} · {t.qrCode}
                  </p>
                  <div className="mt-4 flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => setQrPreviewTable(t)}
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Ver QR
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        navigator.clipboard.writeText(qrUrl);
                        toast.success(`Link QR de Mesa ${t.number} copiado`);
                      }}
                      aria-label={`Copiar link QR de Mesa ${t.number}`}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <a
                      href={qrUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#C8232C] px-3 text-xs font-semibold text-white hover:bg-[#DC2626]"
                    >
                      Abrir
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: PERSONAL Y ROLES */}
      {tab === 'staff' && bootstrap && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#27272E] p-5">
            <div>
              <h2 className="text-sm font-bold text-[#F5F2EB]">
                Personal y roles ({bootstrap.staff.length})
              </h2>
              <p className="text-xs text-[#9A989E]">
                Cada usuario accede únicamente a las funcionalidades autorizadas (RN-019).
              </p>
            </div>
            <Button onClick={() => setStaffDialogOpen(true)}>
              <UserPlus className="h-4 w-4" />
              Nuevo usuario
            </Button>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nombre</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Rol</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bootstrap.staff.map((st) => (
                <TableRow key={st.id}>
                  <TableCell className="font-semibold">{st.fullName}</TableCell>
                  <TableCell className="text-[#9A989E]">{st.email}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        st.role === 'ADMIN' || st.role === 'SUPERVISOR'
                          ? 'gold'
                          : 'muted'
                      }
                    >
                      {st.role}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* TAB 5: ALERTAS SLA */}
      {tab === 'sla' && (
        <Card className="max-w-2xl p-6">
          <h2 className="text-base font-bold text-[#F5F2EB]">
            Tiempos máximos de atención (segundos · RN-015)
          </h2>
          <p className="mt-1 text-xs text-[#9A989E]">
            Cuando un pedido, comanda o llamado supere estos tiempos, el
            Supervisor recibe una alerta operativa automática.
          </p>
          <form onSubmit={handleSaveSla} className="mt-5 space-y-3.5">
            {(
              [
                ['orderAcceptMaxSec', 'Aceptación de pedido por mozo'],
                ['kitchenPrepMaxSec', 'Preparación en cocina'],
                ['barPrepMaxSec', 'Preparación en barra'],
                ['pickupMaxSec', 'Retiro de comanda lista'],
                ['attentionCallMaxSec', 'Respuesta a llamado al mozo'],
                ['billDeliveryMaxSec', 'Entrega de cuenta solicitada'],
                ['billPaymentMaxSec', 'Cobro tras presentar cuenta'],
              ] as const
            ).map(([key, label]) => (
              <div
                key={key}
                className="flex items-center justify-between gap-4 rounded-xl bg-[#141417] px-4 py-2.5"
              >
                <label className="text-xs font-medium text-[#F5F2EB]">
                  {label}
                </label>
                <Input
                  type="number"
                  min={30}
                  value={slaForm[key]}
                  onChange={(e) =>
                    setSlaForm((prev) => ({
                      ...prev,
                      [key]: Number(e.target.value) || 60,
                    }))
                  }
                  className="h-8 w-24 text-right text-xs"
                />
              </div>
            ))}
            <Button type="submit" size="lg" className="mt-2 w-full">
              Guardar umbrales SLA
            </Button>
          </form>
        </Card>
      )}

      {/* Dialog: Nuevo Producto */}
      <Dialog
        open={productDialogOpen}
        onClose={() => setProductDialogOpen(false)}
        title="Agregar producto a la carta"
        description="Se publicará al instante en la carta QR del establecimiento."
      >
        <form onSubmit={handleCreateProduct} className="space-y-3.5">
          <Input
            required
            placeholder="Nombre (ej. Empanada de carne cortada a cuchillo)"
            value={prodName}
            onChange={(e) => setProdName(e.target.value)}
          />
          <Input
            required
            type="number"
            min={1}
            placeholder="Precio en ARS (ej. 2500)"
            value={prodPrice}
            onChange={(e) => setProdPrice(e.target.value)}
          />
          <select
            value={prodCategoryId}
            onChange={(e) => setProdCategoryId(e.target.value)}
            className="h-10 w-full rounded-xl border border-[#27272E] bg-[#0E0E10] px-3 text-sm text-[#F5F2EB]"
          >
            {bootstrap?.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={prodStationId}
            onChange={(e) => setProdStationId(e.target.value)}
            className="h-10 w-full rounded-xl border border-[#27272E] bg-[#0E0E10] px-3 text-sm text-[#F5F2EB]"
          >
            {bootstrap?.stations.map((s) => (
              <option key={s.id} value={s.id}>
                Sector KDS: {s.name}
              </option>
            ))}
          </select>
          <Button type="submit" size="lg" className="w-full">
            Crear producto
          </Button>
        </form>
      </Dialog>

      {/* Dialog: Editar Precio */}
      <Dialog
        open={Boolean(editingProduct)}
        onClose={() => setEditingProduct(null)}
        title={`Editar precio · ${editingProduct?.name ?? ''}`}
        description="Los pedidos ya confirmados conservan el precio original (RN-009)."
      >
        <form onSubmit={handleUpdatePrice} className="space-y-4">
          <Input
            required
            type="number"
            min={1}
            value={editPriceArs}
            onChange={(e) => setEditPriceArs(e.target.value)}
            placeholder="Nuevo precio en ARS"
          />
          <Button type="submit" size="lg" className="w-full">
            Actualizar precio
          </Button>
        </form>
      </Dialog>

      {/* Dialog: Nueva Mesa */}
      <Dialog
        open={tableDialogOpen}
        onClose={() => setTableDialogOpen(false)}
        title="Nueva mesa con código QR"
        description="Genera automáticamente un código QR único asociado a esta sucursal."
      >
        <form onSubmit={handleCreateTable} className="space-y-3.5">
          <Input
            required
            placeholder="Número de mesa (ej. 13)"
            value={tableNumber}
            onChange={(e) => setTableNumber(e.target.value)}
          />
          <Input
            required
            type="number"
            min={1}
            max={30}
            value={tableCapacity}
            onChange={(e) => setTableCapacity(e.target.value)}
            placeholder="Capacidad de comensales"
          />
          <select
            value={tableSectorId}
            onChange={(e) => setTableSectorId(e.target.value)}
            className="h-10 w-full rounded-xl border border-[#27272E] bg-[#0E0E10] px-3 text-sm text-[#F5F2EB]"
          >
            {bootstrap?.sectors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <Button type="submit" size="lg" className="w-full">
            Crear mesa
          </Button>
        </form>
      </Dialog>

      {/* Dialog: Nuevo Usuario */}
      <Dialog
        open={staffDialogOpen}
        onClose={() => setStaffDialogOpen(false)}
        title="Alta de personal"
        description="Creá una cuenta con rol específico y PIN KDS opcional de 4 dígitos."
      >
        <form onSubmit={handleCreateStaff} className="space-y-3.5">
          <Input
            required
            placeholder="Nombre completo"
            value={staffFullName}
            onChange={(e) => setStaffFullName(e.target.value)}
          />
          <Input
            required
            type="email"
            placeholder="Email (ej. juan@argento.com)"
            value={staffEmail}
            onChange={(e) => setStaffEmail(e.target.value)}
          />
          <Input
            required
            type="password"
            minLength={6}
            placeholder="Contraseña (mín. 6 caracteres)"
            value={staffPassword}
            onChange={(e) => setStaffPassword(e.target.value)}
          />
          <select
            value={staffRole}
            onChange={(e) => setStaffRole(e.target.value)}
            className="h-10 w-full rounded-xl border border-[#27272E] bg-[#0E0E10] px-3 text-sm text-[#F5F2EB]"
          >
            <option value="WAITER">Mozo (WAITER)</option>
            <option value="KITCHEN">Cocina (KITCHEN)</option>
            <option value="BAR">Barra (BAR)</option>
            <option value="CASHIER">Caja (CASHIER)</option>
            <option value="SUPERVISOR">Supervisor (SUPERVISOR)</option>
            <option value="ADMIN">Administrador (ADMIN)</option>
          </select>
          <Input
            type="text"
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            placeholder="PIN KDS de 4 dígitos (opcional)"
            value={staffKdsPin}
            onChange={(e) => setStaffKdsPin(e.target.value)}
          />
          <Button type="submit" size="lg" className="w-full">
            Crear usuario
          </Button>
        </form>
      </Dialog>

      {/* Dialog: QR Imprimible por Mesa */}
      <Dialog
        open={Boolean(qrPreviewTable)}
        onClose={() => setQrPreviewTable(null)}
        title={`Código QR · Mesa ${qrPreviewTable?.number ?? ''}`}
        description={qrPreviewTable?.sector.name}
      >
        {qrPreviewTable && (
          <div className="flex flex-col items-center gap-4">
            <div className="rounded-2xl bg-white p-5 shadow-inner">
              <QRCodeSVG
                value={`${MENU_BASE}/m/${qrPreviewTable.qrCode}`}
                size={220}
                level="M"
                includeMargin={false}
              />
            </div>
            <div className="text-center">
              <p className="font-display text-lg font-bold tracking-widest text-[#F5F2EB]">
                ARGENTO
              </p>
              <p className="text-xs text-[#C89B54]">
                Mesa {qrPreviewTable.number} · {qrPreviewTable.sector.name}
              </p>
              <p className="mt-1 break-all text-[11px] text-[#9A989E]">
                {`${MENU_BASE}/m/${qrPreviewTable.qrCode}`}
              </p>
            </div>
            <div className="flex w-full gap-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => {
                  navigator.clipboard.writeText(
                    `${MENU_BASE}/m/${qrPreviewTable.qrCode}`,
                  );
                  toast.success('Link QR copiado');
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                Copiar link
              </Button>
              <Button className="flex-1" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                Imprimir
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </PortalShell>
  );
}
