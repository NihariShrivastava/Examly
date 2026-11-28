import { createFileRoute } from '@tanstack/react-router';
import { AssignPage } from '../../features/tests/AssignPage';

export const Route = createFileRoute('/admin/assign')({
  component: AssignPage,
});
