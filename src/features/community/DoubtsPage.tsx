import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { MessageCircle, Reply, CheckCircle } from 'lucide-react';
import { format } from 'date-fns';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Skeleton, EmptyState, Modal } from '../../components/ui/Primitives';
import { cn } from '../../lib/utils';

export function DoubtsPage() {
  const qc = useQueryClient();
  const [replyDoubt, setReplyDoubt] = useState<any>(null);
  const [replyText, setReplyText] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.doubts.list(),
    queryFn: () => apiFetch<{ doubts: any[] }>('/api/doubts'),
  });

  const replyMutation = useMutation({
    mutationFn: ({ id, replyText: text }: { id: string; replyText: string }) =>
      apiFetch(`/api/doubts/${id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ replyText: text }),
      }),
    onSuccess: () => {
      toast.success('Reply sent to student');
      qc.invalidateQueries({ queryKey: queryKeys.doubts.all });
      setReplyDoubt(null);
      setReplyText('');
    },
    onError: (e: any) => toast.error(e.message || 'Failed to send reply'),
  });

  const doubts = data?.doubts || [];

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">Doubts Inbox</h1>
        <p className="text-sm text-[var(--text-secondary)] mt-0.5">
          {doubts.filter((d: any) => d.status === 'open').length} open doubts
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
      ) : doubts.length === 0 ? (
        <EmptyState icon={<MessageCircle className="h-8 w-8" />} title="No doubts yet" description="Students haven't posted any doubts" />
      ) : (
        <div className="space-y-3">
          {doubts.map((doubt: any) => (
            <Card key={doubt.id} className={cn('p-5', doubt.status === 'answered' && 'opacity-80')}>
              <div className="flex items-start gap-3">
                <div className="h-9 w-9 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
                  {doubt.studentName?.charAt(0)}
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[var(--text-primary)]">{doubt.studentName}</span>
                      {doubt.subject && <Badge variant="neutral">{doubt.subject}</Badge>}
                      {doubt.status === 'answered' && (
                        <Badge variant="success"><CheckCircle className="h-3 w-3 mr-1" />Answered</Badge>
                      )}
                    </div>
                    <span className="text-xs text-[var(--text-muted)]">
                      {doubt.createdAt ? format(new Date(doubt.createdAt), 'dd MMM, hh:mm a') : ''}
                    </span>
                  </div>
                  <h3 className="font-medium text-[var(--text-primary)] mb-1">{doubt.title}</h3>
                  <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{doubt.questionText}</p>

                  {doubt.replyText && (
                    <div className="mt-3 pl-3 border-l-2 border-indigo-500/40">
                      <p className="text-xs font-medium text-indigo-400 mb-1">Your reply:</p>
                      <p className="text-sm text-[var(--text-secondary)]">{doubt.replyText}</p>
                    </div>
                  )}

                  <div className="flex gap-2 mt-3">
                    <button
                      type="button"
                      onClick={() => { setReplyDoubt(doubt); setReplyText(doubt.replyText || ''); }}
                      className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
                    >
                      <Reply className="h-3.5 w-3.5" /> {doubt.replyText ? 'Edit Reply' : 'Reply'}
                    </button>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!replyDoubt} onClose={() => { setReplyDoubt(null); setReplyText(''); }} title="Reply to Doubt">
        {replyDoubt && (
          <div className="space-y-4">
            <div className="p-3 bg-[var(--bg-elevated)] rounded-xl">
              <p className="text-sm font-medium mb-1">{replyDoubt.title}</p>
              <p className="text-xs text-[var(--text-secondary)]">{replyDoubt.questionText}</p>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Reply</label>
              <textarea
                className="w-full px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm resize-none"
                rows={4}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Type your reply…"
              />
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="ghost" onClick={() => { setReplyDoubt(null); setReplyText(''); }}>Cancel</Button>
              <Button
                loading={replyMutation.isPending}
                disabled={!replyText.trim()}
                onClick={() => replyMutation.mutate({ id: replyDoubt.id, replyText: replyText.trim() })}
              >
                Send Reply
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
