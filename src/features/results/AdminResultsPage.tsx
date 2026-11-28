import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Download, Eye, EyeOff, Edit3, CheckCircle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { apiFetch, fetchProtectedBlob } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Skeleton, ErrorState, Modal } from '../../components/ui/Primitives';
import { cn, downloadBlob } from '../../lib/utils';

export function AdminResultsPage() {
  const qc = useQueryClient();
  const [selectedTest, setSelectedTest] = useState('');
  const [gradingItem, setGradingItem] = useState<any>(null);
  const [gradeScore, setGradeScore] = useState(0);

  const { data: tests } = useQuery({
    queryKey: queryKeys.tests.list({}),
    queryFn: () => apiFetch<{ tests: any[] }>('/api/tests'),
  });

  const { data: results, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.tests.results(selectedTest),
    queryFn: () => apiFetch<any>(`/api/admin/tests/${selectedTest}/results`),
    enabled: !!selectedTest,
  });

  const publishMutation = useMutation({
    mutationFn: ({ testId, publish }: { testId: string; publish: boolean }) =>
      apiFetch(`/api/admin/tests/${testId}/publish-results`, {
        method: 'POST',
        body: JSON.stringify({ publish }),
      }),
    onSuccess: (_, vars) => {
      toast.success(vars.publish ? 'Results published' : 'Results unpublished');
      qc.invalidateQueries({ queryKey: queryKeys.tests.results(selectedTest) });
    },
    onError: (e: any) => toast.error(e.message || 'Failed'),
  });

  const gradeMutation = useMutation({
    mutationFn: ({ responseId, marksAwarded }: { responseId: string; marksAwarded: number }) =>
      apiFetch(`/api/admin/responses/${responseId}/grade`, {
        method: 'PATCH',
        body: JSON.stringify({ marksAwarded }),
      }),
    onSuccess: () => {
      toast.success('Response graded & score updated');
      qc.invalidateQueries({ queryKey: queryKeys.tests.results(selectedTest) });
      setGradingItem(null);
    },
    onError: (e: any) => toast.error(e.message || 'Failed to grade'),
  });

  const handleExport = async () => {
    try {
      const blob = await fetchProtectedBlob(`/api/admin/tests/${selectedTest}/results/export`);
      downloadBlob(blob, `results-${selectedTest}.csv`);
    } catch (e: any) {
      toast.error(e.message || 'Export failed');
    }
  };

  const rankTable: any[] = results?.rankTable || [];
  const questionStats: any[] = results?.questionStats || [];
  const subjectivePending: any[] = results?.subjectivePending || [];
  const isPublished = Boolean(results?.test?.resultsPublished);

  const avgPct =
    rankTable.length > 0
      ? rankTable.reduce((s, r) => s + (r.maxScore > 0 ? (r.totalScore / r.maxScore) * 100 : 0), 0) / rankTable.length
      : 0;
  const maxPct =
    rankTable.length > 0
      ? Math.max(...rankTable.map((r) => (r.maxScore > 0 ? (r.totalScore / r.maxScore) * 100 : 0)))
      : 0;
  const minPct =
    rankTable.length > 0
      ? Math.min(...rankTable.map((r) => (r.maxScore > 0 ? (r.totalScore / r.maxScore) * 100 : 0)))
      : 0;

  const scoreDistribution = rankTable.reduce((acc: any[], result: any) => {
    const pct = result.maxScore > 0 ? (result.totalScore / result.maxScore) * 100 : 0;
    const bucket = Math.min(90, Math.max(0, Math.floor(pct / 10) * 10));
    const label = `${bucket}-${bucket + 10}%`;
    const existing = acc.find((a) => a.range === label);
    if (existing) existing.count++;
    else acc.push({ range: label, count: 1 });
    return acc.sort((a, b) => parseInt(a.range, 10) - parseInt(b.range, 10));
  }, []);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Results &amp; Analytics</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">View, grade, and publish test results</p>
        </div>
        {selectedTest && results?.test && (
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={handleExport}>
              <Download className="h-4 w-4 mr-1" /> Export CSV
            </Button>
            {isPublished ? (
              <Button variant="secondary" size="sm" onClick={() => publishMutation.mutate({ testId: selectedTest, publish: false })}>
                <EyeOff className="h-4 w-4 mr-1" /> Unpublish
              </Button>
            ) : (
              <Button size="sm" onClick={() => publishMutation.mutate({ testId: selectedTest, publish: true })}>
                <Eye className="h-4 w-4 mr-1" /> Publish Results
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Test Selector */}
      <Card className="p-4">
        <select
          className="h-10 w-full px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm"
          value={selectedTest}
          onChange={(e) => setSelectedTest(e.target.value)}
        >
          <option value="">Select a test to view results…</option>
          {tests?.tests?.map((t: any) => (
            <option key={t.id} value={t.id}>{t.title}</option>
          ))}
        </select>
      </Card>

      {selectedTest && (
        <>
          {isError ? (
            <ErrorState onRetry={refetch} />
          ) : isLoading ? (
            <div className="space-y-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}</div>
          ) : (
            <>
              {/* Stats */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Avg Score', value: `${avgPct.toFixed(1)}%` },
                  { label: 'Highest', value: `${maxPct.toFixed(1)}%` },
                  { label: 'Lowest', value: `${minPct.toFixed(1)}%` },
                  { label: 'Attempts', value: rankTable.length },
                ].map(({ label, value }) => (
                  <Card key={label} className="p-4 text-center">
                    <div className="text-2xl font-bold tabular-nums text-[var(--text-primary)]">{value}</div>
                    <div className="text-xs text-[var(--text-secondary)] mt-1">{label}</div>
                  </Card>
                ))}
              </div>

              {/* Score Distribution Chart */}
              {scoreDistribution.length > 0 && (
                <Card className="p-5">
                  <h3 className="font-semibold mb-4">Score Distribution</h3>
                  <ResponsiveContainer width="100%" height={200}>
                    <BarChart data={scoreDistribution}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
                      <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#6366f1" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </Card>
              )}

              {/* Rank Table */}
              <Card className="overflow-hidden p-0">
                <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
                  <h3 className="font-semibold">Rank Table</h3>
                  <Badge variant={isPublished ? 'success' : 'neutral'}>{isPublished ? 'Published' : 'Hidden'}</Badge>
                </div>
                {rankTable.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[var(--text-muted)]">
                    No student submissions recorded for this test yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)]">
                        <tr>
                          <th className="text-left px-4 py-2.5 font-medium text-[var(--text-secondary)]">Rank</th>
                          <th className="text-left px-4 py-2.5 font-medium text-[var(--text-secondary)]">Student</th>
                          <th className="text-left px-4 py-2.5 font-medium text-[var(--text-secondary)]">Batch</th>
                          <th className="text-left px-4 py-2.5 font-medium text-[var(--text-secondary)]">Score</th>
                          <th className="text-left px-4 py-2.5 font-medium text-[var(--text-secondary)]">Percentile</th>
                          <th className="text-left px-4 py-2.5 font-medium text-[var(--text-secondary)]">Accuracy</th>
                          <th className="text-left px-4 py-2.5 font-medium text-[var(--text-secondary)]">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {rankTable.map((result: any) => (
                          <tr key={result.attemptId} className="hover:bg-[var(--bg-elevated)]/60 transition-colors">
                            <td className="px-4 py-3">
                              <div
                                className={cn(
                                  'h-6 w-6 rounded-full flex items-center justify-center text-xs font-bold',
                                  result.rank === 1
                                    ? 'bg-amber-500 text-white'
                                    : result.rank === 2
                                    ? 'bg-slate-400 text-white'
                                    : result.rank === 3
                                    ? 'bg-amber-700 text-white'
                                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]',
                                )}
                              >
                                {result.rank}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-medium text-[var(--text-primary)]">{result.fullName}</td>
                            <td className="px-4 py-3 text-[var(--text-secondary)]">{result.batchName || '—'}</td>
                            <td className="px-4 py-3 tabular-nums">{result.totalScore} / {result.maxScore}</td>
                            <td className="px-4 py-3 tabular-nums text-indigo-400 font-medium">
                              {result.percentile != null ? `${result.percentile}%ile` : '—'}
                            </td>
                            <td className="px-4 py-3 tabular-nums">{result.accuracyPct?.toFixed(1)}%</td>
                            <td className="px-4 py-3">
                              <Badge variant={result.needsManualGrading ? 'warning' : 'success'}>
                                {result.needsManualGrading ? 'Pending Grade' : 'Graded'}
                              </Badge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              {/* Pending Subjective Grading */}
              {subjectivePending.length > 0 && (
                <Card className="p-5 space-y-3">
                  <h3 className="font-semibold">Subjective Responses</h3>
                  {subjectivePending.map((item: any) => (
                    <div key={item.responseId} className="p-3 rounded-xl border border-[var(--border-subtle)] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium">{item.studentName}</div>
                        <div className="text-xs text-[var(--text-secondary)] truncate">{String(item.answer)}</div>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setGradingItem(item);
                          setGradeScore(item.manualMarksAwarded ?? 0);
                        }}
                      >
                        <Edit3 className="h-3.5 w-3.5 mr-1" />
                        {item.manualMarksAwarded != null ? `${item.manualMarksAwarded}/${item.maxMarks}` : 'Grade'}
                      </Button>
                    </div>
                  ))}
                </Card>
              )}

              {/* Question Stats */}
              {questionStats.length > 0 && (
                <Card className="p-5">
                  <h3 className="font-semibold mb-4">Question Analysis</h3>
                  <div className="space-y-3">
                    {questionStats.map((q: any) => (
                      <div key={q.questionId} className="flex items-center gap-3">
                        <span className="text-xs text-[var(--text-muted)] w-8">Q{q.qNum}</span>
                        <div className="flex-1 space-y-1">
                          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                            <span>{q.topic} ({q.type})</span>
                            <span className={cn(q.correctPct >= 60 ? 'text-green-500' : q.correctPct >= 40 ? 'text-amber-500' : 'text-red-500')}>
                              {q.correctPct}% correct · {q.skippedPct}% skipped
                            </span>
                          </div>
                          <div className="bg-[var(--bg-elevated)] rounded-full h-1.5">
                            <div
                              className={cn('h-1.5 rounded-full', q.correctPct >= 60 ? 'bg-green-500' : q.correctPct >= 40 ? 'bg-amber-500' : 'bg-red-500')}
                              style={{ width: `${q.correctPct || 0}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </>
          )}
        </>
      )}

      {/* Manual Grading Modal */}
      <Modal open={!!gradingItem} onClose={() => setGradingItem(null)} title="Manual Grading">
        {gradingItem && (
          <div className="space-y-4">
            <div className="p-3 bg-[var(--bg-elevated)] rounded-xl text-sm">
              <p className="font-medium mb-1">Student Response ({gradingItem.studentName}):</p>
              <p className="text-[var(--text-secondary)] whitespace-pre-wrap">{String(gradingItem.answer || '(No response)')}</p>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Marks Awarded (0 – {gradingItem.maxMarks})</label>
              <input
                type="number"
                min={0}
                max={gradingItem.maxMarks}
                value={gradeScore}
                onChange={(e) => setGradeScore(Number(e.target.value))}
                className="h-10 w-full px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm"
              />
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="ghost" onClick={() => setGradingItem(null)}>Cancel</Button>
              <Button
                loading={gradeMutation.isPending}
                onClick={() => gradeMutation.mutate({ responseId: gradingItem.responseId, marksAwarded: gradeScore })}
              >
                <CheckCircle className="h-4 w-4 mr-1" /> Submit Grade
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
