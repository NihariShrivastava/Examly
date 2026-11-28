import React, { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, GraduationCap, Lock, Moon, ShieldCheck, Sun, User } from 'lucide-react';
import { toast } from 'sonner';
import { loginSchema, type LoginInput } from '@shared/schemas.ts';
import { Button, Input } from '@/components/ui/Primitives.tsx';
import { useAuth } from '@/lib/auth.tsx';
import { useTheme } from '@/lib/theme.tsx';

export function LoginPage() {
  const { login } = useAuth();
  const { resolved, toggle } = useTheme();
  const navigate = useNavigate();
  const [showPw, setShowPw] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '' },
  });

  const onSubmit = async (values: LoginInput) => {
    try {
      const user = await login(values.username, values.password);
      toast.success(`Welcome back, ${user.fullName}!`);
      if (user.role === 'ADMIN') {
        navigate({ to: '/admin' });
      } else {
        navigate({ to: '/student' });
      }
    } catch (err) {
      toast.error((err as Error).message || 'Invalid credentials');
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-4 bg-[var(--bg-canvas)] relative overflow-hidden">
      {/* Subtle Ambient Glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 h-96 w-[700px] rounded-full bg-indigo-500/15 blur-3xl" />

      <div className="absolute top-4 right-4">
        <button
          type="button"
          onClick={toggle}
          aria-label="Toggle theme"
          className="h-10 w-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] shadow-sm"
        >
          {resolved === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      <div className="w-full max-w-md relative z-10">
        <div className="text-center mb-8">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-blue-600 text-white flex items-center justify-center shadow-lg mb-4">
            <GraduationCap className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Examly Coaching Portal
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Sign in to access tests, live proctoring, analytics & study materials
          </p>
        </div>

        <div className="surface-card p-6 sm:p-8">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
                Username
              </label>
              <div className="relative">
                <User className="h-4 w-4 absolute left-3.5 top-3 text-[var(--text-muted)]" />
                <Input
                  {...register('username')}
                  placeholder="Enter your username"
                  className="pl-10"
                  autoComplete="username"
                />
              </div>
              {errors.username && (
                <p className="text-xs text-[var(--status-danger)] mt-1">{errors.username.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 absolute left-3.5 top-3 text-[var(--text-muted)]" />
                <Input
                  {...register('password')}
                  type={showPw ? 'text' : 'password'}
                  placeholder="Enter your password"
                  className="pl-10 pr-10"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((p) => !p)}
                  aria-label="Toggle password visibility"
                  className="absolute right-3 top-2.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && (
                <p className="text-xs text-[var(--status-danger)] mt-1">{errors.password.message}</p>
              )}
            </div>

            <Button type="submit" variant="gradient" className="w-full h-11" loading={isSubmitting}>
              Sign In
            </Button>
          </form>
        </div>

        <div className="mt-4 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Protected by PBKDF2-SHA256 & HttpOnly Session Cookies</span>
        </div>
      </div>
    </div>
  );
}
