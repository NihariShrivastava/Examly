import { createFileRoute, redirect } from '@tanstack/react-router';
import { getAccessToken } from '../lib/api';

export const Route = createFileRoute('/')({
  beforeLoad: () => {
    // If we have a token, let auth provider determine role; otherwise go to login
    const token = getAccessToken();
    if (!token) {
      throw redirect({ to: '/login' });
    }
    // Role-based redirect happens in auth layout routes
    throw redirect({ to: '/login' });
  },
  component: () => null,
});
