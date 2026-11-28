import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import {
  Clock, Play, CheckCircle2, AlertCircle, Calendar, BookOpen,
  ArrowRight, Award, ShieldAlert,
} from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import { motion } from 'framer-motion';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Skeleton, EmptyState, ErrorState } from '../../components/ui/Primitives';
import { cn } from '../../lib/utils';

type TabKey = 'ongoing' | 'upcoming' | 'completed' | 'missed';

const CATEGORY_BADGES: Record<string, string> = {
  QUANT: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  VARC: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
  DILR: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  MIXED: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  FULL_MOCK: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
};

export function StudentTestsPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabKey>('ongoing');
  const [startingTestId, setStartingTestId] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.studentTests.list(),
    queryFn: () => apiFetch<{
      upcoming: any[];
      ongoing: any[];
      completed: any[];
      missed: any[];
    }>('/api/student/tests'),
  });

  const handleStartOrResume = async (testId: string) => {
    setStartingTestId(testId);
    try {
      await apiFetch('/api/attempts/start', {
        method: 'POST',
        body: JSON.stringify({ testId }),
      });
      navigate({ to: '/student/tests/$testId/attempt', params: { testId } });
    } catch (e: any) {
      toast.error(e.message || 'Unable to start test');
    } finally {
      setStartingTestId(null);
    }
  };

  const tabs: Array<{ key: TabKey; label: string; count: number }> = [
    { key: 'ongoing', label: 'Ongoing / Live', count: data?.ongoing?.length ?? 0 },
    { key: 'upcoming', label: 'Upcoming', count: data?.upcoming?.length ?? 0 },
    { key: 'completed', label: 'Completed', count: data?.completed?.length ?? 0 },
    { key: 'missed', label: 'Missed', count: data?.missed?.length ?? 0 },
  ];

  const list = data?.[tab] ?? [];

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">My Tests & Mocks</h1>
        <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">
          View your scheduled CAT mocks, ongoing tests, and past results
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--color-border)] pb-3">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'px-3.5 py-2 rounded-xl text-sm font-medium transition-all flex items-center gap-2',
              tab === t.key
                ? 'bg-indigo-500 text-white shadow-sm'
                : 'bg-[var(--color-surface-elevated)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
            )}
          >
            {t.label}
            <span
              className={cn(
                'px-1.5 py-0.5 rounded-full text-xs tabular-nums',
                tab === t.key ? 'bg-white/20 text-white' : 'bg-[var(--color-surface)] text-[var(--color-text-muted)]',
              )}
            >
              {t.count}
            </span>
          </button>
        ))}
      </div>

      {isError ? (
        <ErrorState onRetry={refetch} />
      ) : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-52 rounded-2xl" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-8 w-8" />}
          title={`No ${tab} tests`}
          description={
            tab === 'ongoing'
              ? 'You have no active tests right now. Check Upcoming for scheduled mocks.'
              : `No tests in your ${tab} list.`
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {list.map((test: any, i: number) => (
            <motion.div
              key={test.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
            >
              <Card className="p-5 flex flex-col gap-4 h-full hover:shadow-lg transition-shadow">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={cn(
                      'px-2.5 py-0.5 rounded-md text-xs font-semibold',
                      CATEGORY_BADGES[test.category] || 'bg-slate-500/10 text-slate-500',
                    )}
                  >
                    {test.category?.replace('_', ' ')}
                  </span>
                  {tab === 'ongoing' && (
                    <Badge variant="success">
                      {test.attempt ? 'In Progress' : 'Live Now'}
                    </Badge>
                  )}
                  {tab === 'upcoming' && (
                    <Badge variant="warning">
                      Starts {formatDistanceToNow(new Date(test.windowStart), { addSuffix: true })}
                    </Badge>
                  )}
                  {tab === 'completed' && <Badge variant="neutral">Submitted</Badge>}
                  {tab === 'missed' && <Badge variant="danger">Missed</Badge>}
                </div>

                <div>
                  <h3 className="font-semibold text-[var(--color-text-primary)] line-clamp-2">
                    {test.title}
                  </h3>
                  {test.description && (
                    <p className="text-xs text-[var(--color-text-secondary)] mt-1 line-clamp-2">
                      {test.description}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-[var(--color-text-secondary)] bg-[var(--color-surface-elevated)] p-3 rounded-xl">
                  <div className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-indigo-500" />
                    <span className="tabular-nums">{test.durationMinutes} mins</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Award className="h-3.5 w-3.5 text-violet-500" />
                    <span className="tabular-nums">{test.totalMarks} marks</span>
                  </div>
                  <div className="col-span-2 flex items-center gap-1.5 text-[var(--color-text-muted)]">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>
                      {format(new Date(test.windowStart), 'dd MMM, HH:mm')} –{' '}
                      {format(new Date(test.windowEnd), 'dd MMM, HH:mm')}
                    </span>
                  </div>
                </div>

                {test.result && (
                  <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-between text-xs">
                    <div>
                      <span className="text-[var(--color-text-secondary)]">Score: </span>
                      <span className="font-bold text-[var(--color-text-primary)] tabular-nums">
                        {test.result.totalScore} / {test.result.maxScore}
                      </span>
                    </div>
                    {test.result.rank && (
                      <span className="font-semibold text-indigo-500 tabular-nums">
                        Rank #{test.result.rank} ({test.result.percentile}%ile)
                      </span>
                    )}
                  </div>
                )}

                <div className="mt-auto pt-2">
                  {tab === 'ongoing' && (
                    <Button
                      className="w-full"
                      size="sm"
                      loading={startingTestId === test.id}
                      onClick={() => handleStartOrResume(test.id)}
                    >
                      <Play className="h-4 w-4 mr-1.5" />
                      {test.attempt ? 'Resume Test' : 'Start Test'}
                    </Button>
                  )}
                  {tab === 'upcoming' && (
                    <Button className="w-full" size="sm" variant="ghost" disabled>
                      <Clock className="h-4 w-4 mr-1.5" />
                      Opens {format(new Date(test.windowStart), 'dd MMM, hh:mm a')}
                    </Button>
                  )}
                  {tab === 'completed' && test.attempt && (
                    <Button
                      className="w-full"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        navigate({
                          to: '/student/results/$attemptId',
                          params: { attemptId: test.attempt.id },
                        })
                      }
                    >
                      View Result & Analysis
                      <ArrowRight className="h-4 w-4 ml-1.5" />
                    </Button>
                  )}
                  {tab === 'missed' && (
                    <div className="flex items-center justify-center gap-1.5 text-xs text-red-500 py-2">
                      <ShieldAlert className="h-4 w-4" />
                      Test window closed
                    </div>
                  )}
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
