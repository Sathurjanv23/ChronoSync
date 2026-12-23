'use client';

import * as React from 'react';
import { ProtectedRoute } from '@/components/layout/protected-route';
import { AppShell } from '@/components/layout/app-shell';

export default function ManagerLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={['MANAGER']}>
      <AppShell>{children}</AppShell>
    </ProtectedRoute>
  );
}
