import assert from 'node:assert/strict';
import test from 'node:test';
import {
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
