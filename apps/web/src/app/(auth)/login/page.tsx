'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { loginRequestSchema, type LoginRequest, type UserDto } from '@maintainly/contracts';
import { AlertCircle, Wrench } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { landingPath } from '@/lib/auth/landing';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const expired = searchParams.get('expired') === '1';
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<LoginRequest>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { email: '', password: '' },
  });

  async function onSubmit(values: LoginRequest) {
    setErrorMessage(null);
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(values),
    });

    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      setErrorMessage(body.message ?? 'Incorrect email or password. Please try again.');
      resetField('password');
      return;
    }

    const data = (await res.json()) as { user: UserDto };
    router.replace(landingPath(data.user.role));
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-canvas px-3 py-8">
      <div className="w-full max-w-sm rounded-lg border border-border-default bg-surface-card p-6 space-y-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-text-primary">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-chrome-bar text-primary">
              <Wrench className="h-4 w-4" />
            </div>
            <span className="font-bold text-lg tracking-tight">Maintainly</span>
          </div>
          <p className="text-sm text-text-secondary">
            Enter your work email and password to continue.
          </p>
        </div>

        {expired && !errorMessage && (
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>Your session expired. Please sign in again.</AlertDescription>
          </Alert>
        )}

        {errorMessage && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="email">Work email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              className="h-11"
              {...register('email')}
            />
            {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              className="h-11"
              {...register('password')}
            />
            {errors.password && (
              <p className="text-xs text-destructive">{errors.password.message}</p>
            )}
          </div>

          <Button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-11 bg-primary text-primary-foreground hover:bg-primary-hover"
          >
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
