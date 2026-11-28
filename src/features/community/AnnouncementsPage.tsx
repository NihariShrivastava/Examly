import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Megaphone, Trash2, Users, User } from 'lucide-react';
import { format } from 'date-fns';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Skeleton, EmptyState, Modal, Input } from '../../components/ui/Primitives';

export function AnnouncementsPage() {
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetType, setTargetType] = useState<'all' | 'batch'>('all');
  const [targetBatch, setTargetBatch] = useState('');

  const { data: batches } = useQuery({
    queryKey: queryKeys.batches.list(),
    queryFn: () => apiFetch<{ batches: any[] }>('/api/batches'),
  });

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.announcements.list,
    queryFn: () => apiFetch<{ announcements: any[] }>('/api/announcements'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          body: body.trim(),
          targetType,
          targetBatchId: targetType === 'batch' ? targetBatch : null,
        }),
      }),
    onSuccess: () => {
      toast.success('Announcement posted');
      qc.invalidateQueries({ queryKey: queryKeys.announcements.list });
      setModalOpen(false);
      setTitle('');
      setBody('');
      setTargetType('all');
      setTargetBatch('');
    },
    onError: (e: any) => toast.error(e.message || 'Failed to post announcement'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/announcements/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Announcement deleted');
      qc.invalidateQueries({ queryKey: queryKeys.announcements.list });
    },
  });

  const announcements = data?.announcements || [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Announcements</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">Post announcements to students and batches</p>
        </div>
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4 mr-2" /> New Announcement
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
      ) : announcements.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="h-8 w-8" />}
          title="No announcements"
          description="Post your first announcement"
          action={<Button onClick={() => setModalOpen(true)}><Plus className="h-4 w-4 mr-2" />Post Announcement</Button>}
        />
      ) : (
        <div className="space-y-3">
          {announcements.map((ann: any) => (
            <Card key={ann.id} className="p-5 group hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-semibold text-[var(--text-primary)]">{ann.title}</h3>
                    <Badge variant={ann.targetType === 'all' ? 'neutral' : 'info'}>
                      {ann.targetType === 'all' ? (
                        <><Users className="h-3 w-3 mr-1" />All Students</>
                      ) : ann.targetType === 'batch' ? (
                        <>Batch</>
                      ) : (
                        <><User className="h-3 w-3 mr-1" />Student</>
                      )}
                    </Badge>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{ann.body}</p>
                  <p className="text-xs text-[var(--text-muted)] mt-2">
                    {ann.createdAt ? format(new Date(ann.createdAt), 'dd MMM yyyy, hh:mm a') : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { if (confirm('Delete this announcement?')) deleteMutation.mutate(ann.id); }}
                  className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-red-500 transition-all"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="New Announcement">
        <div className="space-y-4">
          <div className="space-y-1">
            <label className="text-sm font-medium">Title *</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Announcement title" />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Content *</label>
            <textarea
              className="w-full px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm resize-none"
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Message content…"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Target</label>
              <select
                className="h-10 w-full px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm"
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as 'all' | 'batch')}
              >
                <option value="all">All Students</option>
                <option value="batch">Specific Batch</option>
              </select>
            </div>
            {targetType === 'batch' && (
              <div className="space-y-1">
                <label className="text-sm font-medium">Batch *</label>
                <select
                  className="h-10 w-full px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm"
                  value={targetBatch}
                  onChange={(e) => setTargetBatch(e.target.value)}
                >
                  <option value="">Select batch…</option>
                  {batches?.batches?.map((b: any) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              loading={createMutation.isPending}
              disabled={title.trim().length < 2 || body.trim().length < 2 || (targetType === 'batch' && !targetBatch)}
              onClick={() => createMutation.mutate()}
            >
              Post Announcement
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
