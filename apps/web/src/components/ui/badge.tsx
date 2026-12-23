import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-[#14795C]/20 bg-[#14795C]/10 text-[#14795C]',
        secondary: 'border-slate-200 bg-slate-100 text-slate-700',
        warning: 'border-[#D97706]/30 bg-[#D97706]/10 text-[#B45309]',
        destructive: 'border-[#DC2626]/30 bg-[#DC2626]/10 text-[#B91C1C]',
        outline: 'border-[#DCE4E1] bg-white text-slate-700',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, className }))} {...props} />;
}
