import { createFileRoute } from '@tanstack/react-router';
import { ExamPage } from '../features/exam/ExamPage';

export const Route = createFileRoute('/guest/$testId_/attempt')({
  component: GuestAttemptRoute,
});

function GuestAttemptRoute() {
  const { testId } = Route.useParams();
  return <ExamPage guestTestId={testId} />;
}
