import { BadRequestException } from '@nestjs/common';
import { DateTime } from 'luxon';
import {
  assertValidTimezone,
  calculateProvisionalElapsed,
  calculateWorkedMinutes,
  localDateBoundsToUtc,
  toLocalDateString,
} from './time-calculations';

function colombo(iso: string): Date {
  return DateTime.fromISO(iso, { zone: 'Asia/Colombo' }).toUTC().toJSDate();
}

describe('Time Calculations (Pure)', () => {
  it('calculates 450 minutes for 09:00-17:00 with a 30-minute break', () => {
    const minutes = calculateWorkedMinutes(
      colombo('2026-12-15T09:00:00'),
      colombo('2026-12-15T17:00:00'),
      [{ start: colombo('2026-12-15T12:00:00'), end: colombo('2026-12-15T12:30:00') }],
    );
    expect(minutes).toBe(450);
  });

  it('calculates 240 minutes for 22:00-02:00 overnight without breaks and 210 with 30m break', () => {
    const start = colombo('2026-12-15T22:00:00');
    const end = colombo('2026-12-16T02:00:00');

    expect(calculateWorkedMinutes(start, end, [])).toBe(240);
    expect(toLocalDateString(start, 'Asia/Colombo')).toBe('2026-12-15');

    const withBreak = calculateWorkedMinutes(start, end, [
      { start: colombo('2026-12-15T23:30:00'), end: colombo('2026-12-16T00:00:00') },
    ]);
    expect(withBreak).toBe(210);
  });

  it('sums break milliseconds before flooring (never rounds individual breaks)', () => {
    // 60m shift with two 40-second breaks = 80s total break -> 58m 40s net -> floor = 58m
    const start = new Date('2026-12-15T09:00:00.000Z');
    const end = new Date('2026-12-15T10:00:00.000Z');
    const minutes = calculateWorkedMinutes(start, end, [
      { start: new Date('2026-12-15T09:10:00.000Z'), end: new Date('2026-12-15T09:10:40.000Z') },
      { start: new Date('2026-12-15T09:20:00.000Z'), end: new Date('2026-12-15T09:20:40.000Z') },
    ]);
    expect(minutes).toBe(58);
  });

  it('returns null for missing clock-out and 0 when completed net duration is 0', () => {
    const start = colombo('2026-12-15T09:00:00');
    expect(calculateWorkedMinutes(start, null, [])).toBeNull();
    expect(calculateWorkedMinutes(start, start, [])).toBe(0);
  });

  it('rejects invalid timezones, overlapping breaks, and open breaks during finalization', () => {
    expect(() => assertValidTimezone('Invalid/Zone')).toThrow(BadRequestException);

    const start = colombo('2026-12-15T09:00:00');
    const end = colombo('2026-12-15T17:00:00');

    expect(() =>
      calculateWorkedMinutes(start, end, [
        { start: colombo('2026-12-15T12:00:00'), end: colombo('2026-12-15T12:30:00') },
        { start: colombo('2026-12-15T12:15:00'), end: colombo('2026-12-15T12:45:00') },
      ]),
    ).toThrow(BadRequestException);

    expect(() =>
      calculateWorkedMinutes(start, end, [{ start: colombo('2026-12-15T12:00:00'), end: null }]),
    ).toThrow(BadRequestException);
  });

  it('computes DST-safe local date bounds and provisional elapsed duration', () => {
    const bounds = localDateBoundsToUtc('2026-12-15', '2026-12-15', 'Asia/Colombo');
    expect(bounds.startUtc?.toISOString()).toBe('2026-12-14T18:30:00.000Z');
    expect(bounds.endExclusiveUtc?.toISOString()).toBe('2026-12-15T18:30:00.000Z');

    const prov = calculateProvisionalElapsed(
      colombo('2026-12-15T09:00:00'),
      colombo('2026-12-15T13:00:00'),
      [{ start: colombo('2026-12-15T12:00:00'), end: colombo('2026-12-15T12:30:00') }],
    );
    expect(prov.elapsedMinutes).toBe(240);
    expect(prov.completedBreakMinutes).toBe(30);
    expect(prov.netWorkingMinutes).toBe(210);
    expect(prov.elapsedMilliseconds).toBe(240 * 60_000);
    expect(prov.completedBreakMilliseconds).toBe(30 * 60_000);
    expect(prov.netWorkingMilliseconds).toBe(210 * 60_000);
  });

  it('tracks exact millisecond durations across 90-second and multi-partial-minute breaks', () => {
    const start = colombo('2026-12-15T09:00:00');
    const asOf = colombo('2026-12-15T09:10:00');
    const prov = calculateProvisionalElapsed(start, asOf, [
      { start: colombo('2026-12-15T09:02:00'), end: colombo('2026-12-15T09:02:40') },
      { start: colombo('2026-12-15T09:05:00'), end: colombo('2026-12-15T09:05:50') },
    ]);
    expect(prov.completedBreakMilliseconds).toBe(90_000);
    expect(prov.completedBreakMinutes).toBe(1);
    expect(prov.elapsedMilliseconds).toBe(600_000);
    expect(prov.netWorkingMilliseconds).toBe(510_000);
    expect(prov.netWorkingMinutes).toBe(8);
  });
});
