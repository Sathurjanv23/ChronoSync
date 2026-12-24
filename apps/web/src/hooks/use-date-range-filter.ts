'use client';

import * as React from 'react';
import { isDateRangeValid, resolveFromDateChange, resolveToDateChange } from '@/lib/date-range';

export function useDateRangeFilter(onFilterChange?: () => void) {
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [dateRangeError, setDateRangeError] = React.useState<string | null>(null);

  const handleFromChange = React.useCallback(
    (nextFrom: string) => {
      const resolved = resolveFromDateChange(nextFrom, to);
      setFrom(resolved.from);
      setTo(resolved.to);
      setDateRangeError(resolved.error);
      onFilterChange?.();
    },
    [to, onFilterChange],
  );

  const handleToChange = React.useCallback(
    (nextTo: string) => {
      const resolved = resolveToDateChange(from, nextTo);
      setTo(resolved.to);
      setDateRangeError(resolved.error);
      onFilterChange?.();
    },
    [from, onFilterChange],
  );

  const resetDateRange = React.useCallback(() => {
    setFrom('');
    setTo('');
    setDateRangeError(null);
  }, []);

  return {
    from,
    to,
    dateRangeError,
    isDateRangeValid: isDateRangeValid(from, to) && !dateRangeError,
    handleFromChange,
    handleToChange,
    resetDateRange,
  };
}
