import * as React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coffee,
  Hourglass,
  PauseCircle,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { ActiveAttendanceState, AttendanceStatus, CorrectionStatus } from '@/types/api';

export function ActiveStateBadge({ state }: { state: ActiveAttendanceState }) {
  if (state === 'WORKING') {
    return (
      <Badge variant="default" className="gap-1.5 px-3 py-1 text-xs">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Working</span>
      </Badge>
    );
  }
  if (state === 'ON_BREAK') {
    return (
      <Badge variant="warning" className="gap-1.5 px-3 py-1 text-xs">
        <Coffee className="h-3.5 w-3.5" aria-hidden="true" />
        <span>On Break</span>
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="gap-1.5 px-3 py-1 text-xs">
      <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Idle</span>
    </Badge>
  );
}

export function AttendanceStatusBadge({ status }: { status: AttendanceStatus }) {
  if (status === 'COMPLETED') {
    return (
      <Badge variant="default">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        <span>Completed</span>
      </Badge>
    );
  }
  if (status === 'OVERDUE') {
    return (
      <Badge variant="warning">
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
        <span>Overdue</span>
      </Badge>
    );
  }
  return (
    <Badge variant="outline">
      <Clock className="h-3 w-3" aria-hidden="true" />
      <span>Active</span>
    </Badge>
  );
}

export function CorrectionStatusBadge({ status }: { status: CorrectionStatus | null }) {
  if (!status) {
    return <span className="text-xs text-slate-400">None</span>;
  }
  if (status === 'APPROVED') {
    return (
      <Badge variant="default">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        <span>Approved</span>
      </Badge>
    );
  }
  if (status === 'REJECTED') {
    return (
      <Badge variant="destructive">
        <XCircle className="h-3 w-3" aria-hidden="true" />
        <span>Rejected</span>
      </Badge>
    );
  }
  return (
    <Badge variant="warning">
      <Hourglass className="h-3 w-3" aria-hidden="true" />
      <span>Pending</span>
    </Badge>
  );
}
