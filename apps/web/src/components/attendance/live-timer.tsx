'use client';

import * as React from 'react';
import { computeLiveTimerSeconds, formatStopwatchSeconds } from '@/lib/time';
import type { ActiveAttendanceResponse } from '@/types/api';

interface LiveTimerProps {
  active: ActiveAttendanceResponse;
}

function LiveTimerSynced({ active }: { active: ActiveAttendanceResponse }) {
  const [elapsedSinceSyncMs, setElapsedSinceSyncMs] = React.useState(0);

  React.useEffect(() => {
    if (active.state === 'IDLE') return;

    const syncPerfMs = performance.now();
    const tick = () => {
      setElapsedSinceSyncMs(Math.max(0, performance.now() - syncPerfMs));
    };

    const intervalId = window.setInterval(tick, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', tick);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', tick);
    };
  }, [active.state]);

  if (active.state === 'IDLE' || !active.currentStart) {
    return (
      <div className="space-y-1">
        <div
          data-testid="live-timer-display"
          className="font-mono text-3xl font-bold tracking-tight text-slate-400 sm:text-4xl"
        >
          00:00:00
        </div>
        <p className="text-xs text-slate-500">No active shift in progress</p>
      </div>
    );
  }

  const { netWorkSeconds, activeBreakSeconds } = computeLiveTimerSeconds(
    active,
    elapsedSinceSyncMs,
  );

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline gap-3">
        <span
          data-testid="live-timer-display"
          className="font-mono text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl"
        >
          {formatStopwatchSeconds(netWorkSeconds)}
        </span>
        {active.state === 'ON_BREAK' ? (
          <span
            data-testid="live-break-timer"
            className="rounded-md bg-[#D97706]/10 px-2 py-0.5 font-mono text-sm font-semibold text-[#B45309]"
          >
            Break {formatStopwatchSeconds(activeBreakSeconds)}
          </span>
        ) : null}
      </div>
      <p className="text-xs text-slate-500">
        {active.state === 'ON_BREAK'
          ? 'Provisional net work timer paused during break (server-synced).'
          : 'Provisional live net work time (not finalized until clock-out).'}
      </p>
    </div>
  );
}

export function LiveTimer({ active }: LiveTimerProps) {
  return (
    <LiveTimerSynced
      key={`${active.asOf}:${active.state}:${active.sessionId ?? 'none'}:${active.activeBreak?.id ?? 'none'}:${active.provisionalNetMilliseconds}`}
      active={active}
    />
  );
}
