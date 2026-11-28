import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { toast } from 'sonner';
import {
  Award,
  CheckCircle2,
  Clock,
  KeyRound,
  LogOut,
  Play,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Input,
  Skeleton,
} from '@/components/ui/Primitives.tsx';
import { apiFetch, getAccessToken, setAccessToken } from '@/lib/api.ts';
import { cn } from '@/lib/utils.ts';

export function GuestPortalPage() {
  const { testId } = useParams({ from: '/guest/$testId' });
  const navigate = useNavigate();

  const [loadingInfo, setLoadingInfo] = useState(true);
  const [testInfo, setTestInfo] = useState<any>(null);
  const [infoError, setInfoError] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [passkey, setPasskey] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [dashboard, setDashboard] = useState<any>(null);
  const [loadingDash, setLoadingDash] = useState(false);

  const loadDashboard = async () => {
    if (!getAccessToken()) return;
    setLoadingDash(true);
    try {
      const data = await apiFetch<any>(`/api/guest/dashboard/${testId}`);
      setDashboard(data);
    } catch {
      setDashboard(null);
    } finally {
      setLoadingDash(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoadingInfo(true);
      try {
        const res = await apiFetch<{ test: any }>(`/api/guest/test-info/${testId}`);
        if (mounted) setTestInfo(res.test);
        if (mounted && getAccessToken()) {
          await loadDashboard();
        }
      } catch (e: any) {
        if (mounted) setInfoError(e.message || 'Test not found');
      } finally {
        if (mounted) setLoadingInfo(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [testId]);

  const handleGuestLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !passkey.trim()) {
      toast.error('Enter your username and passkey');
      return;
    }
    setLoggingIn(true);
    try {
      const res = await apiFetch<{ accessToken: string }>('/api/guest/login', {
        method: 'POST',
        body: JSON.stringify({ testId, username: username.trim(), passkey: passkey.trim() }),
      });
      setAccessToken(res.accessToken, { persist: false });
      toast.success('Signed in to Guest Test Portal');
      await loadDashboard();
    } catch (e: any) {
      toast.error(e.message || 'Invalid username or passkey');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSignOut = () => {
    setAccessToken(null, { sessionOnly: true });
    setDashboard(null);
    setUsername('');
    setPasskey('');
  };

  if (loadingInfo) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-6">
        <Skeleton className="h-80 w-full max-w-lg rounded-2xl" />
      </div>
    );
  }

  if (infoError || !testInfo) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] flex items-center justify-center p-6">
        <Card className="max-w-md w-full p-6 text-center space-y-3">
          <h1 className="text-xl font-bold">Test Link Unavailable</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {infoError || 'This guest test link is invalid or has been removed.'}
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Brand Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white font-bold shadow-md">
              E
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight">Examly</div>
              <div className="text-xs text-[var(--text-secondary)]">Guest Test Taker Portal</div>
            </div>
          </div>
          {dashboard && (
            <Button variant="ghost" size="sm" onClick={handleSignOut}>
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          )}
        </div>

        {/* If not logged in -> Guest Login Card */}
        {!dashboard ? (
          <Card className="p-6 sm:p-8 space-y-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="indigo">{testInfo.category}</Badge>
                <Badge tone="neutral">{testInfo.durationMinutes} mins</Badge>
                <Badge tone="neutral">{testInfo.totalMarks} marks</Badge>
              </div>
              <h1 className="text-2xl font-bold text-[var(--text-primary)]">{testInfo.title}</h1>
              {testInfo.description && (
                <p className="text-sm text-[var(--text-secondary)]">{testInfo.description}</p>
              )}
            </div>

            <form onSubmit={handleGuestLogin} className="space-y-4 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                <ShieldCheck className="h-4 w-4 text-indigo-500" />
                Enter Guest Credentials
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5" /> Username
                  </label>
                  <Input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. guest_rahul_4821"
                    autoComplete="username"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5" /> Passkey
                  </label>
                  <Input
                    value={passkey}
                    onChange={(e) => setPasskey(e.target.value)}
                    placeholder="Enter test passkey"
                    required
                  />
                </div>
              </div>
              <Button type="submit" variant="gradient" className="w-full" loading={loggingIn}>
                Access Test Dashboard
              </Button>
            </form>
          </Card>
        ) : loadingDash ? (
          <Skeleton className="h-64 rounded-2xl" />
        ) : (
          /* Authenticated Guest Dashboard */
          <div className="space-y-6">
            <Card className="p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Welcome, <span className="font-semibold text-[var(--text-primary)]">{dashboard.invite.guestName}</span> (@{dashboard.invite.username})
                  </p>
                  <h1 className="text-2xl font-bold mt-1">{dashboard.test.title}</h1>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)] mt-2 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> {dashboard.test.durationMinutes} mins
                    </span>
                    <span>Total Marks: {dashboard.test.totalMarks}</span>
                    {dashboard.test.cutoffMarks !== null && dashboard.test.cutoffMarks !== undefined && (
                      <Badge tone="indigo">Cutoff: {dashboard.test.cutoffMarks}</Badge>
                    )}
                  </div>
                </div>

                {(!dashboard.attempt ||
                  dashboard.attempt.status === 'in_progress' ||
                  dashboard.attempt.status === 'paused') && (
                  <Button
                    variant="gradient"
                    size="lg"
                    onClick={() =>
                      navigate({ to: '/guest/$testId/attempt', params: { testId: dashboard.test.id } })
                    }
                  >
                    <Play className="h-4 w-4" />
                    {dashboard.attempt ? 'Resume Test' : 'Start Test'}
                  </Button>
                )}
              </div>

              {dashboard.test.instructions && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 text-xs text-[var(--text-secondary)] whitespace-pre-wrap">
                  {dashboard.test.instructions}
                </div>
              )}
            </Card>

            {/* Result Card when released */}
            {dashboard.result && (
              <Card className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Award className="h-5 w-5 text-indigo-500" />
                    <h2 className="text-lg font-bold">Your Test Result</h2>
                  </div>
                  {dashboard.result.passed === true ? (
                    <Badge tone="success">PASS</Badge>
                  ) : dashboard.result.passed === false ? (
                    <Badge tone="danger">FAIL</Badge>
                  ) : (
                    <Badge tone="indigo">Evaluated</Badge>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
                    <div className="text-[11px] text-[var(--text-muted)]">Score</div>
                    <div className="text-xl font-bold mt-0.5">
                      {dashboard.result.totalScore} / {dashboard.result.maxScore}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
                    <div className="text-[11px] text-[var(--text-muted)]">Cutoff</div>
                    <div className="text-xl font-bold mt-0.5">
                      {dashboard.result.cutoffMarks !== null && dashboard.result.cutoffMarks !== undefined
                        ? dashboard.result.cutoffMarks
                        : 'Not set'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
                    <div className="text-[11px] text-[var(--text-muted)]">Accuracy</div>
                    <div className="text-xl font-bold mt-0.5">{dashboard.result.accuracyPct}%</div>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
                    <div className="text-[11px] text-[var(--text-muted)]">Rank</div>
                    <div className="text-xl font-bold mt-0.5">#{dashboard.result.rank ?? '—'}</div>
                  </div>
                </div>

                <div
                  className={cn(
                    'rounded-xl px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2',
                    'bg-[var(--bg-elevated)]/50 text-[var(--text-secondary)]',
                  )}
                >
                  <span>
                    Correct: <strong className="text-emerald-500">{dashboard.result.correctCount}</strong> • Incorrect:{' '}
                    <strong className="text-rose-500">{dashboard.result.incorrectCount}</strong> • Unattempted:{' '}
                    <strong>{dashboard.result.unattemptedCount}</strong>
                  </span>
                  {dashboard.result.percentile !== null && dashboard.result.percentile !== undefined && (
                    <span>Percentile: <strong>{dashboard.result.percentile}%ile</strong></span>
                  )}
                </div>
              </Card>
            )}

            {/* Pending Result Card */}
            {dashboard.resultPending && (
              <Card className="p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="h-6 w-6 text-emerald-500 shrink-0" />
                  <div>
                    <div className="font-semibold text-sm">Test Submitted Successfully</div>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Your marks have been recorded. Your mentor will release your result shortly.
                    </p>
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={loadDashboard}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh Status
                </Button>
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
