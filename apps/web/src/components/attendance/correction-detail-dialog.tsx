'use client';

import * as React from 'react';
import { useCorrectionDetail } from '@/hooks/use-corrections';
import { ApiError } from '@/lib/api-client';
import {
  formatDurationMinutes,
  formatSignedMinutes,
  formatUtcDateTimeWithOffset,
} from '@/lib/time';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { CorrectionStatusBadge } from './status-badges';

interface CorrectionDetailDialogProps {
  correctionId: string | null;
  timezone: string;
  onOpenChange: (open: boolean) => void;
}

export function CorrectionDetailDialog({
  correctionId,
  timezone,
  onOpenChange,
}: CorrectionDetailDialogProps) {
  const detailQuery = useCorrectionDetail(correctionId);
  const item = detailQuery.data;

  return (
    <Dialog
      open={Boolean(correctionId)}
      onOpenChange={onOpenChange}
      title="Correction Request Details"
      description={`Displayed in ${timezone}`}
      maxWidthClass="max-w-xl"
    >
      {detailQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : detailQuery.isError ? (
        <Alert variant="error">
          {detailQuery.error instanceof ApiError
            ? detailQuery.error.message
            : 'Failed to load correction details.'}
        </Alert>
      ) : item ? (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CorrectionStatusBadge status={item.status} />
              {item.isStale ? <Badge variant="destructive">Stale (session modified)</Badge> : null}
            </div>
            <span className="text-xs text-slate-500">
              Version v{item.baseVersion} (current v{item.currentVersion})
            </span>
          </div>

          <div className="grid gap-3 rounded-lg border border-[#DCE4E1] bg-[#F4F7F6]/50 p-3.5 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium text-slate-500">Before (at submission)</p>
              <p className="mt-1 text-xs text-slate-800">
                In: {formatUtcDateTimeWithOffset(item.beforeStart, timezone)}
              </p>
              <p className="text-xs text-slate-800">
                Out:{' '}
                {item.beforeEnd
                  ? formatUtcDateTimeWithOffset(item.beforeEnd, timezone)
                  : 'Missing clock-out'}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-600">
                Worked: {formatDurationMinutes(item.beforeMinutes)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Proposed</p>
              <p className="mt-1 text-xs text-slate-800">
                In: {formatUtcDateTimeWithOffset(item.proposedStart, timezone)}
              </p>
              <p className="text-xs text-slate-800">
                Out: {formatUtcDateTimeWithOffset(item.proposedEnd, timezone)}
              </p>
              <p className="mt-1 text-xs font-medium text-[#14795C]">
                Worked: {formatDurationMinutes(item.proposedMinutes)} (
                {formatSignedMinutes(item.adjustmentMinutes)})
              </p>
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-500">Employee Reason</p>
            <p className="mt-1 rounded-md border border-[#DCE4E1] bg-white p-3 text-slate-800">
              {item.reason}
            </p>
          </div>

          {item.reviewer ? (
            <div className="rounded-md border border-[#DCE4E1] bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Reviewed by <strong className="text-slate-800">{item.reviewer.name}</strong>
                </span>
                {item.reviewedAt ? (
                  <span>{formatUtcDateTimeWithOffset(item.reviewedAt, timezone)}</span>
                ) : null}
              </div>
              {item.reviewNote ? (
                <p className="mt-1.5 text-sm text-slate-800">{item.reviewNote}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  );
}
