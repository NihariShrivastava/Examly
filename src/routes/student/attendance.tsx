import { createFileRoute } from '@tanstack/react-router';
import { StudentAttendancePage } from '../../features/attendance/StudentAttendancePage';

export const Route = createFileRoute('/student/attendance')({
  component: StudentAttendancePage,
});
