'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ReactNode } from 'react';
import {
  CreditCard,
  ExternalLink,
  Flame,
  LayoutDashboard,
  LogOut,
  Search,
  ShieldAlert,
  UtensilsCrossed,
  Wine,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MENU_BASE } from '@/lib/api';
import { cn } from '@/lib/utils';
import { NotificationsControl } from './NotificationsControl';
import { StaffSession } from './StaffLoginCard';

const NAV_ITEMS = [
  { href: '/admin', label: 'Dashboard y Admin', icon: LayoutDashboard, roles: ['ADMIN', 'SUPERVISOR'] },
  { href: '/waiter', label: 'Salón y Mozos', icon: UtensilsCrossed, roles: ['WAITER', 'SUPERVISOR', 'ADMIN'] },
  { href: '/kds/cocina', label: 'Cocina (KDS)', icon: Flame, roles: ['KITCHEN', 'SUPERVISOR', 'ADMIN'] },
  { href: '/kds/barra', label: 'Barra (KDS)', icon: Wine, roles: ['BAR', 'SUPERVISOR', 'ADMIN'] },
  { href: '/cashier', label: 'Caja y Cobros', icon: CreditCard, roles: ['CASHIER', 'WAITER', 'SUPERVISOR', 'ADMIN'] },
  { href: '/supervisor', label: 'Supervisor', icon: ShieldAlert, roles: ['SUPERVISOR', 'ADMIN'] },
] as const;

export function PortalShell({
  session,
  onLogout,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Buscar mesa, pedido o producto...',
  rightPanel,
  children,
}: {
  session: StaffSession;
  onLogout: () => void;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  rightPanel?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const visibleNav = NAV_ITEMS.filter((item) =>
    (item.roles as readonly string[]).includes(session.user.role),
  );

  return (
    <div className="flex min-h-screen bg-[#0E0E10] text-[#F5F2EB]">
      {/* Left Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-[#27272E] bg-[#141417] p-5 lg:flex">
        <div>
          <Link href="/" className="mb-8 flex items-center gap-3 px-1">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-b from-[#D92B2B] to-[#9E1B1B] shadow-md shadow-[#C8232C]/30">
              <Flame className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="font-display text-base font-bold tracking-[0.12em] text-[#F5F2EB]">
                ARGENTO
              </p>
              <p className="text-[11px] font-medium text-[#C89B54]">
                Sunnix Gastro
              </p>
            </div>
          </Link>

          <nav className="space-y-2">
            {visibleNav.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-all',
                    active
                      ? 'border-[#C8232C]/70 bg-[#C8232C]/15 text-[#F5F2EB] shadow-sm'
                      : 'border-[#27272E]/80 bg-[#18181C] text-[#9A989E] hover:border-[#3A3A44] hover:text-[#F5F2EB]',
                  )}
                >
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0',
                      active ? 'text-[#F87171]' : 'text-[#9A989E]',
                    )}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom QR Shortcut Card */}
        <div className="rounded-2xl border border-[#27272E] bg-[#18181C] p-4">
          <p className="text-xs font-bold text-[#F5F2EB]">Carta QR en vivo</p>
          <p className="mt-1 text-[11px] text-[#9A989E]">
            Probá la experiencia del cliente en la Mesa 05 en tiempo real.
          </p>
          <a
            href={`${MENU_BASE}/m/argento-central-mesa-05`}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#D92B2B] to-[#B91C1C] py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95"
          >
            <span>Abrir Carta QR</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="flex h-18 items-center justify-between gap-4 border-b border-[#27272E] bg-[#141417]/80 px-5 backdrop-blur-md">
          <div className="flex flex-1 items-center gap-3">
            {onSearchChange ? (
              <div className="relative flex w-full max-w-md items-center gap-2">
                <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#9A989E]" />
                <Input
                  type="text"
                  value={searchValue ?? ''}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="bg-[#18181C] pl-10"
                />
              </div>
            ) : (
              <div className="flex items-center gap-2 lg:hidden">
                <Flame className="h-4 w-4 text-[#C8232C]" />
                <span className="font-display text-sm font-bold tracking-wider text-[#F5F2EB]">
                  ARGENTO
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <NotificationsControl accessToken={session.accessToken} />
            <div className="flex items-center gap-2.5 rounded-full border border-[#27272E] bg-[#18181C] py-1.5 pr-3.5 pl-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#C8232C] text-xs font-bold text-white">
                {session.user.fullName.charAt(0).toUpperCase()}
              </div>
              <div className="hidden text-left sm:block">
                <p className="text-xs font-semibold leading-none text-[#F5F2EB]">
                  {session.user.fullName}
                </p>
                <p className="mt-0.5 text-[10px] text-[#C89B54]">
                  {session.user.role}
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={onLogout}>
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </Button>
          </div>
        </header>

        {/* Mobile Quick Nav */}
        <nav className="flex gap-2 overflow-x-auto border-b border-[#27272E] bg-[#141417] px-4 py-2.5 lg:hidden">
          {visibleNav.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold',
                  active
                    ? 'bg-[#C8232C] text-white'
                    : 'bg-[#18181C] text-[#9A989E]',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Content + Optional Right Panel */}
        <div className="flex flex-1 flex-col gap-6 p-5 xl:flex-row">
          <main className="min-w-0 flex-1">{children}</main>
          {rightPanel && (
            <aside className="w-full shrink-0 xl:w-[360px]">{rightPanel}</aside>
          )}
        </div>
      </div>
    </div>
  );
}
