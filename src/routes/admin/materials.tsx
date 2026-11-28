import { createFileRoute } from '@tanstack/react-router';
import { MaterialsAdminPage } from '../../features/materials/MaterialsAdminPage';

export const Route = createFileRoute('/admin/materials')({
  component: MaterialsAdminPage,
});
