import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8232C] disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default:
          'bg-gradient-to-r from-[#D92B2B] to-[#B91C1C] text-white shadow-md shadow-[#C8232C]/25 hover:opacity-95',
        secondary:
          'bg-[#212127] text-[#F5F2EB] hover:bg-[#2A2A32]',
        outline:
          'border border-[#27272E] bg-[#18181C] text-[#9A989E] hover:border-[#C8232C]/60 hover:text-[#F5F2EB]',
        ghost: 'text-[#9A989E] hover:bg-[#212127] hover:text-[#F5F2EB]',
        success: 'bg-emerald-500 text-black hover:bg-emerald-400',
        gold: 'border border-[#C89B54]/50 bg-[#C89B54]/10 text-[#C89B54] hover:bg-[#C89B54] hover:text-[#0E0E10]',
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 rounded-lg px-3 text-xs',
        lg: 'h-11 rounded-xl px-5 text-sm font-bold',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  ),
);
Button.displayName = 'Button';
