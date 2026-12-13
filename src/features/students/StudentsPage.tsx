import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Plus, Search, Filter, Download, Upload, Edit2, Trash2, Key, UserCheck, UserX, ChevronLeft, ChevronRight, X, Eye, EyeOff } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Input, Skeleton, EmptyState, ErrorState, Modal } from '../../components/ui/Primitives';
import { cn } from '../../lib/utils';
import { generateStrongPassword, downloadBlob, parseCsvRows } from '../../lib/utils';

const studentSchema = z.object({
  fullName: z.string().min(2, 'Name must be at least 2 characters'),
  username: z.string().min(3, 'Username must be at least 3 characters').regex(/^[a-z0-9_]+$/, 'Lowercase letters, numbers, underscores only'),
  password: z.string().min(8, 'Password must be at least 8 characters').optional().or(z.literal('')),
  phone: z.string().optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  parentName: z.string().optional(),
  parentPhone: z.string().optional(),
  batchId: z.string().optional(),
  dateOfBirth: z.string().optional(),
  address: z.string().optional(),
  targetPercentile: z.coerce.number().min(0).max(100).optional(),
  targetCollege: z.string().optional(),
  enrollmentDate: z.string().optional(),
  status: z.enum(['active', 'inactive']),
});

type StudentForm = z.infer<typeof studentSchema>;

interface Student {
  id: string;
  fullName: string;
  username: string;
  phone?: string;
  email?: string;
  parentName?: string;
  batchId?: string;
  batchName?: string;
  status: 'active' | 'inactive';
  enrollmentDate?: string;
  targetPercentile?: number;
  profilePhotoKey?: string;
}

export function StudentsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editStudent, setEditStudent] = useState<Student | null>(null);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [csvData, setCsvData] = useState<{ rows: any[]; errors: string[] } | null>(null);
  const [resetTarget, setResetTarget] = useState<Student | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(true);
  const [forceChange, setForceChange] = useState(false);
  const [knownPasswords, setKnownPasswords] = useState<Record<string, string>>({});

  const { data: batches } = useQuery({
    queryKey: queryKeys.batches.list(),
    queryFn: () => apiFetch('/api/batches'),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.students.list({ search, batchId: batchFilter, status: statusFilter, page }),
    queryFn: () =>
      apiFetch(`/api/students?search=${encodeURIComponent(search)}&batchId=${batchFilter}&status=${statusFilter}&page=${page}&limit=20`),
    placeholderData: (prev) => prev,
  });

  const { register, handleSubmit, reset, setValue, watch, formState: { errors } } = useForm<StudentForm>({
    resolver: zodResolver(studentSchema),
    defaultValues: { status: 'active' },
  });

  const createMutation = useMutation({
    mutationFn: (body: StudentForm) =>
      apiFetch<{ id?: string }>('/api/students', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (res, vars) => {
      if (res?.id && vars.password) {
        setKnownPasswords((prev) => ({ ...prev, [res.id!]: vars.password! }));
      }
      toast.success('Student created successfully');
      qc.invalidateQueries({ queryKey: queryKeys.students.all });
      setModalOpen(false);
      reset();
    },
    onError: (e: any) => toast.error(e.message || 'Failed to create student'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, ...body }: StudentForm & { id: string }) =>
      apiFetch(`/api/students/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => {
      toast.success('Student updated');
      qc.invalidateQueries({ queryKey: queryKeys.students.all });
      setModalOpen(false);
      setEditStudent(null);
      reset();
    },
    onError: (e: any) => toast.error(e.message || 'Failed to update student'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/students/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Student deleted');
      qc.invalidateQueries({ queryKey: queryKeys.students.all });
    },
    onError: (e: any) => toast.error(e.message || 'Failed to delete student'),
  });

  const resetPasswordMutation = useMutation({
    mutationFn: ({ id, newPassword: pw, mustChangePassword }: { id: string; newPassword: string; mustChangePassword: boolean }) =>
      apiFetch(`/api/students/${id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: pw, mustChangePassword }),
      }),
    onSuccess: (_, vars) => {
      setKnownPasswords((prev) => ({ ...prev, [vars.id]: vars.newPassword }));
      navigator.clipboard?.writeText(vars.newPassword).catch(() => {});
      toast.success(`Password updated & copied to clipboard`);
      setResetTarget(null);
      setNewPassword('');
      setConfirmPassword('');
    },
    onError: (e: any) => toast.error(e.message || 'Failed to reset password'),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/api/students/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.students.all });
      toast.success('Status updated');
    },
  });

  const onSubmit = (data: StudentForm) => {
    if (editStudent) {
      updateMutation.mutate({ ...data, id: editStudent.id });
    } else {
      createMutation.mutate(data);
    }
  };

  const openEdit = (student: Student) => {
    setEditStudent(student);
    reset({
      fullName: student.fullName,
      username: student.username,
      phone: student.phone || '',
      email: student.email || '',
      parentName: student.parentName || '',
      batchId: student.batchId || '',
      status: student.status,
      targetPercentile: student.targetPercentile,
    });
    setModalOpen(true);
  };

  const openCreate = () => {
    setEditStudent(null);
    reset({ status: 'active' });
    setModalOpen(true);
  };

  const handleExport = async () => {
    const blob = await apiFetch('/api/students/export', { responseType: 'blob' } as any);
    downloadBlob(blob, 'students.csv');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      let rawRows: Array<Record<string, any>> = [];
      if (file.name.toLowerCase().endsWith('.csv')) {
        const text = await file.text();
        rawRows = parseCsvRows(text);
      } else {
        const XLSX = await import('xlsx');
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const firstSheet = wb.SheetNames[0];
        if (firstSheet) {
          rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[firstSheet], { defval: '' });
        }
      }

      const normalizeKey = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '');
      const rows = rawRows.slice(0, 500).map((raw, idx) => {
        const mapped: Record<string, string> = {};
        for (const [k, v] of Object.entries(raw)) {
          mapped[normalizeKey(k)] = String(v ?? '').trim();
        }
        return {
          rowNumber: idx + 2,
          fullName: mapped.fullname || mapped.name || mapped.studentname || '',
          username: mapped.username || mapped.userid || '',
          password: mapped.password || '',
          email: mapped.email || mapped.emailid || '',
          phone: mapped.phone || mapped.mobile || mapped.phonenumber || '',
          parentName: mapped.parentname || mapped.guardianname || '',
          parentPhone: mapped.parentphone || mapped.guardianphone || '',
          batchName: mapped.batchname || mapped.batch || 'General',
        };
      });

      const errors: string[] = [];
      rows.forEach((r) => {
        if (!r.fullName) {
          errors.push(`Row ${r.rowNumber}: fullName is required`);
        }
        if (r.password && r.password.length < 6) {
          errors.push(`Row ${r.rowNumber}: password must be at least 6 chars (or leave blank to auto-generate)`);
        }
      });
      setCsvData({ rows, errors });
    } catch (err: any) {
      toast.error('Failed to read file: ' + (err.message || 'Invalid Excel/CSV'));
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadSampleExcel = async () => {
    const XLSX = await import('xlsx');
    const sampleRows = [
      {
        fullName: 'Aarav Sharma',
        username: '',
        password: '',
        email: 'aarav@example.com',
        phone: '9876543210',
        parentName: 'Rajesh Sharma',
        parentPhone: '9876543211',
        batchName: 'CAT 2026 Morning',
      },
      {
        fullName: 'Diya Patel',
        username: 'diya.patel',
        password: 'Password@123',
        email: 'diya@example.com',
        phone: '9876500001',
        parentName: 'Meena Patel',
        parentPhone: '9876500002',
        batchName: 'CAT 2026 Weekend',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    XLSX.writeFile(wb, 'students-import-template.xlsx');
  };

  const handleCsvImport = async () => {
    if (!csvData) return;
    try {
      const res = await apiFetch<{
        importedCount: number;
        createdBatchesCount: number;
        createdBatches: string[];
        createdCredentials: Array<{
          rowNumber: number;
          fullName: string;
          username: string;
          password: string;
          batchName: string;
          parentAccessToken: string;
        }>;
        errorCount: number;
        errors: Array<{ rowNumber: number; username: string; reason: string }>;
      }>('/api/students/import', {
        method: 'POST',
        body: JSON.stringify({ rows: csvData.rows }),
      });

      if (res.createdCredentials?.length > 0) {
        const XLSX = await import('xlsx');
        const ws = XLSX.utils.json_to_sheet(
          res.createdCredentials.map((c) => ({
            FullName: c.fullName,
            Username: c.username,
            Password: c.password,
            Batch: c.batchName,
            ParentAccessToken: c.parentAccessToken,
          })),
        );
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Credentials');
        XLSX.writeFile(wb, 'imported-student-credentials.xlsx');
      }

      if (res.errors?.length) {
        const errText = res.errors.map((e) => `Row ${e.rowNumber} (${e.username}): ${e.reason}`).join('\n');
        downloadBlob(new Blob([errText], { type: 'text/plain' }), 'import-errors.txt');
        toast.warning(`Imported ${res.importedCount} students with ${res.errors.length} errors. Reports downloaded.`);
      } else {
        const batchNote = res.createdBatchesCount ? ` & created ${res.createdBatchesCount} batch(es)` : '';
        toast.success(`Imported ${res.importedCount} students${batchNote}. Credentials Excel downloaded!`);
      }
      qc.invalidateQueries({ queryKey: queryKeys.students.all });
      qc.invalidateQueries({ queryKey: queryKeys.batches.all });
      setCsvImportOpen(false);
      setCsvData(null);
    } catch (err: any) {
      toast.error(err.message || 'Import failed');
    }
  };

  const students: Student[] = data?.students || [];
  const totalCount = data?.pagination?.total ?? data?.total ?? students.length;
  const totalPages = data?.pagination?.totalPages ?? Math.ceil(totalCount / 20);

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">Students</h1>
          <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">
            {totalCount} enrolled students
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" onClick={() => setCsvImportOpen(true)}>
            <Upload className="h-4 w-4 mr-2" /> Import Excel / CSV
          </Button>
          <Button variant="ghost" size="sm" onClick={handleExport}>
            <Download className="h-4 w-4 mr-2" /> Export
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4 mr-2" /> Add Student
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-secondary)]" />
            <Input
              className="pl-9"
              placeholder="Search by name, username, email…"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>
          <select
            className="px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm"
            value={batchFilter}
            onChange={(e) => { setBatchFilter(e.target.value); setPage(1); }}
          >
            <option value="">All Batches</option>
            {batches?.batches?.map((b: any) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <select
            className="px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          >
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </Card>

      {/* Table */}
      {isError ? (
        <ErrorState onRetry={refetch} />
      ) : isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
        </div>
      ) : students.length === 0 ? (
        <EmptyState
          icon={<UserCheck className="h-8 w-8" />}
          title="No students found"
          description="Add your first student or adjust filters"
          action={<Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Add Student</Button>}
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-[var(--color-text-secondary)]">Student</th>
                  <th className="text-left px-4 py-3 font-medium text-[var(--color-text-secondary)]">Batch</th>
                  <th className="text-left px-4 py-3 font-medium text-[var(--color-text-secondary)]">Contact</th>
                  <th className="text-left px-4 py-3 font-medium text-[var(--color-text-secondary)]">Status</th>
                  <th className="text-right px-4 py-3 font-medium text-[var(--color-text-secondary)]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                <AnimatePresence mode="popLayout">
                  {students.map((student) => (
                    <motion.tr
                      key={student.id}
                      layout
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="hover:bg-[var(--color-surface-elevated)] transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white font-semibold text-sm flex-shrink-0">
                            {student.fullName.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-medium text-[var(--color-text-primary)]">{student.fullName}</div>
                            <div className="text-xs text-[var(--color-text-secondary)]">@{student.username}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[var(--color-text-secondary)]">
                        {student.batchName || <span className="text-[var(--color-text-muted)]">—</span>}
                      </td>
                      <td className="px-4 py-3 text-[var(--color-text-secondary)]">
                        <div>{student.phone || '—'}</div>
                        <div className="text-xs">{student.email || ''}</div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={student.status === 'active' ? 'success' : 'neutral'}>
                          {student.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openEdit(student)}
                            className="p-1.5 rounded-lg hover:bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
                            title="Edit"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => {
                              setResetTarget(student);
                              setNewPassword('');
                              setConfirmPassword('');
                              setShowPw(true);
                              setForceChange(false);
                            }}
                            className="p-1.5 rounded-lg hover:bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:text-amber-500 transition-colors"
                            title="Reset Password"
                          >
                            <Key className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => toggleStatusMutation.mutate({ id: student.id, status: student.status === 'active' ? 'inactive' : 'active' })}
                            className={cn('p-1.5 rounded-lg hover:bg-[var(--color-surface)] transition-colors', student.status === 'active' ? 'text-green-500 hover:text-red-500' : 'text-[var(--color-text-secondary)] hover:text-green-500')}
                            title={student.status === 'active' ? 'Deactivate' : 'Activate'}
                          >
                            {student.status === 'active' ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                          </button>
                          <button
                            onClick={() => {
                              if (confirm(`Delete ${student.fullName}? This cannot be undone.`)) {
                                deleteMutation.mutate(student.id);
                              }
                            }}
                            className="p-1.5 rounded-lg hover:bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:text-red-500 transition-colors"
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--color-border)]">
              <span className="text-sm text-[var(--color-text-secondary)]">
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Add/Edit Student Modal */}
      <Modal
        open={modalOpen}
        onClose={() => { setModalOpen(false); setEditStudent(null); reset(); }}
        title={editStudent ? 'Edit Student' : 'Add New Student'}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-sm font-medium">Full Name *</label>
              <Input {...register('fullName')} placeholder="John Doe" />
              {errors.fullName && <p className="text-xs text-red-500">{errors.fullName.message}</p>}
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Username *</label>
              <Input {...register('username')} placeholder="john_doe" disabled={!!editStudent} />
              {errors.username && <p className="text-xs text-red-500">{errors.username.message}</p>}
            </div>
          </div>

          {!editStudent && (
            <div className="space-y-1">
              <label className="text-sm font-medium">Password *</label>
              <div className="flex gap-2">
                <Input {...register('password')} type="text" placeholder="Min 8 characters" className="flex-1" />
                <Button type="button" variant="ghost" size="sm" onClick={() => setValue('password', generateStrongPassword())}>
                  Generate
                </Button>
              </div>
              {errors.password && <p className="text-xs text-red-500">{errors.password.message}</p>}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-sm font-medium">Phone</label>
              <Input {...register('phone')} placeholder="+91 9999999999" />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Email</label>
              <Input {...register('email')} type="email" placeholder="john@example.com" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-sm font-medium">Parent Name</label>
              <Input {...register('parentName')} placeholder="Parent / Guardian" />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Parent Phone</label>
              <Input {...register('parentPhone')} placeholder="+91 9999999999" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-sm font-medium">Batch</label>
              <select className="w-full px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm" {...register('batchId')}>
                <option value="">No Batch</option>
                {batches?.batches?.map((b: any) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Status</label>
              <select className="w-full px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm" {...register('status')}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-sm font-medium">Date of Birth</label>
              <Input {...register('dateOfBirth')} type="date" />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Enrollment Date</label>
              <Input {...register('enrollmentDate')} type="date" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-sm font-medium">Target Percentile</label>
              <Input {...register('targetPercentile')} type="number" min={0} max={100} placeholder="99" />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Target College</label>
              <Input {...register('targetCollege')} placeholder="IIM Ahmedabad" />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium">Address</label>
            <Input {...register('address')} placeholder="City, State" />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="ghost" onClick={() => { setModalOpen(false); setEditStudent(null); reset(); }}>
              Cancel
            </Button>
            <Button type="submit" loading={createMutation.isPending || updateMutation.isPending}>
              {editStudent ? 'Save Changes' : 'Create Student'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Excel / CSV Import Modal */}
      <Modal open={csvImportOpen} onClose={() => { setCsvImportOpen(false); setCsvData(null); }} title="Import Students from Excel / CSV">
        <div className="space-y-4">
          <div className="p-4 bg-[var(--color-surface-elevated)] rounded-xl text-sm space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="font-medium">Columns:</p>
              <Button type="button" variant="ghost" size="sm" onClick={handleDownloadSampleExcel}>
                <Download className="h-3.5 w-3.5 mr-1.5" /> Download Sample Excel (.xlsx)
              </Button>
            </div>
            <code className="text-xs block">fullName, username, password, email, phone, parentName, parentPhone, batchName</code>
            <p className="text-xs text-[var(--color-text-secondary)]">
              • <code>batchName</code> automatically creates new batches if they don&apos;t exist.<br />
              • Leave <code>username</code> or <code>password</code> blank to auto-generate credentials (a credentials Excel sheet downloads automatically after import).<br />
              • Max 500 rows per upload.
            </p>
          </div>
          <div className="border-2 border-dashed border-[var(--color-border)] rounded-xl p-8 text-center">
            <Upload className="h-8 w-8 mx-auto mb-3 text-[var(--color-text-secondary)]" />
            <p className="text-sm text-[var(--color-text-secondary)] mb-3">Drop an Excel (.xlsx, .xls) or CSV file here or click to browse</p>
            <input type="file" accept=".xlsx,.xls,.csv" className="hidden" id="csv-upload" onChange={handleFileUpload} />
            <Button type="button" variant="ghost" size="sm" onClick={() => document.getElementById('csv-upload')?.click()}>
              Choose Excel / CSV File
            </Button>
          </div>

          {csvData && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-green-600 dark:text-green-400">{csvData.rows.length} rows parsed</p>
              {csvData.errors.length > 0 && (
                <div className="p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
                  {csvData.errors.slice(0, 5).map((e, i) => (
                    <p key={i} className="text-xs text-red-600 dark:text-red-400">{e}</p>
                  ))}
                  {csvData.errors.length > 5 && <p className="text-xs text-red-500">+{csvData.errors.length - 5} more errors</p>}
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => { setCsvImportOpen(false); setCsvData(null); }}>Cancel</Button>
            <Button disabled={!csvData || csvData.rows.length === 0} onClick={handleCsvImport}>
              Import {csvData?.rows.length || 0} Students
            </Button>
          </div>
        </div>
      </Modal>

      {/* Reset Student Password Modal */}
      <Modal
        open={!!resetTarget}
        onClose={() => { setResetTarget(null); setNewPassword(''); setConfirmPassword(''); }}
        title={resetTarget ? `Edit Password · ${resetTarget.fullName}` : 'Edit Student Password'}
        description={resetTarget ? `@${resetTarget.username}` : undefined}
      >
        {resetTarget && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-1">
              <div className="text-xs font-medium text-[var(--text-muted)]">Current Password</div>
              {knownPasswords[resetTarget.id] ? (
                <div className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                  {knownPasswords[resetTarget.id]}
                </div>
              ) : (
                <div className="text-xs text-[var(--text-secondary)]">
                  One-way encrypted (PBKDF2-SHA256) — cannot be decrypted from storage. Set a new password below.
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium">New Password *</label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Input
                    type={showPw ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    className="pr-9 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const pw = generateStrongPassword();
                    setNewPassword(pw);
                    setConfirmPassword(pw);
                  }}
                >
                  Generate
                </Button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium">Confirm Password *</label>
              <Input
                type={showPw ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="font-mono"
              />
              {confirmPassword && newPassword !== confirmPassword && (
                <p className="text-xs text-red-500">Passwords do not match</p>
              )}
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={forceChange}
                onChange={(e) => setForceChange(e.target.checked)}
                className="rounded accent-indigo-500"
              />
              Require student to change password on next login
            </label>

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="ghost" onClick={() => { setResetTarget(null); setNewPassword(''); setConfirmPassword(''); }}>
                Cancel
              </Button>
              <Button
                variant="gradient"
                loading={resetPasswordMutation.isPending}
                disabled={newPassword.length < 6 || newPassword !== confirmPassword}
                onClick={() =>
                  resetPasswordMutation.mutate({
                    id: resetTarget.id,
                    newPassword,
                    mustChangePassword: forceChange,
                  })
                }
              >
                Update Password
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
