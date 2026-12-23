'use client';

import * as React from 'react';
import { ProtectedRoute } from '@/components/layout/protected-route';
import { AppShell } from '@/components/layout/app-shell';

export default function EmployeeLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={['EMPLOYEE']}>
      <AppShell>{children}</AppShell>
    </ProtectedRoute>
  );
}
