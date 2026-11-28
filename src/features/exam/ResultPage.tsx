import { useParams, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft, Award, CheckCircle2, XCircle, MinusCircle, Clock, Printer,
  BarChart2, Lock,
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Skeleton, ErrorState } from '../../components/ui/Primitives';
import { RichContent } from '../../components/RichContent';
import { cn } from '../../lib/utils';

export function ResultPage() {
  const { attemptId } = useParams({ from: '/student/results/$attemptId' });
  const navigate = useNavigate();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.attempts.result(attemptId),
    queryFn: () => apiFetch<any>(`/api/attempts/${attemptId}/result`),
  });

  if (isLoading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="p-6">
        <ErrorState title="Could not load result" onRetry={refetch} />
      </div>
    );
  }

  if (!data.published) {
    return (
      <div className="p-6 max-w-xl mx-auto">
        <Card className="p-8 text-center space-y-4">
          <div className="h-14 w-14 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto">
            <Lock className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-bold">{data.test?.title}</h2>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {data.message || 'Results will be released by your teacher after evaluation.'}
          </p>
          <Button variant="ghost" onClick={() => navigate({ to: '/student/tests' })}>
            <ArrowLeft className="h-4 w-4 mr-1.5" /> Back to My Tests
          </Button>
        </Card>
      </div>
    );
  }

  const { test, result, sections, questions, showSolutions } = data;
  const sectionBreakdown: any[] = result.sectionBreakdown || [];
  const topicBreakdown: any[] = result.topicBreakdown || [];

  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate({ to: '/student/tests' })}>
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">{test.title}</h1>
            <p className="text-xs text-[var(--color-text-secondary)]">Performance Report & Question Analysis</p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => window.print()}>
          <Printer className="h-4 w-4 mr-1.5" /> Print Scorecard
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <Card className="p-4 bg-gradient-to-br from-indigo-600 to-violet-600 text-white border-0">
          <div className="text-xs text-white/80">Total Score</div>
          <div className="text-2xl font-bold tabular-nums mt-1">
            {result.totalScore} / {result.maxScore}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[var(--color-text-secondary)]">Percentile</div>
          <div className="text-2xl font-bold tabular-nums mt-1 text-indigo-500">
            {result.percentile != null ? `${result.percentile}%ile` : '—'}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[var(--color-text-secondary)]">Rank</div>
          <div className="text-2xl font-bold tabular-nums mt-1">
            {result.rank ? `#${result.rank}` : '—'}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[var(--color-text-secondary)]">Accuracy</div>
          <div className="text-2xl font-bold tabular-nums mt-1 text-green-500">
            {result.accuracyPct}%
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[var(--color-text-secondary)]">Attempt Split</div>
          <div className="text-sm font-semibold tabular-nums mt-2 flex gap-2">
            <span className="text-green-500">✓ {result.correctCount}</span>
            <span className="text-red-500">✗ {result.incorrectCount}</span>
            <span className="text-[var(--color-text-muted)]">– {result.unattemptedCount}</span>
          </div>
        </Card>
      </div>

      {/* Section & Topic Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {sectionBreakdown.length > 0 && (
          <Card className="p-5 space-y-4">
            <h3 className="font-semibold flex items-center gap-2">
              <BarChart2 className="h-4 w-4 text-indigo-500" /> Section Breakdown
            </h3>
            <div className="space-y-3">
              {sectionBreakdown.map((sec: any) => (
                <div key={sec.sectionId} className="p-3 rounded-xl bg-[var(--color-surface-elevated)] space-y-1.5">
                  <div className="flex justify-between text-sm font-medium">
                    <span>{sec.sectionTitle}</span>
                    <span className="tabular-nums text-indigo-500">
                      {sec.score} / {sec.maxScore}
                    </span>
                  </div>
                  <div className="flex gap-4 text-xs text-[var(--color-text-secondary)]">
                    <span className="text-green-500">Correct: {sec.correct}</span>
                    <span className="text-red-500">Wrong: {sec.incorrect}</span>
                    <span>Skipped: {sec.unattempted}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {topicBreakdown.length > 0 && (
          <Card className="p-5 space-y-4">
            <h3 className="font-semibold">Topic-wise Accuracy</h3>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={topicBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                <XAxis dataKey="topic" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="accuracyPct" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Card>
        )}
      </div>

      {/* Question-wise Solutions */}
      {showSolutions && questions?.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-[var(--color-text-primary)]">Detailed Solutions</h2>
          {questions.map((q: any, idx: number) => (
            <Card key={q.id} className="p-5 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm">Q{idx + 1}.</span>
                  <Badge variant="neutral">{q.type}</Badge>
                  {q.topic && <Badge variant="info">{q.topic}</Badge>}
                </div>
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {q.status === 'correct' && (
                    <Badge variant="success"><CheckCircle2 className="h-3.5 w-3.5 mr-1" />+{q.marksAwarded}</Badge>
                  )}
                  {q.status === 'incorrect' && (
                    <Badge variant="danger"><XCircle className="h-3.5 w-3.5 mr-1" />{q.marksAwarded}</Badge>
                  )}
                  {q.status === 'unattempted' && (
                    <Badge variant="neutral"><MinusCircle className="h-3.5 w-3.5 mr-1" />0</Badge>
                  )}
                  <span className="text-[var(--color-text-muted)] flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {q.timeSpentSeconds}s
                  </span>
                </div>
              </div>

              {q.passageContent && (
                <div className="p-3 rounded-xl bg-[var(--color-surface-elevated)] text-sm border border-[var(--color-border)]">
                  <RichContent html={q.passageContent} />
                </div>
              )}

              <div className="text-sm text-[var(--color-text-primary)]">
                <RichContent html={q.promptHtml} />
              </div>

              {q.options?.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {q.options.map((opt: any) => {
                    const isStudentPick = Array.isArray(q.studentAnswer)
                      ? q.studentAnswer.includes(opt.id)
                      : q.studentAnswer === opt.id;
                    return (
                      <div
                        key={opt.id}
                        className={cn(
                          'p-2.5 rounded-xl border text-sm flex items-start gap-2',
                          opt.isCorrect
                            ? 'border-green-500 bg-green-500/10'
                            : isStudentPick
                            ? 'border-red-500 bg-red-500/10'
                            : 'border-[var(--color-border)]',
                        )}
                      >
                        <span className="font-semibold">{opt.label}.</span>
                        <div className="flex-1"><RichContent html={opt.contentHtml} inline /></div>
                      </div>
                    );
                  })}
                </div>
              )}

              {(!q.options || q.options.length === 0) && (
                <div className="flex flex-wrap gap-4 text-xs p-3 rounded-xl bg-[var(--color-surface-elevated)]">
                  <div>
                    <span className="text-[var(--color-text-secondary)]">Your Answer: </span>
                    <span className="font-semibold">{q.studentAnswer ?? 'Unattempted'}</span>
                  </div>
                  <div>
                    <span className="text-[var(--color-text-secondary)]">Correct Answer: </span>
                    <span className="font-semibold text-green-500">{JSON.stringify(q.correctAnswer)}</span>
                  </div>
                </div>
              )}

              {q.explanationHtml && (
                <div className="p-3 rounded-xl bg-indigo-500/5 border border-indigo-500/20 text-sm">
                  <p className="text-xs font-semibold text-indigo-500 mb-1">Explanation</p>
                  <RichContent html={q.explanationHtml} />
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
