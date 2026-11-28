import { useParams } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { GraduationCap, Calendar, Award, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { format } from 'date-fns';
import { apiFetch } from '../../lib/api';
import { Card, Badge, Skeleton, ErrorState } from '../../components/ui/Primitives';
import { cn } from '../../lib/utils';

const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function ParentPage() {
  const { token } = useParams({ from: '/parent/$token' });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['parent-portal', token],
    queryFn: () =>
      apiFetch<{
        student: {
          fullName: string;
          username: string;
          batchName?: string;
          targetPercentile?: number;
          targetCollege?: string;
        };
        attendanceSummary: {
          totalClasses: number;
          attended: number;
          percentage: number;
          recent: Array<{ id: string; date: string; subject: string; status: string }>;
        };
        results: Array<{
          id: string;
          testTitle: string;
          category: string;
          totalScore: number;
          maxScore: number;
          accuracyPct: number;
          rank?: number;
          percentile?: number;
          computedAt: string;
        }>;
        schedule: Array<{
          id: string;
          dayOfWeek: number;
          startTime: string;
          endTime: string;
          subject: string;
          teacher?: string;
        }>;
      }>(`/api/parent/${token}`),
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[var(--color-bg)] p-6 max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="min-h-screen bg-[var(--color-bg)] flex items-center justify-center p-6">
        <ErrorState
          title="Invalid or expired parent link"
          description="Please ask your student or coaching mentor for a valid parent access link."
          onRetry={refetch}
        />
      </div>
    );
  }

  const { student, attendanceSummary, results, schedule } = data;

  return (
    <div className="min-h-screen bg-[var(--color-bg)] text-[var(--color-text-primary)] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <Card className="p-6 bg-gradient-to-r from-indigo-600 to-violet-600 text-white border-0">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-4">
              <div className="h-14 w-14 rounded-2xl bg-white/15 flex items-center justify-center">
                <GraduationCap className="h-8 w-8" />
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-white/80 font-semibold">
                  Examly Parent Progress Portal
                </p>
                <h1 className="text-2xl font-bold mt-0.5">{student.fullName}</h1>
                <p className="text-sm text-white/80">
                  Batch: {student.batchName || 'Unassigned'} · Target:{' '}
                  {student.targetPercentile ? `${student.targetPercentile}%ile` : '—'}{' '}
                  {student.targetCollege ? `(${student.targetCollege})` : ''}
                </p>
              </div>
            </div>
            <Badge className="bg-white/20 text-white border-0">Read-Only View</Badge>
          </div>
        </Card>

        {/* Attendance Summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="p-5">
            <div className="text-xs text-[var(--color-text-secondary)]">Overall Attendance</div>
            <div
              className={cn(
                'text-3xl font-bold tabular-nums mt-1',
                attendanceSummary.percentage < 75 ? 'text-red-500' : 'text-green-500',
              )}
            >
              {attendanceSummary.percentage}%
            </div>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              {attendanceSummary.attended} / {attendanceSummary.totalClasses} classes attended
            </p>
            {attendanceSummary.percentage < 75 && (
              <Badge variant="danger" className="mt-2">
                <AlertTriangle className="h-3 w-3 mr-1" /> Below 75% threshold
              </Badge>
            )}
          </Card>

          <Card className="p-5">
            <div className="text-xs text-[var(--color-text-secondary)]">Mocks Completed</div>
            <div className="text-3xl font-bold tabular-nums mt-1 text-indigo-500">{results.length}</div>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">Evaluated test attempts</p>
          </Card>

          <Card className="p-5">
            <div className="text-xs text-[var(--color-text-secondary)]">Latest Percentile</div>
            <div className="text-3xl font-bold tabular-nums mt-1 text-violet-500">
              {results[0]?.percentile != null ? `${results[0].percentile}%ile` : '—'}
            </div>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              {results[0]?.testTitle || 'No tests yet'}
            </p>
          </Card>
        </div>

        {/* Test Results */}
        <Card className="overflow-hidden">
          <div className="p-4 border-b border-[var(--color-border)] flex items-center gap-2">
            <Award className="h-5 w-5 text-indigo-500" />
            <h2 className="font-semibold">Recent Mock Results</h2>
          </div>
          {results.length === 0 ? (
            <p className="p-6 text-sm text-[var(--color-text-secondary)] text-center">No test results recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[var(--color-surface-elevated)] border-b border-[var(--color-border)]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium text-[var(--color-text-secondary)]">Test</th>
                    <th className="text-left px-4 py-2.5 font-medium text-[var(--color-text-secondary)]">Category</th>
                    <th className="text-right px-4 py-2.5 font-medium text-[var(--color-text-secondary)]">Score</th>
                    <th className="text-right px-4 py-2.5 font-medium text-[var(--color-text-secondary)]">Accuracy</th>
                    <th className="text-right px-4 py-2.5 font-medium text-[var(--color-text-secondary)]">Rank</th>
                    <th className="text-right px-4 py-2.5 font-medium text-[var(--color-text-secondary)]">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {results.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-medium">{r.testTitle}</td>
                      <td className="px-4 py-3"><Badge variant="neutral">{r.category}</Badge></td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.totalScore} / {r.maxScore}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.accuracyPct}%</td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.rank ? `#${r.rank}` : '—'}</td>
                      <td className="px-4 py-3 text-right text-[var(--color-text-muted)]">
                        {format(new Date(r.computedAt), 'dd MMM yyyy')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Class Schedule */}
        {schedule.length > 0 && (
          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-indigo-500" />
              <h2 className="font-semibold">Weekly Class Schedule</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {schedule.map((s) => (
                <div key={s.id} className="p-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-sm">
                  <div className="text-xs font-semibold text-indigo-500">{DAYS[s.dayOfWeek]}</div>
                  <div className="font-medium mt-0.5">{s.subject}</div>
                  <div className="text-xs text-[var(--color-text-secondary)] flex items-center gap-1 mt-1">
                    <Clock className="h-3 w-3" /> {s.startTime} – {s.endTime}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
