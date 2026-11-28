import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckCheck,
  CheckSquare,
  CreditCard,
  FileText,
  FolderKanban,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Send,
  Settings,
  ShieldCheck,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api.ts';
import { useAuth } from '@/lib/auth.tsx';
import { queryKeys } from '@/lib/queryKeys.ts';
import { useTheme } from '@/lib/theme.tsx';
import { cn, formatRelativeSeconds } from '@/lib/utils.ts';
import { CommandPalette } from './CommandPalette.tsx';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  exact?: boolean;
}

const ADMIN_NAV: NavItem[] = [
  { label: 'Overview', to: '/admin', icon: LayoutDashboard, exact: true },
  { label: 'Students', to: '/admin/students', icon: Users },
  { label: 'Batches', to: '/admin/batches', icon: FolderKanban },
  { label: 'Tests & Bank', to: '/admin/tests', icon: FileText },
  { label: 'Assign Tests', to: '/admin/assign', icon: Send },
  { label: 'Live Monitor', to: '/admin/live', icon: Activity },
  { label: 'Results & Analytics', to: '/admin/results', icon: BarChart3 },
  { label: 'Timetable', to: '/admin/timetable', icon: Calendar },
  { label: 'Attendance', to: '/admin/attendance', icon: CheckSquare },
  { label: 'Study Material', to: '/admin/materials', icon: BookOpen },
  { label: 'Announcements', to: '/admin/announcements', icon: Megaphone },
  { label: 'Doubts', to: '/admin/doubts', icon: HelpCircle },
  { label: 'Fees', to: '/admin/fees', icon: CreditCard },
  { label: 'Audit & Settings', to: '/admin/settings', icon: Settings },
];

const STUDENT_NAV: NavItem[] = [
  { label: 'Dashboard', to: '/student', icon: LayoutDashboard, exact: true },
  { label: 'My Tests', to: '/student/tests', icon: FileText },
  { label: 'Attendance', to: '/student/attendance', icon: CheckSquare },
  { label: 'Study Material', to: '/student/materials', icon: BookOpen },
  { label: 'Leaderboard', to: '/student/leaderboard', icon: Award },
  { label: 'Doubts', to: '/student/doubts', icon: HelpCircle },
  { label: 'Notifications', to: '/student/notifications', icon: Bell },
  { label: 'Profile', to: '/student/profile', icon: User },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { resolved, toggle } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = user?.role === 'ADMIN' ? ADMIN_NAV : STUDENT_NAV;

  const { data: notifData } = useQuery({
    queryKey: queryKeys.notifications.list,
    queryFn: () =>
      apiFetch<{
        notifications: Array<{
          id: string;
          title: string;
          body: string;
          link: string | null;
          isRead: boolean;
          createdAt: string;
        }>;
        unreadCount: number;
      }>('/api/notifications'),
    enabled: Boolean(user),
    refetchInterval: 30_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' }),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.notifications.list });
      const prev = queryClient.getQueryData<any>(queryKeys.notifications.list);
      if (prev) {
        queryClient.setQueryData(queryKeys.notifications.list, {
          ...prev,
          unreadCount: Math.max(0, prev.unreadCount - 1),
          notifications: prev.notifications.map((n: any) =>
            n.id === id ? { ...n, isRead: true } : n,
          ),
        });
      }
      return { prev };
    },
    onError: (_err, _id, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKeys.notifications.list, ctx.prev);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.notifications.list }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => apiFetch('/api/notifications/read-all', { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications.list });
      toast.success('All notifications marked read');
    },
  });

  const handleLogout = async () => {
    await logout();
    toast.success('Signed out cleanly');
    navigate({ to: '/login' });
  };

  const isRouteActive = (item: NavItem) => {
    if (item.exact) return location.pathname === item.to;
    return location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
  };

  const unreadCount = notifData?.unreadCount ?? 0;
  const recentNotifs = (notifData?.notifications ?? []).slice(0, 6);

  return (
    <div className="min-h-screen flex bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-all duration-200 sticky top-0 h-screen no-print',
          collapsed ? 'w-[74px]' : 'w-64',
        )}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
          <Link to={user?.role === 'ADMIN' ? '/admin' : '/student'} className="flex items-center gap-2.5 overflow-hidden">
            <div className="h-9 w-9 shrink-0 rounded-xl bg-gradient-to-br from-indigo-600 via-violet-600 to-blue-500 text-white flex items-center justify-center shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="leading-tight truncate">
                <div className="font-bold tracking-tight text-base">Examly</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {user?.role === 'ADMIN' ? 'Mentor Portal' : 'Student Portal'}
                </div>
              </div>
            )}
          </Link>
          <button
            type="button"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(item);
            return (
              <Link
                key={item.to}
                to={item.to as any}
                title={collapsed ? item.label : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                  active
                    ? 'bg-[var(--brand-soft)] text-[var(--brand-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="p-3 border-t border-[var(--border-subtle)]">
            <div className="rounded-xl bg-[var(--bg-elevated)] p-3 flex items-center gap-3">
              <div className="h-8 w-8 rounded-full bg-[var(--brand-primary)] text-white flex items-center justify-center text-xs font-bold shrink-0">
                {user?.fullName?.slice(0, 2).toUpperCase() || 'CT'}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold truncate">{user?.fullName}</div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  {user?.role === 'ADMIN' ? 'Lead CAT Mentor' : user?.batchName || user?.username}
                </div>
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-72 max-w-[85vw] bg-[var(--bg-surface)] h-full flex flex-col border-r border-[var(--border-subtle)]">
            <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center">
                  <GraduationCap className="h-4 w-4" />
                </div>
                <span className="font-bold">Examly</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item);
                return (
                  <Link
                    key={item.to}
                    to={item.to as any}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium',
                      active
                        ? 'bg-[var(--brand-soft)] text-[var(--brand-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]',
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/85 backdrop-blur-md px-4 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-xl p-2 hover:bg-[var(--bg-elevated)]"
            >
              <Menu className="h-5 w-5" />
            </button>
            {user?.role === 'ADMIN' ? (
              <CommandPalette />
            ) : (
              <div className="hidden sm:flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <ShieldCheck className="h-4 w-4 text-[var(--brand-primary)]" />
                <span>CAT 2026 Academic Session</span>
                {user?.batchName && (
                  <span className="rounded-full bg-[var(--brand-soft)] text-[var(--brand-primary)] px-2.5 py-0.5 font-medium">
                    {user.batchName}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggle}
              aria-label="Toggle light or dark theme"
              className="h-9 w-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              {resolved === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications Bell Dropdown */}
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  aria-label="Notifications"
                  className="relative h-9 w-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-[var(--status-danger)] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={8}
                  className="z-50 w-80 sm:w-96 surface-card p-3 shadow-2xl"
                >
                  <div className="flex items-center justify-between px-2 pb-2 border-b border-[var(--border-subtle)]">
                    <span className="text-sm font-semibold">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => markAllReadMutation.mutate()}
                        className="inline-flex items-center gap-1 text-xs text-[var(--brand-primary)] hover:underline"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                    {recentNotifs.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)] text-center py-8">
                        You are all caught up!
                      </p>
                    ) : (
                      recentNotifs.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (!n.isRead) markReadMutation.mutate(n.id);
                            if (n.link) navigate({ to: n.link as any });
                          }}
                          className={cn(
                            'w-full text-left px-2.5 py-2.5 hover:bg-[var(--bg-elevated)] rounded-lg transition-colors',
                            !n.isRead && 'bg-[var(--brand-soft)]/50',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                              {n.title}
                            </span>
                            <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                              {formatRelativeSeconds(n.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--text-secondary)] line-clamp-2 mt-0.5">
                            {n.body}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                  {user?.role === 'STUDENT' && (
                    <div className="pt-2 mt-1 border-t border-[var(--border-subtle)] text-center">
                      <Link
                        to="/student/notifications"
                        className="text-xs font-medium text-[var(--brand-primary)] hover:underline"
                      >
                        View all notifications
                      </Link>
                    </div>
                  )}
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>

            {/* User Sign Out */}
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="h-9 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--status-danger)] transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <motion.main
          key={location.pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="flex-1 p-4 lg:p-8 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto"
        >
          {children}
        </motion.main>
      </div>

      {/* Mobile Bottom Tab Bar for Students */}
      {user?.role === 'STUDENT' && (
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md grid grid-cols-5 no-print">
          {[
            { label: 'Home', to: '/student', icon: LayoutDashboard, exact: true },
            { label: 'Tests', to: '/student/tests', icon: FileText },
            { label: 'Attend.', to: '/student/attendance', icon: CheckSquare },
            { label: 'Material', to: '/student/materials', icon: BookOpen },
            { label: 'Profile', to: '/student/profile', icon: User },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = isRouteActive(tab);
            return (
              <Link
                key={tab.to}
                to={tab.to as any}
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
                  active ? 'text-[var(--brand-primary)]' : 'text-[var(--text-muted)]',
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
