import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { AppShell } from '../components/layout/AppShell';
import { getAccessToken } from '../lib/api';

export const Route = createFileRoute('/admin')({
  beforeLoad: async ({ context }) => {
    const token = getAccessToken();
    if (!token) {
      throw redirect({ to: '/login' });
    }
    // Role check happens inside AppShell/AuthProvider
  },
  component: AdminLayout,
});

function AdminLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
