import { createFileRoute } from '@tanstack/react-router';
import { StudentDoubtsPage } from '../../features/community/StudentDoubtsPage';

export const Route = createFileRoute('/student/doubts')({
  component: StudentDoubtsPage,
});
