import type { QuestionType } from './constants.ts';

export interface ScoringQuestion {
  id: string;
  sectionId: string;
  sectionTitle?: string;
  type: QuestionType;
  positiveMarks: number;
  negativeMarks: number;
  correctAnswerJson: string;
  topic: string;
  options?: Array<{ id: string; label: string; isCorrect: boolean }>;
}

export interface ScoringResponse {
  questionId: string;
  answerJson: string | null;
  timeSpentSeconds: number;
  manualMarksAwarded?: number | null;
}

export interface QuestionEvaluation {
  questionId: string;
  status: 'correct' | 'incorrect' | 'partial' | 'unattempted' | 'pending_manual';
  marksAwarded: number;
  maxMarks: number;
}

export interface SectionScoreBreakdown {
  sectionId: string;
  sectionTitle: string;
  score: number;
  maxScore: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  timeSpentSeconds: number;
}

export interface TopicScoreBreakdown {
  topic: string;
  correct: number;
  incorrect: number;
  unattempted: number;
  accuracyPct: number;
  score: number;
  maxScore: number;
}

export interface AttemptScoreSummary {
  totalScore: number;
  maxScore: number;
  accuracyPct: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
  needsManualGrading: boolean;
  evaluations: QuestionEvaluation[];
  sectionBreakdown: SectionScoreBreakdown[];
  topicBreakdown: TopicScoreBreakdown[];
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeString(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim().toLowerCase().replace(/\s+/g, ' ');
}

function isBlankAnswer(answer: unknown): boolean {
  if (answer === null || answer === undefined) return true;
  if (typeof answer === 'string') return answer.trim().length === 0;
  if (Array.isArray(answer)) return answer.length === 0;
  if (typeof answer === 'object') return Object.keys(answer as Record<string, unknown>).length === 0;
  return false;
}

export function evaluateQuestion(
  question: ScoringQuestion,
  response?: ScoringResponse,
): QuestionEvaluation {
  const maxMarks = question.positiveMarks;
  const parsedAnswer = response ? safeParseJson<unknown>(response.answerJson, null) : null;

  if (isBlankAnswer(parsedAnswer)) {
    return {
      questionId: question.id,
      status: 'unattempted',
      marksAwarded: 0,
      maxMarks,
    };
  }

  // Long answer is manually graded by teacher
  if (question.type === 'long_answer') {
    if (response?.manualMarksAwarded !== null && response?.manualMarksAwarded !== undefined) {
      const awarded = response.manualMarksAwarded;
      return {
        questionId: question.id,
        status: awarded > 0 ? (awarded >= maxMarks ? 'correct' : 'partial') : 'incorrect',
        marksAwarded: awarded,
        maxMarks,
      };
    }
    return {
      questionId: question.id,
      status: 'pending_manual',
      marksAwarded: 0,
      maxMarks,
    };
  }

  const expectedRaw = safeParseJson<unknown>(question.correctAnswerJson, null);

  // Single choice (mcq_single, true_false, rc_passage, dilr_set when options exist)
  if (
    question.type === 'mcq_single' ||
    question.type === 'true_false' ||
    ((question.type === 'rc_passage' || question.type === 'dilr_set') &&
      question.options &&
      question.options.length > 0)
  ) {
    const correctOptionIds = (question.options ?? []).filter((o) => o.isCorrect).map((o) => o.id);
    const correctLabels = (question.options ?? []).filter((o) => o.isCorrect).map((o) => o.label.toUpperCase());
    const studentVal = String(parsedAnswer).trim();

    const isRight =
      correctOptionIds.includes(studentVal) ||
      correctLabels.includes(studentVal.toUpperCase()) ||
      (typeof expectedRaw === 'string' && normalizeString(expectedRaw) === normalizeString(studentVal));

    return {
      questionId: question.id,
      status: isRight ? 'correct' : 'incorrect',
      marksAwarded: isRight ? question.positiveMarks : -question.negativeMarks,
      maxMarks,
    };
  }

  // Multiple Select (partial marking: proportional if subset of correct with 0 wrong, else -negativeMarks)
  if (question.type === 'mcq_multi') {
    const selected = Array.isArray(parsedAnswer)
      ? parsedAnswer.map((v) => String(v).trim()).filter(Boolean)
      : [String(parsedAnswer).trim()];
    const correctIds = (question.options ?? []).filter((o) => o.isCorrect).map((o) => o.id);
    const expectedList = Array.isArray(expectedRaw)
      ? expectedRaw.map((v) => String(v).trim())
      : correctIds;
    const expectedSet = new Set(expectedList);

    if (expectedSet.size === 0) {
      return { questionId: question.id, status: 'unattempted', marksAwarded: 0, maxMarks };
    }

    const wrongCount = selected.filter((id) => !expectedSet.has(id)).length;
    if (wrongCount > 0) {
      return {
        questionId: question.id,
        status: 'incorrect',
        marksAwarded: -question.negativeMarks,
        maxMarks,
      };
    }

    const correctSelected = new Set(selected.filter((id) => expectedSet.has(id))).size;
    if (correctSelected === expectedSet.size) {
      return {
        questionId: question.id,
        status: 'correct',
        marksAwarded: question.positiveMarks,
        maxMarks,
      };
    }

    // Partial credit proportional to correct picks when no wrong options chosen
    const partial = Number(((question.positiveMarks * correctSelected) / expectedSet.size).toFixed(2));
    return {
      questionId: question.id,
      status: 'partial',
      marksAwarded: partial,
      maxMarks,
    };
  }

  // Match the following (object map { left: right })
  if (question.type === 'match_following') {
    const studentMap = (typeof parsedAnswer === 'object' && parsedAnswer !== null ? parsedAnswer : {}) as Record<string, string>;
    const expectedMap = (typeof expectedRaw === 'object' && expectedRaw !== null ? expectedRaw : {}) as Record<string, string>;
    const keys = Object.keys(expectedMap);
    if (keys.length === 0) {
      return { questionId: question.id, status: 'unattempted', marksAwarded: 0, maxMarks };
    }
    let matched = 0;
    for (const k of keys) {
      if (normalizeString(studentMap[k]) === normalizeString(expectedMap[k])) {
        matched++;
      }
    }
    if (matched === keys.length) {
      return { questionId: question.id, status: 'correct', marksAwarded: question.positiveMarks, maxMarks };
    }
    return {
      questionId: question.id,
      status: 'incorrect',
      marksAwarded: -question.negativeMarks,
      maxMarks,
    };
  }

  // TITA / Short answer / Fill in the blank / Para jumble (supports array of accepted answers or numeric tolerance)
  const studentNorm = normalizeString(parsedAnswer);
  const acceptedList = Array.isArray(expectedRaw) ? expectedRaw : [expectedRaw];
  const isRight = acceptedList.some((candidate) => {
    const candStr = normalizeString(candidate);
    if (!candStr) return false;
    if (candStr === studentNorm) return true;
    const sNum = Number(studentNorm);
    const cNum = Number(candStr);
    if (!Number.isNaN(sNum) && !Number.isNaN(cNum) && studentNorm !== '' && candStr !== '') {
      return Math.abs(sNum - cNum) < 1e-6;
    }
    return false;
  });

  return {
    questionId: question.id,
    status: isRight ? 'correct' : 'incorrect',
    marksAwarded: isRight ? question.positiveMarks : question.negativeMarks > 0 ? -question.negativeMarks : 0,
    maxMarks,
  };
}

export function scoreAttempt(
  questions: ScoringQuestion[],
  responses: ScoringResponse[],
): AttemptScoreSummary {
  const responseMap = new Map<string, ScoringResponse>();
  for (const r of responses) {
    responseMap.set(r.questionId, r);
  }

  let totalScore = 0;
  let maxScore = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unattemptedCount = 0;
  let needsManualGrading = false;

  const sectionMap = new Map<string, SectionScoreBreakdown>();
  const topicMap = new Map<string, TopicScoreBreakdown>();
  const evaluations: QuestionEvaluation[] = [];

  for (const q of questions) {
    const resp = responseMap.get(q.id);
    const ev = evaluateQuestion(q, resp);
    evaluations.push(ev);

    maxScore += q.positiveMarks;
    totalScore += ev.marksAwarded;

    if (ev.status === 'correct' || ev.status === 'partial') {
      correctCount++;
    } else if (ev.status === 'incorrect') {
      incorrectCount++;
    } else if (ev.status === 'pending_manual') {
      needsManualGrading = true;
    } else {
      unattemptedCount++;
    }

    const secId = q.sectionId;
    const sec = sectionMap.get(secId) ?? {
      sectionId: secId,
      sectionTitle: q.sectionTitle ?? 'Section',
      score: 0,
      maxScore: 0,
      correct: 0,
      incorrect: 0,
      unattempted: 0,
      timeSpentSeconds: 0,
    };
    sec.score = Number((sec.score + ev.marksAwarded).toFixed(2));
    sec.maxScore = Number((sec.maxScore + q.positiveMarks).toFixed(2));
    sec.timeSpentSeconds += resp?.timeSpentSeconds ?? 0;
    if (ev.status === 'correct' || ev.status === 'partial') sec.correct++;
    else if (ev.status === 'incorrect') sec.incorrect++;
    else if (ev.status === 'unattempted') sec.unattempted++;
    sectionMap.set(secId, sec);

    const topicName = q.topic || 'General';
    const top = topicMap.get(topicName) ?? {
      topic: topicName,
      correct: 0,
      incorrect: 0,
      unattempted: 0,
      accuracyPct: 0,
      score: 0,
      maxScore: 0,
    };
    top.score = Number((top.score + ev.marksAwarded).toFixed(2));
    top.maxScore = Number((top.maxScore + q.positiveMarks).toFixed(2));
    if (ev.status === 'correct' || ev.status === 'partial') top.correct++;
    else if (ev.status === 'incorrect') top.incorrect++;
    else if (ev.status === 'unattempted') top.unattempted++;
    topicMap.set(topicName, top);
  }

  const attempted = correctCount + incorrectCount;
  const accuracyPct = attempted > 0 ? Number(((correctCount / attempted) * 100).toFixed(1)) : 0;

  const topicBreakdown = Array.from(topicMap.values()).map((t) => {
    const tAttempted = t.correct + t.incorrect;
    return {
      ...t,
      accuracyPct: tAttempted > 0 ? Number(((t.correct / tAttempted) * 100).toFixed(1)) : 0,
    };
  });

  return {
    totalScore: Number(totalScore.toFixed(2)),
    maxScore: Number(maxScore.toFixed(2)),
    accuracyPct,
    correctCount,
    incorrectCount,
    unattemptedCount,
    needsManualGrading,
    evaluations,
    sectionBreakdown: Array.from(sectionMap.values()),
    topicBreakdown,
  };
}
