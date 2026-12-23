'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, Coffee, LogIn, LogOut, Play, RefreshCw } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import {
  useActiveAttendance,
  useAttendanceHistory,
  useAttendanceMutations,
} from '@/hooks/use-attendance';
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
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { LiveTimer } from '@/components/attendance/live-timer';
import {
  ActiveStateBadge,
  AttendanceStatusBadge,
  CorrectionStatusBadge,
} from '@/components/attendance/status-badges';

export default function EmployeeOverviewPage() {
  const { user } = useAuth();
  const [timezone, setTimezone] = React.useState(DEFAULT_TIMEZONE);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = React.useState<string | null>(null);
  const [confirmClockOutOpen, setConfirmClockOutOpen] = React.useState(false);

  const activeQuery = useActiveAttendance();
  const historyQuery = useAttendanceHistory({ timezone, page: 1, pageSize: 5 });
  const pendingCorrectionsQuery = useCorrectionsList({
    status: 'PENDING',
    timezone,
    page: 1,
    pageSize: 5,
  });

  const { clockIn, breakStart, breakEnd, clockOut } = useAttendanceMutations();
  const isMutating =
    clockIn.isPending || breakStart.isPending || breakEnd.isPending || clockOut.isPending;

  const timezoneOptions = React.useMemo(() => getTimezoneOptions(), []);
  const active = activeQuery.data;

  const runMutation = async (fn: () => Promise<unknown>, successMessage: string) => {
    if (isMutating) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      await fn();
      setActionSuccess(successMessage);
    } catch (err) {
      if (err instanceof ApiError) {
        setActionError(err.message);
      } else {
        setActionError('Unable to complete attendance action. Please refresh and try again.');
      }
    }
  };

  const handleClockOutConfirm = async () => {
    setConfirmClockOutOpen(false);
    await runMutation(() => clockOut.mutateAsync(), 'Clocked out successfully. Session finalized.');
  };

  return (
    <div className="space-y-6">
      {/* Greeting & Timezone Bar */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Welcome back, {user?.name ?? 'Employee'}
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            {formatLocalDateHeader(timezone, active?.asOf)} &middot;{' '}
            <span className="font-medium text-slate-800">{timezone}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="overview-timezone" className="text-xs font-medium text-slate-600">
            Display timezone
          </label>
          <Select
            id="overview-timezone"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="w-48"
          >
            {timezoneOptions.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {actionError ? <Alert variant="error">{actionError}</Alert> : null}
      {actionSuccess ? <Alert variant="success">{actionSuccess}</Alert> : null}

      {active?.missingClockOutWarning ? (
        <Alert variant="warning" title="Missing clock-out warning">
          Your active attendance session has exceeded the standard shift threshold. Please clock out
          if your shift has ended, or submit a correction request under My Attendance if you missed
          clocking out.
        </Alert>
      ) : null}

      {/* Active Shift & Controls */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Live Attendance Status</CardTitle>
            <CardDescription>
              Authoritative server-synchronized shift and break controls.
            </CardDescription>
          </div>
          {active ? <ActiveStateBadge state={active.state} /> : <Skeleton className="h-6 w-24" />}
        </CardHeader>

        <CardContent className="space-y-6">
          {activeQuery.isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-12 w-52" />
              <div className="grid gap-3 sm:grid-cols-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            </div>
          ) : activeQuery.isError ? (
            <Alert variant="error" title="Unable to load active attendance">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  {activeQuery.error instanceof ApiError
                    ? activeQuery.error.message
                    : 'Network error while fetching active attendance.'}
                </span>
                <Button size="sm" variant="outline" onClick={() => void activeQuery.refetch()}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </Button>
              </div>
            </Alert>
          ) : active ? (
            <>
              <div className="flex flex-col justify-between gap-6 border-b border-[#DCE4E1] pb-6 lg:flex-row lg:items-center">
                <LiveTimer active={active} />

                <div className="flex flex-wrap gap-2.5">
                  <Button
                    onClick={() =>
                      void runMutation(() => clockIn.mutateAsync(), 'Clocked in successfully.')
                    }
                    disabled={active.state !== 'IDLE' || isMutating}
                    data-testid="btn-clock-in"
                  >
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    <span>{clockIn.isPending ? 'Clocking in...' : 'Clock In'}</span>
                  </Button>

                  <Button
                    variant="outline"
                    onClick={() =>
                      void runMutation(() => breakStart.mutateAsync(), 'Break started.')
                    }
                    disabled={active.state !== 'WORKING' || isMutating}
                    data-testid="btn-break-start"
                  >
                    <Coffee className="h-4 w-4" aria-hidden="true" />
                    <span>{breakStart.isPending ? 'Starting...' : 'Start Break'}</span>
                  </Button>

                  <Button
                    variant="warning"
                    onClick={() =>
                      void runMutation(() => breakEnd.mutateAsync(), 'Break ended. Back to work.')
                    }
                    disabled={active.state !== 'ON_BREAK' || isMutating}
                    data-testid="btn-break-end"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>{breakEnd.isPending ? 'Ending...' : 'End Break'}</span>
                  </Button>

                  <Button
                    variant="destructive"
                    onClick={() => setConfirmClockOutOpen(true)}
                    disabled={active.state !== 'WORKING' || isMutating}
                    data-testid="btn-clock-out"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>{clockOut.isPending ? 'Clocking out...' : 'Clock Out'}</span>
                  </Button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-md border border-[#DCE4E1] bg-[#F4F7F6]/60 p-3.5">
                  <p className="text-xs font-medium text-slate-500">Clock-in time</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {active.currentStart ? formatUtcDateTime(active.currentStart, timezone) : '—'}
                  </p>
                </div>
                <div className="rounded-md border border-[#DCE4E1] bg-[#F4F7F6]/60 p-3.5">
                  <p className="text-xs font-medium text-slate-500">Completed breaks</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {formatDurationMinutes(active.completedBreakMinutes)}
                  </p>
                </div>
                <div className="rounded-md border border-[#DCE4E1] bg-[#F4F7F6]/60 p-3.5">
                  <p className="text-xs font-medium text-slate-500">Server sync time</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {formatUtcTime(active.asOf, timezone)} ({timezone})
                  </p>
                </div>
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>

      {/* Recent Attendance & Pending Corrections */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Recent Attendance</CardTitle>
              <CardDescription>Latest 5 sessions in {timezone}</CardDescription>
            </div>
            <Link
              href="/employee/attendance"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#14795C] hover:underline"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardHeader>
          <CardContent>
            {historyQuery.isLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : historyQuery.isError ? (
              <Alert variant="error">Failed to load recent attendance records.</Alert>
            ) : historyQuery.data && historyQuery.data.items.length > 0 ? (
              <div className="divide-y divide-[#DCE4E1]">
                {historyQuery.data.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-900">{item.localDate}</span>
                        <AttendanceStatusBadge status={item.status} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatUtcTime(item.currentStart, timezone)} –{' '}
                        {item.currentEnd ? formatUtcTime(item.currentEnd, timezone) : 'In progress'}
                        {' · '}Break {formatDurationMinutes(item.breakMinutes)}
                      </p>
                    </div>
                    <div className="text-right">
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
                No attendance sessions recorded yet.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Pending Corrections</CardTitle>
              <CardDescription>Requests awaiting manager review</CardDescription>
            </div>
            <Link
              href="/employee/corrections"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#14795C] hover:underline"
            >
              <span>Manage</span>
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
                        <CorrectionStatusBadge status={corr.status} />
                        {corr.isStale ? <Badge variant="destructive">Stale</Badge> : null}
                        <span className="text-xs text-slate-500">
                          {formatUtcDateTime(corr.proposedStart, timezone)}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-xs text-slate-600">{corr.reason}</p>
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
              <p className="py-6 text-center text-sm text-slate-500">
                No pending correction requests.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmClockOutOpen}
        onOpenChange={setConfirmClockOutOpen}
        title="Confirm Clock Out"
        description="Are you sure you want to end your current shift? Finalized working minutes will be calculated from your effective shift and break timestamps."
        confirmLabel="Clock Out"
        variant="destructive"
        isPending={clockOut.isPending}
        onConfirm={() => void handleClockOutConfirm()}
      />
    </div>
  );
}
