'use client';

import * as React from 'react';
import { ChevronLeft, ChevronRight, Download, RotateCcw } from 'lucide-react';
import { useAttendanceHistory } from '@/hooks/use-attendance';
import { apiClient, ApiError } from '@/lib/api-client';
import {
  DEFAULT_TIMEZONE,
  formatDurationMinutes,
  formatUtcDateTime,
  getTimezoneOptions,
} from '@/lib/time';
import type { AttendanceStatusFilter, CorrectionStatusFilter } from '@/types/api';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AttendanceStatusBadge,
  CorrectionStatusBadge,
} from '@/components/attendance/status-badges';

export default function EmployeeReportsPage() {
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [timezone, setTimezone] = React.useState(DEFAULT_TIMEZONE);
  const [status, setStatus] = React.useState<AttendanceStatusFilter>('ALL');
  const [correctionStatus, setCorrectionStatus] = React.useState<CorrectionStatusFilter>('ALL');
  const [page, setPage] = React.useState(1);
  const pageSize = 20;

  const [isExporting, setIsExporting] = React.useState(false);
  const [exportError, setExportError] = React.useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = React.useState<string | null>(null);

  const timezoneOptions = React.useMemo(() => getTimezoneOptions(), []);

  const reportQuery = useAttendanceHistory({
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

  const handleExportCsv = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setExportError(null);
    setExportSuccess(null);
    try {
      const { blob, filename } = await apiClient.attendance.exportCsv({
        from: from || undefined,
        to: to || undefined,
        timezone,
        status,
        correctionStatus,
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setExportSuccess(`Downloaded ${filename}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setExportError(err.message);
      } else {
        setExportError('Failed to export CSV report. Please try again.');
      }
    } finally {
      setIsExporting(false);
    }
  };

  const items = reportQuery.data?.items ?? [];
  const total = reportQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const pageCompletedMinutes = items.reduce(
    (sum, row) => (row.workedMinutes !== null ? sum + row.workedMinutes : sum),
    0,
  );
  const pageCompletedCount = items.filter((row) => row.workedMinutes !== null).length;

  return (
    <div className="space-y-6">
      {exportError ? <Alert variant="error">{exportError}</Alert> : null}
      {exportSuccess ? <Alert variant="success">{exportSuccess}</Alert> : null}

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>My Attendance Report &amp; Export</CardTitle>
            <CardDescription>
              Canonical attendance records and server-generated CSV export using identical filters.
            </CardDescription>
          </div>
          <Button
            onClick={() => void handleExportCsv()}
            disabled={isExporting || reportQuery.isError}
            data-testid="btn-export-csv"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{isExporting ? 'Exporting CSV...' : 'Export CSV'}</span>
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1">
              <label htmlFor="rep-from" className="text-xs font-medium text-slate-600">
                From date
              </label>
              <Input
                id="rep-from"
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="rep-to" className="text-xs font-medium text-slate-600">
                To date
              </label>
              <Input
                id="rep-to"
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="rep-timezone" className="text-xs font-medium text-slate-600">
                Timezone
              </label>
              <Select
                id="rep-timezone"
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
              <label htmlFor="rep-status" className="text-xs font-medium text-slate-600">
                Attendance status
              </label>
              <Select
                id="rep-status"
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
              <label htmlFor="rep-corr" className="text-xs font-medium text-slate-600">
                Correction status
              </label>
              <Select
                id="rep-corr"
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

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              CSV export includes all matching records across pages (up to server export limit).
            </p>
            <Button variant="outline" size="sm" onClick={handleClearFilters}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear filters</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Clearly labeled page-scoped summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-slate-500">Matching Sessions (All Pages)</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-slate-500">Completed on Current Page</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{pageCompletedCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-slate-500">Finalized Work (Current Page)</p>
            <p className="mt-1 text-2xl font-bold text-[#14795C]">
              {pageCompletedCount > 0 ? formatDurationMinutes(pageCompletedMinutes) : '—'}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Report Rows</CardTitle>
          <CardDescription>
            Showing {items.length} of {total} records in {timezone}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {reportQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : reportQuery.isError ? (
            <Alert variant="error">
              {reportQuery.error instanceof ApiError
                ? reportQuery.error.message
                : 'Failed to load attendance report.'}
            </Alert>
          ) : items.length > 0 ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#DCE4E1] text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th className="py-3 pr-4">Local Date</th>
                      <th className="py-3 pr-4">Effective Start</th>
                      <th className="py-3 pr-4">Effective End</th>
                      <th className="py-3 pr-4">Break</th>
                      <th className="py-3 pr-4">Worked</th>
                      <th className="py-3 pr-4">Status</th>
                      <th className="py-3">Correction</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE4E1]">
                    {items.map((row) => (
                      <tr key={row.id}>
                        <td className="py-3 pr-4 font-medium text-slate-900">{row.localDate}</td>
                        <td className="py-3 pr-4 text-xs text-slate-700">
                          {formatUtcDateTime(row.currentStart, timezone)}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-700">
                          {row.currentEnd ? formatUtcDateTime(row.currentEnd, timezone) : '—'}
                        </td>
                        <td className="py-3 pr-4 text-slate-700">
                          {formatDurationMinutes(row.breakMinutes)}
                        </td>
                        <td className="py-3 pr-4 font-semibold text-slate-900">
                          {row.workedMinutes === null
                            ? '—'
                            : formatDurationMinutes(row.workedMinutes)}
                        </td>
                        <td className="py-3 pr-4">
                          <AttendanceStatusBadge status={row.status} />
                        </td>
                        <td className="py-3">
                          <CorrectionStatusBadge status={row.correctionStatus} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[#DCE4E1] pt-4 text-sm">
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
              No records match the active report filters.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
