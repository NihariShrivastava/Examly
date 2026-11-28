import { createFileRoute } from '@tanstack/react-router';
import { GuestPortalPage } from '../features/exam/GuestPortalPage';

export const Route = createFileRoute('/guest/$testId')({
  component: GuestPortalPage,
});
