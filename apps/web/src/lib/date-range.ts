export const DATE_RANGE_ERROR_MESSAGE = 'To date cannot be earlier than From date.';

/**
 * Checks whether an optional YYYY-MM-DD date range is ordered (from <= to).
 */
export function isDateRangeValid(from?: string, to?: string): boolean {
  if (!from || !to) return true;
  return to >= from;
}

/**
 * Resolves the next (from, to) state when the From date changes.
 * Automatically clears an existing To date if it becomes earlier than the new From date,
 * while preserving valid existing To selections.
 */
export function resolveFromDateChange(
  nextFrom: string,
  currentTo: string,
): { from: string; to: string; error: string | null } {
  if (nextFrom && currentTo && currentTo < nextFrom) {
    return { from: nextFrom, to: '', error: null };
  }
  return { from: nextFrom, to: currentTo, error: null };
}

/**
 * Resolves the next To date state when the To date changes.
 * Rejects dates earlier than the selected From date and returns an inline validation error.
 */
export function resolveToDateChange(
  currentFrom: string,
  nextTo: string,
): { to: string; error: string | null } {
  if (!nextTo) {
    return { to: '', error: null };
  }
  if (currentFrom && nextTo < currentFrom) {
    return { to: '', error: DATE_RANGE_ERROR_MESSAGE };
  }
  return { to: nextTo, error: null };
}
