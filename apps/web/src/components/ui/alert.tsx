import * as React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '@/lib/utils';

type AlertVariant = 'info' | 'success' | 'warning' | 'error';

const variantStyles: Record<AlertVariant, string> = {
  info: 'border-slate-200 bg-slate-50 text-slate-800',
  success: 'border-[#14795C]/30 bg-[#14795C]/10 text-[#112D29]',
  warning: 'border-[#D97706]/40 bg-[#D97706]/10 text-[#92400E]',
  error: 'border-[#DC2626]/35 bg-[#DC2626]/10 text-[#991B1B]',
};

const variantIcons: Record<AlertVariant, React.ReactNode> = {
  info: <Info className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />,
  success: <CheckCircle2 className="h-4 w-4 shrink-0 text-[#14795C]" aria-hidden="true" />,
  warning: <AlertTriangle className="h-4 w-4 shrink-0 text-[#D97706]" aria-hidden="true" />,
  error: <AlertCircle className="h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />,
};

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: AlertVariant;
  title?: string;
}

export function Alert({ variant = 'info', title, children, className, ...props }: AlertProps) {
  return (
    <div
      role={variant === 'error' || variant === 'warning' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm',
        variantStyles[variant],
        className,
      )}
      {...props}
    >
      <span className="mt-0.5">{variantIcons[variant]}</span>
      <div className="min-w-0 flex-1 space-y-0.5">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className="text-sm leading-relaxed">{children}</div>
      </div>
    </div>
  );
}
