import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Trophy, Medal, Users } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Card, Badge, Skeleton, EmptyState, ErrorState } from '../../components/ui/Primitives';
import { cn } from '../../lib/utils';

export function LeaderboardPage() {
  const [testId, setTestId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [anonymizePeers, setAnonymizePeers] = useState(false);

  const { data: testsData } = useQuery({
    queryKey: queryKeys.studentTests.list(),
    queryFn: () => apiFetch<{ completed: any[] }>('/api/student/tests'),
  });

  const { data: batches } = useQuery({
    queryKey: queryKeys.batches.list(),
    queryFn: () => apiFetch<{ batches: any[] }>('/api/batches'),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.analytics.leaderboard({ testId, batchId }),
    queryFn: () =>
      apiFetch<{ entries: any[] }>(
        `/api/analytics/leaderboard?testId=${encodeURIComponent(testId)}&batchId=${encodeURIComponent(batchId)}`,
      ),
  });

  const entries = data?.entries ?? [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">Leaderboard</h1>
          <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">
            See how you rank across mocks and overall performance
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs text-[var(--color-text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={anonymizePeers}
            onChange={(e) => setAnonymizePeers(e.target.checked)}
            className="rounded accent-indigo-500"
          />
          Privacy Mode (Hide peer names)
        </label>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap gap-3">
          <select
            className="px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm flex-1 min-w-48"
            value={testId}
            onChange={(e) => setTestId(e.target.value)}
          >
            <option value="">Overall Average Across All Tests</option>
            {testsData?.completed?.map((t) => (
              <option key={t.id} value={t.id}>{t.title}</option>
            ))}
          </select>
          <select
            className="px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm"
            value={batchId}
            onChange={(e) => setBatchId(e.target.value)}
          >
            <option value="">All Batches</option>
            {batches?.batches?.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </div>
      </Card>

      {isError ? (
        <ErrorState onRetry={refetch} />
      ) : isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}
        </div>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<Trophy className="h-8 w-8" />}
          title="No leaderboard entries yet"
          description="Complete a test to see rankings appear here"
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--color-surface-elevated)] border-b border-[var(--color-border)]">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-[var(--color-text-secondary)]">Rank</th>
                  <th className="text-left px-4 py-3 font-medium text-[var(--color-text-secondary)]">Student</th>
                  <th className="text-left px-4 py-3 font-medium text-[var(--color-text-secondary)]">Batch</th>
                  {testId ? (
                    <>
                      <th className="text-right px-4 py-3 font-medium text-[var(--color-text-secondary)]">Score</th>
                      <th className="text-right px-4 py-3 font-medium text-[var(--color-text-secondary)]">Percentile</th>
                    </>
                  ) : (
                    <>
                      <th className="text-right px-4 py-3 font-medium text-[var(--color-text-secondary)]">Tests</th>
                      <th className="text-right px-4 py-3 font-medium text-[var(--color-text-secondary)]">Avg Score</th>
                    </>
                  )}
                  <th className="text-right px-4 py-3 font-medium text-[var(--color-text-secondary)]">Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {entries.map((entry: any) => (
                  <tr
                    key={entry.studentId}
                    className={cn(
                      'transition-colors',
                      entry.isSelf ? 'bg-indigo-500/10 font-medium' : 'hover:bg-[var(--color-surface-elevated)]',
                    )}
                  >
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex h-7 w-7 rounded-full items-center justify-center text-xs font-bold tabular-nums',
                          entry.rank === 1
                            ? 'bg-amber-500 text-white'
                            : entry.rank === 2
                            ? 'bg-slate-400 text-white'
                            : entry.rank === 3
                            ? 'bg-amber-700 text-white'
                            : 'bg-[var(--color-surface-elevated)] text-[var(--color-text-secondary)]',
                        )}
                      >
                        {entry.rank}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span>
                          {entry.isSelf || !anonymizePeers ? entry.fullName : `Aspirant #${entry.rank}`}
                        </span>
                        {entry.isSelf && <Badge variant="info">You</Badge>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[var(--color-text-secondary)]">{entry.batchName || '—'}</td>
                    {testId ? (
                      <>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {entry.totalScore} / {entry.maxScore}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-indigo-500 font-semibold">
                          {entry.percentile}%ile
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-3 text-right tabular-nums">{entry.testsTaken}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-indigo-500 font-semibold">
                          {entry.avgScorePct}%
                        </td>
                      </>
                    )}
                    <td className="px-4 py-3 text-right tabular-nums">
                      {testId ? entry.accuracyPct : entry.avgAccuracy}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
