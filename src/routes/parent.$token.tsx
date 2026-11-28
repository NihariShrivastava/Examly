import { createFileRoute } from '@tanstack/react-router';
import { ParentPage } from '../features/auth/ParentPage';

export const Route = createFileRoute('/parent/$token')({
  component: ParentPage,
});
