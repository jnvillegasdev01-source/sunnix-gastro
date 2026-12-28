'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

export function TabsList({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#27272E] bg-[#141417] p-1',
        className,
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  active,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all',
        active
          ? 'bg-gradient-to-r from-[#D92B2B] to-[#B91C1C] text-white shadow-sm'
          : 'text-[#9A989E] hover:text-[#F5F2EB]',
        className,
      )}
      {...props}
    />
  );
}
