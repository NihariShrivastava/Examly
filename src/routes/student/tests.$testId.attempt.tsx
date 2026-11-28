import { createFileRoute } from '@tanstack/react-router';
import { ExamPage } from '../../features/exam/ExamPage';

export const Route = createFileRoute('/student/tests/$testId/attempt')({
  component: ExamPage,
});
