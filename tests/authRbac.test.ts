import { describe, it, expect } from 'vitest';
import { toStudentQuestionDTO } from '../shared/dto.ts';

describe('Student Security & DTO Boundary', () => {
  it('strips correctAnswerJson, explanationHtml, and option isCorrect from student DTO', () => {
    const rawFromDb = {
      id: 'q100',
      sectionId: 'sec1',
      passageGroupId: null,
      passageContent: null,
      type: 'MCQ_SINGLE' as const,
      promptHtml: '<p>Solve x + 2 = 5</p>',
      positiveMarks: 3,
      negativeMarks: 1,
      topic: 'Algebra',
      subtopic: 'Linear Equations',
      difficulty: 'easy',
      sortOrder: 0,
      correctAnswerJson: JSON.stringify('opt-2'),
      explanationHtml: '<p>x = 3</p>',
      options: [
        { id: 'opt-1', label: 'A', contentHtml: '2', sortOrder: 0, isCorrect: false },
        { id: 'opt-2', label: 'B', contentHtml: '3', sortOrder: 1, isCorrect: true },
      ],
    };

    const dto = toStudentQuestionDTO(rawFromDb as any) as unknown as Record<string, unknown>;
    expect(dto.correctAnswerJson).toBeUndefined();
    expect(dto.explanationHtml).toBeUndefined();
    const opts = dto.options as Array<Record<string, unknown>>;
    expect(opts).toHaveLength(2);
    expect(opts[0].isCorrect).toBeUndefined();
    expect(opts[1].isCorrect).toBeUndefined();
    expect(dto.positiveMarks).toBe(3);
    expect(dto.negativeMarks).toBe(1);
  });
});
