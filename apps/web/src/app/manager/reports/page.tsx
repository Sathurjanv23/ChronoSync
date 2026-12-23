'use client';

import * as React from 'react';
import { ChevronLeft, ChevronRight, Download, RotateCcw } from 'lucide-react';
import { useTeamReport } from '@/hooks/use-attendance';
import { apiClient, ApiError } from '@/lib/api-client';
import {
  DEFAULT_TIMEZONE,
  formatDurationMinutes,
  formatUtcDateTime,
  getTimezoneOptions,
} from '@/lib/time';
import type { AttendanceStatusFilter, CorrectionStatusFilter } from '@/types/api';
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

export default function ManagerReportsPage() {
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [timezone, setTimezone] = React.useState(DEFAULT_TIMEZONE);
  const [status, setStatus] = React.useState<AttendanceStatusFilter>('ALL');
  const [correctionStatus, setCorrectionStatus] = React.useState<CorrectionStatusFilter>('ALL');
  const [employeeId, setEmployeeId] = React.useState('');
  const [page, setPage] = React.useState(1);
  const pageSize = 20;

  const [isExporting, setIsExporting] = React.useState(false);
  const [exportError, setExportError] = React.useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = React.useState<string | null>(null);

  const timezoneOptions = React.useMemo(() => getTimezoneOptions(), []);

  const reportQuery = useTeamReport({
    from: from || undefined,
    to: to || undefined,
    timezone,
    status,
    correctionStatus,
    employeeId: employeeId || undefined,
    page,
    pageSize,
  });

  const handleClearFilters = () => {
    setFrom('');
    setTo('');
    setTimezone(DEFAULT_TIMEZONE);
    setStatus('ALL');
    setCorrectionStatus('ALL');
    setEmployeeId('');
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
        employeeId: employeeId || undefined,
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
        setExportError('Failed to export team CSV report. Please try again.');
      }
    } finally {
      setIsExporting(false);
    }
  };

  const report = reportQuery.data;
  const summary = report?.summary;
  const total = report?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const teamMembers = report?.teamMembers ?? [];

  return (
    <div className="space-y-6">
      {exportError ? <Alert variant="error">{exportError}</Alert> : null}
      {exportSuccess ? <Alert variant="success">{exportSuccess}</Alert> : null}

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Team Attendance Report &amp; CSV Export</CardTitle>
            <CardDescription>
              Overnight shifts are grouped by local effective start date in {timezone}. Full
              filtered totals and CSV export use identical server-side filters.
            </CardDescription>
          </div>
          <Button
            onClick={() => void handleExportCsv()}
            disabled={isExporting || reportQuery.isError}
            data-testid="btn-mgr-export-csv"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{isExporting ? 'Exporting CSV...' : 'Export Team CSV'}</span>
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1">
              <label htmlFor="mgr-rep-from" className="text-xs font-medium text-slate-600">
                From date
              </label>
              <Input
                id="mgr-rep-from"
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="mgr-rep-to" className="text-xs font-medium text-slate-600">
                To date
              </label>
              <Input
                id="mgr-rep-to"
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="mgr-rep-tz" className="text-xs font-medium text-slate-600">
                Timezone
              </label>
              <Select
                id="mgr-rep-tz"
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
              <label htmlFor="mgr-rep-emp" className="text-xs font-medium text-slate-600">
                Team employee
              </label>
              <Select
                id="mgr-rep-emp"
                value={employeeId}
                onChange={(e) => {
                  setEmployeeId(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All team employees</option>
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <label htmlFor="mgr-rep-status" className="text-xs font-medium text-slate-600">
                Attendance status
              </label>
              <Select
                id="mgr-rep-status"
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
              <label htmlFor="mgr-rep-corr" className="text-xs font-medium text-slate-600">
                Correction status
              </label>
              <Select
                id="mgr-rep-corr"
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

          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={handleClearFilters}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear filters</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Full-dataset Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-slate-500">Finalized Work (Full Filter)</p>
            <p
              className="mt-1 text-2xl font-bold text-[#14795C]"
              data-testid="mgr-rep-total-worked"
            >
              {summary ? formatDurationMinutes(summary.totalWorkedMinutes) : '—'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {summary?.totalWorkedMinutes !== null && summary?.totalWorkedMinutes !== undefined
                ? `${summary.totalWorkedMinutes} minutes`
                : 'No completed sessions'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-slate-500">Total Break Time</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {summary ? formatDurationMinutes(summary.totalBreakMinutes) : '—'}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {summary?.totalRecords ?? 0} matching sessions
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-slate-500">Session Lifecycle</p>
            <p className="mt-1 text-lg font-bold text-slate-900">
              {summary?.completedCount ?? 0} completed
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {summary?.activeCount ?? 0} active &middot; {summary?.overdueCount ?? 0} overdue
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-slate-500">Corrections</p>
            <p className="mt-1 text-lg font-bold text-slate-900">
              {summary?.pendingCorrectionCount ?? 0} pending
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {summary?.approvedCorrectedSessionCount ?? 0} approved corrected sessions
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Daily Totals Table */}
      <Card>
        <CardHeader>
          <CardTitle>Daily Totals by Employee</CardTitle>
          <CardDescription>Aggregated across all matching sessions in {timezone}</CardDescription>
        </CardHeader>
        <CardContent>
          {reportQuery.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : report && report.dailyTotals.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#DCE4E1] text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2.5 pr-4">Local Date</th>
                    <th className="py-2.5 pr-4">Employee</th>
                    <th className="py-2.5 pr-4">Sessions</th>
                    <th className="py-2.5 pr-4">Break</th>
                    <th className="py-2.5">Finalized Work</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE4E1]">
                  {report.dailyTotals.map((d) => (
                    <tr key={`${d.localDate}:${d.employeeId}`}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{d.localDate}</td>
                      <td className="py-2.5 pr-4 text-slate-800">{d.employeeName}</td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        {d.completedCount} completed / {d.incompleteCount} incomplete
                      </td>
                      <td className="py-2.5 pr-4 text-slate-700">
                        {formatDurationMinutes(d.breakMinutes)}
                      </td>
                      <td className="py-2.5 font-semibold text-slate-900">
                        {d.workedMinutes === null ? '—' : formatDurationMinutes(d.workedMinutes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-slate-500">
              No daily totals for the selected filters.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Detailed Rows */}
      <Card>
        <CardHeader>
          <CardTitle>Detailed Session Rows</CardTitle>
          <CardDescription>
            Showing {report?.items.length ?? 0} of {total} matching sessions
          </CardDescription>
        </CardHeader>
        <CardContent>
          {reportQuery.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : reportQuery.isError ? (
            <Alert variant="error">
              {reportQuery.error instanceof ApiError
                ? reportQuery.error.message
                : 'Failed to load team report.'}
            </Alert>
          ) : report && report.items.length > 0 ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#DCE4E1] text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th className="py-3 pr-4">Employee</th>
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
                    {report.items.map((row) => (
                      <tr key={row.id}>
                        <td className="py-3 pr-4 font-medium text-slate-900">{row.employeeName}</td>
                        <td className="py-3 pr-4 text-slate-700">{row.localDate}</td>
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
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CorrectionStatusBadge status={row.correctionStatus} />
                            {row.hasApprovedCorrection ? (
                              <Badge variant="default" className="text-[10px]">
                                Corrected
                              </Badge>
                            ) : null}
                          </div>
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
