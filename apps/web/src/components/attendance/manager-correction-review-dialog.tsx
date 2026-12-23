'use client';

import * as React from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import {
  useApproveCorrection,
  useCorrectionDetail,
  useRejectCorrection,
} from '@/hooks/use-corrections';
import { ApiError } from '@/lib/api-client';
import {
  formatDurationMinutes,
  formatSignedMinutes,
  formatUtcDateTimeWithOffset,
} from '@/lib/time';
import type { CorrectionItem } from '@/types/api';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { CorrectionStatusBadge } from './status-badges';

interface ManagerCorrectionReviewDialogProps {
  correctionId: string | null;
  timezone: string;
  onOpenChange: (open: boolean) => void;
  onDecisionComplete?: (message: string) => void;
}

function ReviewDialogBody({
  item,
  timezone,
  onClose,
  onDecisionComplete,
}: {
  item: CorrectionItem;
  timezone: string;
  onClose: () => void;
  onDecisionComplete?: (message: string) => void;
}) {
  const approveMutation = useApproveCorrection();
  const rejectMutation = useRejectCorrection();

  const [reviewNote, setReviewNote] = React.useState('');
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [confirmMode, setConfirmMode] = React.useState<'approve' | 'reject' | null>(null);

  const isPendingMutation = approveMutation.isPending || rejectMutation.isPending;

  const handleOpenApproveConfirm = () => {
    setActionError(null);
    if (reviewNote.trim().length > 500) {
      setActionError('Review note cannot exceed 500 characters.');
      return;
    }
    setConfirmMode('approve');
  };

  const handleOpenRejectConfirm = () => {
    setActionError(null);
    const trimmed = reviewNote.trim();
    if (trimmed.length < 3 || trimmed.length > 500) {
      setActionError('A rejection reason between 3 and 500 characters is required.');
      return;
    }
    setConfirmMode('reject');
  };

  const handleConfirmDecision = async () => {
    if (isPendingMutation || !confirmMode) return;
    const mode = confirmMode;
    setConfirmMode(null);
    setActionError(null);

    try {
      if (mode === 'approve') {
        const trimmed = reviewNote.trim();
        await approveMutation.mutateAsync({
          id: item.id,
          payload: trimmed ? { reviewNote: trimmed } : {},
        });
        onClose();
        onDecisionComplete?.(
          `Approved correction for ${item.employee.name}. Effective attendance updated; original timestamps preserved.`,
        );
      } else {
        await rejectMutation.mutateAsync({
          id: item.id,
          payload: { reviewNote: reviewNote.trim() },
        });
        onClose();
        onDecisionComplete?.(
          `Rejected correction for ${item.employee.name}. Effective attendance remains unchanged.`,
        );
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setActionError(err.message);
      } else {
        setActionError('Unable to complete review decision. Please refresh and try again.');
      }
    }
  };

  return (
    <div className="space-y-4 text-sm">
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE4E1] pb-3">
        <div>
          <p className="font-semibold text-slate-900">{item.employee.name}</p>
          <p className="text-xs text-slate-500">
            {item.employee.email} &middot; {item.employee.teamName}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CorrectionStatusBadge status={item.status} />
          {item.isStale ? <Badge variant="destructive">Stale</Badge> : null}
          <span className="text-xs text-slate-500">
            v{item.baseVersion} / current v{item.currentVersion}
          </span>
        </div>
      </div>

      {item.status === 'PENDING' && item.isStale ? (
        <Alert variant="warning" title="Stale correction request">
          This attendance session was modified after the correction was submitted (version{' '}
          {item.baseVersion} &rarr; {item.currentVersion}). Approval is disabled; reject with a
          reason so the employee can submit a replacement request.
        </Alert>
      ) : null}

      {/* Original vs Historical Before vs Proposed */}
      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-[#DCE4E1] bg-slate-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Original (Immutable)
          </p>
          <p className="mt-1.5 text-xs text-slate-700">
            In: {formatUtcDateTimeWithOffset(item.originalStart, timezone)}
          </p>
          <p className="mt-0.5 text-xs text-slate-700">
            Out:{' '}
            {item.originalEnd
              ? formatUtcDateTimeWithOffset(item.originalEnd, timezone)
              : 'Missing clock-out (null)'}
          </p>
          <p className="mt-1.5 text-xs font-medium text-slate-600">
            Worked: {formatDurationMinutes(item.originalMinutes)}
          </p>
        </div>

        <div className="rounded-lg border border-[#DCE4E1] bg-[#F4F7F6]/60 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Before (At Submission)
          </p>
          <p className="mt-1.5 text-xs text-slate-800">
            In: {formatUtcDateTimeWithOffset(item.beforeStart, timezone)}
          </p>
          <p className="mt-0.5 text-xs text-slate-800">
            Out:{' '}
            {item.beforeEnd
              ? formatUtcDateTimeWithOffset(item.beforeEnd, timezone)
              : 'Missing clock-out (null)'}
          </p>
          <p className="mt-1.5 text-xs font-medium text-slate-700">
            Worked: {formatDurationMinutes(item.beforeMinutes)}
          </p>
        </div>

        <div className="rounded-lg border border-[#14795C]/30 bg-[#14795C]/5 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#14795C]">Proposed</p>
          <p className="mt-1.5 text-xs text-slate-900">
            In: {formatUtcDateTimeWithOffset(item.proposedStart, timezone)}
          </p>
          <p className="mt-0.5 text-xs text-slate-900">
            Out: {formatUtcDateTimeWithOffset(item.proposedEnd, timezone)}
          </p>
          <p className="mt-1.5 text-xs font-semibold text-[#14795C]">
            Worked: {formatDurationMinutes(item.proposedMinutes)} (
            {formatSignedMinutes(item.adjustmentMinutes)})
          </p>
        </div>
      </div>

      <div className="rounded-md border border-[#DCE4E1] bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span className="font-medium text-slate-700">Employee Reason</span>
          <span>Submitted {formatUtcDateTimeWithOffset(item.createdAt, timezone)}</span>
        </div>
        <p className="mt-1 text-slate-800">{item.reason}</p>
      </div>

      {item.status === 'PENDING' ? (
        <div className="space-y-3 border-t border-[#DCE4E1] pt-3">
          <div className="space-y-1.5">
            <label htmlFor="mgr-review-note" className="block text-xs font-medium text-slate-700">
              Manager review note (optional for approval; required 3–500 chars for rejection)
            </label>
            <Textarea
              id="mgr-review-note"
              placeholder="Enter verification note or rejection reason..."
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              maxLength={500}
              disabled={isPendingMutation}
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2.5">
            <Button variant="outline" onClick={onClose} disabled={isPendingMutation}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleOpenRejectConfirm}
              disabled={isPendingMutation}
              data-testid="btn-reject-correction"
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              <span>{rejectMutation.isPending ? 'Rejecting...' : 'Reject'}</span>
            </Button>
            <Button
              onClick={handleOpenApproveConfirm}
              disabled={isPendingMutation || item.isStale}
              data-testid="btn-approve-correction"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{approveMutation.isPending ? 'Approving...' : 'Approve'}</span>
            </Button>
          </div>
        </div>
      ) : item.reviewer ? (
        <div className="rounded-md border border-[#DCE4E1] bg-slate-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Decision by <strong className="text-slate-800">{item.reviewer.name}</strong>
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

      <ConfirmDialog
        open={confirmMode === 'approve'}
        onOpenChange={(open) => {
          if (!open) setConfirmMode(null);
        }}
        title="Confirm Correction Approval"
        description={`Approving this correction will update effective attendance timestamps for ${item.employee.name} (${formatDurationMinutes(item.beforeMinutes)} -> ${formatDurationMinutes(item.proposedMinutes)}) while preserving original timestamps for audit.`}
        confirmLabel="Confirm Approval"
        isPending={approveMutation.isPending}
        onConfirm={() => void handleConfirmDecision()}
      />

      <ConfirmDialog
        open={confirmMode === 'reject'}
        onOpenChange={(open) => {
          if (!open) setConfirmMode(null);
        }}
        title="Confirm Correction Rejection"
        description={`Rejecting this correction will keep ${item.employee.name}'s effective attendance unchanged and record your review note in the audit trail.`}
        confirmLabel="Confirm Rejection"
        variant="destructive"
        isPending={rejectMutation.isPending}
        onConfirm={() => void handleConfirmDecision()}
      />
    </div>
  );
}

export function ManagerCorrectionReviewDialog({
  correctionId,
  timezone,
  onOpenChange,
  onDecisionComplete,
}: ManagerCorrectionReviewDialogProps) {
  const detailQuery = useCorrectionDetail(correctionId);

  return (
    <Dialog
      open={Boolean(correctionId)}
      onOpenChange={onOpenChange}
      title="Review Correction Request"
      description={`Historical snapshot comparison (${timezone})`}
      maxWidthClass="max-w-3xl"
    >
      {detailQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : detailQuery.isError ? (
        <Alert variant="error">
          {detailQuery.error instanceof ApiError
            ? detailQuery.error.message
            : 'Unable to load correction details.'}
        </Alert>
      ) : detailQuery.data ? (
        <ReviewDialogBody
          key={`${detailQuery.data.id}:${detailQuery.data.status}:${detailQuery.data.currentVersion}`}
          item={detailQuery.data}
          timezone={timezone}
          onClose={() => onOpenChange(false)}
          onDecisionComplete={onDecisionComplete}
        />
      ) : null}
    </Dialog>
  );
}
