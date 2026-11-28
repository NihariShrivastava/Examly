import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, MessageCircle, CheckCircle, Clock } from 'lucide-react';
import { format } from 'date-fns';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Input, Skeleton, EmptyState, ErrorState, Modal } from '../../components/ui/Primitives';

export function StudentDoubtsPage() {
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Quant');
  const [topic, setTopic] = useState('');
  const [questionText, setQuestionText] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.doubts.list(),
    queryFn: () => apiFetch<{ doubts: any[] }>('/api/doubts'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/doubts', {
        method: 'POST',
        body: JSON.stringify({ title, subject, topic, questionText }),
      }),
    onSuccess: () => {
      toast.success('Doubt submitted to your mentor');
      qc.invalidateQueries({ queryKey: queryKeys.doubts.all });
      setModalOpen(false);
      setTitle('');
      setTopic('');
      setQuestionText('');
    },
    onError: (e: any) => toast.error(e.message || 'Failed to submit doubt'),
  });

  const doubts = data?.doubts ?? [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">Ask a Doubt</h1>
          <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">
            Post questions on Quant, VARC, or DILR and get mentor explanations
          </p>
        </div>
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4 mr-2" /> Ask Doubt
        </Button>
      </div>

      {isError ? (
        <ErrorState onRetry={refetch} />
      ) : isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
        </div>
      ) : doubts.length === 0 ? (
        <EmptyState
          icon={<MessageCircle className="h-8 w-8" />}
          title="No doubts asked yet"
          description="Stuck on a mock question or concept? Ask your mentor directly"
          action={<Button onClick={() => setModalOpen(true)}><Plus className="h-4 w-4 mr-2" />Ask Doubt</Button>}
        />
      ) : (
        <div className="space-y-4">
          {doubts.map((d: any) => (
            <Card key={d.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <Badge variant="neutral">{d.subject}</Badge>
                    {d.topic && <Badge variant="info">{d.topic}</Badge>}
                    <Badge variant={d.status === 'resolved' || d.status === 'answered' ? 'success' : 'warning'}>
                      {d.status === 'resolved' || d.status === 'answered' ? (
                        <><CheckCircle className="h-3 w-3 mr-1" />Answered</>
                      ) : (
                        <><Clock className="h-3 w-3 mr-1" />Pending</>
                      )}
                    </Badge>
                  </div>
                  <h3 className="font-semibold text-[var(--color-text-primary)]">{d.title}</h3>
                </div>
                <span className="text-xs text-[var(--color-text-muted)]">
                  {d.createdAt ? format(new Date(d.createdAt), 'dd MMM, hh:mm a') : ''}
                </span>
              </div>

              <p className="text-sm text-[var(--color-text-secondary)] whitespace-pre-wrap">
                {d.questionText}
              </p>

              {d.replyText && (
                <div className="p-4 rounded-xl bg-indigo-500/10 border border-indigo-500/20 space-y-1">
                  <p className="text-xs font-semibold text-indigo-500">Mentor's Reply</p>
                  <p className="text-sm text-[var(--color-text-primary)] whitespace-pre-wrap">{d.replyText}</p>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Ask a Doubt">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Subject</label>
              <select
                className="w-full px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              >
                <option value="Quant">Quantitative Aptitude</option>
                <option value="VARC">VARC</option>
                <option value="DILR">DILR</option>
                <option value="General">General Strategy</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Topic</label>
              <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Time & Work" />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium">Title *</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Brief summary of your doubt" />
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium">Question / Details *</label>
            <textarea
              className="w-full px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm resize-none"
              rows={4}
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="Describe the problem or paste the question…"
            />
          </div>

          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              loading={createMutation.isPending}
              disabled={!title.trim() || !questionText.trim()}
              onClick={() => createMutation.mutate()}
            >
              Submit Doubt
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
