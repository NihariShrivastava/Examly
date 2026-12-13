import { z } from 'zod';
import {
  ATTEMPT_EVENT_TYPES,
  ATTENDANCE_STATUSES,
  DIFFICULTIES,
  QUESTION_TYPES,
  ROLES,
  SHOW_RESULT_MODES,
  TEST_CATEGORIES,
  TEST_STATUSES,
  USER_STATUSES,
} from './constants.ts';

// ---- Auth ----
export const loginSchema = z.object({
  username: z.string().trim().min(2).max(64),
  password: z.string().min(4).max(128),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

// ---- Batches ----
export const batchInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(400).optional().default(''),
  startDate: z.string().trim().min(4).max(32),
  endDate: z.string().trim().max(32).optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

// ---- Students ----
export const createStudentSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  username: z.string().trim().min(3).max(50).regex(/^[a-zA-Z0-9._-]+$/, 'Username can contain letters, numbers, dot, underscore, or hyphen'),
  password: z.string().min(6).max(128),
  email: z.string().trim().email().optional().or(z.literal('')),
  phone: z.string().trim().min(7).max(20).optional().or(z.literal('')),
  parentName: z.string().trim().max(100).optional().or(z.literal('')),
  parentPhone: z.string().trim().max(20).optional().or(z.literal('')),
  batchId: z.string().min(1, 'Batch is required'),
  dob: z.string().trim().max(32).optional().or(z.literal('')),
  address: z.string().trim().max(300).optional().or(z.literal('')),
  targetPercentile: z.coerce.number().min(0).max(100).optional().nullable(),
  targetCollege: z.string().trim().max(120).optional().or(z.literal('')),
  enrollmentDate: z.string().trim().min(4).max(32),
  avatarKey: z.string().trim().max(255).optional().nullable(),
  status: z.enum(USER_STATUSES).default('active'),
  mustChangePassword: z.boolean().optional().default(true),
});

export const updateStudentSchema = createStudentSchema.partial().omit({ password: true });

export const resetPasswordSchema = z.object({
  newPassword: z.string().min(6).max(128),
  mustChangePassword: z.boolean().optional().default(true),
});

export const csvImportStudentsSchema = z.object({
  rows: z.array(
    z.object({
      rowNumber: z.number().int().positive(),
      fullName: z.string().trim().min(1),
      username: z.string().trim().optional().default(''),
      password: z.string().optional().default(''),
      email: z.string().optional().default(''),
      phone: z.string().optional().default(''),
      parentName: z.string().optional().default(''),
      parentPhone: z.string().optional().default(''),
      batchName: z.string().trim().optional().default('General'),
      dob: z.string().optional().default(''),
      address: z.string().optional().default(''),
      targetPercentile: z.union([z.number(), z.string()]).optional().nullable(),
      targetCollege: z.string().optional().default(''),
      enrollmentDate: z.string().optional().default(''),
    }),
  ).min(1).max(500),
});

// ---- Questions & Tests ----
export const optionInputSchema = z.object({
  id: z.string().optional(),
  label: z.string().trim().min(1).max(16),
  contentHtml: z.string().min(1),
  isCorrect: z.boolean().default(false),
  sortOrder: z.number().int().min(0).default(0),
});

export const questionInputSchema = z.object({
  id: z.string().optional(),
  sectionId: z.string().min(1),
  passageGroupId: z.string().optional().nullable(),
  passageContent: z.string().optional().nullable(),
  type: z.enum(QUESTION_TYPES),
  promptHtml: z.string().min(1),
  positiveMarks: z.coerce.number().min(0).max(100).default(3),
  negativeMarks: z.coerce.number().min(0).max(100).default(1),
  correctAnswerJson: z.string().optional().default('null'),
  explanationHtml: z.string().optional().default(''),
  topic: z.string().trim().max(100).optional().default('General'),
  subtopic: z.string().trim().max(100).optional().default(''),
  difficulty: z.enum(DIFFICULTIES).default('medium'),
  sortOrder: z.number().int().min(0).default(0),
  bankQuestionId: z.string().optional().nullable(),
  saveToBank: z.boolean().optional().default(false),
  options: z.array(optionInputSchema).optional().default([]),
});

export const sectionInputSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).optional().default(''),
  timeLimitMinutes: z.coerce.number().int().min(0).max(300).optional().nullable(),
  sortOrder: z.number().int().min(0).default(0),
});

export const testInputSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional().default(''),
  instructions: z.string().max(5000).optional().default(''),
  category: z.string().trim().min(1).max(60).default('Full Mock'),
  durationMinutes: z.coerce.number().int().min(1).max(600).default(120),
  cutoffMarks: z.coerce.number().min(0).max(10000).optional().nullable(),
  windowStart: z.string().min(4),
  windowEnd: z.string().min(4),
  shuffleQuestions: z.boolean().default(false),
  shuffleOptions: z.boolean().default(false),
  singleAttempt: z.boolean().default(true),
  showResultMode: z.enum(SHOW_RESULT_MODES).default('immediate'),
  showSolutions: z.boolean().default(true),
  tabSwitchLimit: z.coerce.number().int().min(1).max(50).default(3),
  autoSubmitOnTabLimit: z.boolean().default(false),
});

export const importDocxTestSchema = z.object({
  test: testInputSchema,
  sectionTitle: z.string().trim().min(1).max(80).default('General Section'),
  questions: z
    .array(
      questionInputSchema
        .omit({ sectionId: true })
        .extend({ sectionTitle: z.string().trim().min(1).max(80).optional() }),
    )
    .min(1),
});

export const assignTestSchema = z.object({
  studentIds: z.array(z.string()).default([]),
  batchIds: z.array(z.string()).default([]),
});

// ---- Attempts & Live Monitoring ----
export const startAttemptSchema = z.object({
  testId: z.string().min(1),
});

export const saveResponseSchema = z.object({
  questionId: z.string().min(1),
  answer: z.unknown(),
  isMarkedForReview: z.boolean().optional(),
  isVisited: z.boolean().optional().default(true),
  timeSpentDeltaSeconds: z.coerce.number().int().min(0).max(3600).optional().default(0),
});

export const heartbeatEventSchema = z.object({
  clientEventId: z.string().min(4).max(80).optional(),
  type: z.enum(ATTEMPT_EVENT_TYPES),
  questionId: z.string().optional().nullable(),
  metadata: z.record(z.unknown()).optional().default({}),
  createdAt: z.string().optional(),
});

export const heartbeatSchema = z.object({
  sessionToken: z.string().min(4),
  currentQuestionId: z.string().optional().nullable(),
  currentSectionId: z.string().optional().nullable(),
  questionIndex: z.coerce.number().int().min(0).default(0),
  answeredCount: z.coerce.number().int().min(0).default(0),
  markedCount: z.coerce.number().int().min(0).default(0),
  visibleState: z.enum(['visible', 'hidden']).default('visible'),
  events: z.array(heartbeatEventSchema).max(50).default([]),
});

export const teacherActionMessageSchema = z.object({
  message: z.string().trim().min(1).max(500),
  severity: z.enum(['info', 'warning']).default('warning'),
});

export const extendTimeSchema = z.object({
  extraMinutes: z.coerce.number().int().min(1).max(180),
});

export const attemptNoteSchema = z.object({
  note: z.string().trim().max(1000),
});

export const manualGradeSchema = z.object({
  marksAwarded: z.coerce.number().min(-100).max(100),
});

// ---- Timetable & Attendance ----
export const timetableSlotSchema = z.object({
  batchId: z.string().min(1),
  subject: z.string().trim().min(1).max(80),
  topic: z.string().trim().max(160).optional().default(''),
  teacherName: z.string().trim().min(1).max(80),
  roomOrLink: z.string().trim().max(255).optional().default(''),
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  specificDate: z.string().optional().nullable(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  color: z.string().trim().max(32).default('#6366f1'),
  isCancelled: z.boolean().optional().default(false),
  isRecurring: z.boolean().optional().default(true),
});

export const markAttendanceSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  batchId: z.string().min(1),
  subject: z.string().trim().min(1).max(80),
  records: z.array(
    z.object({
      studentId: z.string().min(1),
      status: z.enum(ATTENDANCE_STATUSES),
    }),
  ).min(1),
});

// ---- Study Materials, Announcements, Doubts, Fees ----
export const createMaterialSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional().default(''),
  subject: z.string().trim().min(1).max(80),
  topic: z.string().trim().max(100).optional().default('General'),
  fileType: z.string().trim().min(1).max(120),
  r2Key: z.string().optional().nullable(),
  externalUrl: z.string().url().optional().nullable().or(z.literal('')),
  fileSize: z.coerce.number().int().min(0).optional().default(0),
  batchId: z.string().optional().nullable(),
});

export const announcementSchema = z.object({
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(2).max(4000),
  targetType: z.enum(['all', 'batch', 'student']),
  targetBatchId: z.string().optional().nullable(),
  targetStudentId: z.string().optional().nullable(),
});

export const createDoubtSchema = z.object({
  subject: z.string().trim().min(1).max(80),
  topic: z.string().trim().max(100).optional().default('General'),
  title: z.string().trim().min(3).max(160),
  questionText: z.string().trim().min(5).max(4000),
  attachmentKey: z.string().optional().nullable(),
});

export const replyDoubtSchema = z.object({
  replyText: z.string().trim().min(1).max(4000),
});

export const feeRecordSchema = z.object({
  studentId: z.string().min(1),
  title: z.string().trim().min(2).max(160),
  amount: z.coerce.number().positive().max(10000000),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  paidDate: z.string().optional().nullable(),
  status: z.enum(['pending', 'paid', 'overdue']).default('pending'),
  notes: z.string().trim().max(500).optional().default(''),
});

// ---- Type exports ----
export type LoginInput = z.infer<typeof loginSchema>;
export type BatchInput = z.infer<typeof batchInputSchema>;
export type CreateStudentInput = z.infer<typeof createStudentSchema>;
export type UpdateStudentInput = z.infer<typeof updateStudentSchema>;
export type QuestionInput = z.infer<typeof questionInputSchema>;
export type SectionInput = z.infer<typeof sectionInputSchema>;
export type TestInput = z.infer<typeof testInputSchema>;
export type HeartbeatInput = z.infer<typeof heartbeatSchema>;
export type UserSession = {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  role: (typeof ROLES)[number];
  status: (typeof USER_STATUSES)[number];
  avatarKey: string | null;
  mustChangePassword: boolean;
  batchId?: string | null;
  batchName?: string | null;
};
