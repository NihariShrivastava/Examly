import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Users,
  Search,
  CheckSquare,
  UserCheck,
  UserPlus,
  Copy,
  Check,
  Eye,
  EyeOff,
  Trash2,
  Link2,
  RefreshCw,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Input, Skeleton, EmptyState } from '../../components/ui/Primitives';
import { cn } from '../../lib/utils';

function buildGuestInviteMessage(params: {
  testTitle: string;
  testId: string;
  guestName: string;
  username: string;
  passkey: string;
}) {
  const link = `${window.location.origin}/guest/${params.testId}`;
  return [
    `Hi ${params.guestName},`,
    `You are invited to take the test "${params.testTitle}" on Examly.`,
    ``,
    `Test Link: ${link}`,
    `Username: ${params.username}`,
    `Passkey: ${params.passkey}`,
    ``,
    `Open the test link, enter your Username and Passkey, and start the test.`,
  ].join('\n');
}

export function AssignPage() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<'enrolled' | 'guest'>('enrolled');
  const [selectedTest, setSelectedTest] = useState('');
  const [searchStudents, setSearchStudents] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [selectedStudents, setSelectedStudents] = useState<Set<string>>(new Set());

  // Guest invite form state
  const [guestName, setGuestName] = useState('');
  const [guestUsername, setGuestUsername] = useState('');
  const [guestPasskey, setGuestPasskey] = useState('');
  const [latestInviteMsg, setLatestInviteMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const { data: tests } = useQuery({
    queryKey: queryKeys.tests.list({}),
    queryFn: () => apiFetch('/api/tests?page=1&limit=100'),
  });

  const { data: batches } = useQuery({
    queryKey: queryKeys.batches.list(),
    queryFn: () => apiFetch('/api/batches'),
  });

  const { data: students, isLoading } = useQuery({
    queryKey: queryKeys.students.list({ search: searchStudents, batchId: batchFilter, status: 'active', page: 1 }),
    queryFn: () => apiFetch(`/api/students?search=${encodeURIComponent(searchStudents)}&batchId=${batchFilter}&status=active&page=1&limit=200`),
    placeholderData: (p) => p,
  });

  const { data: assigned } = useQuery({
    queryKey: ['assignments', selectedTest],
    queryFn: () => selectedTest ? apiFetch(`/api/tests/${selectedTest}/assignments`) : Promise.resolve({ assignedIds: [] }),
    enabled: !!selectedTest,
  });

  const assignMutation = useMutation({
    mutationFn: (studentIds: string[]) => apiFetch(`/api/tests/${selectedTest}/assignments`, {
      method: 'POST', body: JSON.stringify({ studentIds }),
    }),
    onSuccess: () => {
      toast.success(`Assigned to ${selectedStudents.size} students`);
      qc.invalidateQueries({ queryKey: ['assignments', selectedTest] });
      setSelectedStudents(new Set());
    },
    onError: (e: any) => toast.error(e.message || 'Assignment failed'),
  });

  const unassignMutation = useMutation({
    mutationFn: (studentIds: string[]) => apiFetch(`/api/tests/${selectedTest}/assignments/remove`, {
      method: 'POST', body: JSON.stringify({ studentIds }),
    }),
    onSuccess: () => {
      toast.success('Unassigned successfully');
      qc.invalidateQueries({ queryKey: ['assignments', selectedTest] });
      setSelectedStudents(new Set());
    },
  });

  const guestInvitesQuery = useQuery({
    queryKey: ['guest-invites', selectedTest || 'all'],
    queryFn: () =>
      apiFetch<{ invites: any[] }>(
        `/api/guest/invites${selectedTest ? `?testId=${encodeURIComponent(selectedTest)}` : ''}`,
      ),
  });

  const createGuestMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ invite: any }>('/api/guest/invites', {
        method: 'POST',
        body: JSON.stringify({
          testId: selectedTest,
          guestName: guestName.trim(),
          username: guestUsername.trim(),
          passkey: guestPasskey.trim(),
        }),
      }),
    onSuccess: (res) => {
      const inv = res.invite;
      const msg = buildGuestInviteMessage({
        testTitle: inv.testTitle,
        testId: inv.testId,
        guestName: inv.guestName,
        username: inv.username,
        passkey: inv.passkey,
      });
      setLatestInviteMsg(msg);
      setGuestName('');
      setGuestUsername('');
      setGuestPasskey('');
      toast.success(`Guest access created for ${inv.guestName}`);
      qc.invalidateQueries({ queryKey: ['guest-invites'] });
    },
    onError: (e: any) => toast.error(e.message || 'Failed to create guest access'),
  });

  const releaseGuestResultMutation = useMutation({
    mutationFn: ({ id, release }: { id: string; release: boolean }) =>
      apiFetch(`/api/guest/invites/${id}/release-result`, {
        method: 'POST',
        body: JSON.stringify({ release }),
      }),
    onSuccess: (_, vars) => {
      toast.success(vars.release ? 'Result provided to guest' : 'Result hidden from guest');
      qc.invalidateQueries({ queryKey: ['guest-invites'] });
    },
    onError: (e: any) => toast.error(e.message || 'Failed to update result visibility'),
  });

  const deleteGuestMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/guest/invites/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Guest invite removed');
      qc.invalidateQueries({ queryKey: ['guest-invites'] });
    },
    onError: (e: any) => toast.error(e.message || 'Failed to delete invite'),
  });

  const copyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(key);
    toast.success('Copied to clipboard');
    setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
  };

  const studentList = students?.students || [];
  const assignedIds = new Set<string>(assigned?.assignedIds || []);
  const filteredStudents = studentList.filter((s: any) =>
    s.fullName.toLowerCase().includes(searchStudents.toLowerCase()) ||
    s.username.toLowerCase().includes(searchStudents.toLowerCase())
  );

  const toggleStudent = (id: string) => {
    setSelectedStudents(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const selectAll = () => setSelectedStudents(new Set(filteredStudents.map((s: any) => s.id)));
  const selectBatch = () => {
    const batchStudents = filteredStudents.filter((s: any) => s.batchId === batchFilter);
    setSelectedStudents(new Set(batchStudents.map((s: any) => s.id)));
  };
  const clearAll = () => setSelectedStudents(new Set());

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">Assign Tests</h1>
        <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">
          Assign tests to enrolled students or generate guest test links with username &amp; passkey
        </p>
      </div>

      {/* Mode Tabs */}
      <div className="inline-flex rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('enrolled')}
          className={cn(
            'px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5',
            activeTab === 'enrolled'
              ? 'bg-indigo-600 text-white'
              : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
          )}
        >
          <Users className="h-3.5 w-3.5" />
          Enrolled Students
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('guest')}
          className={cn(
            'px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5',
            activeTab === 'guest'
              ? 'bg-indigo-600 text-white'
              : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
          )}
        >
          <UserPlus className="h-3.5 w-3.5" />
          Guest Test Takers
        </button>
      </div>

      {/* Test Selector */}
      <Card className="p-5 space-y-3">
        <label className="text-sm font-medium text-[var(--color-text-secondary)]">Select Test</label>
        <select
          className="w-full px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm"
          value={selectedTest}
          onChange={(e) => setSelectedTest(e.target.value)}
        >
          <option value="">Choose a test…</option>
          {tests?.tests?.map((t: any) => (
            <option key={t.id} value={t.id}>{t.title} ({t.category})</option>
          ))}
        </select>
        {selectedTest && (
          <p className="text-sm text-[var(--color-text-secondary)]">
            Currently assigned to <strong>{assignedIds.size}</strong> students
          </p>
        )}
      </Card>

      {activeTab === 'enrolled' ? (
      /* Student Selector */
      <Card className="overflow-hidden">
        <div className="p-4 border-b border-[var(--color-border)] flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-secondary)]" />
            <Input className="pl-9" placeholder="Search students…" value={searchStudents} onChange={(e) => setSearchStudents(e.target.value)} />
          </div>
          <select
            className="px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
          >
            <option value="">All Batches</option>
            {batches?.batches?.map((b: any) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={selectAll}>
              <CheckSquare className="h-4 w-4 mr-1" /> All
            </Button>
            {batchFilter && (
              <Button variant="ghost" size="sm" onClick={selectBatch}>
                <Users className="h-4 w-4 mr-1" /> Batch
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={clearAll}>Clear</Button>
          </div>
        </div>

        <div className="max-h-[400px] overflow-y-auto divide-y divide-[var(--color-border)]">
          {isLoading ? (
            Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-14 m-2 rounded-xl" />)
          ) : filteredStudents.length === 0 ? (
            <EmptyState icon={<Users className="h-6 w-6" />} title="No students" description="No active students found" />
          ) : filteredStudents.map((student: any) => {
            const isSelected = selectedStudents.has(student.id);
            const isAssigned = assignedIds.has(student.id);
            return (
              <div
                key={student.id}
                onClick={() => toggleStudent(student.id)}
                className={cn('flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-[var(--color-surface-elevated)] transition-colors', isSelected && 'bg-indigo-500/5')}
              >
                <div className={cn('h-5 w-5 rounded flex items-center justify-center border-2 transition-all flex-shrink-0', isSelected ? 'bg-indigo-500 border-indigo-500' : 'border-[var(--color-border)]')}>
                  {isSelected && <CheckSquare className="h-3 w-3 text-white" />}
                </div>
                <div className="h-8 w-8 rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                  {student.fullName.charAt(0)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-[var(--color-text-primary)]">{student.fullName}</div>
                  <div className="text-xs text-[var(--color-text-secondary)]">@{student.username} · {student.batchName || 'No batch'}</div>
                </div>
                {isAssigned && <Badge variant="success" className="text-xs"><UserCheck className="h-3 w-3 mr-1" />Assigned</Badge>}
              </div>
            );
          })}
        </div>

        {selectedStudents.size > 0 && (
          <div className="p-4 border-t border-[var(--color-border)] bg-[var(--color-surface-elevated)] flex items-center justify-between">
            <span className="text-sm text-[var(--color-text-secondary)]">{selectedStudents.size} selected</span>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" disabled={!selectedTest} onClick={() => unassignMutation.mutate([...selectedStudents])}>
                Unassign
              </Button>
              <Button size="sm" disabled={!selectedTest} loading={assignMutation.isPending} onClick={() => assignMutation.mutate([...selectedStudents])}>
                Assign Test
              </Button>
            </div>
          </div>
        )}
      </Card>
      ) : (
        <div className="space-y-6">
          {/* Generate Guest Invite Card */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--color-text-primary)] flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-indigo-500" />
                  Create Guest Test Taker Access
                </h2>
                <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                  Generate a dedicated test link, username, and passkey for non-enrolled test series candidates
                </p>
              </div>
            </div>

            {!selectedTest ? (
              <p className="text-xs text-amber-500 font-medium">
                Select a test above first to generate a guest invite link.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--color-text-secondary)]">Guest Name *</label>
                  <Input
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="e.g. Rahul Sharma"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--color-text-secondary)]">
                    Username (optional)
                  </label>
                  <Input
                    value={guestUsername}
                    onChange={(e) => setGuestUsername(e.target.value)}
                    placeholder="Auto-generated if blank"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[var(--color-text-secondary)]">
                      Passkey (optional)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
                        const bytes = crypto.getRandomValues(new Uint8Array(8));
                        setGuestPasskey(Array.from(bytes, (b) => chars[b % chars.length]).join(''));
                      }}
                      className="text-[11px] font-semibold text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-1"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Generate
                    </button>
                  </div>
                  <Input
                    value={guestPasskey}
                    onChange={(e) => setGuestPasskey(e.target.value)}
                    placeholder="Auto-generated if blank"
                  />
                </div>
                <Button
                  variant="gradient"
                  disabled={!guestName.trim()}
                  loading={createGuestMutation.isPending}
                  onClick={() => createGuestMutation.mutate()}
                >
                  <UserPlus className="h-4 w-4" />
                  Generate Invite
                </Button>
              </div>
            )}

            {latestInviteMsg && (
              <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-indigo-400">
                    Ready-to-Share Invite Message (Copy &amp; Paste anywhere)
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => copyText(latestInviteMsg, 'latest-msg')}
                  >
                    {copiedId === 'latest-msg' ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedId === 'latest-msg' ? 'Copied' : 'Copy Message'}
                  </Button>
                </div>
                <pre className="text-xs whitespace-pre-wrap font-mono text-[var(--color-text-primary)] bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg p-3">
                  {latestInviteMsg}
                </pre>
              </div>
            )}
          </Card>

          {/* Guest Invites & Score History Table */}
          <Card className="p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
                Guest Test Takers &amp; Score History
              </h2>
              <p className="text-xs text-[var(--color-text-secondary)]">
                Track guest attempts, marks, and release results to guests
              </p>
            </div>

            {guestInvitesQuery.isLoading ? (
              <Skeleton className="h-32 rounded-xl" />
            ) : (guestInvitesQuery.data?.invites?.length ?? 0) === 0 ? (
              <EmptyState
                icon={<UserPlus className="h-6 w-6" />}
                title="No guest invites yet"
                description="Select a test and create a guest invite above to generate a shareable link and passkey."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] text-left text-xs text-[var(--color-text-secondary)]">
                      <th className="pb-2.5 font-medium">Guest</th>
                      <th className="pb-2.5 font-medium">Test</th>
                      <th className="pb-2.5 font-medium">Credentials</th>
                      <th className="pb-2.5 font-medium">Status</th>
                      <th className="pb-2.5 font-medium">Marks</th>
                      <th className="pb-2.5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {guestInvitesQuery.data!.invites.map((inv: any) => {
                      const msg = buildGuestInviteMessage({
                        testTitle: inv.testTitle,
                        testId: inv.testId,
                        guestName: inv.guestName,
                        username: inv.username,
                        passkey: inv.passkey,
                      });
                      const isSubmitted =
                        inv.attemptStatus === 'submitted' ||
                        inv.attemptStatus === 'auto_submitted' ||
                        inv.attemptStatus === 'force_submitted';
                      return (
                        <tr key={inv.id} className="hover:bg-[var(--color-surface-elevated)]/40">
                          <td className="py-3 pr-3">
                            <div className="font-medium text-[var(--color-text-primary)]">{inv.guestName}</div>
                            <div className="text-xs text-[var(--color-text-secondary)]">@{inv.username}</div>
                          </td>
                          <td className="py-3 pr-3">
                            <div className="text-xs font-medium">{inv.testTitle}</div>
                            <div className="text-[11px] text-[var(--color-text-secondary)]">{inv.testCategory}</div>
                          </td>
                          <td className="py-3 pr-3 text-xs font-mono">
                            <div>User: {inv.username}</div>
                            <div>Key: {inv.passkey}</div>
                          </td>
                          <td className="py-3 pr-3">
                            {isSubmitted ? (
                              <Badge variant="success">Submitted</Badge>
                            ) : inv.attemptStatus ? (
                              <Badge variant="warning">In Progress</Badge>
                            ) : (
                              <Badge>Not Started</Badge>
                            )}
                          </td>
                          <td className="py-3 pr-3 tabular-nums text-xs">
                            {inv.totalScore !== null && inv.totalScore !== undefined ? (
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold">
                                  {inv.totalScore}/{inv.maxScore}
                                </span>
                                {inv.passed === true && <Badge variant="success">Pass</Badge>}
                                {inv.passed === false && <Badge variant="danger">Fail</Badge>}
                              </div>
                            ) : (
                              <span className="text-[var(--color-text-secondary)]">—</span>
                            )}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => copyText(msg, inv.id)}
                                title="Copy invite message"
                              >
                                {copiedId === inv.id ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                                Copy Msg
                              </Button>
                              <Button
                                size="sm"
                                variant={inv.resultReleased ? 'ghost' : 'primary'}
                                onClick={() =>
                                  releaseGuestResultMutation.mutate({
                                    id: inv.id,
                                    release: !inv.resultReleased,
                                  })
                                }
                              >
                                {inv.resultReleased ? (
                                  <>
                                    <EyeOff className="h-3.5 w-3.5" /> Hide Result
                                  </>
                                ) : (
                                  <>
                                    <Eye className="h-3.5 w-3.5" /> Provide Result
                                  </>
                                )}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => deleteGuestMutation.mutate(inv.id)}
                                title="Delete guest invite"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
