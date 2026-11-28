import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { Bell, CheckCheck, Circle, ExternalLink } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Skeleton, EmptyState, ErrorState } from '../../components/ui/Primitives';
import { cn } from '../../lib/utils';

export function NotificationsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.notifications.list,
    queryFn: () => apiFetch<{ notifications: any[]; unreadCount: number }>('/api/notifications'),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' }),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: queryKeys.notifications.list });
      const prev = qc.getQueryData<any>(queryKeys.notifications.list);
      if (prev) {
        qc.setQueryData(queryKeys.notifications.list, {
          ...prev,
          unreadCount: Math.max(0, prev.unreadCount - 1),
          notifications: prev.notifications.map((n: any) => (n.id === id ? { ...n, isRead: true } : n)),
        });
      }
      return { prev };
    },
    onError: (_, __, ctx) => {
      if (ctx?.prev) qc.setQueryData(queryKeys.notifications.list, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: queryKeys.notifications.list }),
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiFetch('/api/notifications/read-all', { method: 'POST' }),
    onSuccess: () => {
      toast.success('All notifications marked as read');
      qc.invalidateQueries({ queryKey: queryKeys.notifications.list });
    },
  });

  const notifications = data?.notifications ?? [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">Notifications</h1>
          <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">
            {data?.unreadCount ?? 0} unread alerts and reminders
          </p>
        </div>
        {(data?.unreadCount ?? 0) > 0 && (
          <Button size="sm" variant="ghost" loading={markAllMutation.isPending} onClick={() => markAllMutation.mutate()}>
            <CheckCheck className="h-4 w-4 mr-1.5" /> Mark All Read
          </Button>
        )}
      </div>

      {isError ? (
        <ErrorState onRetry={refetch} />
      ) : isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-2xl" />)}
        </div>
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-8 w-8" />}
          title="You're all caught up"
          description="Upcoming test reminders, results, and announcements will appear here"
        />
      ) : (
        <div className="space-y-2.5">
          {notifications.map((n: any) => (
            <Card
              key={n.id}
              onClick={() => {
                if (!n.isRead) markReadMutation.mutate(n.id);
                if (n.link) navigate({ to: n.link });
              }}
              className={cn(
                'p-4 flex items-start gap-3 cursor-pointer transition-all hover:shadow-md',
                !n.isRead && 'border-indigo-500/40 bg-indigo-500/5',
              )}
            >
              <div className="mt-1">
                <Circle
                  className={cn(
                    'h-2.5 w-2.5',
                    n.isRead ? 'text-transparent' : 'fill-indigo-500 text-indigo-500',
                  )}
                />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h3 className={cn('text-sm', n.isRead ? 'font-medium' : 'font-semibold text-[var(--color-text-primary)]')}>
                    {n.title}
                  </h3>
                  <span className="text-xs text-[var(--color-text-muted)] flex-shrink-0">
                    {n.createdAt ? formatDistanceToNow(new Date(n.createdAt), { addSuffix: true }) : ''}
                  </span>
                </div>
                <p className="text-xs text-[var(--color-text-secondary)] mt-1">{n.body}</p>
              </div>
              {n.link && <ExternalLink className="h-4 w-4 text-[var(--color-text-muted)] flex-shrink-0 mt-1" />}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
