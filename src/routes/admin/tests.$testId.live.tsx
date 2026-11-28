import { createFileRoute } from '@tanstack/react-router';
import { LiveMonitorPage } from '../../features/live/LiveMonitorPage';

export const Route = createFileRoute('/admin/tests/$testId/live')({
  component: LiveMonitorPage,
});
