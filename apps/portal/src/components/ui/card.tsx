import * as React from 'react';
import { cn } from '@/lib/utils';

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-[#27272E] bg-[#18181C] text-[#F5F2EB]',
        className,
      )}
      {...props}
    />
  );
}
