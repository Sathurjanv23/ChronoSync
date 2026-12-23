'use client';

import * as React from 'react';
import { ChevronLeft, ChevronRight, FileEdit, History, RotateCcw } from 'lucide-react';
import { useAttendanceHistory } from '@/hooks/use-attendance';
import { ApiError } from '@/lib/api-client';
import {
  DEFAULT_TIMEZONE,
  formatDurationMinutes,
  formatUtcDateTime,
  getTimezoneOptions,
} from '@/lib/time';
import type {
  AttendanceHistoryItem,
  AttendanceStatusFilter,
  CorrectionStatusFilter,
} from '@/types/api';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AttendanceStatusBadge,
  CorrectionStatusBadge,
} from '@/components/attendance/status-badges';
import { SessionAuditDialog } from '@/components/attendance/session-audit-dialog';
import { CorrectionFormDialog } from '@/components/attendance/correction-form-dialog';

export default function EmployeeAttendancePage() {
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [timezone, setTimezone] = React.useState(DEFAULT_TIMEZONE);
  const [status, setStatus] = React.useState<AttendanceStatusFilter>('ALL');
  const [correctionStatus, setCorrectionStatus] = React.useState<CorrectionStatusFilter>('ALL');
  const [page, setPage] = React.useState(1);
  const pageSize = 10;

  const [auditSessionId, setAuditSessionId] = React.useState<string | null>(null);
  const [correctSession, setCorrectSession] = React.useState<AttendanceHistoryItem | null>(null);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);

  const timezoneOptions = React.useMemo(() => getTimezoneOptions(), []);

  const historyQuery = useAttendanceHistory({
    from: from || undefined,
    to: to || undefined,
    timezone,
    status,
    correctionStatus,
    page,
    pageSize,
  });

  const handleClearFilters = () => {
    setFrom('');
    setTo('');
    setTimezone(DEFAULT_TIMEZONE);
    setStatus('ALL');
    setCorrectionStatus('ALL');
    setPage(1);
  };

  const total = historyQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const isEligibleForCorrection = (item: AttendanceHistoryItem): boolean => {
    if (item.correctionStatus === 'PENDING') return false;
    return item.status === 'COMPLETED' || item.status === 'OVERDUE';
  };

  const hasEffectiveChange = (item: AttendanceHistoryItem): boolean =>
    item.originalStart !== item.currentStart || item.originalEnd !== item.currentEnd;

  return (
    <div className="space-y-6">
      {successMessage ? <Alert variant="success">{successMessage}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle>Filter Attendance History</CardTitle>
          <CardDescription>
            Original and effective timestamps are preserved separately. Overnight shifts are grouped
            by local start date.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1">
              <label htmlFor="att-from" className="text-xs font-medium text-slate-600">
                From date
              </label>
              <Input
                id="att-from"
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="att-to" className="text-xs font-medium text-slate-600">
                To date
              </label>
              <Input
                id="att-to"
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="att-timezone" className="text-xs font-medium text-slate-600">
                Timezone
              </label>
              <Select
                id="att-timezone"
                value={timezone}
                onChange={(e) => {
                  setTimezone(e.target.value);
                  setPage(1);
                }}
              >
                {timezoneOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <label htmlFor="att-status" className="text-xs font-medium text-slate-600">
                Attendance status
              </label>
              <Select
                id="att-status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as AttendanceStatusFilter);
                  setPage(1);
                }}
              >
                <option value="ALL">All statuses</option>
                <option value="COMPLETED">Completed</option>
                <option value="ACTIVE">Active</option>
                <option value="OVERDUE">Overdue</option>
              </Select>
            </div>

            <div className="space-y-1">
              <label htmlFor="att-corr-status" className="text-xs font-medium text-slate-600">
                Correction status
              </label>
              <Select
                id="att-corr-status"
                value={correctionStatus}
                onChange={(e) => {
                  setCorrectionStatus(e.target.value as CorrectionStatusFilter);
                  setPage(1);
                }}
              >
                <option value="ALL">All corrections</option>
                <option value="NONE">None</option>
                <option value="PENDING">Pending</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </Select>
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <Button variant="outline" size="sm" onClick={handleClearFilters}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear filters</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Attendance Records</CardTitle>
            <CardDescription>
              Showing {historyQuery.data?.items.length ?? 0} of {total} sessions ({timezone})
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent>
          {historyQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : historyQuery.isError ? (
            <Alert variant="error">
              {historyQuery.error instanceof ApiError
                ? historyQuery.error.message
                : 'Failed to load attendance history.'}
            </Alert>
          ) : historyQuery.data && historyQuery.data.items.length > 0 ? (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#DCE4E1] text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th className="py-3 pr-4">Date</th>
                      <th className="py-3 pr-4">Original</th>
                      <th className="py-3 pr-4">Effective</th>
                      <th className="py-3 pr-4">Break</th>
                      <th className="py-3 pr-4">Finalized Work</th>
                      <th className="py-3 pr-4">Status</th>
                      <th className="py-3 pr-4">Correction</th>
                      <th className="py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE4E1]">
                    {historyQuery.data.items.map((item) => {
                      const corrected = hasEffectiveChange(item);
                      const missingOrigOut = item.originalEnd === null && item.currentEnd !== null;
                      return (
                        <tr key={item.id} className="align-top hover:bg-[#F4F7F6]/50">
                          <td className="py-3.5 pr-4 font-medium text-slate-900">
                            {item.localDate}
                          </td>
                          <td className="py-3.5 pr-4 text-xs text-slate-600">
                            <div>In: {formatUtcDateTime(item.originalStart, timezone)}</div>
                            <div>
                              Out:{' '}
                              {item.originalEnd
                                ? formatUtcDateTime(item.originalEnd, timezone)
                                : 'Missing'}
                            </div>
                            {missingOrigOut ? (
                              <Badge variant="warning" className="mt-1 text-[10px]">
                                Missing original clock-out
                              </Badge>
                            ) : null}
                          </td>
                          <td className="py-3.5 pr-4 text-xs text-slate-800">
                            <div>In: {formatUtcDateTime(item.currentStart, timezone)}</div>
                            <div>
                              Out:{' '}
                              {item.currentEnd
                                ? formatUtcDateTime(item.currentEnd, timezone)
                                : 'In progress'}
                            </div>
                            {corrected ? (
                              <Badge variant="default" className="mt-1 text-[10px]">
                                Corrected
                              </Badge>
                            ) : null}
                          </td>
                          <td className="py-3.5 pr-4 text-slate-700">
                            {formatDurationMinutes(item.breakMinutes)}
                          </td>
                          <td className="py-3.5 pr-4 font-semibold text-slate-900">
                            {item.workedMinutes === null ? (
                              <span title="Incomplete session">—</span>
                            ) : (
                              formatDurationMinutes(item.workedMinutes)
                            )}
                          </td>
                          <td className="py-3.5 pr-4">
                            <AttendanceStatusBadge status={item.status} />
                          </td>
                          <td className="py-3.5 pr-4">
                            <CorrectionStatusBadge status={item.correctionStatus} />
                          </td>
                          <td className="py-3.5 text-right">
                            <div className="flex justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setAuditSessionId(item.id)}
                              >
                                <History className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Audit</span>
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!isEligibleForCorrection(item)}
                                title={
                                  item.status === 'ACTIVE'
                                    ? 'Active shifts cannot be corrected until completed or overdue'
                                    : item.correctionStatus === 'PENDING'
                                      ? 'A pending correction already exists'
                                      : 'Request correction'
                                }
                                onClick={() => setCorrectSession(item)}
                              >
                                <FileEdit className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Correct</span>
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="space-y-3 md:hidden">
                {historyQuery.data.items.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-[#DCE4E1] bg-[#F4F7F6]/40 p-4 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{item.localDate}</span>
                      <AttendanceStatusBadge status={item.status} />
                    </div>
                    <div className="mt-2 space-y-1 text-xs text-slate-600">
                      <p>
                        <strong>Original:</strong> {formatUtcDateTime(item.originalStart, timezone)}{' '}
                        &rarr;{' '}
                        {item.originalEnd
                          ? formatUtcDateTime(item.originalEnd, timezone)
                          : 'Missing'}
                      </p>
                      <p>
                        <strong>Effective:</strong> {formatUtcDateTime(item.currentStart, timezone)}{' '}
                        &rarr;{' '}
                        {item.currentEnd
                          ? formatUtcDateTime(item.currentEnd, timezone)
                          : 'In progress'}
                      </p>
                      <p>
                        <strong>Break:</strong> {formatDurationMinutes(item.breakMinutes)} &middot;{' '}
                        <strong>Finalized:</strong>{' '}
                        {item.workedMinutes === null
                          ? '—'
                          : formatDurationMinutes(item.workedMinutes)}
                      </p>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <CorrectionStatusBadge status={item.correctionStatus} />
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setAuditSessionId(item.id)}
                        >
                          Audit
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!isEligibleForCorrection(item)}
                          onClick={() => setCorrectSession(item)}
                        >
                          Correct
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Pagination */}
              <div className="mt-5 flex items-center justify-between border-t border-[#DCE4E1] pt-4 text-sm">
                <span className="text-slate-600">
                  Page {page} of {totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Previous</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <p className="py-8 text-center text-sm text-slate-500">
              No attendance records match the current filters.
            </p>
          )}
        </CardContent>
      </Card>

      <SessionAuditDialog
        sessionId={auditSessionId}
        timezone={timezone}
        onOpenChange={(open) => {
          if (!open) setAuditSessionId(null);
        }}
      />

      <CorrectionFormDialog
        session={correctSession}
        timezone={timezone}
        onOpenChange={(open) => {
          if (!open) setCorrectSession(null);
        }}
        onSuccess={() =>
          setSuccessMessage('Correction request submitted and queued for manager review.')
        }
      />
    </div>
  );
}
