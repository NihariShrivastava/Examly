import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. users
export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    username: text('username').notNull(),
    email: text('email'),
    fullName: text('full_name').notNull(),
    role: text('role', { enum: ['ADMIN', 'STUDENT'] }).notNull(),
    passwordHash: text('password_hash').notNull(),
    passwordSalt: text('password_salt').notNull(),
    avatarKey: text('avatar_key'),
    status: text('status', { enum: ['active', 'inactive'] }).notNull().default('active'),
    isGuest: boolean('is_guest').notNull().default(false),
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    parentAccessToken: text('parent_access_token'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('users_username_idx').on(table.username),
    uniqueIndex('users_parent_token_idx').on(table.parentAccessToken),
    index('users_role_status_idx').on(table.role, table.status),
  ],
);

// 2. batches
export const batches = pgTable('batches', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  startDate: text('start_date').notNull(),
  endDate: text('end_date'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
});

// 3. student_profiles
export const studentProfiles = pgTable(
  'student_profiles',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    batchId: text('batch_id').references(() => batches.id, { onDelete: 'set null' }),
    phone: text('phone').default(''),
    parentName: text('parent_name').default(''),
    parentPhone: text('parent_phone').default(''),
    dob: text('dob').default(''),
    address: text('address').default(''),
    targetPercentile: doublePrecision('target_percentile'),
    targetCollege: text('target_college').default(''),
    enrollmentDate: text('enrollment_date').notNull(),
  },
  (table) => [index('student_profiles_batch_idx').on(table.batchId)],
);

// 4. login_attempts
export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: text('id').primaryKey(),
    username: text('username').notNull(),
    ipAddress: text('ip_address').notNull().default('unknown'),
    success: boolean('success').notNull().default(false),
    attemptedAt: timestamp('attempted_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [index('login_attempts_user_time_idx').on(table.username, table.attemptedAt)],
);

// 5. tests
export const tests = pgTable(
  'tests',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    instructions: text('instructions').notNull().default(''),
    category: text('category')
      .notNull()
      .default('Full Mock'),
    durationMinutes: integer('duration_minutes').notNull().default(120),
    totalMarks: doublePrecision('total_marks').notNull().default(0),
    cutoffMarks: doublePrecision('cutoff_marks'),
    status: text('status', { enum: ['draft', 'published', 'archived'] })
      .notNull()
      .default('draft'),
    windowStart: text('window_start').notNull(),
    windowEnd: text('window_end').notNull(),
    shuffleQuestions: boolean('shuffle_questions').notNull().default(false),
    shuffleOptions: boolean('shuffle_options').notNull().default(false),
    singleAttempt: boolean('single_attempt').notNull().default(true),
    showResultMode: text('show_result_mode', { enum: ['immediate', 'after_window', 'manual'] })
      .notNull()
      .default('immediate'),
    showSolutions: boolean('show_solutions').notNull().default(true),
    resultsPublished: boolean('results_published').notNull().default(false),
    tabSwitchLimit: integer('tab_switch_limit').notNull().default(3),
    autoSubmitOnTabLimit: boolean('auto_submit_on_tab_limit').notNull().default(false),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [index('tests_status_window_idx').on(table.status, table.windowStart, table.windowEnd)],
);

// 6. sections
export const sections = pgTable(
  'sections',
  {
    id: text('id').primaryKey(),
    testId: text('test_id')
      .notNull()
      .references(() => tests.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    timeLimitMinutes: integer('time_limit_minutes'),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('sections_test_sort_idx').on(table.testId, table.sortOrder)],
);

// 7. questions
export const questions = pgTable(
  'questions',
  {
    id: text('id').primaryKey(),
    testId: text('test_id')
      .notNull()
      .references(() => tests.id, { onDelete: 'cascade' }),
    sectionId: text('section_id')
      .notNull()
      .references(() => sections.id, { onDelete: 'cascade' }),
    passageGroupId: text('passage_group_id'),
    passageContent: text('passage_content'),
    type: text('type', {
      enum: [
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
      ],
    }).notNull(),
    promptHtml: text('prompt_html').notNull(),
    positiveMarks: doublePrecision('positive_marks').notNull().default(3),
    negativeMarks: doublePrecision('negative_marks').notNull().default(1),
    correctAnswerJson: text('correct_answer_json').notNull().default('null'),
    explanationHtml: text('explanation_html').notNull().default(''),
    topic: text('topic').notNull().default('General'),
    subtopic: text('subtopic').notNull().default(''),
    difficulty: text('difficulty', { enum: ['easy', 'medium', 'hard'] }).notNull().default('medium'),
    sortOrder: integer('sort_order').notNull().default(0),
    bankQuestionId: text('bank_question_id'),
  },
  (table) => [index('questions_test_sec_sort_idx').on(table.testId, table.sectionId, table.sortOrder)],
);

// 8. options
export const options = pgTable(
  'options',
  {
    id: text('id').primaryKey(),
    questionId: text('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    contentHtml: text('content_html').notNull(),
    isCorrect: boolean('is_correct').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('options_question_sort_idx').on(table.questionId, table.sortOrder)],
);

// 9. question_bank
export const questionBank = pgTable(
  'question_bank',
  {
    id: text('id').primaryKey(),
    type: text('type', {
      enum: [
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
      ],
    }).notNull(),
    promptHtml: text('prompt_html').notNull(),
    passageContent: text('passage_content'),
    optionsJson: text('options_json').notNull().default('[]'),
    correctAnswerJson: text('correct_answer_json').notNull().default('null'),
    explanationHtml: text('explanation_html').notNull().default(''),
    positiveMarks: doublePrecision('positive_marks').notNull().default(3),
    negativeMarks: doublePrecision('negative_marks').notNull().default(1),
    topic: text('topic').notNull().default('General'),
    subtopic: text('subtopic').notNull().default(''),
    difficulty: text('difficulty', { enum: ['easy', 'medium', 'hard'] }).notNull().default('medium'),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [index('qbank_topic_diff_idx').on(table.topic, table.difficulty)],
);

// 10. test_assignments
export const testAssignments = pgTable(
  'test_assignments',
  {
    id: text('id').primaryKey(),
    testId: text('test_id')
      .notNull()
      .references(() => tests.id, { onDelete: 'cascade' }),
    studentId: text('student_id').references(() => users.id, { onDelete: 'cascade' }),
    batchId: text('batch_id').references(() => batches.id, { onDelete: 'cascade' }),
    assignedBy: text('assigned_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [
    index('assignments_test_idx').on(table.testId),
    index('assignments_student_idx').on(table.studentId),
    index('assignments_batch_idx').on(table.batchId),
  ],
);

// 11. attempts
export const attempts = pgTable(
  'attempts',
  {
    id: text('id').primaryKey(),
    testId: text('test_id')
      .notNull()
      .references(() => tests.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sessionToken: text('session_token').notNull(),
    status: text('status', {
      enum: ['in_progress', 'paused', 'submitted', 'auto_submitted', 'force_submitted'],
    })
      .notNull()
      .default('in_progress'),
    startedAt: text('started_at').notNull(),
    submittedAt: text('submitted_at'),
    extraTimeSeconds: integer('extra_time_seconds').notNull().default(0),
    pausedAt: text('paused_at'),
    totalPausedSeconds: integer('total_paused_seconds').notNull().default(0),
    teacherNote: text('teacher_note').notNull().default(''),
    pendingCommandJson: text('pending_command_json'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [
    index('attempts_test_student_idx').on(table.testId, table.studentId),
    index('attempts_status_idx').on(table.status),
  ],
);

// 12. responses
export const responses = pgTable(
  'responses',
  {
    id: text('id').primaryKey(),
    attemptId: text('attempt_id')
      .notNull()
      .references(() => attempts.id, { onDelete: 'cascade' }),
    questionId: text('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    answerJson: text('answer_json'),
    isMarkedForReview: boolean('is_marked_for_review').notNull().default(false),
    isVisited: boolean('is_visited').notNull().default(true),
    timeSpentSeconds: integer('time_spent_seconds').notNull().default(0),
    manualMarksAwarded: doublePrecision('manual_marks_awarded'),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('responses_attempt_question_idx').on(table.attemptId, table.questionId)],
);

// 13. results
export const results = pgTable(
  'results',
  {
    id: text('id').primaryKey(),
    attemptId: text('attempt_id')
      .notNull()
      .references(() => attempts.id, { onDelete: 'cascade' }),
    testId: text('test_id')
      .notNull()
      .references(() => tests.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    totalScore: doublePrecision('total_score').notNull(),
    maxScore: doublePrecision('max_score').notNull(),
    accuracyPct: doublePrecision('accuracy_pct').notNull(),
    correctCount: integer('correct_count').notNull(),
    incorrectCount: integer('incorrect_count').notNull(),
    unattemptedCount: integer('unattempted_count').notNull(),
    sectionBreakdownJson: text('section_breakdown_json').notNull().default('[]'),
    topicBreakdownJson: text('topic_breakdown_json').notNull().default('[]'),
    rank: integer('rank'),
    percentile: doublePrecision('percentile'),
    needsManualGrading: boolean('needs_manual_grading').notNull().default(false),
    publishedAt: text('published_at'),
    computedAt: timestamp('computed_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('results_attempt_idx').on(table.attemptId),
    index('results_test_score_idx').on(table.testId, table.totalScore),
    index('results_student_idx').on(table.studentId),
  ],
);

// 14. attempt_live_state
export const attemptLiveState = pgTable(
  'attempt_live_state',
  {
    attemptId: text('attempt_id')
      .primaryKey()
      .references(() => attempts.id, { onDelete: 'cascade' }),
    testId: text('test_id')
      .notNull()
      .references(() => tests.id, { onDelete: 'cascade' }),
    studentId: text('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    currentQuestionId: text('current_question_id'),
    currentSectionId: text('current_section_id'),
    questionIndex: integer('question_index').notNull().default(0),
    answeredCount: integer('answered_count').notNull().default(0),
    markedCount: integer('marked_count').notNull().default(0),
    lastHeartbeatAt: text('last_heartbeat_at').notNull(),
    visibleState: text('visible_state', { enum: ['visible', 'hidden'] })
      .notNull()
      .default('visible'),
    tabSwitchCount: integer('tab_switch_count').notNull().default(0),
    fullscreenExitCount: integer('fullscreen_exit_count').notNull().default(0),
    warningsCount: integer('warnings_count').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [index('live_state_test_idx').on(table.testId)],
);

// 15. attempt_events
export const attemptEvents = pgTable(
  'attempt_events',
  {
    id: text('id').primaryKey(),
    attemptId: text('attempt_id')
      .notNull()
      .references(() => attempts.id, { onDelete: 'cascade' }),
    clientEventId: text('client_event_id'),
    type: text('type').notNull(),
    questionId: text('question_id'),
    metadataJson: text('metadata_json').notNull().default('{}'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [
    index('attempt_events_attempt_time_idx').on(table.attemptId, table.createdAt),
    uniqueIndex('attempt_events_client_id_idx').on(table.attemptId, table.clientEventId),
  ],
);

// 16. notifications
export const notifications = pgTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    link: text('link'),
    isRead: boolean('is_read').notNull().default(false),
    dedupKey: text('dedup_key'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [
    index('notifications_user_read_idx').on(table.userId, table.isRead, table.createdAt),
    uniqueIndex('notifications_dedup_idx').on(table.userId, table.dedupKey),
  ],
);

// 17. timetable_slots
export const timetableSlots = pgTable(
  'timetable_slots',
  {
    id: text('id').primaryKey(),
    batchId: text('batch_id')
      .notNull()
      .references(() => batches.id, { onDelete: 'cascade' }),
    subject: text('subject').notNull(),
    topic: text('topic').notNull().default(''),
    teacherName: text('teacher_name').notNull(),
    roomOrLink: text('room_or_link').notNull().default(''),
    dayOfWeek: integer('day_of_week').notNull(),
    specificDate: text('specific_date'),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    color: text('color').notNull().default('#6366f1'),
    isCancelled: boolean('is_cancelled').notNull().default(false),
    isRecurring: boolean('is_recurring').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [index('timetable_batch_day_idx').on(table.batchId, table.dayOfWeek)],
);

// 18. attendance_records
export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: text('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    batchId: text('batch_id')
      .notNull()
      .references(() => batches.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    subject: text('subject').notNull(),
    status: text('status', { enum: ['present', 'absent', 'late'] }).notNull(),
    markedBy: text('marked_by')
      .notNull()
      .references(() => users.id),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('attendance_student_date_sub_idx').on(table.studentId, table.date, table.subject),
    index('attendance_batch_date_idx').on(table.batchId, table.date),
  ],
);

// 19. study_materials
export const studyMaterials = pgTable(
  'study_materials',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    subject: text('subject').notNull(),
    topic: text('topic').notNull().default('General'),
    fileType: text('file_type').notNull(),
    r2Key: text('r2_key'),
    externalUrl: text('external_url'),
    fileSize: integer('file_size').notNull().default(0),
    batchId: text('batch_id').references(() => batches.id, { onDelete: 'set null' }),
    uploadedBy: text('uploaded_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [index('materials_subject_batch_idx').on(table.subject, table.batchId)],
);

// 20. announcements
export const announcements = pgTable('announcements', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  targetType: text('target_type', { enum: ['all', 'batch', 'student'] }).notNull().default('all'),
  targetBatchId: text('target_batch_id').references(() => batches.id, { onDelete: 'cascade' }),
  targetStudentId: text('target_student_id').references(() => users.id, { onDelete: 'cascade' }),
  createdBy: text('created_by')
    .notNull()
    .references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
});

// 21. doubts
export const doubts = pgTable(
  'doubts',
  {
    id: text('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    subject: text('subject').notNull(),
    topic: text('topic').notNull().default('General'),
    title: text('title').notNull(),
    questionText: text('question_text').notNull(),
    attachmentKey: text('attachment_key'),
    status: text('status', { enum: ['open', 'answered'] }).notNull().default('open'),
    replyText: text('reply_text'),
    repliedBy: text('replied_by').references(() => users.id),
    repliedAt: text('replied_at'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [index('doubts_student_status_idx').on(table.studentId, table.status)],
);

// 22. payments
export const payments = pgTable(
  'payments',
  {
    id: text('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    amount: doublePrecision('amount').notNull(),
    dueDate: text('due_date').notNull(),
    paidDate: text('paid_date'),
    status: text('status', { enum: ['pending', 'paid', 'overdue'] }).notNull().default('pending'),
    notes: text('notes').notNull().default(''),
    lastReminderAt: text('last_reminder_at'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [index('payments_student_status_idx').on(table.studentId, table.status)],
);

// 23. audit_logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    actorId: text('actor_id')
      .notNull()
      .references(() => users.id),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    detailsJson: text('details_json').notNull().default('{}'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [index('audit_logs_time_idx').on(table.createdAt)],
);

// 24. test_repository_files
export const testRepositoryFiles = pgTable(
  'test_repository_files',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    fileName: text('file_name').notNull(),
    fileType: text('file_type', { enum: ['docx', 'pdf'] }).notNull(),
    r2Key: text('r2_key').notNull(),
    fileSize: integer('file_size').notNull().default(0),
    category: text('category').notNull().default('Mixed'),
    questionCount: integer('question_count').notNull().default(0),
    uploadedBy: text('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [index('test_repo_type_idx').on(table.fileType, table.createdAt)],
);

// 25. guest_test_invites
export const guestTestInvites = pgTable(
  'guest_test_invites',
  {
    id: text('id').primaryKey(),
    testId: text('test_id')
      .notNull()
      .references(() => tests.id, { onDelete: 'cascade' }),
    guestUserId: text('guest_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    guestName: text('guest_name').notNull(),
    username: text('username').notNull(),
    passkey: text('passkey').notNull(),
    resultReleased: boolean('result_released').notNull().default(false),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull().defaultNow(),
  },
  (table) => [
    index('guest_invites_test_idx').on(table.testId),
    uniqueIndex('guest_invites_test_user_idx').on(table.testId, table.username),
  ],
);

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(studentProfiles, {
    fields: [users.id],
    references: [studentProfiles.userId],
  }),
  attempts: many(attempts),
  attendance: many(attendanceRecords),
  notifications: many(notifications),
}));

export const studentProfilesRelations = relations(studentProfiles, ({ one }) => ({
  user: one(users, {
    fields: [studentProfiles.userId],
    references: [users.id],
  }),
  batch: one(batches, {
    fields: [studentProfiles.batchId],
    references: [batches.id],
  }),
}));

export const testsRelations = relations(tests, ({ many }) => ({
  sections: many(sections),
  questions: many(questions),
  assignments: many(testAssignments),
}));

export const sectionsRelations = relations(sections, ({ one, many }) => ({
  test: one(tests, {
    fields: [sections.testId],
    references: [tests.id],
  }),
  questions: many(questions),
}));

export const questionsRelations = relations(questions, ({ one, many }) => ({
  test: one(tests, {
    fields: [questions.testId],
    references: [tests.id],
  }),
  section: one(sections, {
    fields: [questions.sectionId],
    references: [sections.id],
  }),
  options: many(options),
}));

export const optionsRelations = relations(options, ({ one }) => ({
  question: one(questions, {
    fields: [options.questionId],
    references: [questions.id],
  }),
}));
