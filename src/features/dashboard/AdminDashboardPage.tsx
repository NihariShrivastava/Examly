import React, { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Award,
  BookOpen,
  FilePlus2,
  Filter,
  FolderKanban,
  Radio,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AnimatedNumber,
  Badge,
  Button,
  Card,
  ErrorState,
  Skeleton,
} from '@/components/ui/Primitives.tsx';
import { apiFetch } from '@/lib/api.ts';
import { useAuth } from '@/lib/auth.tsx';
import { queryKeys } from '@/lib/queryKeys.ts';

export function AdminDashboardPage() {
  const { user } = useAuth();
  const [batchId, setBatchId] = useState('');
  const [testId, setTestId] = useState('');

  const qs = new URLSearchParams();
  if (batchId) qs.set('batchId', batchId);
  if (testId) qs.set('testId', testId);
  const queryString = qs.toString();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: queryKeys.analytics.adminOverview({ batchId, testId }),
    queryFn: () =>
      apiFetch<{
        stats: {
          totalStudents: number;
          activeBatches: number;
          testsCreated: number;
          testsRunningNow: number;
          avgAttendancePct: number;
          avgScorePct: number;
        };
        runningTests: Array<{
          id: string;
          title: string;
          category: string;
          windowEnd: string;
          activeCount: number;
        }>;
        batches: Array<{ id: string; name: string }>;
        tests: Array<{ id: string; title: string; cutoffMarks: number | null; totalMarks: number }>;
        cutoffBreakdown: Array<{ category: string; count: number; fill: string }>;
        cutoffSummary: {
          totalEvaluated: number;
          aboveCount: number;
          onCount: number;
          belowCount: number;
          noCutoffCount: number;
          selectedTestCutoff: number | null;
          selectedTestTitle: string | null;
        };
        studentPerformance: Array<{
          studentName: string;
          batchName: string;
          score: number;
          maxScore: number;
          pct: number;
          isTopper: boolean;
        }>;
        topper: {
          studentName: string;
          batchName: string;
          score: number;
          maxScore: number;
          pct: number;
        } | null;
      }>(`/api/analytics/admin-overview${queryString ? `?${queryString}` : ''}`),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-16" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (isError) {
    return <ErrorState message={(error as Error).message} onRetry={() => refetch()} />;
  }

  const s = data!.stats;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Welcome back, {user?.fullName?.split(' ').slice(0, 2).join(' ') || 'Mentor'}!
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Institute Control Center • Press <kbd className="font-mono text-xs px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">Ctrl+K</kbd> for quick jump
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/admin/tests">
            <Button variant="gradient">
              <FilePlus2 className="h-4 w-4" />
              Create Test
            </Button>
          </Link>
          <Link to="/admin/students">
            <Button variant="secondary">
              <Users className="h-4 w-4" />
              Manage Students
            </Button>
          </Link>
          <Link to="/admin/live">
            <Button variant="secondary">
              <Radio className="h-4 w-4 text-emerald-500" />
              Live Monitor
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card hover className="flex items-center gap-4">
          <div className="h-12 w-12 rounded-2xl bg-indigo-500/12 text-indigo-500 flex items-center justify-center">
            <Users className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs font-medium text-[var(--text-secondary)]">Active Students</div>
            <div className="text-2xl font-bold mt-0.5"><AnimatedNumber value={s.totalStudents} /></div>
          </div>
        </Card>

        <Card hover className="flex items-center gap-4">
          <div className="h-12 w-12 rounded-2xl bg-violet-500/12 text-violet-500 flex items-center justify-center">
            <FolderKanban className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs font-medium text-[var(--text-secondary)]">Active Batches</div>
            <div className="text-2xl font-bold mt-0.5"><AnimatedNumber value={s.activeBatches} /></div>
          </div>
        </Card>

        <Card hover className="flex items-center gap-4">
          <div className="h-12 w-12 rounded-2xl bg-blue-500/12 text-blue-500 flex items-center justify-center">
            <BookOpen className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs font-medium text-[var(--text-secondary)]">Tests Created</div>
            <div className="text-2xl font-bold mt-0.5"><AnimatedNumber value={s.testsCreated} /></div>
          </div>
        </Card>

        <Card hover className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center">
              <Activity className="h-6 w-6" />
            </div>
            <div>
              <div className="text-xs font-medium text-[var(--text-secondary)]">Tests Running Now</div>
              <div className="text-2xl font-bold mt-0.5"><AnimatedNumber value={s.testsRunningNow} /></div>
            </div>
          </div>
          {s.testsRunningNow > 0 && (
            <Link to="/admin/live">
              <Badge tone="success">Open Monitor →</Badge>
            </Link>
          )}
        </Card>
      </div>

      {/* Live Tests Banner */}
      {data!.runningTests.length > 0 && (
        <div className="surface-card overflow-hidden">
          <div className="bg-gradient-to-r from-indigo-600 via-violet-600 to-blue-600 px-5 py-3.5 text-white flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-300 animate-pulse" />
              Active Test Windows & Live Sessions
            </div>
            <span className="text-xs text-indigo-100">Click to open real-time proctoring</span>
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            {data!.runningTests.map((t) => (
              <Link
                key={t.id}
                to="/admin/tests/$testId/live"
                params={{ testId: t.id }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 flex items-center justify-between hover:border-[var(--brand-primary)] transition-colors"
              >
                <div>
                  <div className="font-semibold text-sm">{t.title}</div>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {t.category} • {t.activeCount} active candidate(s)
                  </div>
                </div>
                <Badge tone="success">Monitor Live</Badge>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Graph Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
          <Filter className="h-4 w-4 text-[var(--brand-primary)]" />
          Filter Overview Graphs
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={batchId}
            onChange={(e) => setBatchId(e.target.value)}
            aria-label="Filter by batch"
            className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand-primary)]"
          >
            <option value="">All Batches</option>
            {(data!.batches ?? []).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={testId}
            onChange={(e) => setTestId(e.target.value)}
            aria-label="Filter by test"
            className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--brand-primary)]"
          >
            <option value="">All Tests</option>
            {(data!.tests ?? []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
                {t.cutoffMarks !== null && t.cutoffMarks !== undefined ? ` (Cutoff: ${t.cutoffMarks})` : ''}
              </option>
            ))}
          </select>

          {(batchId || testId) && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setBatchId('');
                setTestId('');
              }}
            >
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h3 className="text-base font-semibold">Test Cutoff Performance</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Students above, on, and below the test cutoff
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {data!.cutoffSummary.selectedTestCutoff !== null && (
                <Badge tone="indigo">Cutoff: {data!.cutoffSummary.selectedTestCutoff}</Badge>
              )}
              <Target className="h-4 w-4 text-[var(--brand-primary)]" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 mb-4 text-xs">
            <Badge tone="success">Above: {data!.cutoffSummary.aboveCount}</Badge>
            <Badge tone="warning">On Cutoff: {data!.cutoffSummary.onCount}</Badge>
            <Badge tone="danger">Below: {data!.cutoffSummary.belowCount}</Badge>
            {data!.cutoffSummary.noCutoffCount > 0 && (
              <Badge tone="neutral">No Cutoff Set: {data!.cutoffSummary.noCutoffCount}</Badge>
            )}
          </div>

          {data!.cutoffSummary.totalEvaluated === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-[var(--text-muted)] text-center px-4">
              {data!.cutoffSummary.noCutoffCount > 0
                ? 'Selected test(s) do not have a cutoff set yet. Set a cutoff in Test Builder to view this breakdown.'
                : 'No evaluated submissions match the selected filters yet.'}
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data!.cutoffBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="category" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      borderRadius: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Students" radius={[8, 8, 0, 0]}>
                    {data!.cutoffBreakdown.map((entry) => (
                      <Cell key={entry.category} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h3 className="text-base font-semibold">Student Performance &amp; Toppers</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                {testId ? 'Top student scores in selected test' : 'Top student average % across tests'}
              </p>
            </div>
            <TrendingUp className="h-4 w-4 text-[var(--brand-primary)]" />
          </div>

          {data!.topper && (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-400">
                <Award className="h-4 w-4" />
                Topper: {data!.topper.studentName}
              </span>
              <span className="tabular-nums font-bold text-[var(--text-primary)]">
                {testId
                  ? `${data!.topper.score}/${data!.topper.maxScore} (${data!.topper.pct}%)`
                  : `${data!.topper.pct}% avg`}
              </span>
            </div>
          )}

          {data!.studentPerformance.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-[var(--text-muted)]">
              No student submissions match the selected filters yet.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data!.studentPerformance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="studentName" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
                    domain={testId ? [0, 'auto'] : [0, 100]}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      borderRadius: '12px',
                    }}
                    formatter={(value: any, _name: any, props: any) => {
                      const p = props?.payload;
                      if (!p) return [value, 'Score'];
                      return [
                        testId ? `${p.score}/${p.maxScore} (${p.pct}%)` : `${p.pct}% (${p.score}/${p.maxScore} avg)`,
                        p.batchName,
                      ];
                    }}
                  />
                  <Bar
                    dataKey={testId ? 'score' : 'pct'}
                    name={testId ? 'Score' : 'Avg %'}
                    radius={[8, 8, 0, 0]}
                  >
                    {data!.studentPerformance.map((entry, idx) => (
                      <Cell key={`${entry.studentName}-${idx}`} fill={entry.isTopper ? '#f59e0b' : '#6366f1'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
