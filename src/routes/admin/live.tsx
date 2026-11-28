import { createFileRoute } from '@tanstack/react-router';
import { LiveMonitorIndexPage } from '../../features/live/LiveMonitorIndexPage';

export const Route = createFileRoute('/admin/live')({
  component: LiveMonitorIndexPage,
});
