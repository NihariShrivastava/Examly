import { createFileRoute } from '@tanstack/react-router';
import { StudentMaterialsPage } from '../../features/materials/StudentMaterialsPage';

export const Route = createFileRoute('/student/materials')({
  component: StudentMaterialsPage,
});
