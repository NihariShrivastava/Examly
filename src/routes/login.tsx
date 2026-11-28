import { createFileRoute, redirect } from '@tanstack/react-router';
import { LoginPage } from '../features/auth/LoginPage';
import { getAccessToken } from '../lib/api';

export const Route = createFileRoute('/login')({
  beforeLoad: () => {
    // If already logged in, don't show login page
    // Let AuthProvider handle role-based redirect
    const token = getAccessToken();
    if (token) {
      // We'll still show login; AuthProvider will redirect if needed
    }
  },
  component: LoginPage,
});
