import { createFileRoute } from '@tanstack/react-router';
import { AdminResultsPage } from '../../features/results/AdminResultsPage';

export const Route = createFileRoute('/admin/results')({
  component: AdminResultsPage,
});
