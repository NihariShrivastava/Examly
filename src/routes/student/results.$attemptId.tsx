import { createFileRoute } from '@tanstack/react-router';
import { ResultPage } from '../../features/exam/ResultPage';

export const Route = createFileRoute('/student/results/$attemptId')({
  component: ResultPage,
});
