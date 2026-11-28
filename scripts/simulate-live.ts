/**
 * Dev script that simulates live students taking a test by sending heartbeats & events
 * so the Admin Live Monitor can be demoed without 20 real concurrent browser sessions.
 *
 * Usage:
 *   npx tsx scripts/simulate-live.ts [baseUrl] [testId]
 * Example:
 *   npx tsx scripts/simulate-live.ts http://127.0.0.1:8788 tst_mock_01
 */

const BASE_URL = process.argv[2] || 'http://127.0.0.1:8788';
const TEST_ID = process.argv[3] || 'tst_mock_01';

async function loginStudent(username: string, password: string) {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error(`Login failed for ${username}: ${res.status}`);
  const data = (await res.json()) as { accessToken: string };
  return data.accessToken;
}

async function startAttempt(token: string, testId: string) {
  const res = await fetch(`${BASE_URL}/api/attempts/start`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ testId }),
  });
  if (!res.ok) throw new Error(`Start attempt failed: ${await res.text()}`);
  return (await res.json()) as { attemptId: string; sessionToken: string };
}

async function fetchAttemptDetails(token: string, attemptId: string) {
  const res = await fetch(`${BASE_URL}/api/attempts/${attemptId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Fetch attempt failed: ${res.status}`);
  return (await res.json()) as {
    questions: Array<{ id: string; sectionId: string; options: Array<{ id: string }> }>;
  };
}

async function run() {
  console.log(`Simulating live students on ${BASE_URL} for test ${TEST_ID}...`);
  const usernames = ['student9', 'student10', 'student11', 'student12', 'student13'];
  const bots: Array<{
    username: string;
    token: string;
    attemptId: string;
    sessionToken: string;
    questions: Array<{ id: string; sectionId: string; options: Array<{ id: string }> }>;
    qIdx: number;
  }> = [];

  for (const uname of usernames) {
    try {
      const token = await loginStudent(uname, 'Student@123');
      const { attemptId, sessionToken } = await startAttempt(token, TEST_ID);
      const detail = await fetchAttemptDetails(token, attemptId);
      bots.push({
        username: uname,
        token,
        attemptId,
        sessionToken,
        questions: detail.questions,
        qIdx: Math.floor(Math.random() * Math.max(1, detail.questions.length)),
      });
      console.log(`Started live bot ${uname} -> attempt ${attemptId}`);
    } catch (err) {
      console.warn(`Skipping ${uname}:`, (err as Error).message);
    }
  }

  if (bots.length === 0) {
    console.error('No bots started. Is the server running and seeded?');
    process.exit(1);
  }

  console.log('Sending heartbeats every 4 seconds. Press Ctrl+C to stop.');
  setInterval(async () => {
    for (let i = 0; i < bots.length; i++) {
      const bot = bots[i];
      if (bot.questions.length === 0) continue;
      bot.qIdx = (bot.qIdx + 1) % bot.questions.length;
      const q = bot.questions[bot.qIdx];

      // Save occasional answer
      if (Math.random() > 0.4) {
        const answer = q.options.length > 0 ? q.options[0].id : '42';
        await fetch(`${BASE_URL}/api/attempts/${bot.attemptId}/response`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${bot.token}`,
          },
          body: JSON.stringify({
            questionId: q.id,
            answer,
            isMarkedForReview: Math.random() > 0.8,
            timeSpentDeltaSeconds: 4,
          }),
        }).catch(() => {});
      }

      const events: Array<{ clientEventId: string; type: string; questionId: string }> = [
        {
          clientEventId: `sim-${bot.attemptId}-${Date.now()}-${i}`,
          type: 'question_viewed',
          questionId: q.id,
        },
      ];
      if (i === bots.length - 1 && Math.random() > 0.7) {
        events.push({
          clientEventId: `sim-tab-${Date.now()}-${i}`,
          type: 'tab_hidden',
          questionId: q.id,
        });
      }

      const hbRes = await fetch(`${BASE_URL}/api/attempts/${bot.attemptId}/heartbeat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bot.token}`,
        },
        body: JSON.stringify({
          sessionToken: bot.sessionToken,
          currentQuestionId: q.id,
          currentSectionId: q.sectionId,
          questionIndex: bot.qIdx,
          answeredCount: Math.min(bot.questions.length, bot.qIdx + 1),
          markedCount: 1,
          visibleState: i === bots.length - 1 ? 'hidden' : 'visible',
          events,
        }),
      });

      if (hbRes.ok) {
        const hbData = (await hbRes.json()) as { command?: unknown };
        if (hbData.command) {
          console.log(`[${bot.username}] Received teacher command:`, hbData.command);
        }
      }
    }
  }, 4000);
}

run().catch(console.error);
