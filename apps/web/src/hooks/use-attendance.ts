'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { isDateRangeValid } from '@/lib/date-range';
import type { AttendanceHistoryQuery, TeamAttendanceQuery } from '@/types/api';

export const attendanceKeys = {
  all: ['attendance'] as const,
  active: () => [...attendanceKeys.all, 'active'] as const,
  history: (query: AttendanceHistoryQuery) => [...attendanceKeys.all, 'history', query] as const,
  team: (userId: string | undefined, query: TeamAttendanceQuery) =>
    [...attendanceKeys.all, 'team', userId ?? 'anon', query] as const,
  audit: (sessionId: string) => [...attendanceKeys.all, 'audit', sessionId] as const,
};

export function useActiveAttendance() {
  return useQuery({
    queryKey: attendanceKeys.active(),
    queryFn: ({ signal }) => apiClient.attendance.getActive(signal),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useAttendanceHistory(query: AttendanceHistoryQuery) {
  return useQuery({
    queryKey: attendanceKeys.history(query),
    queryFn: ({ signal }) => apiClient.attendance.getHistory(query, signal),
    enabled: isDateRangeValid(query.from, query.to),
  });
}

export function useTeamReport(query: TeamAttendanceQuery) {
  const { user } = useAuth();
  return useQuery({
    queryKey: attendanceKeys.team(user?.id, query),
    queryFn: ({ signal }) => apiClient.attendance.getTeamReport(query, signal),
    enabled: user?.role === 'MANAGER' && isDateRangeValid(query.from, query.to),
  });
}

export function useAttendanceAudit(sessionId: string | null) {
  return useQuery({
    queryKey: attendanceKeys.audit(sessionId ?? ''),
    queryFn: ({ signal }) => apiClient.attendance.getAudit(sessionId!, signal),
    enabled: Boolean(sessionId),
  });
}

export function useAttendanceMutations() {
  const queryClient = useQueryClient();

  const invalidateAttendance = () => {
    void queryClient.invalidateQueries({ queryKey: attendanceKeys.all });
    void queryClient.invalidateQueries({ queryKey: ['corrections'] });
  };

  const clockIn = useMutation({
    mutationFn: () => apiClient.attendance.clockIn(),
    retry: false,
    onSuccess: invalidateAttendance,
    onError: invalidateAttendance,
  });

  const breakStart = useMutation({
    mutationFn: () => apiClient.attendance.breakStart(),
    retry: false,
    onSuccess: invalidateAttendance,
    onError: invalidateAttendance,
  });

  const breakEnd = useMutation({
    mutationFn: () => apiClient.attendance.breakEnd(),
    retry: false,
    onSuccess: invalidateAttendance,
    onError: invalidateAttendance,
  });

  const clockOut = useMutation({
    mutationFn: () => apiClient.attendance.clockOut(),
    retry: false,
    onSuccess: invalidateAttendance,
    onError: invalidateAttendance,
  });

  return { clockIn, breakStart, breakEnd, clockOut };
}
