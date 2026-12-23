'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { CreateCorrectionRequest, ListCorrectionsQuery } from '@/types/api';

export const correctionKeys = {
  all: ['corrections'] as const,
  list: (query: ListCorrectionsQuery) => [...correctionKeys.all, 'list', query] as const,
  detail: (id: string) => [...correctionKeys.all, 'detail', id] as const,
};

export function useCorrectionsList(query: ListCorrectionsQuery) {
  return useQuery({
    queryKey: correctionKeys.list(query),
    queryFn: ({ signal }) => apiClient.corrections.list(query, signal),
  });
}

export function useCorrectionDetail(id: string | null) {
  return useQuery({
    queryKey: correctionKeys.detail(id ?? ''),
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
