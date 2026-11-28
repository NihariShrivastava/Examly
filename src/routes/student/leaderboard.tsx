import { createFileRoute } from '@tanstack/react-router';
import { LeaderboardPage } from '../../features/community/LeaderboardPage';

export const Route = createFileRoute('/student/leaderboard')({
  component: LeaderboardPage,
});
