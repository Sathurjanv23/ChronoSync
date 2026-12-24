'use client';

import { Input } from '@/components/ui/input';

interface DateRangeFilterInputsProps {
  fromId: string;
  toId: string;
  from: string;
  to: string;
  error: string | null;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
}

export function DateRangeFilterInputs({
  fromId,
  toId,
  from,
  to,
  error,
  onFromChange,
  onToChange,
}: DateRangeFilterInputsProps) {
  const errorId = `${toId}-error`;

  return (
    <>
      <div className="space-y-1">
        <label htmlFor={fromId} className="text-xs font-medium text-slate-600">
          From date
        </label>
        <Input
          id={fromId}
          type="date"
          value={from}
          onChange={(e) => onFromChange(e.target.value)}
        />
      </div>

      <div className="space-y-1">
        <label htmlFor={toId} className="text-xs font-medium text-slate-600">
          To date
        </label>
        <Input
          id={toId}
          type="date"
          value={to}
          min={from || undefined}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          className={error ? 'border-red-500 focus-visible:ring-red-500' : undefined}
          onChange={(e) => onToChange(e.target.value)}
        />
        {error ? (
          <p id={errorId} role="alert" className="text-xs font-medium text-red-600">
            {error}
          </p>
        ) : null}
      </div>
    </>
  );
}
