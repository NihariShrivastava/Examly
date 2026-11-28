import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { DollarSign, Plus, CheckCircle, Bell } from 'lucide-react';
import { format } from 'date-fns';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Input, Skeleton, EmptyState, Modal } from '../../components/ui/Primitives';
import { cn } from '../../lib/utils';

export function FeesPage() {
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [title, setTitle] = useState('Tuition Fee');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  const { data: students } = useQuery({
    queryKey: ['students-mini'],
    queryFn: () => apiFetch<{ students: any[] }>('/api/students?page=1&limit=200&status=active'),
  });

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.fees.list(filterStatus),
    queryFn: () => apiFetch<{ fees: any[] }>(`/api/fees?status=${encodeURIComponent(filterStatus)}`),
    placeholderData: (p) => p,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/fees', {
        method: 'POST',
        body: JSON.stringify({
          studentId,
          title: title.trim(),
          amount: parseFloat(amount),
          dueDate,
          notes: notes.trim(),
        }),
      }),
    onSuccess: () => {
      toast.success('Fee record created');
      qc.invalidateQueries({ queryKey: ['fees'] });
      setModalOpen(false);
      setStudentId('');
      setTitle('Tuition Fee');
      setAmount('');
      setNotes('');
    },
    onError: (e: any) => toast.error(e.message || 'Failed to create fee'),
  });

  const markPaidMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/fees/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'paid', paidDate: new Date().toISOString().slice(0, 10) }),
      }),
    onSuccess: () => {
      toast.success('Marked as paid');
      qc.invalidateQueries({ queryKey: ['fees'] });
    },
    onError: (e: any) => toast.error(e.message || 'Failed'),
  });

  const remindMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/fees/${id}/remind`, { method: 'POST' }),
    onSuccess: () => toast.success('Payment reminder sent to student'),
    onError: (e: any) => toast.error(e.message || 'Failed to send reminder'),
  });

  const fees = data?.fees || [];
  const totalDue = fees.reduce((sum: number, f: any) => sum + (f.amount || 0), 0);
  const totalCollected = fees.filter((f: any) => f.status === 'paid').reduce((sum: number, f: any) => sum + (f.amount || 0), 0);
  const totalPending = totalDue - totalCollected;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Fees Management</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            ₹{totalCollected.toLocaleString()} collected · ₹{totalPending.toLocaleString()} pending
          </p>
        </div>
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4 mr-2" /> Add Fee
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Total Billed', value: `₹${totalDue.toLocaleString()}`, color: 'text-[var(--text-primary)]' },
          { label: 'Collected', value: `₹${totalCollected.toLocaleString()}`, color: 'text-green-500' },
          { label: 'Pending', value: `₹${totalPending.toLocaleString()}`, color: 'text-red-500' },
        ].map(({ label, value, color }) => (
          <Card key={label} className="p-4 text-center">
            <div className={cn('text-xl font-bold tabular-nums', color)}>{value}</div>
            <div className="text-xs text-[var(--text-secondary)] mt-1">{label}</div>
          </Card>
        ))}
      </div>

      {/* Filter */}
      <div className="flex gap-2">
        {['', 'pending', 'paid', 'overdue'].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setFilterStatus(s)}
            className={cn(
              'px-3 py-1.5 rounded-lg text-sm transition-all cursor-pointer',
              filterStatus === s
                ? 'bg-indigo-500 text-white'
                : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]',
            )}
          >
            {s === '' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>

      {/* Fee Table */}
      {isLoading ? (
        <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>
      ) : fees.length === 0 ? (
        <EmptyState
          icon={<DollarSign className="h-8 w-8" />}
          title="No fee records"
          description="Add a fee record to get started"
          action={<Button onClick={() => setModalOpen(true)}><Plus className="h-4 w-4 mr-2" />Add Fee</Button>}
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)]">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-[var(--text-secondary)]">Student</th>
                <th className="text-left px-4 py-3 font-medium text-[var(--text-secondary)]">Title</th>
                <th className="text-left px-4 py-3 font-medium text-[var(--text-secondary)]">Amount</th>
                <th className="text-left px-4 py-3 font-medium text-[var(--text-secondary)]">Due Date</th>
                <th className="text-left px-4 py-3 font-medium text-[var(--text-secondary)]">Status</th>
                <th className="text-right px-4 py-3 font-medium text-[var(--text-secondary)]">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {fees.map((fee: any) => (
                <tr key={fee.id} className="hover:bg-[var(--bg-elevated)]/60 transition-colors">
                  <td className="px-4 py-3 font-medium text-[var(--text-primary)]">{fee.studentName}</td>
                  <td className="px-4 py-3 text-[var(--text-secondary)]">{fee.title}</td>
                  <td className="px-4 py-3 tabular-nums font-medium">₹{fee.amount?.toLocaleString()}</td>
                  <td className="px-4 py-3 text-[var(--text-secondary)]">
                    {fee.dueDate ? format(new Date(fee.dueDate), 'dd MMM yyyy') : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={fee.status === 'paid' ? 'success' : fee.status === 'overdue' ? 'danger' : 'warning'}>
                      {fee.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      {fee.status !== 'paid' && (
                        <>
                          <button
                            type="button"
                            onClick={() => markPaidMutation.mutate(fee.id)}
                            className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-green-500 transition-colors"
                            title="Mark Paid"
                          >
                            <CheckCircle className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => remindMutation.mutate(fee.id)}
                            className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-amber-500 transition-colors"
                            title="Send Reminder"
                          >
                            <Bell className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Fee Record">
        <div className="space-y-4">
          <div className="space-y-1">
            <label className="text-sm font-medium">Student *</label>
            <select
              className="h-10 w-full px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
            >
              <option value="">Select student…</option>
              {students?.students?.map((s: any) => (
                <option key={s.id} value={s.id}>{s.fullName} (@{s.username})</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Fee Title *</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Monthly Tuition Fee" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Amount (₹) *</label>
              <Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="10000" />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Due Date *</label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Notes</label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional payment notes…" />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button
              loading={createMutation.isPending}
              disabled={!studentId || !title.trim() || !amount || !dueDate}
              onClick={() => createMutation.mutate()}
            >
              Create
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
