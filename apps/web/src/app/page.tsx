'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Clock } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export default function HomePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  React.useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    router.replace(user.role === 'MANAGER' ? '/manager' : '/employee');
  }, [user, isLoading, router]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#F4F7F6] p-6">
      <div className="flex items-center gap-3 text-[#112D29]">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#14795C] text-white">
          <Clock className="h-5 w-5 animate-pulse" aria-hidden="true" />
        </span>
        <div>
          <p className="text-lg font-semibold">ChronoSync</p>
          <p className="text-sm text-slate-600">Restoring your session...</p>
        </div>
      </div>
    </main>
  );
}
