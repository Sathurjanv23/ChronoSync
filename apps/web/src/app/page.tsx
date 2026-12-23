'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CheckCircle2, Clock, FileCheck2 } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ProductShowcaseCarousel } from '@/components/showcase/product-showcase-carousel';

const FEATURE_HIGHLIGHTS = [
  {
    icon: Clock,
    label: 'Attendance Tracking',
  },
  {
    icon: CheckCircle2,
    label: 'Manager Approvals',
  },
  {
    icon: FileCheck2,
    label: 'Verified Reporting',
  },
] as const;

export default function HomePage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  React.useEffect(() => {
    if (isLoading || !user) return;
    router.replace(user.role === 'MANAGER' ? '/manager' : '/employee');
  }, [user, isLoading, router]);

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#F4F7F6] text-slate-900">
      {/* Minimal Navbar */}
      <header className="w-full border-b border-[#DCE4E1]/80 bg-white/85 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5 focus-visible:outline-none">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#14795C] text-white shadow-2xs">
              <Clock className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-[#112D29]">ChronoSync</span>
          </Link>

          <Link
            href="/login"
            className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-[#DCE4E1] bg-white px-4 py-2 text-sm font-medium text-[#112D29] shadow-2xs transition-colors hover:border-[#14795C]/40 hover:bg-[#F4F7F6] focus-visible:ring-2 focus-visible:ring-[#14795C] focus-visible:outline-none"
          >
            Sign In
          </Link>
        </div>
      </header>

      {/* Main Hero & Compact Highlights */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-8">
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Left Column: Value Proposition & CTA */}
          <div className="flex flex-col items-start lg:col-span-6">
            <span className="inline-flex items-center rounded-full border border-[#14795C]/20 bg-[#14795C]/8 px-3 py-1 text-xs font-medium tracking-wide text-[#14795C]">
              Attendance &amp; Timesheet Management
            </span>

            <h1 className="mt-4 text-4xl font-bold tracking-tight text-[#112D29] sm:text-5xl lg:text-[3.25rem] lg:leading-[1.12]">
              Every minute
              <span className="block text-[#14795C]">accounted for.</span>
            </h1>

            <p className="mt-4 max-w-lg text-base leading-relaxed text-slate-600 sm:text-lg">
              Track attendance, reconcile working hours, and manage your team with confidence.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#14795C] px-6 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-[#0F6149] focus-visible:ring-2 focus-visible:ring-[#14795C] focus-visible:ring-offset-2 focus-visible:outline-none"
              >
                Get Started
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Right Column: Animated Illustration Showcase */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-[#DCE4E1] bg-white px-5 py-6 shadow-sm sm:px-8 sm:py-7">
              <ProductShowcaseCarousel
                testId="landing-showcase-carousel"
                stageClassName="h-[220px] max-w-[320px] sm:h-[260px] lg:h-[280px]"
                showDescription={false}
                headlineClassName="text-base sm:text-lg font-semibold text-[#112D29]"
                className="gap-4"
              />
            </div>
          </div>
        </div>

        {/* Compact Feature Highlights */}
        <section aria-label="Key capabilities" className="mt-8 border-t border-[#DCE4E1] pt-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:gap-6">
            {FEATURE_HIGHLIGHTS.map(({ icon: Icon, label }) => (
              <div
                key={label}
                className="flex items-center gap-3 rounded-xl border border-[#DCE4E1]/80 bg-white px-4 py-3 shadow-2xs"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#14795C]/10 text-[#14795C]">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-sm font-medium text-[#112D29]">{label}</span>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-[#DCE4E1]/80 bg-white/60">
        <div className="mx-auto flex max-w-6xl items-center justify-center px-4 py-4 sm:px-6 lg:px-8">
          <p className="text-xs text-slate-500">&copy; 2026 ChronoSync.</p>
        </div>
      </footer>
    </div>
  );
}
