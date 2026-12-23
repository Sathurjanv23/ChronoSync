import { DateTime } from 'luxon';
import type { ActiveAttendanceResponse } from '@/types/api';

export const DEFAULT_TIMEZONE = 'Asia/Colombo';

export const COMMON_TIMEZONES = [
  'Asia/Colombo',
  'UTC',
  'Asia/Singapore',
  'Asia/Dubai',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'Australia/Sydney',
] as const;

export function isValidTimezone(tz: string): boolean {
  if (!tz) return false;
  return DateTime.now().setZone(tz).isValid;
}

export function getTimezoneOptions(): string[] {
  const detected = DateTime.local().zoneName;
  const set = new Set<string>(COMMON_TIMEZONES);
  if (detected && isValidTimezone(detected)) {
    set.add(detected);
  }
  return Array.from(set);
}

export function formatUtcTime(iso: string | null, timezone: string): string {
  if (!iso) return '—';
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).setZone(timezone);
  if (!dt.isValid) return '—';
  return dt.toFormat('HH:mm');
}

export function formatUtcDateTime(iso: string | null, timezone: string): string {
  if (!iso) return '—';
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).setZone(timezone);
  if (!dt.isValid) return '—';
  return dt.toFormat('yyyy-LL-dd HH:mm');
}

export function formatUtcDateTimeWithOffset(iso: string | null, timezone: string): string {
  if (!iso) return '—';
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).setZone(timezone);
  if (!dt.isValid) return '—';
  return dt.toFormat('yyyy-LL-dd HH:mm (ZZZZ)');
}

export function formatLocalDateHeader(timezone: string, referenceIso?: string): string {
  const dt = referenceIso
    ? DateTime.fromISO(referenceIso, { zone: 'utc' }).setZone(timezone)
    : DateTime.now().setZone(timezone);
  if (!dt.isValid) return '';
  return dt.toFormat('cccc, LLLL d, yyyy');
}

export function formatDurationMinutes(minutes: number | null): string {
  if (minutes === null || minutes === undefined) return '—';
  if (minutes === 0) return '0m';
  const sign = minutes < 0 ? '-' : '';
  const abs = Math.abs(minutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  if (hours === 0) return `${sign}${mins}m`;
  if (mins === 0) return `${sign}${hours}h`;
  return `${sign}${hours}h ${mins}m`;
}

export function formatSignedMinutes(minutes: number | null): string {
  if (minutes === null || minutes === undefined) return '—';
  if (minutes === 0) return '0 min';
  return minutes > 0 ? `+${minutes} min` : `${minutes} min`;
}

export function formatStopwatchSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

export function isoToDatetimeLocal(iso: string | null, timezone: string): string {
  if (!iso) return '';
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).setZone(timezone);
  if (!dt.isValid) return '';
  return dt.toFormat("yyyy-LL-dd'T'HH:mm");
}

export function datetimeLocalToOffsetIso(
  localValue: string,
  timezone: string,
): { iso: string } | { error: string } {
  if (!localValue) {
    return { error: 'Timestamp is required' };
  }
  const dt = DateTime.fromFormat(localValue, "yyyy-LL-dd'T'HH:mm", { zone: timezone });
  if (!dt.isValid) {
    return { error: dt.invalidReason ?? 'Invalid local date/time for selected timezone' };
  }
  const iso = dt.toISO();
  if (!iso) {
    return { error: 'Unable to format ISO timestamp' };
  }
  return { iso };
}

export function getTodayLocalDate(timezone: string): string {
  return DateTime.now().setZone(timezone).toFormat('yyyy-LL-dd');
}

export function getDaysAgoLocalDate(days: number, timezone: string): string {
  return DateTime.now().setZone(timezone).minus({ days }).toFormat('yyyy-LL-dd');
}

export function computeLiveTimerSeconds(
  active: Pick<
    ActiveAttendanceResponse,
    'state' | 'asOf' | 'activeBreak' | 'provisionalNetMilliseconds'
  >,
  elapsedSinceSyncMs: number,
): { netWorkSeconds: number; activeBreakSeconds: number } {
  if (active.state === 'IDLE') {
    return { netWorkSeconds: 0, activeBreakSeconds: 0 };
  }

  const safeDeltaMs = Math.max(0, elapsedSinceSyncMs);

  if (active.state === 'ON_BREAK' && active.activeBreak) {
    const breakElapsedAtAsOfMs = Math.max(
      0,
      Date.parse(active.asOf) - Date.parse(active.activeBreak.start),
    );
    return {
      netWorkSeconds: Math.max(0, Math.floor(active.provisionalNetMilliseconds / 1000)),
      activeBreakSeconds: Math.max(0, Math.floor((breakElapsedAtAsOfMs + safeDeltaMs) / 1000)),
    };
  }

  return {
    netWorkSeconds: Math.max(
      0,
      Math.floor((active.provisionalNetMilliseconds + safeDeltaMs) / 1000),
    ),
    activeBreakSeconds: 0,
  };
}
