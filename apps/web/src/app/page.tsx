import { Button } from '@/components/ui/button';

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-6">
      <div className="max-w-md rounded-lg border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">ChronoSync</h1>
        <p className="mt-2 text-sm text-slate-600">
          Workspace initialized. Attendance, corrections, and reporting modules will be added in
          subsequent stages.
        </p>
        <div className="mt-6">
          <Button type="button" disabled>
            System Bootstrapped
          </Button>
        </div>
      </div>
    </main>
  );
}
