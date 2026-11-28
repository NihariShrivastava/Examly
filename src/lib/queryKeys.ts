export const queryKeys = {
  auth: {
    me: ['auth', 'me'] as const,
  },
  batches: {
    all: ['batches'] as const,
    list: () => ['batches'] as const,
  },
  students: {
    all: ['students'] as const,
    list: (filters: Record<string, unknown>) => ['students', 'list', filters] as const,
  },
  tests: {
    all: ['tests'] as const,
    list: (filters?: Record<string, unknown>) => ['tests', 'list', filters ?? {}] as const,
    detail: (id: string) => ['tests', 'detail', id] as const,
    assignments: (id: string) => ['tests', 'assignments', id] as const,
    results: (id: string) => ['tests', 'results', id] as const,
  },
  questionBank: {
    list: (filters: Record<string, unknown>) => ['question-bank', filters] as const,
  },
  studentTests: {
    all: ['student-tests'] as const,
    list: () => ['student-tests'] as const,
  },
  attempts: {
    detail: (id: string) => ['attempts', 'detail', id] as const,
    result: (id: string) => ['attempts', 'result', id] as const,
  },
  liveMonitor: {
    snapshot: (testId: string) => ['live-monitor', 'snapshot', testId] as const,
    events: (attemptId: string) => ['live-monitor', 'events', attemptId] as const,
  },
  timetable: {
    all: ['timetable'] as const,
    list: (filters?: Record<string, unknown> | string) => ['timetable', filters ?? 'all'] as const,
  },
  attendance: {
    list: (filters: Record<string, unknown>) => ['attendance', 'list', filters] as const,
    reports: (batchId?: string) => ['attendance', 'reports', batchId ?? 'all'] as const,
  },
  materials: {
    all: ['materials'] as const,
    list: (filters: Record<string, unknown>) => ['materials', filters] as const,
  },
  notifications: {
    list: ['notifications'] as const,
  },
  announcements: {
    list: ['announcements'] as const,
  },
  doubts: {
    all: ['doubts'] as const,
    list: () => ['doubts'] as const,
  },
  fees: {
    list: (status?: string) => ['fees', status ?? 'all'] as const,
  },
  analytics: {
    adminOverview: (filters?: { batchId?: string; testId?: string }) =>
      ['analytics', 'admin-overview', filters ?? {}] as const,
    studentOverview: ['analytics', 'student-overview'] as const,
    leaderboard: (filters: Record<string, unknown>) => ['analytics', 'leaderboard', filters] as const,
  },
  auditLogs: {
    list: ['audit-logs'] as const,
  },
};
