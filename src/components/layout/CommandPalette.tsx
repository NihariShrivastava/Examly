import React, { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import {
  Activity,
  BarChart3,
  BookOpen,
  Calendar,
  CheckSquare,
  CreditCard,
  FilePlus2,
  FolderKanban,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  Megaphone,
  Moon,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import { Modal } from '@/components/ui/Primitives.tsx';
import { useTheme } from '@/lib/theme.tsx';

interface CommandItem {
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  to?: string;
  action?: () => void;
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const { resolved, toggle } = useTheme();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const items: CommandItem[] = [
    { label: 'Admin Overview', hint: 'Dashboard & KPIs', icon: LayoutDashboard, to: '/admin' },
    { label: 'Manage Students', hint: 'Directory, CSV import/export', icon: Users, to: '/admin/students' },
    { label: 'Batches', hint: 'Cohorts & schedules', icon: FolderKanban, to: '/admin/batches' },
    { label: 'Tests & Question Bank', hint: 'Manual builder & .docx import', icon: FilePlus2, to: '/admin/tests' },
    { label: 'Assign Tests', hint: 'Batch or individual assignment', icon: Send, to: '/admin/assign' },
    { label: 'Live Monitor', hint: 'Real-time proctoring & heartbeats', icon: Activity, to: '/admin/tests' },
    { label: 'Results & Analytics', hint: 'Rankings & manual grading', icon: BarChart3, to: '/admin/results' },
    { label: 'Timetable Maker', hint: 'Weekly batch schedule grid', icon: Calendar, to: '/admin/timetable' },
    { label: 'Attendance Marking', hint: 'Daily marking & <75% alerts', icon: CheckSquare, to: '/admin/attendance' },
    { label: 'Study Material', hint: 'Upload PDFs & videos to R2', icon: BookOpen, to: '/admin/materials' },
    { label: 'Announcements', hint: 'Broadcast notices', icon: Megaphone, to: '/admin/announcements' },
    { label: 'Doubts Inbox', hint: 'Reply to student questions', icon: HelpCircle, to: '/admin/doubts' },
    { label: 'Fees & Payments', hint: 'Track dues & reminders', icon: CreditCard, to: '/admin/fees' },
    { label: 'Audit Logs', hint: 'Admin security trail', icon: ShieldCheck, to: '/admin/audit' },
    { label: 'Settings', hint: 'Account & security', icon: Settings, to: '/admin/settings' },
    {
      label: `Switch to ${resolved === 'dark' ? 'Light' : 'Dark'} Theme`,
      hint: 'Appearance toggle',
      icon: resolved === 'dark' ? Sun : Moon,
      action: () => toggle(),
    },
  ];

  const filtered = items.filter(
    (item) =>
      item.label.toLowerCase().includes(query.toLowerCase()) ||
      item.hint.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden md:flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] transition-colors"
      >
        <Search className="h-3.5 w-3.5" />
        <span>Quick Jump...</span>
        <kbd className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] border border-[var(--border-subtle)]">
          ⌘K
        </kbd>
      </button>

      <Modal
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) setQuery('');
        }}
        title="Command Palette"
        description="Jump to any section or run quick actions."
        maxWidth="max-w-lg"
      >
        <div className="relative mb-3">
          <Search className="h-4 w-4 absolute left-3.5 top-3 text-[var(--text-muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or page name..."
            className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-10 pr-4 text-sm text-[var(--text-primary)] focus:border-[var(--brand-primary)] focus:outline-none"
          />
        </div>

        <div className="max-h-72 overflow-y-auto space-y-1">
          {filtered.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setOpen(false);
                  setQuery('');
                  if (item.action) item.action();
                  else if (item.to) navigate({ to: item.to as any });
                }}
                className="w-full flex items-center justify-between rounded-xl px-3 py-2.5 text-left hover:bg-[var(--bg-elevated)] transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-lg bg-[var(--brand-soft)] text-[var(--brand-primary)] flex items-center justify-center">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-[var(--text-primary)]">{item.label}</div>
                    <div className="text-xs text-[var(--text-muted)]">{item.hint}</div>
                  </div>
                </div>
                <GraduationCap className="h-3.5 w-3.5 text-[var(--text-muted)] opacity-40" />
              </button>
            );
          })}
          {filtered.length === 0 && (
            <p className="text-center text-sm text-[var(--text-muted)] py-6">No matching commands.</p>
          )}
        </div>
      </Modal>
    </>
  );
}
