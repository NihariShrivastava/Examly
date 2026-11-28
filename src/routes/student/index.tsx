import { createFileRoute } from '@tanstack/react-router';
import { StudentDashboardPage } from '../../features/dashboard/StudentDashboardPage';

export const Route = createFileRoute('/student/')({
  component: StudentDashboardPage,
});
