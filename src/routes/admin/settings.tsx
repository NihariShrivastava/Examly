import { createFileRoute } from '@tanstack/react-router';
import { AdminSettingsPage } from '../../features/community/AdminSettingsPage';

export const Route = createFileRoute('/admin/settings')({
  component: AdminSettingsPage,
});
