import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Input, Skeleton, Modal } from '../../components/ui/Primitives';
import { cn } from '../../lib/utils';

const DAYS = [
  { label: 'Monday', value: 1 },
  { label: 'Tuesday', value: 2 },
  { label: 'Wednesday', value: 3 },
  { label: 'Thursday', value: 4 },
  { label: 'Friday', value: 5 },
  { label: 'Saturday', value: 6 },
  { label: 'Sunday', value: 0 },
];

const SLOT_COLORS = [
  'bg-indigo-500/15 border-indigo-500/30 text-indigo-500',
  'bg-violet-500/15 border-violet-500/30 text-violet-500',
  'bg-blue-500/15 border-blue-500/30 text-blue-500',
  'bg-emerald-500/15 border-emerald-500/30 text-emerald-500',
  'bg-amber-500/15 border-amber-500/30 text-amber-500',
];

const INITIAL_FORM = {
  batchId: '',
  subject: '',
  dayOfWeek: 1,
  startTime: '09:00',
  endTime: '10:30',
  teacherName: '',
  roomOrLink: '',
};

export function TimetablePage() {
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [batchFilter, setBatchFilter] = useState('');
  const [form, setForm] = useState(INITIAL_FORM);

  const { data: batches } = useQuery({
    queryKey: queryKeys.batches.list(),
    queryFn: () => apiFetch<{ batches: any[] }>('/api/batches'),
  });

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.timetable.list({ batchId: batchFilter }),
    queryFn: () => apiFetch<{ slots: any[] }>(`/api/timetable?batchId=${encodeURIComponent(batchFilter)}`),
    placeholderData: (p) => p,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/timetable', {
        method: 'POST',
        body: JSON.stringify(form),
      }),
    onSuccess: () => {
      toast.success('Timetable slot added');
      qc.invalidateQueries({ queryKey: queryKeys.timetable.all });
      setModalOpen(false);
      setForm(INITIAL_FORM);
    },
    onError: (e: any) => toast.error(e.message || 'Failed to add slot'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/timetable/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Slot deleted');
      qc.invalidateQueries({ queryKey: queryKeys.timetable.all });
    },
  });

  const slots = data?.slots || [];

  const slotsByDay = DAYS.reduce((acc, day) => {
    acc[day.value] = slots.filter((s: any) => s.dayOfWeek === day.value);
    return acc;
  }, {} as Record<number, any[]>);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Timetable</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">Weekly class schedule</p>
        </div>
        <div className="flex gap-2">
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
          <Button
            size="sm"
            onClick={() => {
              if (!form.batchId && batches?.batches?.[0]?.id) {
                setForm((f) => ({ ...f, batchId: batches.batches[0].id }));
              }
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4 mr-2" /> Add Slot
          </Button>
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="grid grid-cols-1 md:grid-cols-7 divide-y md:divide-y-0 md:divide-x divide-[var(--border-subtle)]">
            {DAYS.map((day) => (
              <div key={day.value} className="min-h-48">
                <div className="p-2.5 text-center border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">
                    {day.label.slice(0, 3).toUpperCase()}
                  </p>
                </div>
                <div className="p-2 space-y-2">
                  {slotsByDay[day.value]?.map((slot: any, si: number) => (
                    <div
                      key={slot.id}
                      className={cn(
                        'p-2.5 rounded-xl border text-xs group relative space-y-0.5',
                        SLOT_COLORS[si % SLOT_COLORS.length],
                      )}
                    >
                      <div className="font-semibold truncate pr-4">{slot.subject}</div>
                      <div className="opacity-80 tabular-nums">{slot.startTime}–{slot.endTime}</div>
                      {slot.teacherName && <div className="opacity-75 truncate">{slot.teacherName}</div>}
                      {slot.batchName && <div className="opacity-60 truncate">{slot.batchName}</div>}
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm('Delete this slot?')) deleteMutation.mutate(slot.id);
                        }}
                        className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 p-0.5 hover:text-red-500 transition-all"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Timetable Slot">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Batch *</label>
              <select
                className="h-10 w-full px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm"
                value={form.batchId}
                onChange={(e) => setForm((f) => ({ ...f, batchId: e.target.value }))}
              >
                <option value="">Select batch…</option>
                {batches?.batches?.map((b: any) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Day *</label>
              <select
                className="h-10 w-full px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm"
                value={form.dayOfWeek}
                onChange={(e) => setForm((f) => ({ ...f, dayOfWeek: parseInt(e.target.value, 10) }))}
              >
                {DAYS.map((d) => (
                  <option key={d.value} value={d.value}>{d.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Subject *</label>
              <Input
                value={form.subject}
                onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                placeholder="VARC, Quant…"
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Teacher *</label>
              <Input
                value={form.teacherName}
                onChange={(e) => setForm((f) => ({ ...f, teacherName: e.target.value }))}
                placeholder="Teacher name"
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Start Time</label>
              <Input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm((f) => ({ ...f, startTime: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">End Time</label>
              <Input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm((f) => ({ ...f, endTime: e.target.value }))}
              />
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              loading={createMutation.isPending}
              disabled={!form.batchId || !form.subject.trim() || !form.teacherName.trim()}
              onClick={() => createMutation.mutate()}
            >
              Add Slot
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
