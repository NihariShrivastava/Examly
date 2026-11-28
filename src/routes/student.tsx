import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { AppShell } from '../components/layout/AppShell';
import { getAccessToken } from '../lib/api';

export const Route = createFileRoute('/student')({
  beforeLoad: async () => {
    const token = getAccessToken();
    if (!token) {
      throw redirect({ to: '/login' });
    }
  },
  component: StudentLayout,
});

function StudentLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
