import Link from 'next/link';
import { MENU_BASE } from '@/lib/api';

const STAFF_MODULES = [
  {
    code: '02',
    title: 'Salón y Mozos',
    description: 'Mesas asignadas, aceptación de pedidos, llamados y entregas.',
    href: '/waiter',
  },
  {
    code: '03',
    title: 'Cocina (KDS)',
    description: 'Comandas en vivo, preparación, estados y productos agotados.',
    href: '/kds/cocina',
  },
  {
    code: '04',
    title: 'Barra (KDS)',
    description: 'Preparación de bebidas y disponibilidad en tiempo real.',
    href: '/kds/barra',
  },
  {
    code: '05',
    title: 'Caja y Cobros',
    description: 'Cuentas, pagos combinados, división y cierre de mesa.',
    href: '/cashier',
  },
  {
    code: '06',
    title: 'Supervisor',
    description: 'Mapa de salón, alertas SLA y reasignación dinámica de mozos.',
    href: '/supervisor',
  },
  {
    code: '07',
    title: 'Administración',
    description: 'Dashboard comercial, carta, mesas/QR y umbrales SLA.',
    href: '/admin',
  },
] as const;

export default function PortalHomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-12">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-b from-[#D92B2B] to-[#9E1B1B] shadow-lg shadow-[#C8232C]/30">
            <span className="font-display text-lg font-bold text-white">A</span>
          </div>
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-[#C89B54] uppercase">
              ARGENTO Parrilla &amp; Restaurante · Portal Operativo
            </p>
            <h1 className="font-display mt-0.5 text-2xl font-bold tracking-[0.08em] text-[#F5F2EB]">
              SUNNIX GASTRO
            </h1>
          </div>
        </div>
        <Link
          href="/login"
          className="rounded-xl bg-gradient-to-r from-[#D92B2B] to-[#B91C1C] px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-[#C8232C]/25 transition-opacity hover:opacity-95"
        >
          Ingreso único por rol →
        </Link>
      </header>

      <section className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {STAFF_MODULES.map((mod) => (
          <Link
            key={mod.code}
            href={mod.href}
            className="group rounded-2xl border border-[#27272E] bg-[#18181C] p-5 transition-all hover:border-[#C8232C]/70 hover:bg-[#1E1E24]"
          >
            <div className="flex items-center justify-between">
              <span className="rounded-lg bg-[#C8232C]/15 px-2.5 py-1 text-xs font-bold text-[#F87171]">
                {mod.code}
              </span>
              <span className="text-xs text-[#9A989E] transition-colors group-hover:text-[#C8232C]">
                Entrar →
              </span>
            </div>
            <h2 className="mt-4 text-base font-bold text-[#F5F2EB]">
              {mod.title}
            </h2>
            <p className="mt-1 text-xs text-[#9A989E]">{mod.description}</p>
          </Link>
        ))}
      </section>

      <footer className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#27272E] bg-[#141417] px-5 py-4">
        <div>
          <p className="text-xs font-bold text-[#C89B54]">
            01 · Portal Público del Cliente (apps/menu)
          </p>
          <p className="mt-0.5 text-xs text-[#9A989E]">
            Carta digital QR independiente para los comensales sin login.
          </p>
        </div>
        <a
          href={`${MENU_BASE}/m/argento-central-mesa-05`}
          target="_blank"
          rel="noreferrer"
          className="rounded-xl border border-[#C8232C]/60 bg-[#C8232C]/10 px-4 py-2 text-xs font-semibold text-[#F5F2EB] transition-colors hover:bg-[#C8232C]"
        >
          Abrir Carta QR (Mesa 05) →
        </a>
      </footer>
    </main>
  );
}
