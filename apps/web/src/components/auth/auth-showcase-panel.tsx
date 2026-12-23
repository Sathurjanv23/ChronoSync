'use client';

import * as React from 'react';
import Image from 'next/image';
import { Pause, Play } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ShowcaseSlide {
  id: string;
  src: string;
  alt: string;
  headline: string;
  description: string;
}

const SLIDES: ShowcaseSlide[] = [
  {
    id: 'attendance-tracking',
    src: '/images/auth/attendance-tracking.webp',
    alt: 'Soft-3D illustration of an employee tracking attendance at a computer with a clock and verified badge',
    headline: 'Smart Attendance Tracking',
    description:
      'Clock in and manage breaks using authoritative server UTC timestamps and a synchronized live shift timer.',
  },
  {
    id: 'timesheet-reconciliation',
    src: '/images/auth/timesheet-reconciliation.webp',
    alt: 'Soft-3D illustration of a manager reviewing and approving an employee timesheet adjustment',
    headline: 'Timesheet Reconciliation',
    description:
      'Submit timestamp corrections with clear before-and-after comparisons while preserving original records.',
  },
  {
    id: 'team-management',
    src: '/images/auth/team-management.webp',
    alt: 'Soft-3D illustration of team members collaborating around a verified attendance schedule',
    headline: 'Team Attendance Management',
    description:
      'Monitor team-scoped shifts, overdue sessions, and daily working totals in your chosen IANA timezone.',
  },
  {
    id: 'reports-audit',
    src: '/images/auth/reports-audit.webp',
    alt: 'Soft-3D illustration of working-hours analytics, verified audit records, and report documents',
    headline: 'Reports & Audit History',
    description:
      'Inspect append-only audit timelines and export canonical CSV timesheets matching on-screen totals.',
  },
];

const CAROUSEL_INTERVAL_MS = 2500;

export function AuthShowcasePanel() {
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [exitingIndex, setExitingIndex] = React.useState<number | null>(null);
  const [isPaused, setIsPaused] = React.useState(false);

  const advanceTo = React.useCallback((nextIndex: number) => {
    setActiveIndex((prev) => {
      if (prev === nextIndex) return prev;
      setExitingIndex(prev);
      return nextIndex;
    });
  }, []);

  React.useEffect(() => {
    if (isPaused) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => {
        const next = (prev + 1) % SLIDES.length;
        setExitingIndex(prev);
        return next;
      });
    }, CAROUSEL_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [isPaused]);

  const activeSlide = SLIDES[activeIndex];

  return (
    <section
      aria-label="ChronoSync platform highlights"
      className="relative hidden flex-col items-center justify-between overflow-hidden border-r border-[#DCE4E1] bg-[#F8FAF9] px-10 py-10 lg:flex"
    >
      {/* Top bar with subtle slide controls */}
      <div className="flex w-full items-center justify-between">
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Showcase slides">
          {SLIDES.map((slide, idx) => {
            const isCurrent = idx === activeIndex;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                aria-label={`Show ${slide.headline}`}
                onClick={() => advanceTo(idx)}
                className={cn(
                  'h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none',
                  isCurrent ? 'w-6 bg-[#14795C]' : 'w-2 bg-[#112D29]/20 hover:bg-[#14795C]/50',
                )}
              />
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setIsPaused((prev) => !prev)}
          aria-label={isPaused ? 'Play showcase carousel' : 'Pause showcase carousel'}
          aria-pressed={isPaused}
          data-testid="carousel-toggle"
          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#DCE4E1] bg-white text-slate-600 shadow-2xs transition-colors hover:bg-[#EEF2F1] hover:text-slate-900"
        >
          {isPaused ? (
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Vertical Carousel Stage (top-to-bottom slide) */}
      <div className="relative my-4 h-[290px] w-full max-w-[340px] overflow-hidden">
        {SLIDES.map((slide, idx) => {
          const isCurrent = idx === activeIndex;
          const isExiting = idx === exitingIndex && idx !== activeIndex;

          let positionClass = '-translate-y-full opacity-0 pointer-events-none';
          let transitionClass = '';

          if (isCurrent) {
            positionClass = 'translate-y-0 opacity-100 z-10';
            transitionClass =
              'transition-all duration-[650ms] ease-in-out motion-reduce:transition-none';
          } else if (isExiting) {
            positionClass = 'translate-y-full opacity-0 z-0 pointer-events-none';
            transitionClass =
              'transition-all duration-[650ms] ease-in-out motion-reduce:transition-none';
          }

          return (
            <div
              key={slide.id}
              aria-hidden={!isCurrent}
              data-testid={`carousel-slide-${slide.id}`}
              data-active={isCurrent ? 'true' : 'false'}
              className={cn(
                'absolute inset-0 flex items-center justify-center',
                transitionClass,
                positionClass,
              )}
            >
              <Image
                src={slide.src}
                alt={slide.alt}
                fill
                sizes="340px"
                priority
                className="object-contain mix-blend-multiply"
              />
            </div>
          );
        })}
      </div>

      {/* Dynamic Headline & Supporting Description */}
      <div className="min-h-[104px] max-w-sm text-center" aria-live="polite">
        <h2
          data-testid="carousel-headline"
          className="text-xl font-semibold tracking-tight text-slate-900"
        >
          {activeSlide.headline}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{activeSlide.description}</p>
      </div>
    </section>
  );
}
