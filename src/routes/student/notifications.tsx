import { createFileRoute } from '@tanstack/react-router';
import { NotificationsPage } from '../../features/community/NotificationsPage';

export const Route = createFileRoute('/student/notifications')({
  component: NotificationsPage,
});
