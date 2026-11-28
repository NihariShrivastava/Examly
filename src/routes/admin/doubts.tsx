import { createFileRoute } from '@tanstack/react-router';
import { DoubtsPage } from '../../features/community/DoubtsPage';

export const Route = createFileRoute('/admin/doubts')({
  component: DoubtsPage,
});
