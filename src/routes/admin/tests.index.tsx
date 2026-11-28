import { createFileRoute } from '@tanstack/react-router';
import { TestsListPage } from '../../features/tests/TestsListPage';

export const Route = createFileRoute('/admin/tests/')({
  component: TestsListPage,
});
