import type { QuestionType } from './constants.ts';

export interface StudentOptionDTO {
  id: string;
  label: string;
  contentHtml: string;
  sortOrder: number;
  // Note: isCorrect is NEVER included in StudentOptionDTO
}

export interface StudentQuestionDTO {
  id: string;
  sectionId: string;
  passageGroupId: string | null;
  passageContent: string | null;
  type: QuestionType;
  promptHtml: string;
  positiveMarks: number;
  negativeMarks: number;
  topic: string;
  subtopic: string;
  difficulty: string;
  sortOrder: number;
  options: StudentOptionDTO[];
  // Note: correctAnswerJson and explanationHtml are NEVER included before test completion & release
}

export interface StudentReviewQuestionDTO extends StudentQuestionDTO {
  correctAnswer: unknown;
  explanationHtml: string;
  correctOptionIds: string[];
  studentAnswer: unknown;
  marksAwarded: number;
  timeSpentSeconds: number;
}

/**
 * Strips all answer keys, option correctness flags, and explanations from a question
 * before returning it to a student before/during a test.
 */
export function toStudentQuestionDTO(raw: {
  id: string;
  sectionId: string;
  passageGroupId: string | null;
  passageContent: string | null;
  type: QuestionType;
  promptHtml: string;
  positiveMarks: number;
  negativeMarks: number;
  topic: string;
  subtopic: string;
  difficulty: string;
  sortOrder: number;
  options: Array<{ id: string; label: string; contentHtml: string; sortOrder: number }>;
}): StudentQuestionDTO {
  return {
    id: raw.id,
    sectionId: raw.sectionId,
    passageGroupId: raw.passageGroupId,
    passageContent: raw.passageContent,
    type: raw.type,
    promptHtml: raw.promptHtml,
    positiveMarks: raw.positiveMarks,
    negativeMarks: raw.negativeMarks,
    topic: raw.topic,
    subtopic: raw.subtopic,
    difficulty: raw.difficulty,
    sortOrder: raw.sortOrder,
    options: raw.options.map((o) => ({
      id: o.id,
      label: o.label,
      contentHtml: o.contentHtml,
      sortOrder: o.sortOrder,
    })),
  };
}
