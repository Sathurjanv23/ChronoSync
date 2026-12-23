'use client';

import * as React from 'react';
import { History } from 'lucide-react';
import { useAttendanceAudit } from '@/hooks/use-attendance';
import { ApiError } from '@/lib/api-client';
import { formatUtcDateTimeWithOffset } from '@/lib/time';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';

const ACTION_LABELS: Record<string, string> = {
  CLOCK_IN: 'Clock In',
  BREAK_START: 'Break Started',
  BREAK_END: 'Break Ended',
  CLOCK_OUT: 'Clock Out',
  CORRECTION_REQUESTED: 'Correction Requested',
  CORRECTION_APPROVED: 'Correction Approved',
  CORRECTION_REJECTED: 'Correction Rejected',
};

interface SessionAuditDialogProps {
  sessionId: string | null;
  timezone: string;
  onOpenChange: (open: boolean) => void;
}

function formatAuditPayload(
  payload: Record<string, unknown> | null,
  timezone: string,
): Array<{ key: string; value: string }> {
  if (!payload) return [];
  const entries: Array<{ key: string; value: string }> = [];
  for (const [key, val] of Object.entries(payload)) {
    if (val === null || val === undefined) {
      entries.push({ key, value: 'null' });
    } else if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(val)) {
      entries.push({ key, value: formatUtcDateTimeWithOffset(val, timezone) });
    } else if (typeof val === 'object') {
      entries.push({ key, value: JSON.stringify(val) });
    } else {
      entries.push({ key, value: String(val) });
    }
  }
  return entries;
}

export function SessionAuditDialog({ sessionId, timezone, onOpenChange }: SessionAuditDialogProps) {
  const auditQuery = useAttendanceAudit(sessionId);

  return (
    <Dialog
      open={Boolean(sessionId)}
      onOpenChange={onOpenChange}
      title="Attendance Audit Timeline"
      description={`Chronological events displayed in ${timezone}`}
      maxWidthClass="max-w-2xl"
    >
      {auditQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : auditQuery.isError ? (
        <Alert variant="error">
          {auditQuery.error instanceof ApiError
            ? auditQuery.error.message
            : 'Unable to load attendance audit history.'}
        </Alert>
      ) : auditQuery.data && auditQuery.data.events.length > 0 ? (
        <ol className="relative space-y-4 border-l border-[#DCE4E1] pl-5">
          {auditQuery.data.events.map((event) => {
            const beforeItems = formatAuditPayload(event.before, timezone);
            const afterItems = formatAuditPayload(event.after, timezone);
            return (
              <li key={event.id} className="relative">
                <span
                  className="absolute top-1.5 -left-[25px] flex h-3 w-3 rounded-full border-2 border-white bg-[#14795C]"
                  aria-hidden="true"
                />
                <div className="rounded-lg border border-[#DCE4E1] bg-[#F4F7F6]/40 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {ACTION_LABELS[event.action] ?? event.action}
                      </span>
                      <Badge variant="outline" className="text-[11px]">
                        {event.actor.name} ({event.actor.role})
                      </Badge>
                    </div>
                    <time className="text-xs text-slate-500">
                      {formatUtcDateTimeWithOffset(event.createdAt, timezone)}
                    </time>
                  </div>

                  {beforeItems.length > 0 || afterItems.length > 0 ? (
                    <div className="mt-2.5 grid gap-2 text-xs sm:grid-cols-2">
                      {beforeItems.length > 0 ? (
                        <div className="rounded border border-[#DCE4E1] bg-white p-2">
                          <p className="mb-1 font-medium text-slate-500">Before</p>
                          <dl className="space-y-0.5">
                            {beforeItems.map((entry) => (
                              <div key={entry.key} className="flex justify-between gap-2">
                                <dt className="text-slate-500">{entry.key}:</dt>
                                <dd className="truncate font-mono text-slate-800">{entry.value}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      ) : null}
                      {afterItems.length > 0 ? (
                        <div className="rounded border border-[#DCE4E1] bg-white p-2">
                          <p className="mb-1 font-medium text-slate-500">After</p>
                          <dl className="space-y-0.5">
                            {afterItems.map((entry) => (
                              <div key={entry.key} className="flex justify-between gap-2">
                                <dt className="text-slate-500">{entry.key}:</dt>
                                <dd className="truncate font-mono text-slate-800">{entry.value}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="flex flex-col items-center py-8 text-center text-sm text-slate-500">
          <History className="mb-2 h-6 w-6 text-slate-400" aria-hidden="true" />
          <p>No audit events recorded for this session.</p>
        </div>
      )}
    </Dialog>
  );
}
