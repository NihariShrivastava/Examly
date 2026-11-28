import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Download, Users, CheckCircle, XCircle, Clock } from 'lucide-react';
import { format, startOfMonth, endOfMonth } from 'date-fns';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Skeleton, EmptyState } from '../../components/ui/Primitives';
import { cn, downloadBlob } from '../../lib/utils';

const STATUS_CONFIG = {
  present: { label: 'P', className: 'bg-green-500 text-white', icon: CheckCircle },
  absent: { label: 'A', className: 'bg-red-500 text-white', icon: XCircle },
  late: { label: 'L', className: 'bg-amber-500 text-white', icon: Clock },
};

export function AdminAttendancePage() {
  const qc = useQueryClient();
  const [date, setDate] = useState(new Date());
  const [batchFilter, setBatchFilter] = useState('');
  const [subject, setSubject] = useState('General');
  const dateStr = format(date, 'yyyy-MM-dd');

  const { data: batches } = useQuery({
    queryKey: queryKeys.batches.list(),
    queryFn: () => apiFetch<{ batches: any[] }>('/api/batches'),
  });

  const { data: studentsData, isLoading: studentsLoading } = useQuery({
    queryKey: queryKeys.students.list({ batchId: batchFilter, status: 'active', limit: 200 }),
    queryFn: () =>
      apiFetch<{ students: any[] }>(
        `/api/students?batchId=${encodeURIComponent(batchFilter)}&status=active&page=1&limit=200`,
      ),
    placeholderData: (p) => p,
  });

  const { data: attendanceData, isLoading: attLoading } = useQuery({
    queryKey: ['attendance-admin', dateStr, batchFilter, subject],
    queryFn: () =>
      apiFetch<{ records: any[] }>(
        `/api/attendance?date=${dateStr}&batchId=${encodeURIComponent(batchFilter)}&subject=${encodeURIComponent(subject.trim() || 'General')}`,
      ),
    placeholderData: (p) => p,
  });

  const { data: reportData } = useQuery({
    queryKey: ['attendance-report', batchFilter],
    queryFn: () => apiFetch<{ report: any[] }>(`/api/attendance/reports?batchId=${encodeURIComponent(batchFilter)}`),
  });

  const markMutation = useMutation({
    mutationFn: ({ student, status }: { student: any; status: 'present' | 'absent' | 'late' }) =>
      apiFetch('/api/attendance/mark', {
        method: 'POST',
        body: JSON.stringify({
          date: dateStr,
          batchId: student.batchId || batchFilter || 'general',
          subject: subject.trim() || 'General',
          records: [{ studentId: student.id, status }],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['attendance-admin'] });
      qc.invalidateQueries({ queryKey: ['attendance-report'] });
      toast.success('Attendance updated');
    },
    onError: (e: any) => toast.error(e.message || 'Failed to mark attendance'),
  });

  const markAllMutation = useMutation({
    mutationFn: async (list: any[]) => {
      const byBatch = new Map<string, string[]>();
      for (const s of list) {
        const bId = s.batchId || batchFilter || 'general';
        const arr = byBatch.get(bId) ?? [];
        arr.push(s.id);
        byBatch.set(bId, arr);
      }
      for (const [bId, ids] of byBatch.entries()) {
        await apiFetch('/api/attendance/mark', {
          method: 'POST',
          body: JSON.stringify({
            date: dateStr,
            batchId: bId,
            subject: subject.trim() || 'General',
            records: ids.map((studentId) => ({ studentId, status: 'present' })),
          }),
        });
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['attendance-admin'] });
      qc.invalidateQueries({ queryKey: ['attendance-report'] });
      toast.success('Marked all students present');
    },
    onError: (e: any) => toast.error(e.message || 'Failed to mark all present'),
  });

  const warnMutation = useMutation({
    mutationFn: () => {
      const atRiskIds = (reportData?.report || [])
        .filter((r: any) => r.atRisk)
        .map((r: any) => r.studentId);
      return apiFetch<{ warnedCount: number }>('/api/attendance/warn-low', {
        method: 'POST',
        body: JSON.stringify({ studentIds: atRiskIds }),
      });
    },
    onSuccess: (res) => toast.success(`Warned ${res.warnedCount} students with <75% attendance`),
    onError: (e: any) => toast.error(e.message || 'No at-risk students found'),
  });

  const handleExport = async () => {
    const blob = await apiFetch<Blob>(
      `/api/attendance/export?from=${format(startOfMonth(date), 'yyyy-MM-dd')}&to=${format(endOfMonth(date), 'yyyy-MM-dd')}&batchId=${encodeURIComponent(batchFilter)}`,
      { responseType: 'blob' } as any,
    );
    downloadBlob(blob, `attendance-${format(date, 'yyyy-MM')}.csv`);
  };

  const students = studentsData?.students || [];
  const attendanceMap: Record<string, string> = {};
  attendanceData?.records?.forEach((r: any) => {
    attendanceMap[r.studentId] = r.status;
  });

  const reportMap: Record<string, number> = {};
  reportData?.report?.forEach((r: any) => {
    reportMap[r.studentId] = r.percentage;
  });

  const isLoading = studentsLoading || attLoading;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Attendance</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">Mark and track student attendance</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => warnMutation.mutate()}>
            Warn &lt;75%
          </Button>
          <Button variant="ghost" size="sm" onClick={handleExport}>
            <Download className="h-4 w-4 mr-1" /> Export
          </Button>
        </div>
      </div>

      {/* Controls */}
      <Card className="p-4">
        <div className="flex flex-wrap gap-3 items-center">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDate((d) => { const nd = new Date(d); nd.setDate(nd.getDate() - 1); return nd; })}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="date"
              value={dateStr}
              onChange={(e) => e.target.value && setDate(new Date(e.target.value))}
              className="h-10 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm"
            />
            <button
              type="button"
              onClick={() => setDate((d) => { const nd = new Date(d); nd.setDate(nd.getDate() + 1); return nd; })}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <select
            className="h-10 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
          >
            <option value="">All Batches</option>
            {batches?.batches?.map((b: any) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <input
            className="h-10 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm"
            placeholder="Subject (e.g. Quant, General)"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={students.length === 0}
            loading={markAllMutation.isPending}
            onClick={() => markAllMutation.mutate(students)}
          >
            <CheckCircle className="h-4 w-4 mr-1" /> Mark All Present
          </Button>
        </div>
      </Card>

      {/* Legend */}
      <div className="flex gap-4">
        {Object.entries(STATUS_CONFIG).map(([status, config]) => (
          <div key={status} className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <div className={cn('h-5 w-5 rounded flex items-center justify-center text-xs font-bold', config.className)}>
              {config.label}
            </div>
            <span className="capitalize">{status}</span>
          </div>
        ))}
      </div>

      {/* Attendance Sheet */}
      {isLoading ? (
        <div className="space-y-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>
      ) : students.length === 0 ? (
        <EmptyState icon={<Users className="h-8 w-8" />} title="No students" description="Add students to this batch first" />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)]">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-[var(--text-secondary)]">Student</th>
                <th className="text-left px-4 py-3 font-medium text-[var(--text-secondary)]">Overall %</th>
                <th className="text-right px-4 py-3 font-medium text-[var(--text-secondary)]">Mark Attendance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {students.map((student: any) => {
                const currentStatus = attendanceMap[student.id] || null;
                const pct = reportMap[student.id] ?? null;

                return (
                  <tr key={student.id} className="hover:bg-[var(--bg-elevated)]/60 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                          {student.fullName.charAt(0)}
                        </div>
                        <div>
                          <div className="font-medium text-[var(--text-primary)]">{student.fullName}</div>
                          <div className="text-xs text-[var(--text-secondary)]">@{student.username} · {student.batchName || 'No batch'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {pct !== null ? (
                        <span className={cn('font-medium tabular-nums', pct < 75 ? 'text-red-500' : pct < 85 ? 'text-amber-500' : 'text-green-500')}>
                          {pct.toFixed(0)}%
                          {pct < 75 && <span className="ml-1 text-xs text-red-400">At Risk</span>}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        {(['present', 'late', 'absent'] as const).map((status) => (
                          <button
                            key={status}
                            type="button"
                            onClick={() => markMutation.mutate({ student, status })}
                            className={cn(
                              'h-8 w-8 rounded-lg text-xs font-bold transition-all cursor-pointer',
                              currentStatus === status
                                ? STATUS_CONFIG[status].className
                                : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:bg-[var(--bg-muted)]',
                            )}
                          >
                            {STATUS_CONFIG[status].label}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </Card>
      )}
    </div>
  );
}
