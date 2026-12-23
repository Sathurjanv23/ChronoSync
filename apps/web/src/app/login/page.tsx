'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Building2, Clock, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuthShowcasePanel } from '@/components/auth/auth-showcase-panel';

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid work email address.'),
  password: z.string().min(1, 'Password is required.'),
});

type LoginFormValues = z.infer<typeof loginSchema>;
type AuthPanelMode = 'signin' | 'access';

export default function LoginPage() {
  const router = useRouter();
  const { user, isLoading, login, sessionExpiredMessage, clearSessionExpiredMessage } = useAuth();
  const [panelMode, setPanelMode] = React.useState<AuthPanelMode>('signin');
  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const signInHeadingRef = React.useRef<HTMLHeadingElement | null>(null);
  const accessHeadingRef = React.useRef<HTMLHeadingElement | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  React.useEffect(() => {
    if (!isLoading && user) {
      router.replace(user.role === 'MANAGER' ? '/manager' : '/employee');
    }
  }, [isLoading, user, router]);

  const switchMode = (nextMode: AuthPanelMode) => {
    setPanelMode(nextMode);
    window.requestAnimationFrame(() => {
      if (nextMode === 'access') {
        accessHeadingRef.current?.focus();
      } else {
        signInHeadingRef.current?.focus();
      }
    });
  };

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    clearSessionExpiredMessage();
    try {
      const signedInUser = await login(values.email, values.password);
      router.replace(signedInUser.role === 'MANAGER' ? '/manager' : '/employee');
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError('Unable to reach ChronoSync API. Please try again.');
      }
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F4F7F6] px-4 py-8 sm:px-6 lg:px-10">
      <div className="grid w-full max-w-[1040px] overflow-hidden rounded-2xl border border-[#DCE4E1] bg-white shadow-lg lg:min-h-[620px] lg:grid-cols-2">
        {/* Left showcase panel (desktop) */}
        <AuthShowcasePanel />

        {/* Right authentication & account-access panel */}
        <section
          aria-label={panelMode === 'signin' ? 'Sign in form' : 'Account access information'}
          className="flex flex-col justify-center bg-white px-6 py-10 sm:px-12 sm:py-12"
        >
          <div className="mx-auto w-full max-w-sm">
            {/* ChronoSync Logo & Tagline */}
            <div className="flex flex-col items-center text-center">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#112D29] text-emerald-300 shadow-xs">
                  <Clock className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="text-xl font-bold tracking-tight text-slate-900">ChronoSync</span>
              </div>
              <p className="mt-1 text-xs font-medium text-slate-500">Every minute accounted for.</p>
            </div>

            {panelMode === 'signin' ? (
              <div
                key="signin"
                className="mt-8 space-y-5 transition-opacity duration-200 ease-out motion-reduce:transition-none"
              >
                <div className="text-center">
                  <h1
                    ref={signInHeadingRef}
                    tabIndex={-1}
                    className="text-2xl font-semibold tracking-tight text-slate-900 focus:outline-none"
                  >
                    Welcome back
                  </h1>
                  <p className="mt-1.5 text-sm text-slate-600">
                    Sign in to manage attendance and timesheet corrections.
                  </p>
                </div>

                {sessionExpiredMessage ? (
                  <Alert variant="warning">{sessionExpiredMessage}</Alert>
                ) : null}

                {serverError ? <Alert variant="error">{serverError}</Alert> : null}

                <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="email" className="block text-sm font-medium text-slate-700">
                      Work email
                    </label>
                    <div className="relative">
                      <Mail
                        className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400"
                        aria-hidden="true"
                      />
                      <Input
                        id="email"
                        type="email"
                        autoComplete="email"
                        placeholder="kasun.emp@chronosync.demo"
                        className="h-10 pl-9"
                        aria-invalid={Boolean(errors.email)}
                        {...register('email')}
                      />
                    </div>
                    <div className="min-h-[16px]">
                      {errors.email ? (
                        <p className="text-xs text-[#DC2626]">{errors.email.message}</p>
                      ) : null}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                      Password
                    </label>
                    <div className="relative">
                      <Lock
                        className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-slate-400"
                        aria-hidden="true"
                      />
                      <Input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="Enter your password"
                        className="h-10 pr-10 pl-9"
                        aria-invalid={Boolean(errors.password)}
                        {...register('password')}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute top-2 right-2 rounded p-1 text-slate-500 hover:bg-[#EEF2F1] hover:text-slate-700"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    <div className="min-h-[16px]">
                      {errors.password ? (
                        <p className="text-xs text-[#DC2626]">{errors.password.message}</p>
                      ) : null}
                    </div>
                  </div>

                  <Button
                    type="submit"
                    className="h-10 w-full text-sm font-semibold"
                    disabled={isSubmitting || isLoading}
                  >
                    {isSubmitting ? 'Signing in...' : 'Sign in'}
                  </Button>
                </form>

                <div className="border-t border-[#DCE4E1] pt-5 text-center text-sm text-slate-600">
                  <span>New to ChronoSync? </span>
                  <button
                    type="button"
                    onClick={() => switchMode('access')}
                    className="font-semibold text-[#14795C] hover:text-[#10634B] hover:underline focus-visible:rounded-xs"
                  >
                    Request account access
                  </button>
                </div>
              </div>
            ) : (
              <div
                key="access"
                className="mt-8 space-y-5 transition-opacity duration-200 ease-out motion-reduce:transition-none"
              >
                <div className="text-center">
                  <h1
                    ref={accessHeadingRef}
                    tabIndex={-1}
                    className="text-2xl font-semibold tracking-tight text-slate-900 focus:outline-none"
                  >
                    New to ChronoSync?
                  </h1>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Your organization manages your account. Contact your team administrator to
                    request access.
                  </p>
                </div>

                <div className="space-y-3 rounded-xl border border-[#DCE4E1] bg-[#F4F7F6]/70 p-4 text-sm text-slate-700">
                  <div className="flex items-start gap-3">
                    <Building2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#14795C]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-medium text-slate-900">Organization-provisioned access</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        Employee and Manager roles are assigned by your organization to preserve
                        team boundaries and audit integrity.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <ShieldCheck
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#14795C]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-medium text-slate-900">Protected session security</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        Authentication uses server-verified HttpOnly cookies and CSRF origin checks.
                      </p>
                    </div>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() => switchMode('signin')}
                  className="h-10 w-full font-semibold"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back to Sign In</span>
                </Button>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
