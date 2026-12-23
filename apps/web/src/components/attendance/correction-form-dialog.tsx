'use client';

import * as React from 'react';
import { useCreateCorrection } from '@/hooks/use-corrections';
import { ApiError } from '@/lib/api-client';
import { datetimeLocalToOffsetIso, formatUtcDateTime, isoToDatetimeLocal } from '@/lib/time';
import type { AttendanceHistoryItem } from '@/types/api';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

interface CorrectionFormDialogProps {
  session: AttendanceHistoryItem | null;
  timezone: string;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

function CorrectionFormBody({
  session,
  timezone,
  onClose,
  onSuccess,
}: {
  session: AttendanceHistoryItem;
  timezone: string;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const createCorrection = useCreateCorrection();
  const [proposedStart, setProposedStart] = React.useState(() =>
    isoToDatetimeLocal(session.currentStart, timezone),
  );
  const [proposedEnd, setProposedEnd] = React.useState(() =>
    isoToDatetimeLocal(session.currentEnd, timezone),
  );
  const [reason, setReason] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (createCorrection.isPending) return;
    setFormError(null);

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3 || trimmedReason.length > 500) {
      setFormError('Reason must be between 3 and 500 characters.');
      return;
    }

    const startConv = datetimeLocalToOffsetIso(proposedStart, timezone);
    if ('error' in startConv) {
      setFormError(`Proposed start: ${startConv.error}`);
      return;
    }

    if (!proposedEnd) {
      setFormError('Proposed end timestamp is required.');
      return;
    }
    const endConv = datetimeLocalToOffsetIso(proposedEnd, timezone);
    if ('error' in endConv) {
      setFormError(`Proposed end: ${endConv.error}`);
      return;
    }

    const origStartLocal = isoToDatetimeLocal(session.currentStart, timezone);
    const origEndLocal = isoToDatetimeLocal(session.currentEnd, timezone);
    if (proposedStart === origStartLocal && proposedEnd === origEndLocal) {
      setFormError('At least one timestamp must differ from the current effective shift.');
      return;
    }

    try {
      await createCorrection.mutateAsync({
        sessionId: session.id,
        proposedStart: proposedStart !== origStartLocal ? startConv.iso : undefined,
        proposedEnd: proposedEnd !== origEndLocal ? endConv.iso : undefined,
        reason: trimmedReason,
      });
      onClose();
      onSuccess?.();
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError('Failed to submit correction request. Please try again.');
      }
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      {formError ? <Alert variant="error">{formError}</Alert> : null}

      <div className="rounded-md border border-[#DCE4E1] bg-[#F4F7F6]/60 p-3 text-xs text-slate-600">
        <p>
          <span className="font-medium text-slate-800">Current effective:</span>{' '}
          {formatUtcDateTime(session.currentStart, timezone)} &rarr;{' '}
          {session.currentEnd
            ? formatUtcDateTime(session.currentEnd, timezone)
            : 'Missing clock-out'}
        </p>
        <p className="mt-1">
          <span className="font-medium text-slate-800">Timezone:</span> {timezone}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="corr-start" className="block text-sm font-medium text-slate-700">
            Proposed Clock-In
          </label>
          <Input
            id="corr-start"
            type="datetime-local"
            value={proposedStart}
            onChange={(e) => setProposedStart(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="corr-end" className="block text-sm font-medium text-slate-700">
            Proposed Clock-Out
          </label>
          <Input
            id="corr-end"
            type="datetime-local"
            value={proposedEnd}
            onChange={(e) => setProposedEnd(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="corr-reason" className="block text-sm font-medium text-slate-700">
          Reason for correction
        </label>
        <Textarea
          id="corr-reason"
          placeholder="Explain the missing clock-out or timestamp adjustment (3–500 chars)..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          required
        />
        <p className="text-right text-xs text-slate-400">{reason.trim().length}/500</p>
      </div>

      <div className="flex justify-end gap-2.5 pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={createCorrection.isPending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={createCorrection.isPending}>
          {createCorrection.isPending ? 'Submitting...' : 'Submit Correction'}
        </Button>
      </div>
    </form>
  );
}

export function CorrectionFormDialog({
  session,
  timezone,
  onOpenChange,
  onSuccess,
}: CorrectionFormDialogProps) {
  return (
    <Dialog
      open={Boolean(session)}
      onOpenChange={onOpenChange}
      title="Request Attendance Correction"
      description={
        session
          ? `Session ${session.localDate} (${timezone}). Original timestamps remain preserved for audit.`
          : undefined
      }
      maxWidthClass="max-w-lg"
    >
      {session ? (
        <CorrectionFormBody
          key={`${session.id}:${timezone}`}
          session={session}
          timezone={timezone}
          onClose={() => onOpenChange(false)}
          onSuccess={onSuccess}
        />
      ) : null}
    </Dialog>
  );
}
