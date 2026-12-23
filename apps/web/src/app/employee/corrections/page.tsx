'use client';

import * as React from 'react';
import { ChevronLeft, ChevronRight, Eye, Plus } from 'lucide-react';
import { useAttendanceHistory } from '@/hooks/use-attendance';
import { useCorrectionsList } from '@/hooks/use-corrections';
import { ApiError } from '@/lib/api-client';
import {
  DEFAULT_TIMEZONE,
  formatDurationMinutes,
  formatSignedMinutes,
  formatUtcDateTime,
  getTimezoneOptions,
} from '@/lib/time';
import type { AttendanceHistoryItem, CorrectionStatus } from '@/types/api';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { CorrectionStatusBadge } from '@/components/attendance/status-badges';
import { CorrectionDetailDialog } from '@/components/attendance/correction-detail-dialog';
import { CorrectionFormDialog } from '@/components/attendance/correction-form-dialog';

export default function EmployeeCorrectionsPage() {
  const [status, setStatus] = React.useState<'ALL' | CorrectionStatus>('ALL');
  const [timezone, setTimezone] = React.useState(DEFAULT_TIMEZONE);
  const [page, setPage] = React.useState(1);
  const pageSize = 10;

  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [selectedSessionId, setSelectedSessionId] = React.useState('');
  const [formSession, setFormSession] = React.useState<AttendanceHistoryItem | null>(null);
  const [successMessage, setSuccessMessage] = React.useState<string | null>(null);

  const timezoneOptions = React.useMemo(() => getTimezoneOptions(), []);

  const correctionsQuery = useCorrectionsList({
    status,
    timezone,
    page,
    pageSize,
  });

  const eligibleSessionsQuery = useAttendanceHistory({
    timezone,
    page: 1,
    pageSize: 20,
  });

  const eligibleSessions = React.useMemo(
    () =>
      (eligibleSessionsQuery.data?.items ?? []).filter(
        (s) =>
          s.correctionStatus !== 'PENDING' && (s.status === 'COMPLETED' || s.status === 'OVERDUE'),
      ),
    [eligibleSessionsQuery.data],
  );

  const total = correctionsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const handleStartNewCorrection = () => {
    const match = eligibleSessions.find((s) => s.id === selectedSessionId) ?? eligibleSessions[0];
    if (match) {
      setFormSession(match);
    }
  };

  return (
    <div className="space-y-6">
      {successMessage ? <Alert variant="success">{successMessage}</Alert> : null}

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <CardTitle>My Corrections</CardTitle>
            <CardDescription>
              Submit timesheet corrections for completed or overdue sessions and track manager
              decisions.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            {eligibleSessions.length > 0 ? (
              <>
                <div className="space-y-1">
                  <label
                    htmlFor="eligible-session"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Eligible session
                  </label>
                  <Select
                    id="eligible-session"
                    value={selectedSessionId || eligibleSessions[0]?.id || ''}
                    onChange={(e) => setSelectedSessionId(e.target.value)}
                    className="w-56"
                  >
                    {eligibleSessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.localDate} ({s.status})
                      </option>
                    ))}
                  </Select>
                </div>
                <Button onClick={handleStartNewCorrection}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>New Correction</span>
                </Button>
              </>
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <div className="space-y-1">
              <label
                htmlFor="corr-filter-status"
                className="block text-xs font-medium text-slate-600"
              >
                Status
              </label>
              <Select
                id="corr-filter-status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as 'ALL' | CorrectionStatus);
                  setPage(1);
                }}
                className="w-40"
              >
                <option value="ALL">All statuses</option>
                <option value="PENDING">Pending</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </Select>
            </div>

            <div className="space-y-1">
              <label htmlFor="corr-timezone" className="block text-xs font-medium text-slate-600">
                Display timezone
              </label>
              <Select
                id="corr-timezone"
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

          {correctionsQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : correctionsQuery.isError ? (
            <Alert variant="error">
              {correctionsQuery.error instanceof ApiError
                ? correctionsQuery.error.message
                : 'Failed to load correction requests.'}
            </Alert>
          ) : correctionsQuery.data && correctionsQuery.data.items.length > 0 ? (
            <>
              <div className="divide-y divide-[#DCE4E1] rounded-lg border border-[#DCE4E1]">
                {correctionsQuery.data.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CorrectionStatusBadge status={item.status} />
                        {item.isStale ? <Badge variant="destructive">Stale</Badge> : null}
                        <span className="text-xs text-slate-500">
                          Submitted {formatUtcDateTime(item.createdAt, timezone)}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-slate-900">
                        Proposed: {formatUtcDateTime(item.proposedStart, timezone)} &rarr;{' '}
                        {formatUtcDateTime(item.proposedEnd, timezone)}
                      </p>
                      <p className="text-xs text-slate-600">{item.reason}</p>
                      {item.reviewNote ? (
                        <p className="text-xs text-slate-700">
                          <strong>Manager note:</strong> {item.reviewNote}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center justify-between gap-4 sm:flex-col sm:items-end">
                      <div className="text-right">
                        <p className="text-sm font-semibold text-slate-900">
                          {formatSignedMinutes(item.adjustmentMinutes)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatDurationMinutes(item.proposedMinutes)} total
                        </p>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => setDetailId(item.id)}>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Details</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2 text-sm">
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
              No correction requests found for the selected filter.
            </p>
          )}
        </CardContent>
      </Card>

      <CorrectionDetailDialog
        correctionId={detailId}
        timezone={timezone}
        onOpenChange={(open) => {
          if (!open) setDetailId(null);
        }}
      />

      <CorrectionFormDialog
        session={formSession}
        timezone={timezone}
        onOpenChange={(open) => {
          if (!open) setFormSession(null);
        }}
        onSuccess={() =>
          setSuccessMessage('Correction request submitted and queued for manager review.')
        }
      />
    </div>
  );
}
