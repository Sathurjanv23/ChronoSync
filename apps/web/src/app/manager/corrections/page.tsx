'use client';

import * as React from 'react';
import { ChevronLeft, ChevronRight, ClipboardCheck, History, RotateCcw } from 'lucide-react';
import { useCorrectionsList } from '@/hooks/use-corrections';
import { ApiError } from '@/lib/api-client';
import {
  DEFAULT_TIMEZONE,
  formatDurationMinutes,
  formatSignedMinutes,
  formatUtcDateTime,
  getTimezoneOptions,
} from '@/lib/time';
import type { CorrectionStatus } from '@/types/api';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { CorrectionStatusBadge } from '@/components/attendance/status-badges';
import { ManagerCorrectionReviewDialog } from '@/components/attendance/manager-correction-review-dialog';
import { SessionAuditDialog } from '@/components/attendance/session-audit-dialog';

export default function ManagerCorrectionsPage() {
  const [status, setStatus] = React.useState<'ALL' | CorrectionStatus>('PENDING');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [timezone, setTimezone] = React.useState(DEFAULT_TIMEZONE);
  const [page, setPage] = React.useState(1);
  const pageSize = 10;

  const [reviewId, setReviewId] = React.useState<string | null>(null);
  const [auditSessionId, setAuditSessionId] = React.useState<string | null>(null);
  const [decisionBanner, setDecisionBanner] = React.useState<string | null>(null);

  const timezoneOptions = React.useMemo(() => getTimezoneOptions(), []);

  const correctionsQuery = useCorrectionsList({
    status,
    from: from || undefined,
    to: to || undefined,
    timezone,
    page,
    pageSize,
  });

  const handleClearFilters = () => {
    setStatus('PENDING');
    setFrom('');
    setTo('');
    setTimezone(DEFAULT_TIMEZONE);
    setPage(1);
  };

  const total = correctionsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      {decisionBanner ? <Alert variant="success">{decisionBanner}</Alert> : null}

      <Card>
        <CardHeader>
          <CardTitle>Correction Review Queue</CardTitle>
          <CardDescription>
            Review team correction requests, compare historical before/proposed timestamps, and
            record auditable decisions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label htmlFor="mgr-corr-status" className="text-xs font-medium text-slate-600">
                Status
              </label>
              <Select
                id="mgr-corr-status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as 'ALL' | CorrectionStatus);
                  setPage(1);
                }}
              >
                <option value="PENDING">Pending</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
                <option value="ALL">All statuses</option>
              </Select>
            </div>

            <div className="space-y-1">
              <label htmlFor="mgr-corr-from" className="text-xs font-medium text-slate-600">
                From date
              </label>
              <Input
                id="mgr-corr-from"
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="mgr-corr-to" className="text-xs font-medium text-slate-600">
                To date
              </label>
              <Input
                id="mgr-corr-to"
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="mgr-corr-tz" className="text-xs font-medium text-slate-600">
                Timezone
              </label>
              <Select
                id="mgr-corr-tz"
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
          </div>

          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Showing {correctionsQuery.data?.items.length ?? 0} of {total} matching requests
            </p>
            <Button variant="outline" size="sm" onClick={handleClearFilters}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset filters</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Team Requests</CardTitle>
          <CardDescription>Displayed in {timezone}</CardDescription>
        </CardHeader>
        <CardContent>
          {correctionsQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : correctionsQuery.isError ? (
            <Alert variant="error">
              {correctionsQuery.error instanceof ApiError
                ? correctionsQuery.error.message
                : 'Failed to load team correction requests.'}
            </Alert>
          ) : correctionsQuery.data && correctionsQuery.data.items.length > 0 ? (
            <>
              <div className="divide-y divide-[#DCE4E1] rounded-lg border border-[#DCE4E1]">
                {correctionsQuery.data.items.map((item) => (
                  <div
                    key={item.id}
                    data-testid="correction-row"
                    className="flex flex-col justify-between gap-4 p-4 lg:flex-row lg:items-center"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {item.employee.name}
                        </span>
                        <CorrectionStatusBadge status={item.status} />
                        {item.isStale ? <Badge variant="destructive">Stale</Badge> : null}
                        {item.originalEnd === null ? (
                          <Badge variant="warning">Missing original clock-out</Badge>
                        ) : null}
                      </div>

                      <p className="text-xs text-slate-600">
                        <strong>Before:</strong> {formatUtcDateTime(item.beforeStart, timezone)}{' '}
                        &rarr;{' '}
                        {item.beforeEnd
                          ? formatUtcDateTime(item.beforeEnd, timezone)
                          : 'Missing clock-out'}{' '}
                        ({formatDurationMinutes(item.beforeMinutes)}) &middot;{' '}
                        <strong>Proposed:</strong> {formatUtcDateTime(item.proposedStart, timezone)}{' '}
                        &rarr; {formatUtcDateTime(item.proposedEnd, timezone)} (
                        {formatDurationMinutes(item.proposedMinutes)})
                      </p>

                      <p className="text-xs text-slate-700">{item.reason}</p>

                      {item.reviewer ? (
                        <p className="text-xs text-slate-500">
                          Reviewed by {item.reviewer.name}
                          {item.reviewNote ? ` — "${item.reviewNote}"` : ''}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 lg:flex-col lg:items-end">
                      <div className="text-left lg:text-right">
                        <p className="text-sm font-semibold text-slate-900">
                          {formatSignedMinutes(item.adjustmentMinutes)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Submitted {formatUtcDateTime(item.createdAt, timezone)}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setAuditSessionId(item.sessionId)}
                        >
                          <History className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Audit</span>
                        </Button>
                        <Button
                          size="sm"
                          variant={item.status === 'PENDING' ? 'default' : 'outline'}
                          onClick={() => setReviewId(item.id)}
                          data-testid={`btn-review-${item.id}`}
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{item.status === 'PENDING' ? 'Review' : 'Details'}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-center justify-between text-sm">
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
              No correction requests match the current filter.
            </p>
          )}
        </CardContent>
      </Card>

      <ManagerCorrectionReviewDialog
        correctionId={reviewId}
        timezone={timezone}
        onOpenChange={(open) => {
          if (!open) setReviewId(null);
        }}
        onDecisionComplete={(msg) => setDecisionBanner(msg)}
      />

      <SessionAuditDialog
        sessionId={auditSessionId}
        timezone={timezone}
        onOpenChange={(open) => {
          if (!open) setAuditSessionId(null);
        }}
      />
    </div>
  );
}
