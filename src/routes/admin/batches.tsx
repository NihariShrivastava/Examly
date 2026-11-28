import { createFileRoute } from '@tanstack/react-router';
import { BatchesPage } from '../../features/students/BatchesPage';

export const Route = createFileRoute('/admin/batches')({
  component: BatchesPage,
});
