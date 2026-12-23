'use client';

import * as React from 'react';
import Image from 'next/image';
import { cn } from '@/lib/utils';

export interface ShowcaseSlide {
  id: string;
  src: string;
  alt: string;
  headline: string;
  description: string;
}

export const SHOWCASE_SLIDES: ShowcaseSlide[] = [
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

export interface ProductShowcaseCarouselProps {
  className?: string;
  stageClassName?: string;
  showDescription?: boolean;
  headlineClassName?: string;
  testId?: string;
}

export function ProductShowcaseCarousel({
  className,
  stageClassName,
  showDescription = true,
  headlineClassName,
  testId = 'product-showcase-carousel',
}: ProductShowcaseCarouselProps) {
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [exitingIndex, setExitingIndex] = React.useState<number | null>(null);
  const [isHovered, setIsHovered] = React.useState(false);
  const [isFocused, setIsFocused] = React.useState(false);
  const [isTabHidden, setIsTabHidden] = React.useState(false);
  const [isManuallyPaused, setIsManuallyPaused] = React.useState(false);

  React.useEffect(() => {
    const handleVisibilityChange = () => {
      setIsTabHidden(document.visibilityState === 'hidden');
    };
    handleVisibilityChange();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  const isPaused = isHovered || isFocused || isTabHidden || isManuallyPaused;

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
        const next = (prev + 1) % SHOWCASE_SLIDES.length;
        setExitingIndex(prev);
        return next;
      });
    }, CAROUSEL_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [isPaused]);

  const activeSlide = SHOWCASE_SLIDES[activeIndex];

  return (
    <section
      role="region"
      aria-roledescription="carousel"
      aria-label="ChronoSync platform highlights"
      tabIndex={0}
      data-testid={testId}
      data-paused={isPaused ? 'true' : 'false'}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsFocused(false);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === ' ' || event.key.toLowerCase() === 'p') {
          event.preventDefault();
          setIsManuallyPaused((prev) => !prev);
        }
      }}
      className={cn(
        'relative flex flex-col items-center justify-center overflow-hidden focus-visible:ring-2 focus-visible:ring-[#14795C] focus-visible:outline-none focus-visible:ring-inset',
        className,
      )}
    >
      {/* Keyboard-accessible pause mechanism without persistent visible controls */}
      <button
        type="button"
        onClick={() => setIsManuallyPaused((prev) => !prev)}
        aria-label={isManuallyPaused ? 'Play showcase carousel' : 'Pause showcase carousel'}
        aria-pressed={isManuallyPaused}
        data-testid="carousel-sr-toggle"
        className="sr-only"
      >
        {isManuallyPaused ? 'Play showcase carousel' : 'Pause showcase carousel'}
      </button>

      {/* Vertical Carousel Stage (top-to-bottom slide) */}
      <div
        className={cn(
          'relative h-[260px] w-full max-w-[340px] overflow-hidden sm:h-[300px]',
          stageClassName,
        )}
      >
        {SHOWCASE_SLIDES.map((slide, idx) => {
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
                sizes="(max-width: 768px) 280px, 340px"
                priority
                className="object-contain mix-blend-multiply"
              />
            </div>
          );
        })}
      </div>

      {/* Dynamic Headline & Optional Supporting Description */}
      <div
        className={cn('max-w-sm text-center', showDescription ? 'min-h-[104px]' : 'min-h-[32px]')}
        aria-live="polite"
      >
        <h2
          data-testid="carousel-headline"
          className={cn('text-xl font-semibold tracking-tight text-slate-900', headlineClassName)}
        >
          {activeSlide.headline}
        </h2>
        {showDescription && (
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{activeSlide.description}</p>
        )}
      </div>
    </section>
  );
}
