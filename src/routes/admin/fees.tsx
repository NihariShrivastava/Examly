import { createFileRoute } from '@tanstack/react-router';
import { FeesPage } from '../../features/community/FeesPage';

export const Route = createFileRoute('/admin/fees')({
  component: FeesPage,
});
