'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { isDateRangeValid } from '@/lib/date-range';
import type {
  ApproveCorrectionRequest,
  CreateCorrectionRequest,
  ListCorrectionsQuery,
  RejectCorrectionRequest,
} from '@/types/api';

export const correctionKeys = {
  all: ['corrections'] as const,
  list: (userId: string | undefined, query: ListCorrectionsQuery) =>
    [...correctionKeys.all, 'list', userId ?? 'anon', query] as const,
  detail: (userId: string | undefined, id: string) =>
    [...correctionKeys.all, 'detail', userId ?? 'anon', id] as const,
};

export function useCorrectionsList(query: ListCorrectionsQuery) {
  const { user } = useAuth();
  return useQuery({
    queryKey: correctionKeys.list(user?.id, query),
    queryFn: ({ signal }) => apiClient.corrections.list(query, signal),
    enabled: isDateRangeValid(query.from, query.to),
  });
}

export function useCorrectionDetail(id: string | null) {
  const { user } = useAuth();
  return useQuery({
    queryKey: correctionKeys.detail(user?.id, id ?? ''),
    queryFn: ({ signal }) => apiClient.corrections.getById(id!, signal),
    enabled: Boolean(id),
  });
}

export function useCreateCorrection() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateCorrectionRequest) => apiClient.corrections.create(payload),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: correctionKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
  });
}

export function useApproveCorrection() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload?: ApproveCorrectionRequest }) =>
      apiClient.corrections.approve(id, payload),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: correctionKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: correctionKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
  });
}

export function useRejectCorrection() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: RejectCorrectionRequest }) =>
      apiClient.corrections.reject(id, payload),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: correctionKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: correctionKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
  });
}
