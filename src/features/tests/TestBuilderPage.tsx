import { useState, useEffect } from 'react';
import { useParams, useNavigate } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor,
  useSensor, useSensors, DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy,
  useSortable, arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Plus, GripVertical, Trash2, Eye, Save, ArrowLeft, CheckCircle2,
  Copy, Upload, Clock, Calendar, SlidersHorizontal, KeyRound, X,
  FolderPlus, Link2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Badge, Input, Skeleton, Modal } from '../../components/ui/Primitives';
import { RichEditor } from '../../components/RichEditor';
import { RichContent } from '../../components/RichContent';
import { cn } from '../../lib/utils';

const QUESTION_TYPES = [
  { type: 'mcq_single', label: 'Multiple Choice (Single)' },
  { type: 'mcq_multi', label: 'Multiple Select (Checkboxes)' },
  { type: 'true_false', label: 'True / False' },
  { type: 'tita', label: 'TITA (Numeric)' },
  { type: 'short_answer', label: 'Short Answer' },
  { type: 'long_answer', label: 'Paragraph / Long Answer' },
  { type: 'fill_blank', label: 'Fill in the Blanks' },
  { type: 'match_following', label: 'Match the Following' },
  { type: 'rc_passage', label: 'Reading Comprehension (Passage)' },
  { type: 'dilr_set', label: 'DILR Set Question' },
  { type: 'para_jumble', label: 'Para Jumble / Odd One Out' },
];

function GoogleFormQuestionCard({
  question,
  index,
  sections,
  isActive,
  onActivate,
  onSave,
  onMoveSection,
  isSelected,
  onToggleSelect,
  onDuplicate,
  onDelete,
  saving,
}: {
  question: any;
  index: number;
  sections: any[];
  isActive: boolean;
  onActivate: () => void;
  onSave: (payload: any) => void;
  onMoveSection: (sectionId: string) => void;
  isSelected: boolean;
  onToggleSelect: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  saving: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: question.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };

  const [type, setType] = useState(question.type);
  const [sectionId, setSectionId] = useState(question.sectionId);
  const [promptHtml, setPromptHtml] = useState(question.promptHtml || '');
  const [passageContent, setPassageContent] = useState(question.passageContent || '');
  const [positiveMarks, setPositiveMarks] = useState<number>(question.positiveMarks ?? 3);
  const [negativeMarks, setNegativeMarks] = useState<number>(question.negativeMarks ?? 1);
  const [topic, setTopic] = useState(question.topic || 'General');
  const [difficulty, setDifficulty] = useState(question.difficulty || 'medium');
  const [explanationHtml, setExplanationHtml] = useState(question.explanationHtml || '');
  const [showAnswerKey, setShowAnswerKey] = useState(false);

  const [opts, setOpts] = useState<Array<{ label: string; contentHtml: string; isCorrect: boolean }>>(
    question.options?.map((o: any) => ({
      label: o.label,
      contentHtml: o.contentHtml,
      isCorrect: Boolean(o.isCorrect),
    })) || [],
  );

  const [titaAns, setTitaAns] = useState<string>(() => {
    try {
      const parsed = JSON.parse(question.correctAnswerJson || '""');
      return typeof parsed === 'string' || typeof parsed === 'number' ? String(parsed) : '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    setType(question.type);
    setSectionId(question.sectionId);
    setPromptHtml(question.promptHtml || '');
    setPassageContent(question.passageContent || '');
    setPositiveMarks(question.positiveMarks ?? 3);
    setNegativeMarks(question.negativeMarks ?? 1);
    setTopic(question.topic || 'General');
    setDifficulty(question.difficulty || 'medium');
    setExplanationHtml(question.explanationHtml || '');
    setOpts(
      question.options?.map((o: any) => ({
        label: o.label,
        contentHtml: o.contentHtml,
        isCorrect: Boolean(o.isCorrect),
      })) || [],
    );
  }, [question]);

  const hasOptions = ['mcq_single', 'mcq_multi', 'true_false', 'rc_passage', 'dilr_set'].includes(type);
  const hasPassage = ['rc_passage', 'dilr_set'].includes(type);

  const handleTypeChange = (nextType: string) => {
    setType(nextType);
    const nextIsObj = ['mcq_single', 'mcq_multi', 'true_false', 'rc_passage', 'dilr_set'].includes(nextType);
    if (nextIsObj && opts.length === 0) {
      setOpts(
        nextType === 'true_false'
          ? [
              { label: 'A', contentHtml: 'True', isCorrect: true },
              { label: 'B', contentHtml: 'False', isCorrect: false },
            ]
          : [
              { label: 'A', contentHtml: 'Option 1', isCorrect: true },
              { label: 'B', contentHtml: 'Option 2', isCorrect: false },
              { label: 'C', contentHtml: 'Option 3', isCorrect: false },
              { label: 'D', contentHtml: 'Option 4', isCorrect: false },
            ],
      );
    }
  };

  const commitSave = () => {
    const correctLabels = opts.filter((o) => o.isCorrect).map((o) => o.label);
    const correctAnswerJson =
      hasOptions && opts.length > 0
        ? JSON.stringify(type === 'mcq_multi' ? correctLabels : (correctLabels[0] ?? 'A'))
        : JSON.stringify(titaAns);

    onSave({
      sectionId,
      type,
      promptHtml: promptHtml || '<p>Untitled Question</p>',
      passageGroupId: hasPassage ? (question.passageGroupId || null) : null,
      passageContent: hasPassage ? passageContent : null,
      positiveMarks: Number(positiveMarks),
      negativeMarks: Number(negativeMarks),
      topic,
      difficulty,
      explanationHtml,
      correctAnswerJson,
      options: hasOptions
        ? opts.map((o, idx) => ({
            label: o.label,
            contentHtml: o.contentHtml || `Option ${o.label}`,
            isCorrect: o.isCorrect,
            sortOrder: idx,
          }))
        : [],
    });
  };

  const typeLabel = QUESTION_TYPES.find((t) => t.type === type)?.label || type;

  // Collapsed Google Form Card when not active
  if (!isActive) {
    return (
      <div
        ref={setNodeRef}
        style={style}
        onClick={onActivate}
        className="surface-card p-5 cursor-pointer hover:border-[var(--brand-primary)]/50 transition-all space-y-3"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            {sections.length > 1 && (
              <input
                type="checkbox"
                checked={isSelected}
                onChange={onToggleSelect}
                onClick={(e) => e.stopPropagation()}
                title="Select to bulk move between sections"
                className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--brand-primary)] cursor-pointer"
              />
            )}
            <button
              type="button"
              {...attributes}
              {...listeners}
              onClick={(e) => e.stopPropagation()}
              className="cursor-grab text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              title="Drag to reorder"
            >
              <GripVertical className="h-4 w-4" />
            </button>
            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-[var(--brand-soft)] text-[var(--brand-primary)]">
              Q{index + 1}
            </span>
            <Badge tone="neutral">{typeLabel}</Badge>
            {(question.passageGroupId || question.passageContent) && (
              <Badge tone="info">
                <Link2 className="h-3 w-3 mr-1 inline" />
                Linked Set
              </Badge>
            )}
            {question.topic && <Badge tone="info">{question.topic}</Badge>}
          </div>
          <div className="flex items-center gap-2">
            {sections.length > 1 && (
              <select
                value={question.sectionId}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  e.stopPropagation();
                  if (e.target.value !== question.sectionId) {
                    onMoveSection(e.target.value);
                  }
                }}
                title="Move question to another section"
                className="h-7 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] px-2 text-[11px] cursor-pointer"
              >
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            )}
            <span className="text-xs font-mono tabular-nums">
              <span className="text-emerald-500">+{question.positiveMarks}</span>
              {' / '}
              <span className="text-rose-500">-{question.negativeMarks}</span>
            </span>
          </div>
        </div>

        <div className="text-sm text-[var(--text-primary)] pl-6">
          <RichContent html={question.promptHtml || '<p>Untitled Question</p>'} />
        </div>

        {question.options?.length > 0 && (
          <div className="pl-6 space-y-1.5">
            {question.options.map((opt: any) => (
              <div key={opt.id} className="flex items-center gap-2.5 text-sm text-[var(--text-secondary)]">
                <span
                  className={cn(
                    'h-4 w-4 border flex items-center justify-center flex-shrink-0',
                    question.type === 'mcq_multi' ? 'rounded-sm' : 'rounded-full',
                    opt.isCorrect ? 'border-emerald-500 bg-emerald-500/20' : 'border-[var(--border-strong)]',
                  )}
                >
                  {opt.isCorrect && <span className="h-2 w-2 rounded-full bg-emerald-500" />}
                </span>
                <span className="font-medium text-xs">{opt.label}.</span>
                <RichContent html={opt.contentHtml} inline />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Active Expanded Google Form Card (inline editing!)
  return (
    <div
      ref={setNodeRef}
      style={style}
      className="surface-card p-6 border-l-4 border-l-[var(--brand-primary)] ring-1 ring-[var(--brand-primary)]/20 space-y-4"
    >
      {/* Top Drag Handle */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            {...attributes}
            {...listeners}
            className="cursor-grab text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            title="Drag to reorder"
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <span className="text-xs font-bold px-2.5 py-0.5 rounded-md bg-[var(--brand-soft)] text-[var(--brand-primary)]">
            Question {index + 1}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={sectionId}
            onChange={(e) => {
              const nextSec = e.target.value;
              setSectionId(nextSec);
              if (nextSec !== question.sectionId) {
                onMoveSection(nextSec);
              }
            }}
            title="Move question to section"
            className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] px-2.5 text-xs"
          >
            {sections.map((s) => (
              <option key={s.id} value={s.id}>{s.title}</option>
            ))}
          </select>

          <select
            value={type}
            onChange={(e) => handleTypeChange(e.target.value)}
            className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] px-3 text-xs font-medium"
          >
            {QUESTION_TYPES.map((t) => (
              <option key={t.type} value={t.type}>{t.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Passage (if RC / DILR) */}
      {hasPassage && (
        <div className="space-y-1">
          <label className="text-xs font-medium text-[var(--text-muted)]">Passage / DILR Data</label>
          <RichEditor value={passageContent} onChange={setPassageContent} rows={3} placeholder="Paste RC passage or DILR data…" />
        </div>
      )}

      {/* Question Prompt (Google Forms style) */}
      <RichEditor
        value={promptHtml}
        onChange={setPromptHtml}
        rows={2}
        placeholder="Question"
      />

      {/* Options or Answer Input */}
      {hasOptions ? (
        <div className="space-y-2">
          {opts.map((opt, idx) => (
            <div key={idx} className="flex items-center gap-2.5">
              <button
                type="button"
                title="Click to mark as correct answer"
                onClick={() =>
                  setOpts((prev) =>
                    prev.map((o, i) =>
                      type === 'mcq_multi'
                        ? i === idx
                          ? { ...o, isCorrect: !o.isCorrect }
                          : o
                        : { ...o, isCorrect: i === idx },
                    ),
                  )
                }
                className={cn(
                  'h-5 w-5 border-2 flex items-center justify-center flex-shrink-0 transition-colors cursor-pointer',
                  type === 'mcq_multi' ? 'rounded-md' : 'rounded-full',
                  opt.isCorrect
                    ? 'border-emerald-500 bg-emerald-500 text-white'
                    : 'border-[var(--border-strong)] hover:border-emerald-500',
                )}
              >
                {opt.isCorrect && <CheckCircle2 className="h-3.5 w-3.5" />}
              </button>

              <span className="text-xs font-semibold text-[var(--text-muted)] w-4">{opt.label}.</span>

              <input
                type="text"
                value={opt.contentHtml.replace(/<\/?p>/g, '')}
                onChange={(e) =>
                  setOpts((prev) => prev.map((o, i) => (i === idx ? { ...o, contentHtml: e.target.value } : o)))
                }
                placeholder={`Option ${idx + 1}`}
                className="flex-1 h-9 px-3 rounded-lg border-b border-[var(--border-subtle)] bg-transparent focus:border-[var(--brand-primary)] focus:outline-none text-sm text-[var(--text-primary)]"
              />

              {opts.length > 2 && (
                <button
                  type="button"
                  onClick={() =>
                    setOpts((prev) =>
                      prev
                        .filter((_, i) => i !== idx)
                        .map((o, ni) => ({ ...o, label: String.fromCharCode(65 + ni) })),
                    )
                  }
                  className="p-1.5 text-[var(--text-muted)] hover:text-rose-500 rounded-lg"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}

          <button
            type="button"
            onClick={() =>
              setOpts((prev) => [
                ...prev,
                {
                  label: String.fromCharCode(65 + prev.length),
                  contentHtml: `Option ${prev.length + 1}`,
                  isCorrect: false,
                },
              ])
            }
            className="text-xs font-medium text-[var(--brand-primary)] hover:underline pl-7 pt-1"
          >
            + Add option
          </button>
        </div>
      ) : (
        <div className="space-y-1">
          <label className="text-xs font-medium text-[var(--text-muted)]">Correct Answer Key</label>
          <Input
            value={titaAns}
            onChange={(e) => setTitaAns(e.target.value)}
            placeholder={type === 'tita' ? 'Numeric answer (e.g. 42)' : 'Expected answer text…'}
            className="max-w-md text-sm font-mono"
          />
        </div>
      )}

      {/* Expandable Answer Key, Marks & Explanation */}
      {showAnswerKey && (
        <div className="p-4 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-emerald-500">+ Positive Marks</label>
              <Input
                type="number"
                min={0}
                value={positiveMarks}
                onChange={(e) => setPositiveMarks(Number(e.target.value))}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-rose-500">- Negative Marks</label>
              <Input
                type="number"
                min={0}
                value={negativeMarks}
                onChange={(e) => setNegativeMarks(Number(e.target.value))}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-muted)]">Topic</label>
              <Input value={topic} onChange={(e) => setTopic(e.target.value)} className="h-9 text-xs" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--text-muted)]">Difficulty</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] px-2.5 text-xs"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[var(--text-muted)]">Answer Explanation (optional)</label>
            <RichEditor value={explanationHtml} onChange={setExplanationHtml} rows={2} placeholder="Explain the solution…" />
          </div>
        </div>
      )}

      {/* Google Forms Card Bottom Toolbar */}
      <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setShowAnswerKey((s) => !s)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand-primary)] hover:underline"
        >
          <KeyRound className="h-3.5 w-3.5" />
          Answer key &amp; Marks (+{positiveMarks} / -{negativeMarks})
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onDuplicate}
            className="p-2 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            title="Duplicate question"
          >
            <Copy className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="p-2 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-rose-500"
            title="Delete question"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <Button size="sm" variant="gradient" loading={saving} onClick={commitSave}>
            <Save className="h-3.5 w-3.5" /> Save Question
          </Button>
        </div>
      </div>
    </div>
  );
}

export function TestBuilderPage() {
  const { testId } = useParams({ from: '/admin/tests/$testId/' });
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string>('');
  const [sectionFilterMode, setSectionFilterMode] = useState<'active' | 'all'>('active');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [docxOpen, setDocxOpen] = useState(false);
  const [docxFile, setDocxFile] = useState<File | null>(null);
  const [importingDocx, setImportingDocx] = useState(false);
  const [linkedModalOpen, setLinkedModalOpen] = useState(false);
  const [linkedPassageHtml, setLinkedPassageHtml] = useState('');
  const [linkedCount, setLinkedCount] = useState(4);
  const [linkedType, setLinkedType] = useState<'mcq_single' | 'mcq_multi' | 'tita'>('mcq_single');
  const [selectedQids, setSelectedQids] = useState<string[]>([]);
  const [bulkTargetSectionId, setBulkTargetSectionId] = useState<string>('');

  // Header Metadata
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(120);
  const [cutoffMarks, setCutoffMarks] = useState('');
  const [windowStart, setWindowStart] = useState('');
  const [windowEnd, setWindowEnd] = useState('');

  // Range marking rule (Q from..to)
  const [rangeFrom, setRangeFrom] = useState(1);
  const [rangeTo, setRangeTo] = useState(10);
  const [rangePos, setRangePos] = useState(3);
  const [rangeNeg, setRangeNeg] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.tests.detail(testId),
    queryFn: () => apiFetch<{ test: any; sections: any[]; questions: any[] }>(`/api/tests/${testId}`),
  });

  const test = data?.test;
  const sections = data?.sections || [];
  const questions = data?.questions || [];

  useEffect(() => {
    if (test) {
      setTitle(test.title || '');
      setDescription(test.description || '');
      setCategory(test.category || '');
      setDurationMinutes(test.durationMinutes || 120);
      setCutoffMarks(
        test.cutoffMarks !== null && test.cutoffMarks !== undefined ? String(test.cutoffMarks) : '',
      );
      setWindowStart(test.windowStart ? test.windowStart.slice(0, 16) : '');
      setWindowEnd(test.windowEnd ? test.windowEnd.slice(0, 16) : '');
    }
  }, [test]);

  useEffect(() => {
    if (sections.length > 0 && !activeSectionId) {
      setActiveSectionId(sections[0].id);
    }
  }, [sections, activeSectionId]);

  useEffect(() => {
    if (questions.length > 0) {
      setRangeTo((prev) => (prev < 1 || prev > questions.length ? questions.length : prev));
      if (!activeQuestionId) setActiveQuestionId(questions[0].id);
    }
  }, [questions.length]);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const saveMetaMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/tests/${testId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title,
          description,
          category: category.trim() || 'Mixed',
          durationMinutes: Number(durationMinutes),
          cutoffMarks: cutoffMarks.trim() === '' ? null : Number(cutoffMarks),
          ...(windowStart ? { windowStart: new Date(windowStart).toISOString() } : {}),
          ...(windowEnd ? { windowEnd: new Date(windowEnd).toISOString() } : {}),
        }),
      }),
    onSuccess: () => {
      toast.success('Test settings saved');
      qc.invalidateQueries({ queryKey: queryKeys.tests.detail(testId) });
      qc.invalidateQueries({ queryKey: queryKeys.tests.all });
    },
    onError: (e: any) => toast.error(e.message || 'Failed to save'),
  });

  const publishMutation = useMutation({
    mutationFn: async (status: 'published' | 'draft') => {
      await apiFetch(`/api/tests/${testId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title,
          description,
          category: category.trim() || 'Mixed',
          durationMinutes: Number(durationMinutes),
          cutoffMarks: cutoffMarks.trim() === '' ? null : Number(cutoffMarks),
          ...(windowStart ? { windowStart: new Date(windowStart).toISOString() } : {}),
          ...(windowEnd ? { windowEnd: new Date(windowEnd).toISOString() } : {}),
        }),
      });
      return apiFetch(`/api/tests/${testId}/publish`, { method: 'POST', body: JSON.stringify({ status }) });
    },
    onSuccess: (_, status) => {
      toast.success(status === 'published' ? 'Test published!' : 'Moved to draft');
      qc.invalidateQueries({ queryKey: queryKeys.tests.detail(testId) });
      qc.invalidateQueries({ queryKey: queryKeys.tests.all });
    },
  });

  const addSectionMutation = useMutation({
    mutationFn: (secTitle: string) =>
      apiFetch<{ id: string }>(`/api/tests/${testId}/sections`, {
        method: 'POST',
        body: JSON.stringify({ title: secTitle, sortOrder: sections.length }),
      }),
    onSuccess: (res) => {
      setActiveSectionId(res.id);
      qc.invalidateQueries({ queryKey: queryKeys.tests.detail(testId) });
      toast.success('Section added');
    },
  });

  const addQuestionMutation = useMutation({
    mutationFn: (preset?: any) => {
      const targetSec = activeSectionId || sections[0]?.id;
      const qType = preset?.type || 'mcq_single';
      const isObj = ['mcq_single', 'mcq_multi', 'true_false'].includes(qType);
      const defaultOpts =
        preset?.options ??
        (isObj
          ? [
              { label: 'A', contentHtml: 'Option 1', isCorrect: true, sortOrder: 0 },
              { label: 'B', contentHtml: 'Option 2', isCorrect: false, sortOrder: 1 },
              { label: 'C', contentHtml: 'Option 3', isCorrect: false, sortOrder: 2 },
              { label: 'D', contentHtml: 'Option 4', isCorrect: false, sortOrder: 3 },
            ]
          : []);

      return apiFetch<{ id: string }>(`/api/tests/${testId}/questions`, {
        method: 'POST',
        body: JSON.stringify({
          sectionId: preset?.sectionId || targetSec,
          type: qType,
          promptHtml: preset?.promptHtml || '<p>Untitled Question</p>',
          passageGroupId: preset?.passageGroupId ?? null,
          passageContent: preset?.passageContent ?? null,
          positiveMarks: preset?.positiveMarks ?? rangePos,
          negativeMarks: preset?.negativeMarks ?? rangeNeg,
          correctAnswerJson: preset?.correctAnswerJson ?? JSON.stringify(isObj ? 'A' : ''),
          explanationHtml: preset?.explanationHtml ?? '',
          topic: preset?.topic ?? 'General',
          difficulty: preset?.difficulty ?? 'medium',
          sortOrder: questions.length,
          options: defaultOpts,
        }),
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: queryKeys.tests.detail(testId) });
      setActiveQuestionId(res.id);
    },
    onError: (e: any) => toast.error(e.message || 'Failed to add question'),
  });

  const createLinkedSetMutation = useMutation({
    mutationFn: async () => {
      const targetSec = activeSectionId || sections[0]?.id;
      if (!targetSec) throw new Error('Create a section first');
      if (!linkedPassageHtml.trim()) throw new Error('Enter the shared passage or case study');
      const count = Math.max(2, Math.min(10, Number(linkedCount) || 2));
      const groupId = `grp_${Date.now()}`;
      const isObj = linkedType !== 'tita';
      const defaultOpts = isObj
        ? ['A', 'B', 'C', 'D'].map((label, idx) => ({
            label,
            contentHtml: `<p>Option ${label}</p>`,
            isCorrect: label === 'A',
            sortOrder: idx,
          }))
        : [];
      let firstId = '';
      for (let i = 0; i < count; i++) {
        const res = await apiFetch<{ id: string }>(`/api/tests/${testId}/questions`, {
          method: 'POST',
          body: JSON.stringify({
            sectionId: targetSec,
            type: linkedType,
            promptHtml: `<p>Linked Question ${i + 1}</p>`,
            passageGroupId: groupId,
            passageContent: linkedPassageHtml,
            positiveMarks: rangePos,
            negativeMarks: rangeNeg,
            correctAnswerJson: JSON.stringify(isObj ? 'A' : ''),
            explanationHtml: '',
            topic: 'Linked Set',
            difficulty: 'medium',
            sortOrder: questions.length + i,
            options: defaultOpts,
          }),
        });
        if (i === 0) firstId = res.id;
      }
      return { firstId, count };
    },
    onSuccess: ({ firstId, count }) => {
      qc.invalidateQueries({ queryKey: queryKeys.tests.detail(testId) });
      setLinkedModalOpen(false);
      setLinkedPassageHtml('');
      if (firstId) setActiveQuestionId(firstId);
      toast.success(`Added ${count} linked questions`);
    },
    onError: (e: any) => toast.error(e.message || 'Failed to create linked questions'),
  });

  const updateQuestionMutation = useMutation({
    mutationFn: ({ qid, payload }: { qid: string; payload: any }) =>
      apiFetch(`/api/tests/${testId}/questions/${qid}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      toast.success('Question saved');
      qc.invalidateQueries({ queryKey: queryKeys.tests.detail(testId) });
    },
    onError: (e: any) => toast.error(e.message || 'Failed to save question'),
  });

  const moveQuestionsSectionMutation = useMutation({
    mutationFn: async ({ qids, targetSectionId }: { qids: string[]; targetSectionId: string }) => {
      for (const qid of qids) {
        await apiFetch(`/api/tests/${testId}/questions/${qid}`, {
          method: 'PATCH',
          body: JSON.stringify({ sectionId: targetSectionId }),
        });
      }
      return { count: qids.length, targetSectionId };
    },
    onSuccess: ({ count, targetSectionId }) => {
      const secName = sections.find((s) => s.id === targetSectionId)?.title || 'section';
      toast.success(`Moved ${count} question${count > 1 ? 's' : ''} to ${secName}`);
      setSelectedQids([]);
      qc.invalidateQueries({ queryKey: queryKeys.tests.detail(testId) });
    },
    onError: (e: any) => toast.error(e.message || 'Failed to move question(s)'),
  });

  const deleteQuestionMutation = useMutation({
    mutationFn: (qid: string) => apiFetch(`/api/tests/${testId}/questions/${qid}`, { method: 'DELETE' }),
    onSuccess: (_, qid) => {
      if (activeQuestionId === qid) setActiveQuestionId(null);
      qc.invalidateQueries({ queryKey: queryKeys.tests.detail(testId) });
      toast.success('Question deleted');
    },
  });

  const reorderMutation = useMutation({
    mutationFn: (items: Array<{ id: string; sectionId: string; sortOrder: number }>) =>
      apiFetch(`/api/tests/${testId}/questions/reorder`, {
        method: 'PATCH',
        body: JSON.stringify({ items }),
      }),
  });

  const applyRangeMarksMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/tests/${testId}/questions/bulk-marks`, {
        method: 'POST',
        body: JSON.stringify({
          positiveMarks: rangePos,
          negativeMarks: rangeNeg,
          fromQuestion: rangeFrom,
          toQuestion: rangeTo,
        }),
      }),
    onSuccess: () => {
      toast.success(`Applied +${rangePos} / -${rangeNeg} to Q${rangeFrom}–Q${rangeTo}`);
      qc.invalidateQueries({ queryKey: queryKeys.tests.detail(testId) });
    },
  });

  const handleDocxIntoCurrentTest = async () => {
    if (!docxFile) return;
    setImportingDocx(true);
    try {
      const { parseTestFileInBrowser } = await import('../../lib/docxClient');
      const parsed = await parseTestFileInBrowser(docxFile, docxFile.name, {
        positiveMarks: rangePos,
        negativeMarks: rangeNeg,
      });

      if (parsed.questions.length === 0) {
        toast.error('No questions detected. Ensure questions start with Q1. or 1.');
        return;
      }

      const sectionMap = new Map<string, string>(
        sections.map((s) => [s.title.toLowerCase(), s.id]),
      );
      const fallbackSec = activeSectionId || sections[0]?.id;
      for (let i = 0; i < parsed.questions.length; i++) {
        const q = parsed.questions[i];
        let targetSec = fallbackSec;
        if (q.sectionName && q.sectionName !== 'Section 1') {
          const existingId = sectionMap.get(q.sectionName.toLowerCase());
          if (existingId) {
            targetSec = existingId;
          } else {
            const createdSec = await apiFetch<{ id: string }>(`/api/tests/${testId}/sections`, {
              method: 'POST',
              body: JSON.stringify({ title: q.sectionName, description: '', sortOrder: sectionMap.size }),
            });
            sectionMap.set(q.sectionName.toLowerCase(), createdSec.id);
            targetSec = createdSec.id;
          }
        }
        await apiFetch(`/api/tests/${testId}/questions`, {
          method: 'POST',
          body: JSON.stringify({
            sectionId: targetSec,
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
            sortOrder: questions.length + i,
            options: q.options.map((o, oi) => ({
              label: o.label,
              contentHtml: o.contentHtml,
              isCorrect: o.isCorrect,
              sortOrder: oi,
            })),
          }),
        });
      }

      toast.success(`Fetched & added ${parsed.questions.length} questions!`);
      qc.invalidateQueries({ queryKey: queryKeys.tests.detail(testId) });
      setDocxOpen(false);
      setDocxFile(null);
    } catch (e: any) {
      toast.error('File parse failed: ' + (e.message || 'Unknown error'));
    } finally {
      setImportingDocx(false);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = questions.findIndex((q) => q.id === active.id);
    const newIndex = questions.findIndex((q) => q.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const reordered = arrayMove(questions, oldIndex, newIndex);
    qc.setQueryData(queryKeys.tests.detail(testId), (old: any) =>
      old ? { ...old, questions: reordered } : old,
    );
    reorderMutation.mutate(
      reordered.map((q: any, idx: number) => ({
        id: q.id,
        sectionId: q.sectionId,
        sortOrder: idx,
      })),
    );
  };

  if (isLoading) {
    return (
      <div className="p-6 max-w-3xl mx-auto space-y-4">
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-48 rounded-2xl" />
      </div>
    );
  }

  if (!test) {
    return <div className="p-8 text-center text-[var(--text-secondary)]">Test not found.</div>;
  }

  return (
    <div className="min-h-screen -m-4 sm:-m-6 lg:-m-8 bg-[var(--bg-canvas)] pb-20">
      {/* Top Google-Forms-style Header Bar */}
      <header className="sticky top-0 z-20 min-h-14 py-2 px-3 sm:px-6 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate({ to: '/admin/tests' })}
            className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-semibold text-sm truncate">{title || test.title}</h1>
              <Badge tone={test.status === 'published' ? 'success' : 'neutral'}>
                {test.status.toUpperCase()}
              </Badge>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              {questions.length} Questions • {test.totalMarks} Total Marks
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <Button variant="secondary" size="sm" onClick={() => setDocxOpen(true)}>
            <Upload className="h-4 w-4" /> <span className="hidden sm:inline">Import .docx</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setPreviewOpen(true)}>
            <Eye className="h-4 w-4" /> <span className="hidden sm:inline">Preview</span>
          </Button>
          <Button variant="secondary" size="sm" loading={saveMetaMutation.isPending} onClick={() => saveMetaMutation.mutate()}>
            <Save className="h-4 w-4" /> Save
          </Button>
          <Button
            variant="gradient"
            size="sm"
            loading={publishMutation.isPending}
            onClick={() => publishMutation.mutate(test.status === 'published' ? 'draft' : 'published')}
          >
            <CheckCircle2 className="h-4 w-4" />
            {test.status === 'published' ? 'Unpublish' : 'Publish'}
          </Button>
        </div>
      </header>

      {/* Google Forms Centered Canvas + Floating Right Action Bar */}
      <div className="max-w-4xl mx-auto px-4 pt-6 flex items-start gap-4">
        <div className="flex-1 space-y-4 min-w-0">
          {/* Google Forms Title & Settings Card */}
          <div className="surface-card p-6 border-t-8 border-t-[var(--brand-primary)] space-y-4">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Untitled Test"
              className="w-full text-2xl sm:text-3xl font-bold bg-transparent text-[var(--text-primary)] focus:outline-none border-b border-transparent focus:border-[var(--border-subtle)] pb-1"
            />
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Form / Test description"
              className="w-full text-sm bg-transparent text-[var(--text-secondary)] focus:outline-none border-b border-transparent focus:border-[var(--border-subtle)] pb-1"
            />

            {/* Category (Text), Duration, Cutoff, Start Time, End Time */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-[var(--border-subtle)]">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-muted)]">Category (Text)</label>
                <Input
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="e.g. Quant, VARC, Full Mock"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-muted)] flex items-center gap-1">
                  <Clock className="h-3 w-3" /> Duration (mins)
                </label>
                <Input
                  type="number"
                  min={1}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-muted)]">
                  Cutoff Marks
                </label>
                <Input
                  type="number"
                  min={0}
                  step="0.5"
                  value={cutoffMarks}
                  onChange={(e) => setCutoffMarks(e.target.value)}
                  placeholder="Optional (e.g. 40)"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-muted)] flex items-center gap-1">
                  <Calendar className="h-3 w-3" /> Exam Start
                </label>
                <Input
                  type="datetime-local"
                  value={windowStart}
                  onChange={(e) => setWindowStart(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--text-muted)] flex items-center gap-1">
                  <Calendar className="h-3 w-3" /> Exam End
                </label>
                <Input
                  type="datetime-local"
                  value={windowEnd}
                  onChange={(e) => setWindowEnd(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            {/* Section & Range Negative/Positive Marks */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)]">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[var(--text-muted)]">Section:</span>
                <select
                  value={activeSectionId}
                  onChange={(e) => setActiveSectionId(e.target.value)}
                  className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] px-2 text-xs"
                >
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>{s.title}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const name = prompt('New section name (e.g. DILR, QA):');
                    if (name?.trim()) addSectionMutation.mutate(name.trim());
                  }}
                  className="text-xs text-[var(--brand-primary)] hover:underline"
                >
                  + Section
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs text-[var(--text-muted)] flex items-center gap-1">
                  <SlidersHorizontal className="h-3 w-3" /> Marks Q
                </span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, questions.length)}
                  value={rangeFrom}
                  onChange={(e) => setRangeFrom(Number(e.target.value))}
                  className="w-12 h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-center text-xs tabular-nums"
                />
                <span className="text-xs text-[var(--text-muted)]">to</span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, questions.length)}
                  value={rangeTo}
                  onChange={(e) => setRangeTo(Number(e.target.value))}
                  className="w-12 h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-center text-xs tabular-nums"
                />
                <span className="text-xs text-emerald-500">+</span>
                <input
                  type="number"
                  min={0}
                  value={rangePos}
                  onChange={(e) => setRangePos(Number(e.target.value))}
                  className="w-12 h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-center text-xs tabular-nums"
                />
                <span className="text-xs text-rose-500">-</span>
                <input
                  type="number"
                  min={0}
                  value={rangeNeg}
                  onChange={(e) => setRangeNeg(Number(e.target.value))}
                  className="w-12 h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-center text-xs tabular-nums"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={questions.length === 0}
                  loading={applyRangeMarksMutation.isPending}
                  onClick={() => applyRangeMarksMutation.mutate()}
                >
                  Apply
                </Button>
              </div>
            </div>
          </div>

          {/* Section-wise Builder Tabs */}
          {sections.length > 0 && (
            <div className="surface-card p-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {sections.map((s) => {
                  const secCount = questions.filter((q) => q.sectionId === s.id).length;
                  const isSel = sectionFilterMode === 'active' && activeSectionId === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setActiveSectionId(s.id);
                        setSectionFilterMode('active');
                      }}
                      className={cn(
                        'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer',
                        isSel
                          ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      <span>{s.title}</span>
                      <span
                        className={cn(
                          'px-1.5 py-0.5 rounded text-[10px] font-bold',
                          isSel ? 'bg-white/20 text-white' : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                        )}
                      >
                        {secCount}
                      </span>
                    </button>
                  );
                })}
                {sections.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSectionFilterMode('all')}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer',
                      sectionFilterMode === 'all'
                        ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    All Sections ({questions.length})
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setLinkedModalOpen(true)}
                  title="Add a shared passage/case-study with linked questions"
                >
                  <Link2 className="h-3.5 w-3.5" /> + Linked Set
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const name = prompt('New section name (e.g. DILR, QA):');
                    if (name?.trim()) addSectionMutation.mutate(name.trim());
                  }}
                >
                  <FolderPlus className="h-3.5 w-3.5" /> + Section
                </Button>
              </div>
            </div>
          )}

          {/* Bulk Move Questions Bar */}
          {sections.length > 1 && selectedQids.length > 0 && (
            <div className="surface-card p-3 flex flex-wrap items-center justify-between gap-3 border border-[var(--brand-primary)]/40 bg-[var(--brand-soft)]/30">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
                <span className="font-bold text-[var(--brand-primary)]">{selectedQids.length}</span>
                <span>question{selectedQids.length > 1 ? 's' : ''} selected</span>
                <button
                  type="button"
                  onClick={() => setSelectedQids([])}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] underline ml-1"
                >
                  Clear
                </button>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={bulkTargetSectionId || sections[0]?.id || ''}
                  onChange={(e) => setBulkTargetSectionId(e.target.value)}
                  className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] px-2 text-xs"
                >
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      Move to: {s.title}
                    </option>
                  ))}
                </select>
                <Button
                  size="sm"
                  variant="gradient"
                  loading={moveQuestionsSectionMutation.isPending}
                  onClick={() => {
                    const target = bulkTargetSectionId || sections[0]?.id;
                    if (!target) return;
                    moveQuestionsSectionMutation.mutate({ qids: selectedQids, targetSectionId: target });
                  }}
                >
                  Move Selected
                </Button>
              </div>
            </div>
          )}

          {/* Google Forms Question Cards */}
          {(() => {
            const displayedQuestions =
              sectionFilterMode === 'all' || !activeSectionId
                ? questions
                : questions.filter((q) => q.sectionId === activeSectionId);

            if (displayedQuestions.length === 0) {
              return (
                <div className="surface-card p-12 text-center space-y-4">
                  <p className="text-sm text-[var(--text-secondary)]">
                    {questions.length === 0
                      ? <>Your form has no questions yet. Add a question, a linked passage set, or import from a <code>.docx</code> file.</>
                      : 'This section has no questions yet. Add a question or a linked passage set to this section.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <Button variant="gradient" onClick={() => addQuestionMutation.mutate({})}>
                      <Plus className="h-4 w-4" /> Add Question
                    </Button>
                    <Button variant="secondary" onClick={() => setLinkedModalOpen(true)}>
                      <Link2 className="h-4 w-4" /> Add Linked Questions
                    </Button>
                    <Button variant="secondary" onClick={() => setDocxOpen(true)}>
                      <Upload className="h-4 w-4" /> Import .docx
                    </Button>
                  </div>
                </div>
              );
            }

            return (
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={displayedQuestions.map((q) => q.id)} strategy={verticalListSortingStrategy}>
                  <div className="space-y-4">
                    {displayedQuestions.map((q) => {
                      const globalIdx = questions.findIndex((item) => item.id === q.id);
                      return (
                        <GoogleFormQuestionCard
                          key={q.id}
                          question={q}
                          index={globalIdx >= 0 ? globalIdx : 0}
                          sections={sections}
                          isActive={activeQuestionId === q.id}
                          onActivate={() => setActiveQuestionId(q.id)}
                          saving={updateQuestionMutation.isPending}
                          onSave={(payload) => updateQuestionMutation.mutate({ qid: q.id, payload })}
                          onMoveSection={(targetSectionId) =>
                            moveQuestionsSectionMutation.mutate({ qids: [q.id], targetSectionId })
                          }
                          isSelected={selectedQids.includes(q.id)}
                          onToggleSelect={() =>
                            setSelectedQids((prev) =>
                              prev.includes(q.id) ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                            )
                          }
                          onDuplicate={() =>
                            addQuestionMutation.mutate({
                              sectionId: q.sectionId,
                              type: q.type,
                              promptHtml: q.promptHtml,
                              passageGroupId: q.passageGroupId,
                              passageContent: q.passageContent,
                              positiveMarks: q.positiveMarks,
                              negativeMarks: q.negativeMarks,
                              correctAnswerJson: q.correctAnswerJson,
                              explanationHtml: q.explanationHtml,
                              topic: q.topic,
                              difficulty: q.difficulty,
                              options: q.options?.map((o: any, oi: number) => ({
                                label: o.label,
                                contentHtml: o.contentHtml,
                                isCorrect: o.isCorrect,
                                sortOrder: oi,
                              })),
                            })
                          }
                          onDelete={() => deleteQuestionMutation.mutate(q.id)}
                        />
                      );
                    })}
                  </div>
                </SortableContext>
              </DndContext>
            );
          })()}
        </div>

        {/* Sticky Google Forms Floating Right Toolbar */}
        <div className="sticky top-20 hidden sm:flex flex-col gap-2 surface-card p-2">
          <button
            type="button"
            onClick={() => addQuestionMutation.mutate({})}
            title="Add Question"
            className="h-10 w-10 rounded-xl flex items-center justify-center hover:bg-[var(--brand-soft)] text-[var(--text-secondary)] hover:text-[var(--brand-primary)] transition-colors cursor-pointer"
          >
            <Plus className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setLinkedModalOpen(true)}
            title="Add Linked Questions (Shared Passage / Set)"
            className="h-10 w-10 rounded-xl flex items-center justify-center hover:bg-[var(--brand-soft)] text-[var(--text-secondary)] hover:text-[var(--brand-primary)] transition-colors cursor-pointer"
          >
            <Link2 className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setDocxOpen(true)}
            title="Import Questions from .docx"
            className="h-10 w-10 rounded-xl flex items-center justify-center hover:bg-[var(--brand-soft)] text-[var(--text-secondary)] hover:text-[var(--brand-primary)] transition-colors cursor-pointer"
          >
            <Upload className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const name = prompt('New section name (e.g. DILR, QA):');
              if (name?.trim()) addSectionMutation.mutate(name.trim());
            }}
            title="Add Section"
            className="h-10 w-10 rounded-xl flex items-center justify-center hover:bg-[var(--brand-soft)] text-[var(--text-secondary)] hover:text-[var(--brand-primary)] transition-colors cursor-pointer"
          >
            <FolderPlus className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Mobile Floating Action Bar */}
      <div className="sm:hidden fixed bottom-4 right-4 z-30 flex items-center gap-2 surface-card p-1.5 shadow-lg">
        <Button size="sm" variant="gradient" onClick={() => addQuestionMutation.mutate({})}>
          <Plus className="h-4 w-4" /> Question
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setLinkedModalOpen(true)} title="Add Linked Questions">
          <Link2 className="h-4 w-4" />
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setDocxOpen(true)} title="Import">
          <Upload className="h-4 w-4" />
        </Button>
      </div>

      {/* Import .docx / .pdf into current test Modal */}
      <Modal open={docxOpen} onClose={() => { setDocxOpen(false); setDocxFile(null); }} title="Import Questions (.docx or .pdf)">
        <div className="space-y-4">
          <p className="text-xs text-[var(--text-secondary)]">
            Supports <code>.docx</code> and <code>.pdf</code> with <code>Q1.</code>, <code>1.</code>, <code>(1)</code>, options <code>A)</code>/<code>(A)</code>/inline, and <code>Answer: B</code>, <code>Marks: 3</code>, <code>Negative: 1</code>.
          </p>
          <div className="border-2 border-dashed border-[var(--border-subtle)] rounded-xl p-8 text-center">
            <Upload className="h-8 w-8 mx-auto mb-3 text-[var(--text-secondary)]" />
            <p className="text-sm font-medium">{docxFile ? docxFile.name : 'Choose a .docx or .pdf file to fetch questions'}</p>
            <input type="file" accept=".docx,.pdf" className="hidden" id="builder-docx-upload" onChange={(e) => setDocxFile(e.target.files?.[0] || null)} />
            <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={() => document.getElementById('builder-docx-upload')?.click()}>
              {docxFile ? 'Change File' : 'Browse .docx / .pdf'}
            </Button>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => { setDocxOpen(false); setDocxFile(null); }}>Cancel</Button>
            <Button variant="gradient" disabled={!docxFile} loading={importingDocx} onClick={handleDocxIntoCurrentTest}>
              Fetch &amp; Add Questions
            </Button>
          </div>
        </div>
      </Modal>

      {/* Preview Modal */}
      <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title={`Preview: ${title}`} maxWidth="max-w-3xl">
        <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
          {questions.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)] text-center py-8">No questions added yet.</p>
          ) : (
            questions.map((q, idx) => (
              <div key={q.id} className="p-4 rounded-xl border border-[var(--border-subtle)] space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-xs text-indigo-400">Q{idx + 1}.</span>
                    <Badge tone="neutral">{q.type}</Badge>
                  </div>
                  <span className="text-xs font-mono">
                    <span className="text-emerald-500">+{q.positiveMarks}</span> / <span className="text-rose-500">-{q.negativeMarks}</span>
                  </span>
                </div>
                <RichContent html={q.promptHtml} />
                {q.options?.map((o: any) => (
                  <div key={o.id} className="flex items-start gap-2 p-2 rounded-lg border border-[var(--border-subtle)] text-sm">
                    <span className="font-semibold">{o.label}.</span>
                    <RichContent html={o.contentHtml} inline />
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      </Modal>

      {/* Linked Questions Set Modal */}
      <Modal
        open={linkedModalOpen}
        onClose={() => setLinkedModalOpen(false)}
        title="Add Linked Questions (Shared Passage / Case Study)"
        maxWidth="max-w-xl"
      >
        <div className="space-y-4">
          <p className="text-xs text-[var(--text-secondary)]">
            Create a group of questions linked to a common Reading Comprehension passage, Data Interpretation chart/table, or case study in the selected section.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                Number of Linked Questions
              </label>
              <Input
                type="number"
                min={2}
                max={10}
                value={linkedCount}
                onChange={(e) => setLinkedCount(Number(e.target.value))}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
                Question Type
              </label>
              <select
                value={linkedType}
                onChange={(e) => setLinkedType(e.target.value as any)}
                className="w-full h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] px-3 text-sm"
              >
                <option value="mcq_single">Single Choice MCQ</option>
                <option value="mcq_multi">Multiple Choice MCQ</option>
                <option value="tita">TITA (Type In The Answer)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">
              Shared Passage / Case Study / Common Data
            </label>
            <textarea
              value={linkedPassageHtml}
              onChange={(e) => setLinkedPassageHtml(e.target.value)}
              placeholder="Paste the shared passage, case study, or common prompt here..."
              rows={6}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] p-3 text-sm focus:outline-none focus:border-[var(--brand-primary)]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setLinkedModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="gradient"
              loading={createLinkedSetMutation.isPending}
              onClick={() => createLinkedSetMutation.mutate()}
            >
              <Link2 className="h-4 w-4" /> Create {Math.max(2, Math.min(10, Number(linkedCount) || 2))} Linked Questions
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
