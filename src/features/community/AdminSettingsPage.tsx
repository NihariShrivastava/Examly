import { useState, useEffect } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Shield, FileText, Clock, User, Save } from 'lucide-react';
import { format } from 'date-fns';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Input, Skeleton } from '../../components/ui/Primitives';

export function AdminSettingsPage() {
  const { user, refreshUser } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [email, setEmail] = useState(user?.email || '');

  useEffect(() => {
    if (user) {
      setFullName(user.fullName || '');
      setEmail(user.email || '');
    }
  }, [user]);

  const { data: auditData, isLoading: auditLoading } = useQuery({
    queryKey: queryKeys.auditLogs.list,
    queryFn: () => apiFetch<{ logs: any[] }>('/api/audit-logs?limit=100'),
  });

  const updateProfileMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName: fullName.trim(), email: email.trim() }),
      }),
    onSuccess: async () => {
      await refreshUser();
      toast.success('Admin profile updated');
    },
    onError: (e: any) => toast.error(e.message || 'Failed to update profile'),
  });

  const auditLogs = auditData?.logs || [];

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">Settings</h1>
        <p className="text-sm text-[var(--text-secondary)] mt-0.5">Account settings and audit logs</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Account Info */}
        <div className="lg:col-span-1 space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white font-bold text-lg">
                {(user?.fullName || user?.username)?.charAt(0).toUpperCase()}
              </div>
              <div>
                <p className="font-semibold text-[var(--text-primary)]">{user?.fullName || user?.username}</p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-xs text-[var(--text-muted)]">@{user?.username}</span>
                  <Badge variant="neutral"><Shield className="h-3 w-3 mr-1" />Admin</Badge>
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)] flex items-center gap-1">
                  <User className="h-3.5 w-3.5" /> Admin Name *
                </label>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter admin full name"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[var(--text-secondary)]">Email</label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@examly.in"
                />
              </div>
              <Button
                type="button"
                size="sm"
                className="w-full"
                disabled={fullName.trim().length < 2}
                loading={updateProfileMutation.isPending}
                onClick={() => updateProfileMutation.mutate()}
              >
                <Save className="h-3.5 w-3.5 mr-1.5" /> Save Admin Name
              </Button>
            </div>
          </Card>
        </div>

        {/* Audit Logs */}
        <div className="lg:col-span-2">
          <Card className="overflow-hidden p-0">
            <div className="p-4 border-b border-[var(--border-subtle)] flex items-center gap-2">
              <FileText className="h-5 w-5 text-indigo-500" />
              <h3 className="font-semibold text-[var(--text-primary)]">Audit Logs</h3>
            </div>
            {auditLoading ? (
              <div className="p-4 space-y-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-10 rounded-lg" />)}</div>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)] max-h-[600px] overflow-y-auto">
                {auditLogs.map((log: any) => (
                  <div key={log.id} className="px-4 py-3 flex items-center gap-3 hover:bg-[var(--bg-elevated)]/60 transition-colors">
                    <Badge variant="neutral" className="flex-shrink-0 text-xs">{log.action}</Badge>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-[var(--text-primary)] truncate">
                        <span className="font-medium">{log.entityType}</span>{' '}
                        {log.entityId && <span className="text-[var(--text-muted)]">· {log.entityId.slice(0, 12)}</span>}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">{log.actorName || 'System'}</p>
                    </div>
                    <span className="text-xs text-[var(--text-muted)] flex-shrink-0 flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {log.createdAt ? format(new Date(log.createdAt), 'dd MMM, hh:mm a') : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
