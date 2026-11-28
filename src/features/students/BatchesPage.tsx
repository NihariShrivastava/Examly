import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Plus, Edit2, Trash2, Users, Calendar } from 'lucide-react';
import { motion } from 'framer-motion';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Input, Skeleton, EmptyState, ErrorState, Modal } from '../../components/ui/Primitives';
import { format } from 'date-fns';

const batchSchema = z.object({
  name: z.string().min(2, 'Name required'),
  description: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

type BatchForm = z.infer<typeof batchSchema>;

interface Batch {
  id: string;
  name: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  studentCount?: number;
}

export function BatchesPage() {
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editBatch, setEditBatch] = useState<Batch | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.batches.list(),
    queryFn: () => apiFetch('/api/batches'),
  });

  const { register, handleSubmit, reset, formState: { errors } } = useForm<BatchForm>({
    resolver: zodResolver(batchSchema),
  });

  const createMutation = useMutation({
    mutationFn: (body: BatchForm) => apiFetch('/api/batches', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => { toast.success('Batch created'); qc.invalidateQueries({ queryKey: queryKeys.batches.all }); setModalOpen(false); reset(); },
    onError: (e: any) => toast.error(e.message || 'Failed'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, ...body }: BatchForm & { id: string }) =>
      apiFetch(`/api/batches/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => { toast.success('Batch updated'); qc.invalidateQueries({ queryKey: queryKeys.batches.all }); setModalOpen(false); setEditBatch(null); reset(); },
    onError: (e: any) => toast.error(e.message || 'Failed'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/batches/${id}`, { method: 'DELETE' }),
    onSuccess: () => { toast.success('Batch deleted'); qc.invalidateQueries({ queryKey: queryKeys.batches.all }); },
    onError: (e: any) => toast.error(e.message || 'Cannot delete batch with students'),
  });

  const openEdit = (batch: Batch) => {
    setEditBatch(batch);
    reset({ name: batch.name, description: batch.description || '', startDate: batch.startDate || '', endDate: batch.endDate || '' });
    setModalOpen(true);
  };

  const batches: Batch[] = data?.batches || [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">Batches</h1>
          <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">{batches.length} batches</p>
        </div>
        <Button size="sm" onClick={() => { setEditBatch(null); reset(); setModalOpen(true); }}>
          <Plus className="h-4 w-4 mr-2" /> New Batch
        </Button>
      </div>

      {isError ? (
        <ErrorState onRetry={refetch} />
      ) : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}
        </div>
      ) : batches.length === 0 ? (
        <EmptyState
          icon={<Users className="h-8 w-8" />}
          title="No batches yet"
          description="Create your first batch to organize students"
          action={<Button onClick={() => setModalOpen(true)}><Plus className="h-4 w-4 mr-2" />Create Batch</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {batches.map((batch, i) => (
            <motion.div
              key={batch.id}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
            >
              <Card className="p-5 hover:shadow-lg transition-shadow group">
                <div className="flex items-start justify-between mb-4">
                  <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-indigo-500/20 to-violet-500/20 flex items-center justify-center">
                    <Users className="h-5 w-5 text-indigo-500" />
                  </div>
                  <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => openEdit(batch)} className="p-1.5 rounded-lg hover:bg-[var(--color-surface-elevated)] text-[var(--color-text-secondary)]">
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button onClick={() => { if (confirm(`Delete "${batch.name}"?`)) deleteMutation.mutate(batch.id); }} className="p-1.5 rounded-lg hover:bg-[var(--color-surface-elevated)] text-[var(--color-text-secondary)] hover:text-red-500">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <h3 className="font-semibold text-[var(--color-text-primary)] mb-1">{batch.name}</h3>
                {batch.description && <p className="text-sm text-[var(--color-text-secondary)] mb-3 line-clamp-2">{batch.description}</p>}
                <div className="flex items-center justify-between mt-auto">
                  <Badge variant="neutral">
                    <Users className="h-3 w-3 mr-1" />
                    {batch.studentCount ?? 0} students
                  </Badge>
                  {batch.startDate && (
                    <span className="text-xs text-[var(--color-text-muted)] flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {format(new Date(batch.startDate), 'MMM yyyy')}
                    </span>
                  )}
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => { setModalOpen(false); setEditBatch(null); reset(); }} title={editBatch ? 'Edit Batch' : 'New Batch'}>
        <form onSubmit={handleSubmit((data) => editBatch ? updateMutation.mutate({ ...data, id: editBatch.id }) : createMutation.mutate(data))} className="space-y-4">
          <div className="space-y-1">
            <label className="text-sm font-medium">Name *</label>
            <Input {...register('name')} placeholder="e.g. CAT 2025 Batch A" />
            {errors.name && <p className="text-xs text-red-500">{errors.name.message}</p>}
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Description</label>
            <Input {...register('description')} placeholder="Optional description" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-sm font-medium">Start Date</label>
              <Input {...register('startDate')} type="date" />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">End Date</label>
              <Input {...register('endDate')} type="date" />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="ghost" onClick={() => { setModalOpen(false); setEditBatch(null); reset(); }}>Cancel</Button>
            <Button type="submit" loading={createMutation.isPending || updateMutation.isPending}>
              {editBatch ? 'Save Changes' : 'Create Batch'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
