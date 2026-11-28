import { createFileRoute } from '@tanstack/react-router';
import { AdminAttendancePage } from '../../features/attendance/AdminAttendancePage';

export const Route = createFileRoute('/admin/attendance')({
  component: AdminAttendancePage,
});
