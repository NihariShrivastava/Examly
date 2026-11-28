import { createFileRoute } from '@tanstack/react-router';
import { AdminDashboardPage } from '../../features/dashboard/AdminDashboardPage';

export const Route = createFileRoute('/admin/')({
  component: AdminDashboardPage,
});
