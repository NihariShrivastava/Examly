import { useQuery } from '@tanstack/react-query';
import { User, Mail, Phone, Target, Calendar } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Card, Badge, Skeleton } from '../../components/ui/Primitives';

export function ProfilePage() {
  const { user } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ user: any; profile: any }>('/api/auth/me'),
  });

  const profile = data?.profile;
  const me = data?.user || user;

  return (
    <div className="p-6 space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">My Profile</h1>
        <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">
          View your enrollment details
        </p>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : (
        <Card className="p-6 space-y-4">
            <div className="flex items-center gap-4">
              <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white text-xl font-bold">
                {me?.fullName?.charAt(0) || 'S'}
              </div>
              <div>
                <h2 className="text-lg font-bold text-[var(--color-text-primary)]">{me?.fullName}</h2>
                <p className="text-xs text-[var(--color-text-secondary)]">@{me?.username}</p>
                {me?.batchName && <Badge variant="info" className="mt-1">{me.batchName}</Badge>}
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[var(--color-border)] text-sm">
              <div className="flex items-center gap-2.5 text-[var(--color-text-secondary)]">
                <Mail className="h-4 w-4 text-indigo-500" />
                <span>{me?.email || 'No email on file'}</span>
              </div>
              <div className="flex items-center gap-2.5 text-[var(--color-text-secondary)]">
                <Phone className="h-4 w-4 text-indigo-500" />
                <span>{profile?.phone || 'No phone on file'}</span>
              </div>
              <div className="flex items-center gap-2.5 text-[var(--color-text-secondary)]">
                <Target className="h-4 w-4 text-indigo-500" />
                <span>
                  Target: {profile?.targetPercentile ? `${profile.targetPercentile}%ile` : '—'}{' '}
                  {profile?.targetCollege ? `(${profile.targetCollege})` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2.5 text-[var(--color-text-secondary)]">
                <Calendar className="h-4 w-4 text-indigo-500" />
                <span>Enrolled: {profile?.enrollmentDate || '—'}</span>
              </div>
              {profile?.parentName && (
                <div className="flex items-center gap-2.5 text-[var(--color-text-secondary)]">
                  <User className="h-4 w-4 text-indigo-500" />
                  <span>Parent: {profile.parentName} ({profile.parentPhone || '—'})</span>
                </div>
              )}
            </div>
          </Card>
      )}
    </div>
  );
}
