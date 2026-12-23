'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  Hourglass,
  RotateCcw,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useTeamReport } from '@/hooks/use-attendance';
import { useCorrectionsList } from '@/hooks/use-corrections';
import { ApiError } from '@/lib/api-client';
import {
  DEFAULT_TIMEZONE,
  formatDurationMinutes,
  formatLocalDateHeader,
  formatSignedMinutes,
  formatUtcDateTime,
  formatUtcTime,
  getTimezoneOptions,
} from '@/lib/time';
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

export default function ManagerOverviewPage() {
  const { user } = useAuth();
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [timezone, setTimezone] = React.useState(DEFAULT_TIMEZONE);

  const timezoneOptions = React.useMemo(() => getTimezoneOptions(), []);

  const teamQuery = useTeamReport({
    from: from || undefined,
    to: to || undefined,
    timezone,
    page: 1,
    pageSize: 5,
  });

  const pendingCorrectionsQuery = useCorrectionsList({
    status: 'PENDING',
    from: from || undefined,
    to: to || undefined,
    timezone,
    page: 1,
    pageSize: 5,
  });

  const report = teamQuery.data;
  const summary = report?.summary;

  const handleResetFilters = () => {
    setFrom('');
    setTo('');
    setTimezone(DEFAULT_TIMEZONE);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            {user?.teamName ?? 'Team'} Overview
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Manager: <span className="font-medium text-slate-800">{user?.name}</span> &middot;{' '}
            {formatLocalDateHeader(timezone, report?.asOf)} &middot;{' '}
            <span className="font-medium text-slate-800">{timezone}</span>
          </p>
        </div>
      </div>

      {/* Scope & Filters */}
      <Card>
        <CardHeader>
          <CardTitle>Reporting Period &amp; Timezone</CardTitle>
          <CardDescription>
            Summary totals reflect all matching team attendance sessions across the full filtered
            dataset.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label htmlFor="mgr-ov-from" className="text-xs font-medium text-slate-600">
                From date
              </label>
              <Input
                id="mgr-ov-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="mgr-ov-to" className="text-xs font-medium text-slate-600">
                To date
              </label>
              <Input
                id="mgr-ov-to"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="mgr-ov-tz" className="text-xs font-medium text-slate-600">
                Reporting timezone
              </label>
              <Select id="mgr-ov-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                {timezoneOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex items-end">
              <Button variant="outline" size="sm" onClick={handleResetFilters}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset filters</span>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {teamQuery.isError ? (
        <Alert variant="error" title="Unable to load team overview">
          {teamQuery.error instanceof ApiError
            ? teamQuery.error.message
            : 'Network error while loading team report.'}
        </Alert>
      ) : null}

      {/* Full-dataset Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Finalized Working Time</span>
              <Clock className="h-4 w-4 text-[#14795C]" aria-hidden="true" />
            </div>
            {teamQuery.isLoading ? (
              <Skeleton className="mt-2 h-8 w-28" />
            ) : (
              <>
                <p
                  className="mt-1.5 text-2xl font-bold text-[#14795C]"
                  data-testid="summary-worked"
                >
                  {summary ? formatDurationMinutes(summary.totalWorkedMinutes) : '—'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Across {summary?.completedCount ?? 0} completed sessions
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Active &amp; Overdue Sessions</span>
              <AlertTriangle className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
            </div>
            {teamQuery.isLoading ? (
              <Skeleton className="mt-2 h-8 w-24" />
            ) : (
              <>
                <p className="mt-1.5 text-2xl font-bold text-slate-900">
                  {summary?.activeCount ?? 0} active &middot; {summary?.overdueCount ?? 0} overdue
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Session counts ({summary?.totalRecords ?? 0} total matching sessions)
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Corrections Summary</span>
              <FileCheck2 className="h-4 w-4 text-[#14795C]" aria-hidden="true" />
            </div>
            {teamQuery.isLoading ? (
              <Skeleton className="mt-2 h-8 w-32" />
            ) : (
              <>
                <p className="mt-1.5 text-2xl font-bold text-slate-900">
                  {summary?.pendingCorrectionCount ?? 0} pending
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {summary?.approvedCorrectedSessionCount ?? 0} sessions with approved corrections
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Team Attendance & Pending Corrections */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Recent Team Attendance</CardTitle>
              <CardDescription>Latest 5 sessions for {report?.teamName ?? 'team'}</CardDescription>
            </div>
            <Link
              href="/manager/attendance"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#14795C] hover:underline"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardHeader>
          <CardContent>
            {teamQuery.isLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : report && report.items.length > 0 ? (
              <div className="divide-y divide-[#DCE4E1]">
                {report.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-slate-900">
                          {item.employeeName}
                        </span>
                        <AttendanceStatusBadge status={item.status} />
                        {item.hasApprovedCorrection ? (
                          <Badge variant="default" className="text-[10px]">
                            Corrected
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {item.localDate} &middot; {formatUtcTime(item.currentStart, timezone)} –{' '}
                        {item.currentEnd ? formatUtcTime(item.currentEnd, timezone) : 'In progress'}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold text-slate-900">
                        {formatDurationMinutes(item.workedMinutes)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {item.workedMinutes === null ? 'Incomplete' : 'Finalized'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-slate-500">
                No team attendance sessions match this period.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Pending Correction Requests</CardTitle>
              <CardDescription>
                {pendingCorrectionsQuery.data?.total ?? 0} awaiting review
              </CardDescription>
            </div>
            <Link
              href="/manager/corrections"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#14795C] hover:underline"
            >
              <span>Review queue</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardHeader>
          <CardContent>
            {pendingCorrectionsQuery.isLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : pendingCorrectionsQuery.isError ? (
              <Alert variant="error">Failed to load pending correction requests.</Alert>
            ) : pendingCorrectionsQuery.data && pendingCorrectionsQuery.data.items.length > 0 ? (
              <div className="divide-y divide-[#DCE4E1]">
                {pendingCorrectionsQuery.data.items.map((corr) => (
                  <div
                    key={corr.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-slate-900">
                          {corr.employee.name}
                        </span>
                        <CorrectionStatusBadge status={corr.status} />
                        {corr.isStale ? <Badge variant="destructive">Stale</Badge> : null}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatUtcDateTime(corr.proposedStart, timezone)} &rarr;{' '}
                        {formatUtcDateTime(corr.proposedEnd, timezone)}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-600">{corr.reason}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold text-slate-900">
                        {formatSignedMinutes(corr.adjustmentMinutes)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatDurationMinutes(corr.proposedMinutes)} proposed
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center py-6 text-center text-sm text-slate-500">
                <CheckCircle2 className="mb-1.5 h-5 w-5 text-[#14795C]" aria-hidden="true" />
                <p>No pending corrections in your team queue.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Daily Totals Preview */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>Daily Team Totals</CardTitle>
            <CardDescription>Grouped by employee and local start date ({timezone})</CardDescription>
          </div>
          <Link
            href="/manager/reports"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#14795C] hover:underline"
          >
            <span>Full report &amp; CSV</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </CardHeader>
        <CardContent>
          {teamQuery.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : report && report.dailyTotals.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#DCE4E1] text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2.5 pr-4">Date</th>
                    <th className="py-2.5 pr-4">Employee</th>
                    <th className="py-2.5 pr-4">Sessions</th>
                    <th className="py-2.5 pr-4">Break</th>
                    <th className="py-2.5">Finalized Work</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE4E1]">
                  {report.dailyTotals.slice(0, 6).map((row) => (
                    <tr key={`${row.localDate}:${row.employeeId}`}>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">{row.localDate}</td>
                      <td className="py-2.5 pr-4 text-slate-800">{row.employeeName}</td>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        {row.completedCount} completed / {row.incompleteCount} incomplete
                      </td>
                      <td className="py-2.5 pr-4 text-slate-700">
                        {formatDurationMinutes(row.breakMinutes)}
                      </td>
                      <td className="py-2.5 font-semibold text-slate-900">
                        {row.workedMinutes === null ? (
                          <span title="Incomplete sessions only">—</span>
                        ) : (
                          formatDurationMinutes(row.workedMinutes)
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-500">
              <Hourglass className="h-4 w-4" aria-hidden="true" />
              <span>No daily totals for the selected filters.</span>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
