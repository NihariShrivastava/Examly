import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar as CalendarIcon, ChevronLeft, ChevronRight, CheckCircle, XCircle,
  Clock, AlertTriangle, BookOpen,
} from 'lucide-react';
import {
  format, startOfMonth, endOfMonth, eachDayOfInterval, getDay,
  subMonths, addMonths, isToday,
} from 'date-fns';
import {
  ResponsiveContainer, PieChart, Pie, Cell, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from 'recharts';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Card, Badge, Skeleton, ErrorState, EmptyState } from '../../components/ui/Primitives';
import { cn } from '../../lib/utils';

export function StudentAttendancePage() {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const monthStr = format(currentMonth, 'yyyy-MM');
  const [selectedSubject, setSelectedSubject] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.attendance.list({ month: monthStr, subject: selectedSubject }),
    queryFn: () =>
      apiFetch<{
        records: Array<{ id: string; date: string; subject: string; status: 'present' | 'absent' | 'late' }>;
        summary: {
          totalCourses: number;
          totalClasses: number;
          classesAttended: number;
          absentCount: number;
          overallPct: number;
          atRisk: boolean;
          bySubject: Array<{ subject: string; total: number; attended: number; pct: number }>;
        };
      }>(`/api/attendance?month=${monthStr}&subject=${encodeURIComponent(selectedSubject)}`),
  });

  const records = data?.records ?? [];
  const summary = data?.summary;

  const days = eachDayOfInterval({
    start: startOfMonth(currentMonth),
    end: endOfMonth(currentMonth),
  });
  const startDayOffset = getDay(startOfMonth(currentMonth)); // 0 = Sun

  const recordMap = new Map<string, Array<{ subject: string; status: string }>>();
  for (const r of records) {
    const arr = recordMap.get(r.date) ?? [];
    arr.push({ subject: r.subject, status: r.status });
    recordMap.set(r.date, arr);
  }

  const pieData = summary
    ? [
        { name: 'Attended', value: summary.classesAttended, color: '#22c55e' },
        { name: 'Absent', value: summary.absentCount, color: '#ef4444' },
      ]
    : [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">My Attendance</h1>
          <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">
            Track your class attendance and subject-wise standing
          </p>
        </div>
        {summary?.atRisk && (
          <Badge variant="danger" className="px-3 py-1.5 text-sm">
            <AlertTriangle className="h-4 w-4 mr-1.5" />
            At Risk: Below 75% ({summary.overallPct}%)
          </Badge>
        )}
      </div>

      {isError ? (
        <ErrorState onRetry={refetch} />
      ) : isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
          </div>
          <Skeleton className="h-80 rounded-2xl" />
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="p-4">
              <div className="text-xs text-[var(--color-text-secondary)]">Subjects</div>
              <div className="text-2xl font-bold tabular-nums mt-1">{summary?.totalCourses ?? 0}</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[var(--color-text-secondary)]">Total Classes</div>
              <div className="text-2xl font-bold tabular-nums mt-1">{summary?.totalClasses ?? 0}</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[var(--color-text-secondary)]">Attended</div>
              <div className="text-2xl font-bold tabular-nums mt-1 text-green-500">
                {summary?.classesAttended ?? 0}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[var(--color-text-secondary)]">Overall %</div>
              <div
                className={cn(
                  'text-2xl font-bold tabular-nums mt-1',
                  (summary?.overallPct ?? 100) < 75 ? 'text-red-500' : 'text-indigo-500',
                )}
              >
                {summary?.overallPct ?? 100}%
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Calendar */}
            <Card className="lg:col-span-2 p-5">
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setCurrentMonth((m) => subMonths(m, 1))}
                    className="p-1.5 rounded-lg hover:bg-[var(--color-surface-elevated)]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <h2 className="font-semibold text-[var(--color-text-primary)] min-w-36 text-center">
                    {format(currentMonth, 'MMMM yyyy')}
                  </h2>
                  <button
                    onClick={() => setCurrentMonth((m) => addMonths(m, 1))}
                    className="p-1.5 rounded-lg hover:bg-[var(--color-surface-elevated)]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <select
                  className="px-3 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm"
                  value={selectedSubject}
                  onChange={(e) => setSelectedSubject(e.target.value)}
                >
                  <option value="">All Subjects</option>
                  {summary?.bySubject.map((s) => (
                    <option key={s.subject} value={s.subject}>
                      {s.subject}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-[var(--color-text-muted)] mb-2">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div key={d} className="py-1">{d}</div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: startDayOffset }).map((_, i) => (
                  <div key={`empty-${i}`} className="h-14 rounded-xl" />
                ))}
                {days.map((day) => {
                  const dateStr = format(day, 'yyyy-MM-dd');
                  const dayRecords = recordMap.get(dateStr) ?? [];
                  const hasPresent = dayRecords.some((r) => r.status === 'present');
                  const hasLate = dayRecords.some((r) => r.status === 'late');
                  const hasAbsent = dayRecords.some((r) => r.status === 'absent');

                  return (
                    <div
                      key={dateStr}
                      className={cn(
                        'h-14 rounded-xl border p-1.5 flex flex-col justify-between transition-colors',
                        isToday(day) ? 'border-indigo-500 ring-1 ring-indigo-500/30' : 'border-[var(--color-border)]',
                        dayRecords.length > 0 && hasAbsent && !hasPresent
                          ? 'bg-red-500/10'
                          : dayRecords.length > 0 && hasPresent
                          ? 'bg-green-500/10'
                          : dayRecords.length > 0 && hasLate
                          ? 'bg-amber-500/10'
                          : 'bg-[var(--color-surface)]',
                      )}
                    >
                      <span className="text-xs font-medium text-[var(--color-text-secondary)]">
                        {format(day, 'd')}
                      </span>
                      <div className="flex gap-1 justify-end">
                        {dayRecords.map((r, idx) => (
                          <span
                            key={idx}
                            title={`${r.subject}: ${r.status}`}
                            className={cn(
                              'h-2 w-2 rounded-full',
                              r.status === 'present'
                                ? 'bg-green-500'
                                : r.status === 'late'
                                ? 'bg-amber-500'
                                : 'bg-red-500',
                            )}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            {/* Charts */}
            <div className="space-y-6">
              <Card className="p-5">
                <h3 className="font-semibold text-sm mb-3">Overall Ratio</h3>
                {summary && summary.totalClasses > 0 ? (
                  <ResponsiveContainer width="100%" height={180}>
                    <PieChart>
                      <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={4}>
                        {pieData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <p className="text-xs text-[var(--color-text-muted)] py-8 text-center">No attendance records yet</p>
                )}
              </Card>

              <Card className="p-5">
                <h3 className="font-semibold text-sm mb-3">Subject-wise Breakdown</h3>
                {summary?.bySubject?.length ? (
                  <div className="space-y-3">
                    {summary.bySubject.map((sub) => (
                      <div key={sub.subject} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium">{sub.subject}</span>
                          <span className={cn('tabular-nums font-semibold', sub.pct < 75 ? 'text-red-500' : 'text-green-500')}>
                            {sub.attended}/{sub.total} ({sub.pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--color-surface-elevated)]">
                          <div
                            className={cn('h-1.5 rounded-full', sub.pct < 75 ? 'bg-red-500' : 'bg-green-500')}
                            style={{ width: `${sub.pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--color-text-muted)] text-center py-4">No subject data</p>
                )}
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
