import * as React from 'react';
import { Check, Clock, FileCheck2, ShieldCheck } from 'lucide-react';

export function AuthShowcasePanel() {
  return (
    <section
      aria-label="ChronoSync product overview"
      className="relative hidden flex-col items-center justify-center overflow-hidden border-r border-[#DCE4E1] bg-[#F8FAF9] px-10 py-14 lg:flex"
    >
      {/* Subtle geometric decorative accents adapted to ChronoSync green */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-12 left-1/2 -translate-x-1/2"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#14795C]/30 bg-[#14795C]/10 text-[#14795C]">
          <Check className="h-5 w-5" />
        </div>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-52 left-8 h-14 w-14 rounded-full border border-[#112D29]/12"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-28 right-10 h-7 w-7 rounded-md border border-[#14795C]/25 bg-[#14795C]/5"
      />

      {/* Product workspace preview frame */}
      <div className="relative mt-6 w-full max-w-[380px]">
        <div className="rounded-xl border border-[#DCE4E1] bg-white p-2 shadow-md">
          {/* Browser/monitor top bar */}
          <div className="mb-2 flex items-center gap-1.5 px-1.5">
            <span className="h-2 w-2 rounded-full bg-slate-300" />
            <span className="h-2 w-2 rounded-full bg-slate-300" />
            <span className="h-2 w-2 rounded-full bg-slate-300" />
            <span className="ml-2 h-2.5 w-28 rounded bg-[#F4F7F6]" />
          </div>

          {/* Mini ChronoSync app preview */}
          <div className="grid grid-cols-[76px_1fr] overflow-hidden rounded-lg border border-[#DCE4E1]">
            <div className="space-y-2 bg-[#112D29] p-2.5">
              <div className="flex items-center gap-1.5">
                <span className="flex h-4 w-4 items-center justify-center rounded bg-[#14795C] text-white">
                  <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
                <span className="h-2 w-10 rounded bg-white/80" />
              </div>
              <div className="space-y-1.5 pt-2">
                <div className="h-4 rounded bg-[#14795C]/90" />
                <div className="h-3.5 rounded bg-white/10" />
                <div className="h-3.5 rounded bg-white/10" />
                <div className="h-3.5 rounded bg-white/10" />
              </div>
            </div>

            <div className="space-y-2.5 bg-[#F4F7F6] p-3">
              <div className="rounded-md border border-[#DCE4E1] bg-white p-2.5">
                <div className="flex items-center justify-between">
                  <span className="h-2 w-20 rounded bg-slate-200" />
                  <span className="rounded-full bg-[#14795C]/10 px-2 py-0.5 text-[9px] font-semibold text-[#14795C]">
                    Working
                  </span>
                </div>
                <div className="mt-2 font-mono text-base font-bold text-slate-900">07:30:00</div>
                <div className="mt-2 flex gap-1.5">
                  <span className="h-4 w-14 rounded bg-[#14795C]" />
                  <span className="h-4 w-14 rounded border border-[#DCE4E1] bg-white" />
                </div>
              </div>

              <div className="space-y-1.5 rounded-md border border-[#DCE4E1] bg-white p-2">
                <div className="flex items-center justify-between">
                  <span className="h-2 w-16 rounded bg-slate-200" />
                  <span className="h-2 w-10 rounded bg-[#14795C]/40" />
                </div>
                <div className="flex items-center justify-between">
                  <span className="h-2 w-20 rounded bg-slate-200" />
                  <span className="h-2 w-8 rounded bg-slate-200" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Floating accent cards matching the reference composition */}
        <div
          aria-hidden="true"
          className="absolute top-16 -left-5 flex items-center gap-2 rounded-lg border border-[#DCE4E1] bg-white px-3 py-2 shadow-sm"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#14795C]/10 text-[#14795C]">
            <FileCheck2 className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-[11px] font-semibold text-slate-800">450m Verified</p>
            <p className="text-[9px] text-slate-500">Break-adjusted</p>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="absolute right-0 -bottom-4 flex items-center gap-2 rounded-lg border border-[#DCE4E1] bg-white px-3 py-2 shadow-sm"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#112D29] text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
          </span>
          <div>
            <p className="text-[11px] font-semibold text-slate-800">Audit Trail</p>
            <p className="text-[9px] text-slate-500">Immutable history</p>
          </div>
        </div>
      </div>

      {/* Headline & supporting copy */}
      <div className="mt-10 max-w-sm text-center">
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">
          Track, Verify &amp; Reconcile
        </h2>
        <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
          ChronoSync streamlines workforce attendance, break tracking, and manager-reviewed
          timesheet corrections in one auditable platform.
        </p>
      </div>
    </section>
  );
}
