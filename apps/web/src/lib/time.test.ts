import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeLiveTimerSeconds,
  datetimeLocalToOffsetIso,
  formatDurationMinutes,
  formatStopwatchSeconds,
  isoToDatetimeLocal,
} from './time.ts';

test('formatDurationMinutes distinguishes null from 0', () => {
  assert.equal(formatDurationMinutes(null), '—');
  assert.equal(formatDurationMinutes(0), '0m');
  assert.equal(formatDurationMinutes(450), '7h 30m');
  assert.equal(formatDurationMinutes(240), '4h');
});

test('formatStopwatchSeconds formats HH:MM:SS cleanly', () => {
  assert.equal(formatStopwatchSeconds(0), '00:00:00');
  assert.equal(formatStopwatchSeconds(3661), '01:01:01');
});

test('datetimeLocalToOffsetIso converts local time in selected IANA timezone with offset', () => {
  const res = datetimeLocalToOffsetIso('2026-12-15T17:30', 'Asia/Colombo');
  assert.ok('iso' in res);
  assert.match(res.iso, /^2026-12-15T17:30:00\.000\+05:30$/);

  const back = isoToDatetimeLocal('2026-12-15T12:00:00.000Z', 'Asia/Colombo');
  assert.equal(back, '2026-12-15T17:30');
});

test('computeLiveTimerSeconds subtracts exact 90s break, pauses during ON_BREAK, and handles monotonic delta', () => {
  // IDLE returns 0
  assert.deepEqual(
    computeLiveTimerSeconds(
      {
        state: 'IDLE',
        asOf: '2026-12-21T09:00:00.000Z',
        activeBreak: null,
        provisionalNetMilliseconds: 0,
      },
      5000,
    ),
    { netWorkSeconds: 0, activeBreakSeconds: 0 },
  );

  // WORKING after 90-second break: 120s net at asOf + 5s monotonic elapsed = 125s
  assert.deepEqual(
    computeLiveTimerSeconds(
      {
        state: 'WORKING',
        asOf: '2026-12-21T09:03:30.000Z',
        activeBreak: null,
        provisionalNetMilliseconds: 120_000,
      },
      5_000,
    ),
    { netWorkSeconds: 125, activeBreakSeconds: 0 },
  );

  // ON_BREAK keeps net paused at 120s while advancing active break timer across tab suspension (30s)
  assert.deepEqual(
    computeLiveTimerSeconds(
      {
        state: 'ON_BREAK',
        asOf: '2026-12-21T09:03:00.000Z',
        activeBreak: { id: 'brk-1', start: '2026-12-21T09:02:00.000Z' },
        provisionalNetMilliseconds: 120_000,
      },
      30_000,
    ),
    { netWorkSeconds: 120, activeBreakSeconds: 90 },
  );
});
