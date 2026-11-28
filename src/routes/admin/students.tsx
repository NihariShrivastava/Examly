import { createFileRoute } from '@tanstack/react-router';
import { StudentsPage } from '../../features/students/StudentsPage';

export const Route = createFileRoute('/admin/students')({
  component: StudentsPage,
});
