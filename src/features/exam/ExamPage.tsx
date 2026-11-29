import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import {
  Clock, ShieldCheck, AlertTriangle, CheckCircle2, Bookmark, Eraser,
  ChevronRight, ChevronLeft, Maximize2, Send, Wifi, WifiOff, PauseCircle,
  MessageSquare, X,
} from 'lucide-react';
import { apiFetch, getAccessToken } from '../../lib/api';
import { Button, Card, Badge, Skeleton, Modal } from '../../components/ui/Primitives';
import { RichContent } from '../../components/RichContent';
import { cn, formatSecondsClock } from '../../lib/utils';

type PaletteState = 'not_visited' | 'not_answered' | 'answered' | 'marked' | 'answered_marked';

const PALETTE_STYLES: Record<PaletteState, string> = {
  not_visited: 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200',
  not_answered: 'bg-red-500 text-white',
  answered: 'bg-green-500 text-white',
  marked: 'bg-amber-500 text-white',
  answered_marked: 'bg-indigo-600 text-white ring-2 ring-amber-400',
};

interface LocalResponse {
  answer: unknown;
  isMarkedForReview: boolean;
  isVisited: boolean;
  timeSpentSeconds: number;
}

export function ExamPage({ guestTestId }: { guestTestId?: string } = {}) {
  const params = useParams({ strict: false }) as { testId?: string };
  const testId = guestTestId ?? params.testId!;
  const isGuest = Boolean(guestTestId);
  const navigate = useNavigate();

  const goAfterFinish = useCallback(
    (finishedAttemptId: string) => {
      if (isGuest) {
        navigate({ to: '/guest/$testId', params: { testId } });
      } else {
        navigate({ to: '/student/results/$attemptId', params: { attemptId: finishedAttemptId } });
      }
    },
    [isGuest, navigate, testId],
  );

  const goBackToList = useCallback(() => {
    if (isGuest) {
      navigate({ to: '/guest/$testId', params: { testId } });
    } else {
      navigate({ to: '/student/tests' });
    }
  }, [isGuest, navigate, testId]);

  const [noticeAccepted, setNoticeAccepted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [attemptStatus, setAttemptStatus] = useState<string>('in_progress');
  const [testMeta, setTestMeta] = useState<any>(null);
  const [sections, setSections] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [responsesMap, setResponsesMap] = useState<Record<string, LocalResponse>>({});

  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [liveConnected, setLiveConnected] = useState(true);
  const [tabWarnings, setTabWarnings] = useState(0);
  const [teacherBanner, setTeacherBanner] = useState<string | null>(null);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [superseded, setSuperseded] = useState(false);
  const [disqualified, setDisqualified] = useState(false);

  const pendingEventsRef = useRef<any[]>([]);
  const questionStartMsRef = useRef<number>(Date.now());
  const currentIndexRef = useRef(0);
  const lastSwitchMsRef = useRef(0);
  currentIndexRef.current = currentIndex;

  const pushEvent = useCallback((type: string, questionId?: string, metadata?: Record<string, unknown>) => {
    pendingEventsRef.current.push({
      clientEventId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type,
      questionId,
      metadata: metadata ?? {},
      createdAt: new Date().toISOString(),
    });
  }, []);

  // Load or start attempt once notice is accepted (or immediately check if already started)
  const initAttempt = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const startRes = await apiFetch<{ attemptId: string; sessionToken: string }>('/api/attempts/start', {
        method: 'POST',
        body: JSON.stringify({ testId }),
      });
      setAttemptId(startRes.attemptId);
      setSessionToken(startRes.sessionToken);

      const detail = await apiFetch<any>(`/api/attempts/${startRes.attemptId}`);
      if (detail.autoSubmitted) {
        toast.info('Time expired — your test was auto-submitted.');
        goAfterFinish(startRes.attemptId);
        return;
      }

      setTestMeta(detail.test);
      setSections(detail.sections || []);
      setQuestions(detail.questions || []);
      setRemainingSeconds(detail.attempt.remainingSeconds);
      setAttemptStatus(detail.attempt.status);

      const map: Record<string, LocalResponse> = {};
      for (const q of detail.questions || []) {
        map[q.id] = { answer: null, isMarkedForReview: false, isVisited: false, timeSpentSeconds: 0 };
      }
      for (const r of detail.responses || []) {
        map[r.questionId] = {
          answer: r.answer,
          isMarkedForReview: Boolean(r.isMarkedForReview),
          isVisited: Boolean(r.isVisited),
          timeSpentSeconds: r.timeSpentSeconds ?? 0,
        };
      }
      if (detail.questions?.length > 0) {
        map[detail.questions[0].id] = {
          ...(map[detail.questions[0].id] || { answer: null, isMarkedForReview: false, timeSpentSeconds: 0 }),
          isVisited: true,
        };
      }
      setResponsesMap(map);
      questionStartMsRef.current = Date.now();
    } catch (e: any) {
      setError(e.message || 'Failed to load test');
    } finally {
      setLoading(false);
    }
  }, [testId, navigate]);

  useEffect(() => {
    if (noticeAccepted) {
      initAttempt();
    }
  }, [noticeAccepted, initAttempt]);

  const currentQuestion = questions[currentIndex];
  const currentResp = currentQuestion ? responsesMap[currentQuestion.id] : undefined;

  const hasAnswer = (ans: unknown) => {
    if (ans === null || ans === undefined) return false;
    if (typeof ans === 'string') return ans.trim().length > 0;
    if (Array.isArray(ans)) return ans.length > 0;
    if (typeof ans === 'object') return Object.keys(ans as object).length > 0;
    return true;
  };

  const getPaletteState = (qId: string): PaletteState => {
    const r = responsesMap[qId];
    if (!r || !r.isVisited) return 'not_visited';
    const answered = hasAnswer(r.answer);
    if (answered && r.isMarkedForReview) return 'answered_marked';
    if (r.isMarkedForReview) return 'marked';
    if (answered) return 'answered';
    return 'not_answered';
  };

  const counts = useMemo(() => {
    let answered = 0;
    let notAnswered = 0;
    let marked = 0;
    let answeredMarked = 0;
    let notVisited = 0;
    for (const q of questions) {
      const st = getPaletteState(q.id);
      if (st === 'answered') answered++;
      else if (st === 'not_answered') notAnswered++;
      else if (st === 'marked') marked++;
      else if (st === 'answered_marked') answeredMarked++;
      else notVisited++;
    }
    return { answered, notAnswered, marked, answeredMarked, notVisited };
  }, [questions, responsesMap]);

  const saveQuestionResponse = useCallback(
    async (questionId: string, resp: LocalResponse, deltaSec = 0) => {
      if (!attemptId || attemptStatus !== 'in_progress') return;
      try {
        await apiFetch(`/api/attempts/${attemptId}/response`, {
          method: 'POST',
          body: JSON.stringify({
            questionId,
            answer: resp.answer,
            isMarkedForReview: resp.isMarkedForReview,
            isVisited: true,
            timeSpentDeltaSeconds: Math.max(0, Math.round(deltaSec)),
          }),
        });
      } catch {
        // Silent retry on next save/heartbeat
      }
    },
    [attemptId, attemptStatus],
  );

  const goToQuestion = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= questions.length) return;
      const prevQ = questions[currentIndex];
      const deltaSec = Math.round((Date.now() - questionStartMsRef.current) / 1000);
      if (prevQ && responsesMap[prevQ.id]) {
        saveQuestionResponse(prevQ.id, responsesMap[prevQ.id], deltaSec);
      }

      const nextQ = questions[nextIndex];
      setResponsesMap((prev) => ({
        ...prev,
        [nextQ.id]: {
          ...(prev[nextQ.id] || { answer: null, isMarkedForReview: false, timeSpentSeconds: 0 }),
          isVisited: true,
        },
      }));
      setCurrentIndex(nextIndex);
      questionStartMsRef.current = Date.now();
      pushEvent('question_visit', nextQ.id, { index: nextIndex });
    },
    [questions, currentIndex, responsesMap, saveQuestionResponse, pushEvent],
  );

  const handleSubmit = useCallback(
    async (auto = false, reason?: 'time_expired' | 'tab_switch_disqualified') => {
      if (!attemptId || submitting) return;
      setSubmitting(true);
      try {
        if (currentQuestion && responsesMap[currentQuestion.id]) {
          const deltaSec = Math.round((Date.now() - questionStartMsRef.current) / 1000);
          await saveQuestionResponse(currentQuestion.id, responsesMap[currentQuestion.id], deltaSec);
        }
        await apiFetch(`/api/attempts/${attemptId}/submit`, {
          method: 'POST',
          body: JSON.stringify({ auto, ...(reason ? { reason } : {}) }),
        });
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        if (reason === 'tab_switch_disqualified') {
          setDisqualified(true);
          return;
        }
        toast.success(auto ? 'Time up! Test auto-submitted.' : 'Test submitted successfully!');
        goAfterFinish(attemptId);
      } catch (e: any) {
        toast.error(e.message || 'Submission failed');
        setSubmitting(false);
      }
    },
    [attemptId, submitting, currentQuestion, responsesMap, saveQuestionResponse, goAfterFinish],
  );

  // Server-synced countdown tick
  useEffect(() => {
    if (!noticeAccepted || loading || attemptStatus !== 'in_progress') return;
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleSubmit(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [noticeAccepted, loading, attemptStatus, handleSubmit]);

  // Heartbeat every 5s
  useEffect(() => {
    if (!attemptId || !sessionToken || superseded) return;

    const sendHeartbeat = async () => {
      const q = questions[currentIndexRef.current];
      const events = pendingEventsRef.current.splice(0, 20);
      try {
        const res = await apiFetch<any>(`/api/attempts/${attemptId}/heartbeat`, {
          method: 'POST',
          body: JSON.stringify({
            sessionToken,
            questionIndex: currentIndexRef.current,
            questionId: q?.id,
            answeredCount: counts.answered + counts.answeredMarked,
            markedCount: counts.marked + counts.answeredMarked,
            visibleState: document.visibilityState === 'visible' ? 'visible' : 'hidden',
            events,
          }),
        });
        setLiveConnected(true);
        if (typeof res.remainingSeconds === 'number') {
          setRemainingSeconds(res.remainingSeconds);
        }
        if (res.status) setAttemptStatus(res.status);
        if (res.command?.forceSubmit || res.status === 'auto_submitted' || res.status === 'force_submitted') {
          toast.info(res.command?.reason || 'Test ended by proctor.');
          goAfterFinish(attemptId);
          return;
        }
        if (res.command?.message) {
          setTeacherBanner(res.command.message);
          toast.info(`Teacher: ${res.command.message}`, { duration: 8000 });
        }
      } catch (err: any) {
        setLiveConnected(false);
        if (err?.code === 'SESSION_SUPERSEDED') {
          setSuperseded(true);
        }
      }
    };

    const interval = setInterval(sendHeartbeat, 5000);
    return () => clearInterval(interval);
  }, [attemptId, sessionToken, superseded, questions, counts, navigate]);

  // Anti-cheat: 2 warnings on tab/window switch, auto-submit & disqualify on 3rd switch
  useEffect(() => {
    if (!noticeAccepted || !attemptId || disqualified || submitting) return;

    const handleViolation = () => {
      const now = Date.now();
      if (now - lastSwitchMsRef.current < 800) return;
      lastSwitchMsRef.current = now;

      pushEvent('tab_switch', questions[currentIndexRef.current]?.id);
      setTabWarnings((prev) => {
        const next = prev + 1;
        if (next === 1) {
          toast.warning(
            'Warning 1/2: Switching tabs or windows is not allowed! One more warning and your test will be auto-submitted.',
            { duration: 6000 },
          );
        } else if (next === 2) {
          toast.error(
            'Warning 2/2 (FINAL WARNING): Switching tabs or windows again will auto-submit your test and make you ineligible!',
            { duration: 8000 },
          );
        } else if (next >= 3) {
          handleSubmit(true, 'tab_switch_disqualified');
        }
        return next;
      });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        handleViolation();
      }
    };

    const onWindowBlur = () => {
      handleViolation();
    };

    const onFullscreenChange = () => {
      if (!document.fullscreenElement && !disqualified) {
        pushEvent('fullscreen_exit', questions[currentIndexRef.current]?.id);
        toast.warning('Please stay in fullscreen mode during the exam.');
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [noticeAccepted, attemptId, disqualified, submitting, questions, pushEvent, handleSubmit]);

  // Final keepalive flush on page unload
  useEffect(() => {
    if (!attemptId || !sessionToken) return;
    const onUnload = () => {
      const token = getAccessToken();
      if (!token) return;
      const payload = JSON.stringify({
        sessionToken,
        questionIndex: currentIndexRef.current,
        answeredCount: counts.answered + counts.answeredMarked,
        markedCount: counts.marked + counts.answeredMarked,
        visibleState: 'hidden',
        events: pendingEventsRef.current,
      });
      fetch(`/api/attempts/${attemptId}/heartbeat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    };
    window.addEventListener('pagehide', onUnload);
    return () => window.removeEventListener('pagehide', onUnload);
  }, [attemptId, sessionToken, counts]);

  const updateAnswer = (answer: unknown) => {
    if (!currentQuestion) return;
    setResponsesMap((prev) => ({
      ...prev,
      [currentQuestion.id]: {
        ...(prev[currentQuestion.id] || { isMarkedForReview: false, isVisited: true, timeSpentSeconds: 0 }),
        answer,
        isVisited: true,
      },
    }));
  };

  const handleSaveAndNext = () => {
    if (!currentQuestion) return;
    const resp = responsesMap[currentQuestion.id];
    const deltaSec = Math.round((Date.now() - questionStartMsRef.current) / 1000);
    if (resp) {
      saveQuestionResponse(currentQuestion.id, resp, deltaSec);
      pushEvent('answer_save', currentQuestion.id);
    }
    if (currentIndex < questions.length - 1) {
      goToQuestion(currentIndex + 1);
    } else {
      toast.success('Response saved');
    }
  };

  const handleMarkAndNext = () => {
    if (!currentQuestion) return;
    const nextResp: LocalResponse = {
      ...(responsesMap[currentQuestion.id] || { answer: null, isVisited: true, timeSpentSeconds: 0 }),
      isMarkedForReview: true,
      isVisited: true,
    };
    setResponsesMap((prev) => ({ ...prev, [currentQuestion.id]: nextResp }));
    const deltaSec = Math.round((Date.now() - questionStartMsRef.current) / 1000);
    saveQuestionResponse(currentQuestion.id, nextResp, deltaSec);
    if (currentIndex < questions.length - 1) {
      goToQuestion(currentIndex + 1);
    }
  };

  const handleClearResponse = () => {
    if (!currentQuestion) return;
    const nextResp: LocalResponse = {
      ...(responsesMap[currentQuestion.id] || { isVisited: true, timeSpentSeconds: 0 }),
      answer: null,
      isMarkedForReview: false,
      isVisited: true,
    };
    setResponsesMap((prev) => ({ ...prev, [currentQuestion.id]: nextResp }));
    saveQuestionResponse(currentQuestion.id, nextResp, 0);
  };

  // Pre-exam monitoring notice
  if (!noticeAccepted) {
    return (
      <div className="min-h-screen bg-[var(--color-bg)] flex items-center justify-center p-6">
        <Card className="max-w-2xl w-full p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-2xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Exam Instructions & Proctoring Notice</h1>
              <p className="text-sm text-[var(--color-text-secondary)]">
                Please read carefully before starting your CAT mock test
              </p>
            </div>
          </div>

          <div className="space-y-3 text-sm text-[var(--color-text-secondary)] bg-[var(--color-surface-elevated)] p-5 rounded-2xl border border-[var(--color-border)]">
            <p className="font-semibold text-[var(--color-text-primary)]">Live Monitoring Active:</p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>Your connection status, question progress, and tab/window switches are monitored live by your teacher.</li>
              <li><strong>Tab/Window Switching Policy:</strong> You will receive <strong>2 warnings</strong> if you switch tabs or windows. On the 3rd switch, your test will be <strong>auto-submitted</strong> and you will be marked <strong>ineligible</strong>.</li>
              <li>You can only attempt this test <strong>once</strong>. Right-click and copy-paste are disabled during the test.</li>
              <li>The countdown timer is controlled by the server and will auto-submit when time expires.</li>
              <li>Your answers auto-save automatically; only one active session is allowed per attempt.</li>
            </ul>
          </div>

          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={goBackToList}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                document.documentElement.requestFullscreen?.().catch(() => {});
                setNoticeAccepted(true);
              }}
            >
              <Maximize2 className="h-4 w-4 mr-2" />
              Enter Fullscreen & Start Test
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-16 rounded-xl" />
        <Skeleton className="h-[70vh] rounded-2xl" />
      </div>
    );
  }

  if (disqualified) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--color-bg)]">
        <Card className="max-w-lg w-full p-6 sm:p-8 text-center space-y-4 border-2 border-red-500/50">
          <AlertTriangle className="h-12 w-12 text-red-500 mx-auto" />
          <h2 className="text-xl font-bold text-red-500">Test Auto-Submitted — Disqualified</h2>
          <p className="text-base font-bold text-[var(--color-text-primary)] leading-relaxed">
            After giving two warnings also you switched the window, so for that reason you are now ineligible to give the test.
          </p>
          <p className="text-xs text-[var(--color-text-secondary)]">
            Your responses up to this point have been submitted automatically.
          </p>
          <Button onClick={goBackToList}>Return to {isGuest ? 'Dashboard' : 'Tests'}</Button>
        </Card>
      </div>
    );
  }

  if (error || superseded) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <Card className="max-w-md w-full p-6 text-center space-y-4">
          <AlertTriangle className="h-10 w-10 text-amber-500 mx-auto" />
          <h2 className="text-lg font-bold">
            {superseded ? 'Session Opened Elsewhere' : 'Unable to Load Test'}
          </h2>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {superseded
              ? 'This test attempt was opened in another tab or device. Only one active session is permitted.'
              : error}
          </p>
          <Button onClick={goBackToList}>Return to {isGuest ? 'Dashboard' : 'Tests'}</Button>
        </Card>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col bg-[var(--color-bg)] select-none"
      onContextMenu={(e) => e.preventDefault()}
      onCopy={(e) => e.preventDefault()}
      onPaste={(e) => e.preventDefault()}
    >
      {/* Top Exam Bar */}
      <header className="min-h-16 py-2 px-3 sm:px-6 border-b border-[var(--color-border)] bg-[var(--color-surface)] flex flex-wrap items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="font-bold text-sm md:text-base truncate">{testMeta?.title}</h1>
          <span
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium',
              liveConnected ? 'bg-green-500/10 text-green-600 dark:text-green-400' : 'bg-red-500/10 text-red-500',
            )}
          >
            {liveConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {liveConnected ? 'Live' : 'Reconnecting'}
          </span>
          {tabWarnings > 0 && (
            <Badge variant="danger">
              Warnings: {Math.min(tabWarnings, 2)}/2
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-3">
          {attemptStatus === 'paused' && (
            <Badge variant="warning">
              <PauseCircle className="h-3.5 w-3.5 mr-1" /> Paused by Proctor
            </Badge>
          )}
          <div
            className={cn(
              'flex items-center gap-2 px-3 py-1.5 rounded-xl font-mono font-bold text-sm tabular-nums',
              remainingSeconds < 300
                ? 'bg-red-500/15 text-red-500 animate-pulse'
                : 'bg-[var(--color-surface-elevated)] text-[var(--color-text-primary)]',
            )}
          >
            <Clock className="h-4 w-4" />
            {formatSecondsClock(remainingSeconds)}
          </div>
          <Button size="sm" onClick={() => setSubmitModalOpen(true)}>
            <Send className="h-3.5 w-3.5 mr-1.5" /> Submit
          </Button>
        </div>
      </header>

      {/* Teacher Broadcast Banner */}
      {teacherBanner && (
        <div className="bg-indigo-600 text-white px-4 py-2 text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4" />
            <span><strong>Proctor Message:</strong> {teacherBanner}</span>
          </div>
          <button onClick={() => setTeacherBanner(null)} className="p-1 hover:bg-white/10 rounded">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Section Switcher */}
      {sections.length > 0 && (
        <div className="px-4 md:px-6 py-2 border-b border-[var(--color-border)] bg-[var(--color-surface-elevated)] flex gap-2 overflow-x-auto">
          {sections.map((sec) => {
            const firstIdx = questions.findIndex((q) => q.sectionId === sec.id);
            const isCurrent = currentQuestion?.sectionId === sec.id;
            return (
              <button
                key={sec.id}
                onClick={() => firstIdx >= 0 && goToQuestion(firstIdx)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all',
                  isCurrent
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]',
                )}
              >
                {sec.title}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Split Body */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* Question Workspace */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
          {currentQuestion && (
            <div className="max-w-4xl mx-auto space-y-5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-indigo-500">
                    Question {currentIndex + 1} of {questions.length}
                  </span>
                  <Badge variant="neutral">{currentQuestion.type.replace('_', ' ')}</Badge>
                </div>
                <div className="text-xs font-semibold tabular-nums">
                  <span className="text-green-500">+{currentQuestion.positiveMarks}</span>
                  {' / '}
                  <span className="text-red-500">-{currentQuestion.negativeMarks}</span>
                </div>
              </div>

              {currentQuestion.passageContent && (
                <Card className="p-4 bg-[var(--color-surface-elevated)] max-h-64 overflow-y-auto text-sm">
                  <RichContent html={currentQuestion.passageContent} />
                </Card>
              )}

              <Card className="p-5 space-y-5">
                <div className="text-base text-[var(--color-text-primary)]">
                  <RichContent html={currentQuestion.promptHtml} />
                </div>

                {/* Options for MCQ / True-False */}
                {currentQuestion.options?.length > 0 && (
                  <div className="space-y-2.5">
                    {currentQuestion.options.map((opt: any) => {
                      const isMulti = currentQuestion.type === 'mcq_multi';
                      const selected = isMulti
                        ? Array.isArray(currentResp?.answer) && currentResp.answer.includes(opt.id)
                        : currentResp?.answer === opt.id;

                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (isMulti) {
                              const prev = Array.isArray(currentResp?.answer) ? currentResp.answer : [];
                              const next = prev.includes(opt.id)
                                ? prev.filter((x: string) => x !== opt.id)
                                : [...prev, opt.id];
                              updateAnswer(next);
                            } else {
                              updateAnswer(opt.id);
                            }
                          }}
                          className={cn(
                            'w-full text-left p-3.5 rounded-xl border-2 flex items-start gap-3 transition-all',
                            selected
                              ? 'border-indigo-500 bg-indigo-500/10'
                              : 'border-[var(--color-border)] hover:border-indigo-500/40',
                          )}
                        >
                          <span
                            className={cn(
                              'h-6 w-6 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0',
                              selected ? 'bg-indigo-500 text-white' : 'bg-[var(--color-surface-elevated)]',
                            )}
                          >
                            {opt.label}
                          </span>
                          <div className="flex-1 text-sm pt-0.5">
                            <RichContent html={opt.contentHtml} inline />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* TITA / Short Answer / Para Jumble / Long Answer */}
                {(!currentQuestion.options || currentQuestion.options.length === 0) && (
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-[var(--color-text-secondary)]">
                      Your Answer
                    </label>
                    {currentQuestion.type === 'long_answer' ? (
                      <textarea
                        rows={6}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] text-sm"
                        placeholder="Type your detailed response here…"
                        value={(currentResp?.answer as string) ?? ''}
                        onChange={(e) => updateAnswer(e.target.value)}
                      />
                    ) : (
                      <input
                        type="text"
                        className="w-full max-w-sm px-3.5 py-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] text-sm font-mono"
                        placeholder={currentQuestion.type === 'tita' ? 'Enter numeric value…' : 'Type your answer…'}
                        value={(currentResp?.answer as string) ?? ''}
                        onChange={(e) => updateAnswer(e.target.value)}
                      />
                    )}
                  </div>
                )}
              </Card>

              {/* Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={handleClearResponse}>
                    <Eraser className="h-4 w-4 mr-1.5" /> Clear Response
                  </Button>
                  <Button variant="secondary" size="sm" onClick={handleMarkAndNext}>
                    <Bookmark className="h-4 w-4 mr-1.5" /> Mark for Review & Next
                  </Button>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={currentIndex === 0}
                    onClick={() => goToQuestion(currentIndex - 1)}
                  >
                    <ChevronLeft className="h-4 w-4 mr-1" /> Previous
                  </Button>
                  <Button size="sm" onClick={handleSaveAndNext}>
                    Save & Next <ChevronRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Question Palette Sidebar */}
        <aside className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-[var(--color-border)] bg-[var(--color-surface)] p-4 flex flex-col gap-4 overflow-y-auto">
          <h3 className="font-semibold text-sm">Question Palette</h3>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="h-4 w-4 rounded bg-green-500 inline-block" /> Answered ({counts.answered})
            </div>
            <div className="flex items-center gap-2">
              <span className="h-4 w-4 rounded bg-red-500 inline-block" /> Not Answered ({counts.notAnswered})
            </div>
            <div className="flex items-center gap-2">
              <span className="h-4 w-4 rounded bg-amber-500 inline-block" /> Marked ({counts.marked})
            </div>
            <div className="flex items-center gap-2">
              <span className="h-4 w-4 rounded bg-slate-300 dark:bg-slate-700 inline-block" /> Not Visited ({counts.notVisited})
            </div>
            <div className="col-span-2 flex items-center gap-2">
              <span className="h-4 w-4 rounded bg-indigo-600 inline-block" /> Answered & Marked ({counts.answeredMarked})
            </div>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              if (sections.length > 1 && currentQuestion?.sectionId && q.sectionId !== currentQuestion.sectionId) {
                return null;
              }
              const st = getPaletteState(q.id);
              return (
                <button
                  key={q.id}
                  onClick={() => goToQuestion(idx)}
                  className={cn(
                    'h-10 rounded-xl text-xs font-bold tabular-nums transition-all',
                    PALETTE_STYLES[st],
                    idx === currentIndex && 'ring-2 ring-offset-2 ring-indigo-500',
                  )}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </aside>
      </div>

      {/* Submit Confirmation Modal */}
      <Modal open={submitModalOpen} onClose={() => setSubmitModalOpen(false)} title="Submit Test Confirmation">
        <div className="space-y-4">
          <p className="text-sm text-[var(--color-text-secondary)]">
            Are you sure you want to submit your test? You cannot change your answers after submission.
          </p>
          <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-[var(--color-surface-elevated)] text-sm">
            <div>Answered: <strong className="text-green-500">{counts.answered + counts.answeredMarked}</strong></div>
            <div>Not Answered: <strong className="text-red-500">{counts.notAnswered}</strong></div>
            <div>Marked for Review: <strong className="text-amber-500">{counts.marked}</strong></div>
            <div>Not Visited: <strong>{counts.notVisited}</strong></div>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setSubmitModalOpen(false)}>Back to Test</Button>
            <Button loading={submitting} onClick={() => handleSubmit(false)}>
              <CheckCircle2 className="h-4 w-4 mr-1.5" /> Confirm & Submit
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
