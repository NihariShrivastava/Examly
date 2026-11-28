import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Monitor, AlertTriangle, Send, Clock, StopCircle } from 'lucide-react';
import { motion } from 'framer-motion';
import { useParams, useNavigate } from '@tanstack/react-router';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Skeleton, EmptyState } from '../../components/ui/Primitives';
import { cn, formatSecondsClock } from '../../lib/utils';

const PALETTE_COLORS: Record<string, string> = {
  not_visited: 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300',
  not_answered: 'bg-red-500 text-white',
  answered: 'bg-green-500 text-white',
  marked: 'bg-amber-500 text-white',
  answered_marked: 'bg-indigo-500 text-white',
};

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  online: { label: 'Online', cls: 'text-green-500' },
  idle: { label: 'Idle', cls: 'text-amber-500' },
  disconnected: { label: 'Disconnected', cls: 'text-red-500' },
  submitted: { label: 'Submitted', cls: 'text-slate-400' },
  not_started: { label: 'Not Started', cls: 'text-[var(--text-muted)]' },
};

export function LiveMonitorPage() {
  const { testId } = useParams({ from: '/admin/tests/$testId/live' });
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [selectedAttempt, setSelectedAttempt] = useState<string | null>(null);
  const [messageText, setMessageText] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.liveMonitor.snapshot(testId),
    queryFn: () => apiFetch<any>(`/api/admin/tests/${testId}/live`),
    refetchInterval: 4000,
  });

  const { data: eventData } = useQuery({
    queryKey: queryKeys.liveMonitor.events(selectedAttempt || ''),
    queryFn: () => apiFetch<{ events: any[] }>(`/api/admin/attempts/${selectedAttempt}/events`),
    enabled: !!selectedAttempt,
    refetchInterval: 4000,
  });

  const students: any[] = data?.students || [];
  const counters = data?.counters || {};
  const heatmap: any[] = data?.heatmap || [];

  const sendMessageMutation = useMutation({
    mutationFn: async () => {
      const activeAttempts = students.filter((s) => s.attemptId && s.connectionStatus !== 'submitted');
      if (activeAttempts.length === 0) {
        throw new Error('No active attempts to message.');
      }
      await Promise.all(
        activeAttempts.map((s) =>
          apiFetch(`/api/admin/attempts/${s.attemptId}/message`, {
            method: 'POST',
            body: JSON.stringify({ message: messageText.trim(), severity: 'info' }),
          }),
        ),
      );
    },
    onSuccess: () => {
      toast.success('Message sent to active students');
      setMessageText('');
    },
    onError: (e: any) => toast.error(e.message || 'Failed to send message'),
  });

  const forceSubmitMutation = useMutation({
    mutationFn: (attemptId: string) =>
      apiFetch(`/api/admin/attempts/${attemptId}/force-submit`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Force submitted');
      qc.invalidateQueries({ queryKey: queryKeys.liveMonitor.snapshot(testId) });
    },
    onError: (e: any) => toast.error(e.message || 'Force submit failed'),
  });

  const extendTimeMutation = useMutation({
    mutationFn: ({ attemptId, extraMinutes }: { attemptId: string; extraMinutes: number }) =>
      apiFetch(`/api/admin/attempts/${attemptId}/extend-time`, {
        method: 'POST',
        body: JSON.stringify({ extraMinutes }),
      }),
    onSuccess: () => {
      toast.success('Extended time by 5 minutes');
      qc.invalidateQueries({ queryKey: queryKeys.liveMonitor.snapshot(testId) });
    },
    onError: (e: any) => toast.error(e.message || 'Failed to extend time'),
  });

  if (isLoading) {
    return (
      <div className="p-6 space-y-4">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="flex items-center gap-3">
            <div className="h-2.5 w-2.5 rounded-full bg-green-500 animate-pulse" />
            <h1 className="text-2xl font-bold text-[var(--text-primary)]">
              Live Monitor {data?.test?.title ? `· ${data.test.title}` : ''}
            </h1>
          </div>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            {counters.inProgress || 0} in progress · {counters.submitted || 0} submitted · {counters.totalAssigned || students.length} assigned
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => navigate({ to: '/admin/tests/$testId', params: { testId } })}>
          Back to Builder
        </Button>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'In Progress', value: counters.inProgress || 0, color: 'text-green-500' },
          { label: 'Submitted', value: counters.submitted || 0, color: 'text-indigo-400' },
          { label: 'Disconnected', value: counters.disconnected || 0, color: 'text-red-500' },
          { label: 'Flagged', value: counters.flagged || 0, color: 'text-amber-500' },
        ].map(({ label, value, color }) => (
          <Card key={label} className="p-4 text-center">
            <div className={cn('text-2xl font-bold tabular-nums', color)}>{value}</div>
            <div className="text-xs text-[var(--text-secondary)] mt-1">{label}</div>
          </Card>
        ))}
      </div>

      {/* Broadcast message */}
      <Card className="p-4">
        <div className="flex gap-3">
          <input
            className="flex-1 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm"
            placeholder="Send a message to all active students…"
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && messageText.trim() && sendMessageMutation.mutate()}
          />
          <Button
            size="sm"
            disabled={!messageText.trim()}
            loading={sendMessageMutation.isPending}
            onClick={() => sendMessageMutation.mutate()}
          >
            <Send className="h-4 w-4 mr-1" /> Send
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Student Grid */}
        <div className="lg:col-span-2 space-y-3">
          {students.length === 0 ? (
            <EmptyState
              icon={<Monitor className="h-8 w-8" />}
              title="No students assigned or attempted yet"
              description="Assign this test to students or batches; their live & submitted attempts will appear here"
            />
          ) : (
            students.map((stu: any) => {
              const stInfo = STATUS_LABELS[stu.connectionStatus] || STATUS_LABELS.not_started;
              const isSelected = stu.attemptId && selectedAttempt === stu.attemptId;

              return (
                <motion.div key={stu.studentId} layout>
                  <Card
                    className={cn(
                      'p-4 transition-all',
                      stu.attemptId && 'cursor-pointer hover:shadow-md',
                      isSelected && 'ring-2 ring-indigo-500',
                    )}
                    onClick={() =>
                      stu.attemptId && setSelectedAttempt(isSelected ? null : stu.attemptId)
                    }
                  >
                    <div className="flex items-start gap-3">
                      <div className="h-10 w-10 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
                        {stu.fullName?.charAt(0)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1">
                          <div>
                            <span className="font-medium text-[var(--text-primary)] truncate">{stu.fullName}</span>
                            <span className="text-xs text-[var(--text-muted)] ml-2">@{stu.username}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={cn('text-xs font-medium', stInfo.cls)}>{stInfo.label}</span>
                            {stu.tabSwitchCount > 0 && (
                              <Badge variant="warning" className="text-xs">
                                <AlertTriangle className="h-3 w-3 mr-1" />
                                {stu.tabSwitchCount} switches
                              </Badge>
                            )}
                          </div>
                        </div>
                        <div className="text-xs text-[var(--text-secondary)] mb-2">
                          {stu.answeredCount} / {stu.totalQuestions} answered
                          {stu.attemptId && stu.connectionStatus !== 'submitted'
                            ? ` · ${formatSecondsClock(stu.remainingSeconds)} left`
                            : stu.attemptStatus
                            ? ` · ${stu.attemptStatus.replace('_', ' ')}`
                            : ''}
                        </div>
                        {/* Palette mini-view */}
                        {stu.palette?.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {stu.palette.map((state: string, i: number) => (
                              <div
                                key={i}
                                className={cn(
                                  'h-5 w-5 rounded text-xs flex items-center justify-center font-medium',
                                  PALETTE_COLORS[state] || PALETTE_COLORS.not_visited,
                                )}
                              >
                                {i + 1}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      {stu.attemptId && stu.connectionStatus !== 'submitted' && (
                        <div className="flex flex-col gap-1 ml-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              extendTimeMutation.mutate({ attemptId: stu.attemptId, extraMinutes: 5 });
                            }}
                            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-green-500 transition-colors"
                            title="+5 min"
                          >
                            <Clock className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirm('Force submit this attempt?')) forceSubmitMutation.mutate(stu.attemptId);
                            }}
                            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-red-500 transition-colors"
                            title="Force Submit"
                          >
                            <StopCircle className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Event timeline */}
                    {isSelected && eventData && (
                      <div className="mt-4 pt-4 border-t border-[var(--border-subtle)] space-y-2 max-h-64 overflow-y-auto">
                        {eventData.events?.map((ev: any, i: number) => (
                          <div key={i} className="flex gap-2 text-xs">
                            <span className="text-[var(--text-muted)] w-20 flex-shrink-0 tabular-nums">
                              {new Date(ev.createdAt).toLocaleTimeString()}
                            </span>
                            <span
                              className={cn(
                                'font-medium flex-shrink-0',
                                ev.type === 'tab_switch'
                                  ? 'text-amber-500'
                                  : ev.type === 'fullscreen_exit'
                                  ? 'text-red-500'
                                  : 'text-[var(--text-secondary)]',
                              )}
                            >
                              {ev.type}
                            </span>
                          </div>
                        ))}
                        {(!eventData.events || eventData.events.length === 0) && (
                          <p className="text-xs text-[var(--text-muted)] text-center py-2">No events logged</p>
                        )}
                      </div>
                    )}
                  </Card>
                </motion.div>
              );
            })
          )}
        </div>

        {/* Question Heatmap */}
        {heatmap.length > 0 && (
          <Card className="p-4 h-fit">
            <h3 className="font-semibold text-sm mb-4">Question Heatmap</h3>
            <div className="space-y-2">
              {heatmap.map((q: any) => (
                <div key={q.questionId} className="flex items-center gap-2">
                  <span className="text-xs text-[var(--text-muted)] w-6 flex-shrink-0">Q{q.qNum}</span>
                  <div className="flex-1 bg-[var(--bg-elevated)] rounded-full h-2">
                    <div
                      className="h-2 rounded-full bg-green-500 transition-all"
                      style={{
                        width: `${(q.answeredCount / Math.max(counters.totalAssigned || students.length || 1, 1)) * 100}%`,
                      }}
                    />
                  </div>
                  <span className="text-xs tabular-nums text-[var(--text-secondary)] w-8 text-right">
                    {q.answeredCount}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
