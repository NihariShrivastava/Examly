import React, { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  GraduationCap,
  Lock,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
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
  EmptyState,
  ErrorState,
  Modal,
  Skeleton,
} from '@/components/ui/Primitives.tsx';
import { apiFetch } from '@/lib/api.ts';
import { useAuth } from '@/lib/auth.tsx';
import { queryKeys } from '@/lib/queryKeys.ts';
import { cn } from '@/lib/utils.ts';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function StudentDashboardPage() {
  const { user, profile } = useAuth();
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [parentModalOpen, setParentModalOpen] = useState(false);

  const attendanceQuery = useQuery({
    queryKey: queryKeys.attendance.list({ scope: 'student-dashboard' }),
    queryFn: () =>
      apiFetch<{
        summary: {
          totalCourses: number;
          totalClasses: number;
          classesAttended: number;
          overallPct: number;
          atRisk: boolean;
        };
      }>('/api/attendance'),
  });

  const analyticsQuery = useQuery({
    queryKey: queryKeys.analytics.studentOverview,
    queryFn: () =>
      apiFetch<{
        latestResult: {
          attemptId: string;
          testTitle: string;
          totalScore: number;
          maxScore: number;
          cutoffMarks: number | null;
          passed: boolean | null;
          accuracyPct: number;
          rank: number | null;
          percentile: number | null;
        } | null;
        recentResults: Array<{
          attemptId: string;
          testId: string;
          testTitle: string;
          category: string;
          totalScore: number;
          maxScore: number;
          cutoffMarks: number | null;
          passed: boolean | null;
          rank: number | null;
          percentile: number | null;
          computedAt: string;
        }>;
        scoreTrend: Array<{
          testTitle: string;
          score: number;
          maxScore: number;
          cutoffMarks: number | null;
          passed: boolean | null;
          pct: number;
          percentile: number;
        }>;
        weakTopics: Array<{ topic: string; correct: number; incorrect: number; accuracyPct: number }>;
      }>('/api/analytics/student-overview'),
  });

  const testsQuery = useQuery({
    queryKey: queryKeys.studentTests.all,
    queryFn: () =>
      apiFetch<{
        upcoming: Array<any>;
        ongoing: Array<any>;
        completed: Array<any>;
        missed: Array<any>;
      }>('/api/student/tests'),
  });

  const timetableQuery = useQuery({
    queryKey: queryKeys.timetable.list(user?.batchId ?? undefined),
    queryFn: () =>
      apiFetch<{
        slots: Array<{
          id: string;
          subject: string;
          topic: string;
          teacherName: string;
          roomOrLink: string;
          dayOfWeek: number;
          startTime: string;
          endTime: string;
          color: string;
          isCancelled: boolean;
        }>;
      }>('/api/timetable'),
  });

  const att = attendanceQuery.data?.summary;
  const ov = analyticsQuery.data;
  const ongoingAndUpcoming = [
    ...(testsQuery.data?.ongoing ?? []).map((t) => ({ ...t, _group: 'ongoing' })),
    ...(testsQuery.data?.upcoming ?? []).map((t) => ({ ...t, _group: 'upcoming' })),
  ].slice(0, 4);

  const todayDow = new Date().getDay();
  const parentToken = (profile as any)?.parentAccessToken || (user as any)?.parentAccessToken;
  const parentUrl = parentToken ? `${window.location.origin}/parent/${parentToken}` : '';

  return (
    <div className="space-y-6">
      {/* Reference-Style Welcome Header + Gradient Action Buttons */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Welcome back, {user?.fullName?.split(' ')[0] || 'Student'}!
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Current Session: <span className="font-medium text-[var(--text-primary)]">CAT 2026 Intensive</span>
            {user?.batchName ? ` • ${user.batchName}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/student/tests">
            <Button variant="gradient" size="md">
              <BookOpen className="h-4 w-4" />
              Quizzes & Mocks
            </Button>
          </Link>
          <Button
            variant="secondary"
            size="md"
            onClick={() => setScheduleOpen(true)}
            className="bg-gradient-to-r from-sky-500/10 to-indigo-500/10 border-sky-500/30 text-[var(--text-primary)]"
          >
            <Calendar className="h-4 w-4 text-sky-500" />
            Class Schedule
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() => setParentModalOpen(true)}
            className="bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border-emerald-500/30 text-[var(--text-primary)]"
          >
            <Lock className="h-4 w-4 text-emerald-500" />
            Parent Access
          </Button>
        </div>
      </div>

      {/* Stat Cards Row (Reference Style) */}
      {attendanceQuery.isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : attendanceQuery.isError ? (
        <ErrorState
          message={(attendanceQuery.error as Error).message}
          onRetry={() => attendanceQuery.refetch()}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <Card hover className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-indigo-500/12 text-indigo-500 flex items-center justify-center shrink-0">
              <BookOpen className="h-6 w-6" />
            </div>
            <div>
              <div className="text-xs font-medium text-[var(--text-secondary)]">Total Courses</div>
              <div className="text-2xl font-bold mt-0.5">
                <AnimatedNumber value={att?.totalCourses ?? 0} />
              </div>
            </div>
          </Card>

          <Card hover className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-blue-500/12 text-blue-500 flex items-center justify-center shrink-0">
              <Calendar className="h-6 w-6" />
            </div>
            <div>
              <div className="text-xs font-medium text-[var(--text-secondary)]">Total Classes</div>
              <div className="text-2xl font-bold mt-0.5">
                <AnimatedNumber value={att?.totalClasses ?? 0} />
              </div>
            </div>
          </Card>

          <Card hover className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-2xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center shrink-0">
              <UserCheck className="h-6 w-6" />
            </div>
            <div>
              <div className="text-xs font-medium text-[var(--text-secondary)]">Classes Attended</div>
              <div className="text-2xl font-bold mt-0.5">
                <AnimatedNumber value={att?.classesAttended ?? 0} />
              </div>
            </div>
          </Card>

          <Card hover className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-4">
              <div
                className={cn(
                  'h-12 w-12 rounded-2xl flex items-center justify-center shrink-0',
                  att?.atRisk
                    ? 'bg-red-500/12 text-red-500'
                    : 'bg-violet-500/12 text-violet-500',
                )}
              >
                <GraduationCap className="h-6 w-6" />
              </div>
              <div>
                <div className="text-xs font-medium text-[var(--text-secondary)]">Overall Attendance</div>
                <div className="text-2xl font-bold mt-0.5">
                  <AnimatedNumber value={att?.overallPct ?? 100} decimals={1} suffix="%" />
                </div>
              </div>
            </div>
            {att?.atRisk && (
              <Badge tone="danger">
                <AlertTriangle className="h-3 w-3" />
                At Risk
              </Badge>
            )}
          </Card>
        </div>
      )}

      {/* Academic Performance Gradient Banner + Score Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 surface-card overflow-hidden">
          <div className="bg-gradient-to-r from-indigo-600 via-violet-600 to-blue-600 p-5 text-white flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-100">
                <TrendingUp className="h-4 w-4" />
                Academic Performance
              </div>
              <h2 className="text-lg font-bold mt-1">
                {ov?.latestResult
                  ? `Latest: ${ov.latestResult.testTitle}`
                  : 'Ready for your first CAT Mock'}
              </h2>
            </div>
            {ov?.latestResult && (
              <div className="flex flex-wrap items-center gap-5 tabular-nums">
                <div>
                  <div className="text-[11px] text-indigo-100">Score</div>
                  <div className="text-xl font-bold">
                    {ov.latestResult.totalScore}/{ov.latestResult.maxScore}
                  </div>
                </div>
                {ov.latestResult.cutoffMarks !== null && ov.latestResult.cutoffMarks !== undefined && (
                  <div>
                    <div className="text-[11px] text-indigo-100">Cutoff</div>
                    <div className="text-xl font-bold">{ov.latestResult.cutoffMarks}</div>
                  </div>
                )}
                {ov.latestResult.passed !== null && ov.latestResult.passed !== undefined && (
                  <div>
                    <div className="text-[11px] text-indigo-100">Status</div>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-lg px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide mt-0.5',
                        ov.latestResult.passed
                          ? 'bg-emerald-400/25 text-emerald-100 border border-emerald-300/40'
                          : 'bg-rose-400/25 text-rose-100 border border-rose-300/40',
                      )}
                    >
                      {ov.latestResult.passed ? 'Pass' : 'Fail'}
                    </span>
                  </div>
                )}
                <div>
                  <div className="text-[11px] text-indigo-100">Rank</div>
                  <div className="text-xl font-bold">#{ov.latestResult.rank ?? '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] text-indigo-100">Percentile</div>
                  <div className="text-xl font-bold">{ov.latestResult.percentile ?? 0}%ile</div>
                </div>
              </div>
            )}
          </div>

          <div className="p-5">
            {analyticsQuery.isLoading ? (
              <Skeleton className="h-56" />
            ) : (ov?.scoreTrend?.length ?? 0) === 0 ? (
              <EmptyState
                icon={Award}
                title="No test results yet"
                description="Complete an assigned mock test to unlock your score trend and percentile progression."
                action={
                  <Link to="/student/tests">
                    <Button size="sm">Browse Assigned Tests</Button>
                  </Link>
                }
              />
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={ov?.scoreTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="testTitle" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} domain={[0, 100]} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        borderRadius: '12px',
                      }}
                    />
                    <Bar dataKey="pct" name="Score %" fill="#6366f1" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        {/* Weak Topics Analysis */}
        <Card>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold">Topic Focus Areas</h3>
              <p className="text-xs text-[var(--text-secondary)]">Weakest to strongest accuracy</p>
            </div>
            <Award className="h-4 w-4 text-[var(--brand-primary)]" />
          </div>

          {(ov?.weakTopics?.length ?? 0) === 0 ? (
            <p className="text-sm text-[var(--text-muted)] py-8 text-center">
              Attempt tests to see topic-wise strengths and weaknesses.
            </p>
          ) : (
            <div className="space-y-3">
              {ov!.weakTopics.slice(0, 6).map((t) => (
                <div key={t.topic}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium truncate">{t.topic}</span>
                    <span className="tabular-nums font-semibold">{t.accuracyPct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all',
                        t.accuracyPct < 50
                          ? 'bg-[var(--status-danger)]'
                          : t.accuracyPct < 75
                            ? 'bg-[var(--status-warning)]'
                            : 'bg-[var(--status-success)]',
                      )}
                      style={{ width: `${Math.max(6, t.accuracyPct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Recent Test Results & Cutoff Status */}
      {(ov?.recentResults?.length ?? 0) > 0 && (
        <Card>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold">Recent Results &amp; Cutoff Status</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Your score vs test cutoff with Pass / Fail status
              </p>
            </div>
            <Link to="/student/tests" className="text-xs font-medium text-[var(--brand-primary)] hover:underline">
              View all tests
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-left text-xs text-[var(--text-muted)]">
                  <th className="pb-2.5 font-medium">Test</th>
                  <th className="pb-2.5 font-medium">Score</th>
                  <th className="pb-2.5 font-medium">Cutoff</th>
                  <th className="pb-2.5 font-medium">Result</th>
                  <th className="pb-2.5 font-medium text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {ov!.recentResults.map((r) => (
                  <tr key={r.attemptId} className="hover:bg-[var(--bg-elevated)]/40">
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-[var(--text-primary)]">{r.testTitle}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{r.category}</div>
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums font-semibold">
                      {r.totalScore} / {r.maxScore}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums text-[var(--text-secondary)]">
                      {r.cutoffMarks !== null && r.cutoffMarks !== undefined ? r.cutoffMarks : 'Not set'}
                    </td>
                    <td className="py-2.5 pr-3">
                      {r.passed === true ? (
                        <Badge tone="success">Pass</Badge>
                      ) : r.passed === false ? (
                        <Badge tone="danger">Fail</Badge>
                      ) : (
                        <Badge tone="neutral">Evaluated</Badge>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      <Link
                        to="/student/results/$attemptId"
                        params={{ attemptId: r.attemptId }}
                        className="text-xs font-medium text-[var(--brand-primary)] hover:underline"
                      >
                        View Analysis →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Upcoming & Ongoing Tests */}
      <Card>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-semibold">Active & Upcoming Tests</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Start tests inside their scheduled window
            </p>
          </div>
          <Link to="/student/tests" className="text-xs font-medium text-[var(--brand-primary)] hover:underline">
            View all tests
          </Link>
        </div>

        {testsQuery.isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        ) : ongoingAndUpcoming.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)] py-6 text-center">
            No active or upcoming tests right now.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ongoingAndUpcoming.map((t) => {
              const isOpen = t._group === 'ongoing';
              return (
                <div
                  key={t.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge tone={isOpen ? 'success' : 'indigo'}>
                        {isOpen ? 'Window Open' : 'Upcoming'}
                      </Badge>
                      <Badge tone="neutral">{t.category}</Badge>
                    </div>
                    <h4 className="font-semibold text-sm mt-2 truncate">{t.title}</h4>
                    <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)] mt-1 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {t.durationMinutes} min
                      </span>
                      <span>{t.totalMarks} marks</span>
                    </div>
                  </div>
                  <Link to="/student/tests">
                    <Button size="sm" variant={isOpen ? 'primary' : 'secondary'}>
                      {isOpen ? (t.attempt ? 'Resume' : 'Start Test') : 'Details'}
                    </Button>
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Weekly Timetable Modal */}
      <Modal
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        title="My Weekly Class Schedule"
        description={user?.batchName ? `Cohort: ${user.batchName}` : 'All scheduled sessions'}
        maxWidth="max-w-4xl"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {DAYS.map((dayName, dayIdx) => {
            const daySlots = (timetableQuery.data?.slots ?? []).filter((s) => s.dayOfWeek === dayIdx);
            const isToday = dayIdx === todayDow;
            return (
              <div
                key={dayName}
                className={cn(
                  'rounded-xl border p-3',
                  isToday
                    ? 'border-[var(--brand-primary)] bg-[var(--brand-soft)]/30'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40',
                )}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider">{dayName}</span>
                  {isToday && <Badge tone="indigo">Today</Badge>}
                </div>
                {daySlots.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-3">No classes scheduled</p>
                ) : (
                  <div className="space-y-2">
                    {daySlots.map((slot) => (
                      <div
                        key={slot.id}
                        className="rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5"
                        style={{ borderLeftWidth: '4px', borderLeftColor: slot.color || '#6366f1' }}
                      >
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span>{slot.subject}</span>
                          <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                            {slot.startTime}–{slot.endTime}
                          </span>
                        </div>
                        {slot.topic && (
                          <div className="text-xs text-[var(--text-secondary)] mt-0.5">{slot.topic}</div>
                        )}
                        <div className="text-[11px] text-[var(--text-muted)] mt-1">
                          {slot.teacherName} • {slot.roomOrLink}
                        </div>
                        {slot.isCancelled && <Badge tone="danger" className="mt-1">Cancelled</Badge>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Modal>

      {/* Parent Access Link Modal */}
      <Modal
        open={parentModalOpen}
        onOpenChange={setParentModalOpen}
        title="Read-Only Parent Access Portal"
        description="Share this private link with parents to view attendance, test results, and weekly schedule."
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3 font-mono text-xs break-all">
            {parentUrl}
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                navigator.clipboard.writeText(parentUrl);
              }}
            >
              <CheckCircle2 className="h-4 w-4" />
              Copy Link
            </Button>
            <a href={parentUrl} target="_blank" rel="noreferrer">
              <Button variant="primary">Open Parent View</Button>
            </a>
          </div>
        </div>
      </Modal>
    </div>
  );
}
