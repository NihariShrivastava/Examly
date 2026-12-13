import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import {
  Plus, FileText, Clock, BookOpen, BarChart2, Trash2, Copy, Search, Upload,
  Edit2, Calendar, CheckCircle2, Sparkles, FolderArchive, HardDrive, FileUp,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import { apiFetch, fetchProtectedBlob, uploadFileToR2 } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Input, Skeleton, EmptyState, ErrorState, Modal } from '../../components/ui/Primitives';
import { RichContent } from '../../components/RichContent';
import { cn } from '../../lib/utils';

const createTestSchema = z.object({
  title: z.string().min(2, 'Title required'),
  description: z.string().optional(),
  category: z.string().trim().min(1, 'Category required'),
  durationMinutes: z.coerce.number().min(1, 'Duration required'),
  windowStart: z.string().min(1, 'Start time required'),
  windowEnd: z.string().min(1, 'End time required'),
  instructions: z.string().optional(),
});

type CreateTestForm = z.infer<typeof createTestSchema>;
type CreateMode = 'manual' | 'local' | 'repo';

const CATEGORY_COLORS: Record<string, string> = {
  Quant: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  VARC: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
  DILR: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  Mixed: 'bg-green-500/10 text-green-600 dark:text-green-400',
  'Full Mock': 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
};

const STATUS_COLORS: Record<string, 'neutral' | 'warning' | 'success'> = {
  draft: 'neutral',
  published: 'success',
  archived: 'neutral',
};

function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function TestsListPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [createMode, setCreateMode] = useState<CreateMode>('manual');
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [saveToRepo, setSaveToRepo] = useState(true);
  const [selectedRepoId, setSelectedRepoId] = useState('');
  const [parsing, setParsing] = useState(false);

  const [repoModalOpen, setRepoModalOpen] = useState(false);
  const [repoFile, setRepoFile] = useState<File | null>(null);
  const [repoTitle, setRepoTitle] = useState('');
  const [repoCategory, setRepoCategory] = useState('Mixed');
  const [repoUploading, setRepoUploading] = useState(false);

  const [previewTestId, setPreviewTestId] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.tests.list({ search, category: categoryFilter, status: statusFilter }),
    queryFn: () =>
      apiFetch<{ tests: any[] }>(
        `/api/tests?category=${encodeURIComponent(categoryFilter)}&status=${encodeURIComponent(statusFilter)}`,
      ),
    placeholderData: (p) => p,
  });

  const { data: repoData, isLoading: repoLoading } = useQuery({
    queryKey: ['test-repo'],
    queryFn: () => apiFetch<{ files: any[] }>('/api/tests/repo'),
  });

  const { data: previewData, isLoading: previewLoading } = useQuery({
    queryKey: queryKeys.tests.detail(previewTestId || ''),
    queryFn: () => apiFetch<{ test: any; sections: any[]; questions: any[] }>(`/api/tests/${previewTestId}`),
    enabled: !!previewTestId,
  });

  const now = new Date();
  const nextWeek = new Date(now.getTime() + 7 * 86_400_000);

  const { register, handleSubmit, reset, setValue, getValues, formState: { errors } } = useForm<CreateTestForm>({
    resolver: zodResolver(createTestSchema),
    defaultValues: {
      category: 'Full Mock',
      durationMinutes: 120,
      windowStart: toLocalInput(now),
      windowEnd: toLocalInput(nextWeek),
    },
  });

  const createManualMutation = useMutation({
    mutationFn: (body: CreateTestForm) =>
      apiFetch<{ id: string }>('/api/tests', {
        method: 'POST',
        body: JSON.stringify({
          ...body,
          windowStart: new Date(body.windowStart).toISOString(),
          windowEnd: new Date(body.windowEnd).toISOString(),
        }),
      }),
    onSuccess: (res) => {
      toast.success('Test created — opening form builder');
      qc.invalidateQueries({ queryKey: queryKeys.tests.all });
      setCreateOpen(false);
      reset();
      navigate({ to: '/admin/tests/$testId', params: { testId: res.id } });
    },
    onError: (e: any) => toast.error(e.message || 'Failed to create test'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/tests/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Test deleted');
      qc.invalidateQueries({ queryKey: queryKeys.tests.all });
    },
    onError: (e: any) => toast.error(e.message || 'Failed'),
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => apiFetch<{ id: string }>(`/api/tests/${id}/duplicate`, { method: 'POST' }),
    onSuccess: (res) => {
      toast.success('Test duplicated');
      qc.invalidateQueries({ queryKey: queryKeys.tests.all });
      navigate({ to: '/admin/tests/$testId', params: { testId: res.id } });
    },
    onError: (e: any) => toast.error(e.message || 'Failed'),
  });

  const publishMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'published' | 'draft' }) =>
      apiFetch(`/api/tests/${id}/publish`, { method: 'POST', body: JSON.stringify({ status }) }),
    onSuccess: (_, vars) => {
      toast.success(vars.status === 'published' ? 'Test published!' : 'Moved to draft');
      qc.invalidateQueries({ queryKey: queryKeys.tests.all });
      qc.invalidateQueries({ queryKey: queryKeys.tests.detail(vars.id) });
    },
  });

  const deleteRepoMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/tests/repo/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Removed from repository');
      qc.invalidateQueries({ queryKey: ['test-repo'] });
    },
  });

  const createFromParsedQuestions = async (
    formValues: CreateTestForm,
    parsedQuestions: any[],
    fallbackTitle: string,
  ) => {
    const res = await apiFetch<{ id: string }>('/api/tests/import-docx', {
      method: 'POST',
      body: JSON.stringify({
        test: {
          title: formValues.title.trim() || fallbackTitle,
          description: formValues.description || '',
          instructions: formValues.instructions || '',
          category: formValues.category.trim() || 'Mixed',
          durationMinutes: Number(formValues.durationMinutes) || 120,
          windowStart: new Date(formValues.windowStart).toISOString(),
          windowEnd: new Date(formValues.windowEnd).toISOString(),
        },
        sectionTitle: parsedQuestions[0]?.sectionName || 'Section 1',
        questions: parsedQuestions.map((q, idx) => ({
          sectionTitle: q.sectionName || 'Section 1',
          type: q.type,
          promptHtml: q.promptHtml,
          passageGroupId: q.passageGroupId ?? null,
          passageContent: q.passageContent ?? null,
          positiveMarks: q.positiveMarks,
          negativeMarks: q.negativeMarks,
          correctAnswerJson: JSON.stringify(q.correctAnswer),
          explanationHtml: q.explanationHtml,
          topic: q.topic,
          difficulty: q.difficulty,
          sortOrder: idx,
          options: q.options.map((o: any, oi: number) => ({
            label: o.label,
            contentHtml: o.contentHtml,
            isCorrect: o.isCorrect,
            sortOrder: oi,
          })),
        })),
      }),
    });

    toast.success(`Created test with ${parsedQuestions.length} questions — opening form builder`);
    qc.invalidateQueries({ queryKey: queryKeys.tests.all });
    setCreateOpen(false);
    setLocalFile(null);
    setSelectedRepoId('');
    reset();
    navigate({ to: '/admin/tests/$testId', params: { testId: res.id } });
  };

  const handleBuildSubmit = async (formValues: CreateTestForm) => {
    if (createMode === 'manual') {
      createManualMutation.mutate(formValues);
      return;
    }

    setParsing(true);
    try {
      const { parseTestFileInBrowser } = await import('../../lib/docxClient');

      if (createMode === 'local') {
        if (!localFile) {
          toast.error('Please select a .docx or .pdf file from your device.');
          return;
        }
        const parsed = await parseTestFileInBrowser(localFile, localFile.name);
        if (parsed.questions.length === 0) {
          toast.error('No questions could be detected in that file.');
          return;
        }
        if (saveToRepo) {
          try {
            const uploaded = await uploadFileToR2(localFile, 'test-repo');
            const ext = localFile.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'docx';
            await apiFetch('/api/tests/repo', {
              method: 'POST',
              body: JSON.stringify({
                title: formValues.title.trim() || localFile.name.replace(/\.(docx|pdf)$/i, ''),
                fileName: localFile.name,
                fileType: ext,
                r2Key: uploaded.key,
                fileSize: uploaded.size,
                category: formValues.category.trim() || 'Mixed',
                questionCount: parsed.questions.length,
              }),
            });
            qc.invalidateQueries({ queryKey: ['test-repo'] });
          } catch (repoErr: any) {
            toast.warning(`Could not save copy to Test Repository: ${repoErr?.message || 'Storage error'}`);
          }
        }
        await createFromParsedQuestions(formValues, parsed.questions, localFile.name.replace(/\.(docx|pdf)$/i, ''));
      } else if (createMode === 'repo') {
        const repoEntry = (repoData?.files || []).find((f: any) => f.id === selectedRepoId);
        if (!repoEntry) {
          toast.error('Please select a file from the Test Repository.');
          return;
        }
        const blob = await fetchProtectedBlob(`/api/files/object/${repoEntry.r2Key}`);
        const parsed = await parseTestFileInBrowser(blob, repoEntry.fileName);
        if (parsed.questions.length === 0) {
          toast.error('No questions could be detected in that repository file.');
          return;
        }
        await createFromParsedQuestions(formValues, parsed.questions, repoEntry.title);
      }
    } catch (e: any) {
      toast.error('Failed to build test: ' + (e.message || 'Unknown error'));
    } finally {
      setParsing(false);
    }
  };

  const handleUploadToRepo = async () => {
    if (!repoFile) return;
    setRepoUploading(true);
    try {
      const { parseTestFileInBrowser } = await import('../../lib/docxClient');
      const parsed = await parseTestFileInBrowser(repoFile, repoFile.name);
      const uploaded = await uploadFileToR2(repoFile, 'test-repo');
      const ext = repoFile.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'docx';

      await apiFetch('/api/tests/repo', {
        method: 'POST',
        body: JSON.stringify({
          title: repoTitle.trim() || repoFile.name.replace(/\.(docx|pdf)$/i, ''),
          fileName: repoFile.name,
          fileType: ext,
          r2Key: uploaded.key,
          fileSize: uploaded.size,
          category: repoCategory.trim() || 'Mixed',
          questionCount: parsed.questions.length,
        }),
      });

      toast.success(`Saved to Test Repository (${parsed.questions.length} questions detected)`);
      qc.invalidateQueries({ queryKey: ['test-repo'] });
      setRepoFile(null);
      setRepoTitle('');
    } catch (e: any) {
      toast.error(e.message || 'Repository upload failed');
    } finally {
      setRepoUploading(false);
    }
  };

  const handleQuickCreateFromRepo = async (repoEntry: any) => {
    setParsing(true);
    try {
      const { parseTestFileInBrowser } = await import('../../lib/docxClient');
      const blob = await fetchProtectedBlob(`/api/files/object/${repoEntry.r2Key}`);
      const parsed = await parseTestFileInBrowser(blob, repoEntry.fileName);
      if (parsed.questions.length === 0) {
        toast.error('No questions detected in this file.');
        return;
      }
      const vals = getValues();
      setRepoModalOpen(false);
      await createFromParsedQuestions(
        {
          ...vals,
          title: repoEntry.title,
          category: repoEntry.category || 'Mixed',
          durationMinutes: 120,
          windowStart: toLocalInput(new Date()),
          windowEnd: toLocalInput(new Date(Date.now() + 7 * 86_400_000)),
        },
        parsed.questions,
        repoEntry.title,
      );
    } catch (e: any) {
      toast.error(e.message || 'Failed to build test from repository file');
    } finally {
      setParsing(false);
    }
  };

  const rawTests = data?.tests || [];
  const tests = rawTests.filter(
    (t: any) =>
      !search.trim() ||
      t.title?.toLowerCase().includes(search.toLowerCase()) ||
      t.category?.toLowerCase().includes(search.toLowerCase()),
  );
  const repoFiles = repoData?.files || [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Tests</h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            {tests.length} tests • Build manually, from local `.docx`/`.pdf`, or from your Test Repository
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setRepoModalOpen(true)}>
            <FolderArchive className="h-4 w-4 mr-2" /> Test Repository ({repoFiles.length})
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setCreateMode('local');
              setCreateOpen(true);
            }}
          >
            <Upload className="h-4 w-4 mr-2" /> Upload .docx / .pdf
          </Button>
          <Button
            variant="gradient"
            size="sm"
            onClick={() => {
              setCreateMode('manual');
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4 mr-2" /> Build Test
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-secondary)]" />
            <Input className="pl-9" placeholder="Search tests by title or category…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Input
            className="w-48"
            placeholder="Filter by category…"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          />
          <select
            className="h-10 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Status</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
        </div>
      </Card>

      {isError ? (
        <ErrorState onRetry={refetch} />
      ) : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-48 rounded-2xl" />)}
        </div>
      ) : tests.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-8 w-8" />}
          title="No tests found"
          description="Create your first test manually, from local .docx/.pdf, or from the Test Repository"
          action={<Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4 mr-2" />Build Test</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {tests.map((test: any, i: number) => (
            <motion.div key={test.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Card
                className="p-5 hover:shadow-lg hover:border-[var(--brand-primary)]/40 transition-all group flex flex-col gap-3 cursor-pointer h-full"
                onClick={() => setPreviewTestId(test.id)}
              >
                <div className="flex items-start justify-between">
                  <span className={cn('px-2.5 py-0.5 rounded-md text-xs font-medium', CATEGORY_COLORS[test.category] || 'bg-indigo-500/10 text-indigo-400')}>
                    {test.category}
                  </span>
                  <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => navigate({ to: '/admin/tests/$testId', params: { testId: test.id } })}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--brand-primary)]"
                      title="Open Form Builder"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => duplicateMutation.mutate(test.id)}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                      title="Duplicate"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => { if (confirm('Delete this test?')) deleteMutation.mutate(test.id); }}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-red-500"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <h3 className="font-semibold text-[var(--text-primary)] line-clamp-2">{test.title}</h3>
                  {test.description && <p className="text-xs text-[var(--text-secondary)] mt-1 line-clamp-2">{test.description}</p>}
                </div>

                <div className="flex items-center gap-4 text-xs text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {test.durationMinutes}m</span>
                  <span className="flex items-center gap-1"><BookOpen className="h-3 w-3" /> {test.questionCount ?? 0} Qs</span>
                  <span className="flex items-center gap-1"><BarChart2 className="h-3 w-3" /> {test.totalMarks ?? 0} marks</span>
                </div>

                <div className="flex items-center justify-between mt-auto pt-2 border-t border-[var(--border-subtle)]">
                  <Badge variant={STATUS_COLORS[test.status] ?? 'neutral'}>{test.status}</Badge>
                  {test.windowStart && (
                    <span className="text-xs text-[var(--text-muted)]">
                      {format(new Date(test.windowStart), 'dd MMM HH:mm')}
                    </span>
                  )}
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      {/* Test Preview Modal */}
      <Modal
        open={!!previewTestId}
        onClose={() => setPreviewTestId(null)}
        title={previewData?.test?.title || 'Test Preview'}
        description={previewData?.test ? `${previewData.test.category} • ${previewData.test.durationMinutes} mins • ${previewData.questions?.length ?? 0} questions` : undefined}
        maxWidth="max-w-3xl"
      >
        {previewLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-32" />
          </div>
        ) : previewData?.test ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs">
              <div>
                <div className="text-[var(--text-muted)]">Category</div>
                <div className="font-semibold mt-0.5">{previewData.test.category}</div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">Duration</div>
                <div className="font-semibold mt-0.5">{previewData.test.durationMinutes} mins</div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">Total Marks</div>
                <div className="font-semibold mt-0.5">{previewData.test.totalMarks}</div>
              </div>
              <div>
                <div className="text-[var(--text-muted)]">Status</div>
                <div className="mt-0.5"><Badge tone={STATUS_COLORS[previewData.test.status] ?? 'neutral'}>{previewData.test.status}</Badge></div>
              </div>
              {previewData.test.windowStart && (
                <div className="col-span-2 sm:col-span-4 flex items-center gap-2 text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)]">
                  <Calendar className="h-3.5 w-3.5 text-indigo-400" />
                  <span>
                    Exam Window: {format(new Date(previewData.test.windowStart), 'dd MMM yyyy, hh:mm a')} –{' '}
                    {format(new Date(previewData.test.windowEnd), 'dd MMM yyyy, hh:mm a')}
                  </span>
                </div>
              )}
            </div>

            {previewData.test.instructions && (
              <div className="text-xs text-[var(--text-secondary)] p-3 rounded-xl border border-[var(--border-subtle)]">
                <strong className="text-[var(--text-primary)]">Instructions:</strong> {previewData.test.instructions}
              </div>
            )}

            <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
              {previewData.questions?.length === 0 ? (
                <div className="text-center py-8 text-sm text-[var(--text-muted)]">
                  No questions added yet. Click &ldquo;Open Form Builder&rdquo; to add questions.
                </div>
              ) : (
                previewData.questions.map((q: any, idx: number) => (
                  <div key={q.id} className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-indigo-400">Q{idx + 1}</span>
                        <Badge tone="neutral">{q.type}</Badge>
                        {q.topic && <Badge tone="info">{q.topic}</Badge>}
                      </div>
                      <span className="text-xs font-mono tabular-nums">
                        <span className="text-emerald-400">+{q.positiveMarks}</span>
                        {' / '}
                        <span className="text-rose-400">-{q.negativeMarks}</span>
                      </span>
                    </div>
                    <div className="text-sm text-[var(--text-primary)]">
                      <RichContent html={q.promptHtml} />
                    </div>
                    {q.options?.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                        {q.options.map((opt: any) => (
                          <div
                            key={opt.id}
                            className={cn(
                              'px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-2',
                              opt.isCorrect
                                ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                                : 'border-[var(--border-subtle)] text-[var(--text-secondary)]',
                            )}
                          >
                            <span className="font-bold">{opt.label}.</span>
                            <RichContent html={opt.contentHtml} inline />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)]">
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  publishMutation.mutate({
                    id: previewData.test.id,
                    status: previewData.test.status === 'published' ? 'draft' : 'published',
                  })
                }
              >
                <CheckCircle2 className="h-4 w-4" />
                {previewData.test.status === 'published' ? 'Move to Draft' : 'Publish Test'}
              </Button>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setPreviewTestId(null)}>Close</Button>
                <Button
                  variant="gradient"
                  size="sm"
                  onClick={() => {
                    const id = previewData.test.id;
                    setPreviewTestId(null);
                    navigate({ to: '/admin/tests/$testId', params: { testId: id } });
                  }}
                >
                  <Edit2 className="h-4 w-4" /> Open Form Builder
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* 3-Mode Build Test Modal (Manual / Local File / Test Repository) */}
      <Modal
        open={createOpen}
        onClose={() => { setCreateOpen(false); setLocalFile(null); setSelectedRepoId(''); reset(); }}
        title="Build New Test"
        description="Choose Manual Builder, Local Upload (.docx / .pdf), or your Test Repository"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSubmit(handleBuildSubmit)} className="space-y-4">
          {/* Mode Selector Tabs */}
          <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            {[
              { id: 'manual', label: 'Manual Builder', icon: Edit2 },
              { id: 'local', label: 'Local (.docx / .pdf)', icon: HardDrive },
              { id: 'repo', label: 'From Repository', icon: FolderArchive },
            ].map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCreateMode(m.id as CreateMode)}
                  className={cn(
                    'flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                    createMode === m.id
                      ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {m.label}
                </button>
              );
            })}
          </div>

          {createMode === 'local' && (
            <div className="space-y-3 p-4 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/40">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <p className="text-sm font-medium">Select .docx or .pdf from your computer</p>
                  <p className="text-xs text-[var(--text-muted)]">Questions will be parsed straight into the Form Builder</p>
                </div>
                <input
                  type="file"
                  accept=".docx,.pdf"
                  className="hidden"
                  id="local-test-upload"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setLocalFile(f);
                    if (f && !getValues('title')) {
                      setValue('title', f.name.replace(/\.(docx|pdf)$/i, ''));
                    }
                  }}
                />
                <Button type="button" variant="secondary" size="sm" onClick={() => document.getElementById('local-test-upload')?.click()}>
                  <FileUp className="h-4 w-4 mr-1" /> {localFile ? localFile.name : 'Choose File'}
                </Button>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveToRepo}
                    onChange={(e) => setSaveToRepo(e.target.checked)}
                    className="rounded accent-indigo-500"
                  />
                  Also save this file to Test Repository for reuse
                </label>
                <button
                  type="button"
                  className="text-indigo-400 text-xs hover:underline"
                  onClick={async () => {
                    const { buildSampleDocxBytes } = await import('../../../shared/sampleDocx');
                    const bytes = buildSampleDocxBytes();
                    downloadBlob(
                      new Blob([bytes as BlobPart], {
                        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                      }),
                      'sample-template.docx',
                    );
                  }}
                >
                  Sample .docx template →
                </button>
              </div>
            </div>
          )}

          {createMode === 'repo' && (
            <div className="space-y-2 p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Select File from Repository
                </label>
                <button
                  type="button"
                  onClick={() => setRepoModalOpen(true)}
                  className="text-xs text-indigo-400 hover:underline"
                >
                  Manage Repository →
                </button>
              </div>
              {repoFiles.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-3">
                  No files in repository yet. Upload a .docx or .pdf via &ldquo;Test Repository&rdquo; first.
                </p>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-1.5">
                  {repoFiles.map((f: any) => (
                    <div
                      key={f.id}
                      onClick={() => {
                        setSelectedRepoId(f.id);
                        if (!getValues('title')) setValue('title', f.title);
                        if (f.category) setValue('category', f.category);
                      }}
                      className={cn(
                        'p-2.5 rounded-xl border flex items-center justify-between cursor-pointer text-xs transition-colors',
                        selectedRepoId === f.id
                          ? 'border-[var(--brand-primary)] bg-[var(--brand-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]',
                      )}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--text-primary)] truncate">{f.title}</div>
                        <div className="text-[var(--text-muted)] truncate">{f.fileName} · {f.questionCount} Qs</div>
                      </div>
                      <Badge tone={f.fileType === 'pdf' ? 'danger' : 'info'}>{f.fileType.toUpperCase()}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-1">
            <label className="text-sm font-medium">Title *</label>
            <Input {...register('title')} placeholder="e.g. CAT 2026 Full Mock #02" />
            {errors.title && <p className="text-xs text-red-500">{errors.title.message}</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-sm font-medium">Category *</label>
              <Input {...register('category')} placeholder="e.g. Quant, VARC, DILR, Full Mock…" />
              {errors.category && <p className="text-xs text-red-500">{errors.category.message}</p>}
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Duration (minutes) *</label>
              <Input {...register('durationMinutes')} type="number" min={1} />
              {errors.durationMinutes && <p className="text-xs text-red-500">{errors.durationMinutes.message}</p>}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-sm font-medium">Exam Window Start *</label>
              <Input {...register('windowStart')} type="datetime-local" />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Exam Window End *</label>
              <Input {...register('windowEnd')} type="datetime-local" />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium">Description / Instructions</label>
            <textarea
              className="w-full px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-sm resize-none"
              rows={2}
              placeholder="Instructions for students…"
              {...register('instructions')}
            />
          </div>

          <div className="flex justify-end gap-3">
            <Button type="button" variant="ghost" onClick={() => { setCreateOpen(false); reset(); }}>Cancel</Button>
            <Button type="submit" variant="gradient" loading={createManualMutation.isPending || parsing}>
              <Sparkles className="h-4 w-4" />
              {createMode === 'manual' ? 'Create & Open Form Builder' : 'Parse & Open Form Builder'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Test Repository Management Modal */}
      <Modal
        open={repoModalOpen}
        onClose={() => { setRepoModalOpen(false); setRepoFile(null); }}
        title="Test File Repository (.docx & .pdf)"
        description="Upload reusable question papers once, then generate & edit tests anytime in the Form Builder"
        maxWidth="max-w-3xl"
      >
        <div className="space-y-5">
          {/* Upload to Repo */}
          <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Add .docx or .pdf to Repository
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                value={repoTitle}
                onChange={(e) => setRepoTitle(e.target.value)}
                placeholder="Paper title (e.g. Quant Geometry Set)"
                className="sm:col-span-2 h-9 text-xs"
              />
              <Input
                value={repoCategory}
                onChange={(e) => setRepoCategory(e.target.value)}
                placeholder="Category (e.g. Quant)"
                className="h-9 text-xs"
              />
            </div>
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  accept=".docx,.pdf"
                  className="hidden"
                  id="repo-file-upload"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setRepoFile(f);
                    if (f && !repoTitle) setRepoTitle(f.name.replace(/\.(docx|pdf)$/i, ''));
                  }}
                />
                <Button type="button" variant="secondary" size="sm" onClick={() => document.getElementById('repo-file-upload')?.click()}>
                  <Upload className="h-3.5 w-3.5 mr-1.5" /> {repoFile ? repoFile.name : 'Choose .docx / .pdf'}
                </Button>
              </div>
              <Button variant="gradient" size="sm" disabled={!repoFile} loading={repoUploading} onClick={handleUploadToRepo}>
                Save to Repository
              </Button>
            </div>
          </div>

          {/* List of Repo Files */}
          {repoLoading ? (
            <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div>
          ) : repoFiles.length === 0 ? (
            <div className="text-center py-8 text-sm text-[var(--text-muted)]">
              Repository is empty. Upload your first `.docx` or `.pdf` test paper above.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {repoFiles.map((f: any) => (
                <div
                  key={f.id}
                  className="p-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge tone={f.fileType === 'pdf' ? 'danger' : 'info'}>{f.fileType.toUpperCase()}</Badge>
                      <span className="font-semibold text-sm truncate">{f.title}</span>
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-1">
                      {f.fileName} · {f.category} · {f.questionCount} questions detected
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <Button
                      size="sm"
                      variant="gradient"
                      loading={parsing}
                      onClick={() => handleQuickCreateFromRepo(f)}
                    >
                      <Sparkles className="h-3.5 w-3.5" /> Make Test
                    </Button>
                    <button
                      type="button"
                      onClick={() => { if (confirm(`Remove "${f.title}" from repository?`)) deleteRepoMutation.mutate(f.id); }}
                      className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-500 hover:bg-[var(--bg-elevated)]"
                      title="Delete from Repository"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}
