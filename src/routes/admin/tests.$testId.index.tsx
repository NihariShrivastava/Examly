import { createFileRoute } from '@tanstack/react-router';
import { TestBuilderPage } from '../../features/tests/TestBuilderPage';

export const Route = createFileRoute('/admin/tests/$testId/')({
  component: TestBuilderPage,
});
