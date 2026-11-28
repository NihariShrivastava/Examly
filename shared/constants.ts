export const ROLES = ['ADMIN', 'STUDENT'] as const;
export type UserRole = (typeof ROLES)[number];

export const USER_STATUSES = ['active', 'inactive'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const TEST_CATEGORIES = ['Quant', 'VARC', 'DILR', 'Mixed', 'Full Mock'] as const;
export type TestCategory = (typeof TEST_CATEGORIES)[number];

export const TEST_STATUSES = ['draft', 'published', 'archived'] as const;
export type TestStatus = (typeof TEST_STATUSES)[number];

export const SHOW_RESULT_MODES = ['immediate', 'after_window', 'manual'] as const;
export type ShowResultMode = (typeof SHOW_RESULT_MODES)[number];

export const QUESTION_TYPES = [
  'mcq_single',
  'mcq_multi',
  'tita',
  'short_answer',
  'long_answer',
  'true_false',
  'fill_blank',
  'match_following',
  'rc_passage',
  'dilr_set',
  'para_jumble',
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  mcq_single: 'Multiple Choice (Single)',
  mcq_multi: 'Multiple Select',
  tita: 'TITA (Type In The Answer)',
  short_answer: 'Short Answer',
  long_answer: 'Long Answer (Subjective)',
  true_false: 'True / False',
  fill_blank: 'Fill in the Blanks',
  match_following: 'Match the Following',
  rc_passage: 'Reading Comprehension',
  dilr_set: 'DILR Set Question',
  para_jumble: 'Para Jumble / Odd One Out',
};

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const ATTEMPT_STATUSES = [
  'in_progress',
  'paused',
  'submitted',
  'auto_submitted',
  'force_submitted',
] as const;
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];

export const ATTENDANCE_STATUSES = ['present', 'absent', 'late'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ATTEMPT_EVENT_TYPES = [
  'question_viewed',
  'answer_saved',
  'answer_changed',
  'marked_for_review',
  'section_switched',
  'tab_hidden',
  'tab_visible',
  'fullscreen_exited',
  'fullscreen_entered',
  'window_blur',
  'copy_paste_attempt',
  'connection_lost',
  'connection_restored',
  'warning_issued',
  'auto_submitted',
  'submitted',
  'paused',
  'resumed',
  'time_extended',
] as const;
export type AttemptEventType = (typeof ATTEMPT_EVENT_TYPES)[number];

export const NOTIFICATION_TYPES = [
  'test_assigned',
  'test_reminder_1h',
  'test_reminder_15m',
  'result_published',
  'material_uploaded',
  'timetable_changed',
  'attendance_alert',
  'announcement',
  'doubt_replied',
  'fee_reminder',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const LIVE_CONNECTION_STATUSES = [
  'online',
  'idle',
  'disconnected',
  'not_started',
  'submitted',
] as const;
export type LiveConnectionStatus = (typeof LIVE_CONNECTION_STATUSES)[number];

export const SUBJECTS = ['VARC', 'DILR', 'QA', 'General'] as const;
export type Subject = (typeof SUBJECTS)[number];
