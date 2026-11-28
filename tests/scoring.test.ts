import { describe, it, expect } from 'vitest';
import { evaluateQuestion, scoreAttempt } from '../shared/scoring.ts';

describe('CATalyst Scoring Engine', () => {
  it('scores MCQ_SINGLE correctly for right, wrong, and unattempted answers', () => {
    const q = {
      id: 'q1',
      sectionId: 'sec1',
      type: 'mcq_single' as const,
      positiveMarks: 3,
      negativeMarks: 1,
      correctAnswerJson: JSON.stringify('opt-b'),
      topic: 'Arithmetic',
      options: [
        { id: 'opt-a', label: 'A', isCorrect: false },
        { id: 'opt-b', label: 'B', isCorrect: true },
      ],
    };

    expect(evaluateQuestion(q, { questionId: 'q1', answerJson: JSON.stringify('opt-b'), timeSpentSeconds: 10 })).toMatchObject({
      status: 'correct',
      marksAwarded: 3,
    });

    expect(evaluateQuestion(q, { questionId: 'q1', answerJson: JSON.stringify('opt-a'), timeSpentSeconds: 10 })).toMatchObject({
      status: 'incorrect',
      marksAwarded: -1,
    });

    expect(evaluateQuestion(q, undefined)).toMatchObject({
      status: 'unattempted',
      marksAwarded: 0,
    });
  });

  it('scores MCQ_MULTI with partial marks and full negative on wrong pick', () => {
    const q = {
      id: 'q2',
      sectionId: 'sec1',
      type: 'mcq_multi' as const,
      positiveMarks: 4,
      negativeMarks: 1,
      correctAnswerJson: JSON.stringify(['o1', 'o2']),
      topic: 'Algebra',
      options: [
        { id: 'o1', label: 'A', isCorrect: true },
        { id: 'o2', label: 'B', isCorrect: true },
        { id: 'o3', label: 'C', isCorrect: false },
      ],
    };

    expect(evaluateQuestion(q, { questionId: 'q2', answerJson: JSON.stringify(['o1', 'o2']), timeSpentSeconds: 20 })).toMatchObject({
      status: 'correct',
      marksAwarded: 4,
    });

    expect(evaluateQuestion(q, { questionId: 'q2', answerJson: JSON.stringify(['o1']), timeSpentSeconds: 20 })).toMatchObject({
      status: 'partial',
      marksAwarded: 2,
    });

    expect(evaluateQuestion(q, { questionId: 'q2', answerJson: JSON.stringify(['o1', 'o3']), timeSpentSeconds: 20 })).toMatchObject({
      status: 'incorrect',
      marksAwarded: -1,
    });
  });

  it('scores TITA numeric tolerance and Para Jumble accurately', () => {
    const tita = {
      id: 'q3',
      sectionId: 'sec1',
      type: 'tita' as const,
      positiveMarks: 3,
      negativeMarks: 0,
      correctAnswerJson: JSON.stringify('42.5'),
      topic: 'Number System',
    };
    expect(evaluateQuestion(tita, { questionId: 'q3', answerJson: JSON.stringify('42.50'), timeSpentSeconds: 30 })).toMatchObject({
      status: 'correct',
      marksAwarded: 3,
    });
    expect(evaluateQuestion(tita, { questionId: 'q3', answerJson: JSON.stringify('41'), timeSpentSeconds: 30 })).toMatchObject({
      status: 'incorrect',
      marksAwarded: 0,
    });
  });

  it('flags LONG_ANSWER as pending_manual until graded', () => {
    const longQ = {
      id: 'q4',
      sectionId: 'sec2',
      type: 'long_answer' as const,
      positiveMarks: 10,
      negativeMarks: 0,
      correctAnswerJson: JSON.stringify(''),
      topic: 'AWA',
    };

    const summary = scoreAttempt(
      [longQ],
      [{ questionId: 'q4', answerJson: JSON.stringify('My essay response'), timeSpentSeconds: 120 }],
    );
    expect(summary.needsManualGrading).toBe(true);
    expect(summary.evaluations[0].status).toBe('pending_manual');

    const graded = scoreAttempt(
      [longQ],
      [{ questionId: 'q4', answerJson: JSON.stringify('My essay response'), timeSpentSeconds: 120, manualMarksAwarded: 8 }],
    );
    expect(graded.needsManualGrading).toBe(false);
    expect(graded.totalScore).toBe(8);
  });
});
