import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DATE_RANGE_ERROR_MESSAGE,
  isDateRangeValid,
  resolveFromDateChange,
  resolveToDateChange,
} from './date-range.ts';

test('isDateRangeValid accepts empty, same-day, and ordered ranges and rejects to < from', () => {
  assert.equal(isDateRangeValid('', ''), true);
  assert.equal(isDateRangeValid('2026-12-15', ''), true);
  assert.equal(isDateRangeValid('', '2026-12-15'), true);
  assert.equal(isDateRangeValid('2026-12-15', '2026-12-15'), true);
  assert.equal(isDateRangeValid('2026-12-15', '2026-12-18'), true);
  assert.equal(isDateRangeValid('2026-12-15', '2026-12-10'), false);
});

test('resolveFromDateChange clears invalid existing To date and preserves valid To date', () => {
  assert.deepEqual(resolveFromDateChange('2026-12-20', '2026-12-15'), {
    from: '2026-12-20',
    to: '',
    error: null,
  });

  assert.deepEqual(resolveFromDateChange('2026-12-15', '2026-12-20'), {
    from: '2026-12-15',
    to: '2026-12-20',
    error: null,
  });

  assert.deepEqual(resolveFromDateChange('2026-12-15', '2026-12-15'), {
    from: '2026-12-15',
    to: '2026-12-15',
    error: null,
  });
});

test('resolveToDateChange rejects earlier To date with inline error and accepts same/later date', () => {
  assert.deepEqual(resolveToDateChange('2026-12-15', '2026-12-10'), {
    to: '',
    error: DATE_RANGE_ERROR_MESSAGE,
  });

  assert.deepEqual(resolveToDateChange('2026-12-15', '2026-12-15'), {
    to: '2026-12-15',
    error: null,
  });

  assert.deepEqual(resolveToDateChange('2026-12-15', '2026-12-20'), {
    to: '2026-12-20',
    error: null,
  });

  assert.deepEqual(resolveToDateChange('2026-12-15', ''), {
    to: '',
    error: null,
  });
});
