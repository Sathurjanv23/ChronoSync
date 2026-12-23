'use client';

import * as React from 'react';
import { ShieldCheck } from 'lucide-react';
import { ProtectedRoute } from '@/components/layout/protected-route';
import { AppShell } from '@/components/layout/app-shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { useAuth } from '@/lib/auth-context';

export default function ManagerEntryPage() {
  const { user } = useAuth();

  return (
    <ProtectedRoute allowedRoles={['MANAGER']}>
      <AppShell>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-[#14795C]" aria-hidden="true" />
                <CardTitle>Manager Workspace</CardTitle>
              </div>
              <CardDescription>
                Signed in as {user?.name} ({user?.teamName}).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert variant="info" title="Stage 08 Pending">
                The full Manager Dashboard, Team Attendance Reports, Correction Review Queue, and
                Team CSV Export interface will be implemented in Stage 08.
              </Alert>
              <p className="text-sm text-slate-600">
                Role-based route protection is active: employee accounts are restricted from
                accessing this route, and all backend manager endpoints enforce persisted team
                scoping.
              </p>
            </CardContent>
          </Card>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
