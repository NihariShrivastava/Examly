import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Activity, Monitor, ArrowRight, Users } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Skeleton, EmptyState } from '../../components/ui/Primitives';

export function LiveMonitorIndexPage() {
  const navigate = useNavigate();

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.analytics.adminOverview(),
    queryFn: () => apiFetch<{ runningTests: any[] }>('/api/analytics/admin-overview'),
    refetchInterval: 5000,
  });

  const { data: testsData } = useQuery({
    queryKey: queryKeys.tests.list({}),
    queryFn: () => apiFetch<{ tests: any[] }>('/api/tests?page=1&limit=50'),
  });

  const runningTests = data?.runningTests ?? [];
  const allTests = testsData?.tests ?? [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-3">
        <div className="h-3 w-3 rounded-full bg-green-500 animate-pulse" />
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">Live Test Monitor</h1>
          <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">
            Monitor active attempts, tab switches, and send live messages to students
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}
        </div>
      ) : runningTests.length > 0 ? (
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider">
            Currently Active Tests
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {runningTests.map((t) => (
              <Card
                key={t.id}
                className="p-5 hover:shadow-lg transition-shadow cursor-pointer border-indigo-500/30"
                onClick={() => navigate({ to: '/admin/tests/$testId/live', params: { testId: t.id } })}
              >
                <div className="flex items-start justify-between">
                  <div>
                    <Badge variant="success" className="mb-2">
                      <Activity className="h-3 w-3 mr-1" /> Live
                    </Badge>
                    <h3 className="font-semibold text-[var(--color-text-primary)]">{t.title}</h3>
                    <p className="text-xs text-[var(--color-text-secondary)] mt-1">
                      <Users className="h-3.5 w-3.5 inline mr-1" />
                      {t.activeCount} active students
                    </p>
                  </div>
                  <Button size="sm">
                    Open Monitor <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      ) : (
        <EmptyState
          icon={<Monitor className="h-8 w-8" />}
          title="No tests currently live"
          description="Select any published test below to inspect live or past attempt telemetry"
        />
      )}

      {allTests.length > 0 && (
        <div className="space-y-3 pt-4">
          <h2 className="text-sm font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider">
            All Tests
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {allTests.map((t: any) => (
              <Card
                key={t.id}
                className="p-4 flex items-center justify-between cursor-pointer hover:bg-[var(--color-surface-elevated)] transition-colors"
                onClick={() => navigate({ to: '/admin/tests/$testId/live', params: { testId: t.id } })}
              >
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">{t.title}</div>
                  <div className="text-xs text-[var(--color-text-muted)]">{t.category}</div>
                </div>
                <ArrowRight className="h-4 w-4 text-[var(--color-text-secondary)] flex-shrink-0" />
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
