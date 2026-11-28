import { createFileRoute } from '@tanstack/react-router';
import { StudentTestsPage } from '../../features/tests/StudentTestsPage';

export const Route = createFileRoute('/student/tests/')({
  component: StudentTestsPage,
});
