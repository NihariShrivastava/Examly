import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import { hashPassword } from '../functions/api/lib/crypto.ts';
import { parseDocxHtmlToQuestions } from '../shared/docxParser.ts';
import { buildSampleDocxBytes } from '../shared/sampleDocx.ts';
import { scoreAttempt } from '../shared/scoring.ts';

function sqlStr(val: string | null | undefined): string {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function sqlNum(val: number | null | undefined): string {
  if (val === null || val === undefined) return 'NULL';
  return String(val);
}

function sqlBool(val: boolean): string {
  return val ? '1' : '0';
}

const STUDENT_NAMES = [
  ['Aarav Sharma', 'IIM Ahmedabad', 99.5],
  ['Diya Patel', 'IIM Bangalore', 99.2],
  ['Rohan Verma', 'IIM Calcutta', 98.8],
  ['Ananya Iyer', 'IIM Lucknow', 98.5],
  ['Kabir Malhotra', 'FMS Delhi', 99.0],
  ['Meera Nair', 'XLRI Jamshedpur', 97.5],
  ['Vivaan Gupta', 'IIM Kozhikode', 98.0],
  ['Ishita Deshmukh', 'IIM Indore', 97.8],
  ['Aditya Joshi', 'SPJIMR Mumbai', 98.2],
  ['Sanya Kapoor', 'MDI Gurgaon', 96.5],
  ['Arjun Reddy', 'IIM Shillong', 96.0],
  ['Neha Kulkarni', 'NMIMS Mumbai', 95.5],
  ['Karan Singh', 'IIM Ahmedabad', 99.1],
  ['Priya Menon', 'IIM Bangalore', 98.7],
  ['Siddharth Rao', 'IIFT Delhi', 97.0],
  ['Tanvi Agarwal', 'IIM Trichy', 95.0],
  ['Rahul Chatterjee', 'IIM Ranchi', 94.5],
  ['Kavya Bansal', 'JBIMS Mumbai', 98.4],
  ['Nikhil Saxena', 'SIBM Pune', 96.2],
  ['Riya Mukherjee', 'IIM Udaipur', 95.8],
] as const;

async function main() {
  const isLocal = process.argv.includes('--local');
  const isRemote = process.argv.includes('--remote');
  const lines: string[] = [];

  const now = new Date();
  const iso = (offsetHours: number) =>
    new Date(now.getTime() + offsetHours * 3600_000).toISOString();
  const dateStr = (offsetDays: number) =>
    new Date(now.getTime() + offsetDays * 86_400_000).toISOString().slice(0, 10);

  // Clean existing seed tables in safe order
  const clearTables = [
    'audit_logs',
    'payments',
    'doubts',
    'announcements',
    'study_materials',
    'attendance_records',
    'timetable_slots',
    'notifications',
    'attempt_events',
    'attempt_live_state',
    'results',
    'responses',
    'attempts',
    'test_assignments',
    'options',
    'questions',
    'sections',
    'question_bank',
    'tests',
    'student_profiles',
    'batches',
    'login_attempts',
    'users',
  ];
  for (const t of clearTables) {
    lines.push(`DELETE FROM ${t};`);
  }

  // 1. Admin user
  const adminCreds = await hashPassword('Admin@1234');
  const adminId = 'usr_admin_01';
  lines.push(
    `INSERT INTO users (id, username, email, full_name, role, password_hash, password_salt, status, must_change_password, created_at, updated_at) VALUES (${sqlStr(adminId)}, 'admin', 'mentor@catalyst-cat.in', 'Prof. Vikramaditya Sen', 'ADMIN', ${sqlStr(adminCreds.hashHex)}, ${sqlStr(adminCreds.saltHex)}, 'active', 0, ${sqlStr(iso(-720))}, ${sqlStr(iso(0))});`,
  );

  // 2. Batches (3 batches)
  const batchList = [
    {
      id: 'bat_alpha',
      name: 'CAT 2026 Alpha',
      description: 'Morning flagship weekday batch targeting 99+ percentile',
      startDate: dateStr(-90),
    },
    {
      id: 'bat_weekend',
      name: 'CAT 2026 Weekend',
      description: 'Working professionals & college weekend intensive batch',
      startDate: dateStr(-75),
    },
    {
      id: 'bat_fasttrack',
      name: 'CAT 2026 FastTrack',
      description: 'High-pace mock & sectional practice cohort',
      startDate: dateStr(-45),
    },
  ];
  for (const b of batchList) {
    lines.push(
      `INSERT INTO batches (id, name, description, start_date, is_active, created_at) VALUES (${sqlStr(b.id)}, ${sqlStr(b.name)}, ${sqlStr(b.description)}, ${sqlStr(b.startDate)}, 1, ${sqlStr(iso(-700))});`,
    );
  }

  // 3. 20 Students
  const studentCreds = await hashPassword('Student@123');
  const studentIds: string[] = [];
  for (let i = 0; i < STUDENT_NAMES.length; i++) {
    const [fullName, targetCollege, targetPct] = STUDENT_NAMES[i];
    const num = i + 1;
    const stuId = `usr_stu_${String(num).padStart(2, '0')}`;
    const username = `student${num}`;
    const batchId = batchList[i % 3].id;
    const parentToken = `parent-token-${String(num).padStart(2, '0')}-catalyst`;
    studentIds.push(stuId);

    lines.push(
      `INSERT INTO users (id, username, email, full_name, role, password_hash, password_salt, status, must_change_password, parent_access_token, created_at, updated_at) VALUES (${sqlStr(stuId)}, ${sqlStr(username)}, ${sqlStr(`${username}@student.catalyst.in`)}, ${sqlStr(fullName)}, 'STUDENT', ${sqlStr(studentCreds.hashHex)}, ${sqlStr(studentCreds.saltHex)}, 'active', 0, ${sqlStr(parentToken)}, ${sqlStr(iso(-500))}, ${sqlStr(iso(0))});`,
    );

    lines.push(
      `INSERT INTO student_profiles (user_id, batch_id, phone, parent_name, parent_phone, dob, address, target_percentile, target_college, enrollment_date) VALUES (${sqlStr(stuId)}, ${sqlStr(batchId)}, ${sqlStr(`+91 98${String(10000000 + i * 123456).slice(0, 8)}`)}, ${sqlStr(`Parent of ${fullName.split(' ')[0]}`)}, ${sqlStr(`+91 97${String(20000000 + i * 234567).slice(0, 8)}`)}, '2003-06-15', 'Bengaluru, India', ${sqlNum(targetPct)}, ${sqlStr(targetCollege)}, ${sqlStr(dateStr(-60))});`,
    );
  }

  // 4. Test #1: Full Mock (Currently Open Live Window)
  const test1Id = 'tst_mock_01';
  lines.push(
    `INSERT INTO tests (id, title, description, instructions, category, duration_minutes, total_marks, status, window_start, window_end, shuffle_questions, shuffle_options, single_attempt, show_result_mode, show_solutions, results_published, tab_switch_limit, auto_submit_on_tab_limit, created_by, created_at, updated_at) VALUES (${sqlStr(test1Id)}, 'CAT 2026 Full Mock #01', 'Simulated full-pattern CAT sectional sampler covering VARC, DILR, and Quantitative Aptitude.', '<p>1. Each MCQ carries +3 for correct and -1 for incorrect.<br/>2. TITA questions carry no negative marking.<br/>3. Do not switch tabs during the live test.</p>', 'Full Mock', 60, 27, 'published', ${sqlStr(iso(-12))}, ${sqlStr(iso(48))}, 0, 0, 1, 'immediate', 1, 1, 3, 0, ${sqlStr(adminId)}, ${sqlStr(iso(-48))}, ${sqlStr(iso(-12))});`,
  );

  const secs1 = [
    { id: 'sec_01_varc', title: 'VARC', time: 20, order: 0 },
    { id: 'sec_01_dilr', title: 'DILR', time: 20, order: 1 },
    { id: 'sec_01_qa', title: 'QA', time: 20, order: 2 },
  ];
  for (const s of secs1) {
    lines.push(
      `INSERT INTO sections (id, test_id, title, description, time_limit_minutes, sort_order) VALUES (${sqlStr(s.id)}, ${sqlStr(test1Id)}, ${sqlStr(s.title)}, '', ${sqlNum(s.time)}, ${s.order});`,
    );
  }

  const rcPassage =
    '<p><strong>Passage:</strong> Urban rewilding seeks to restore self-sustaining ecosystems within densely built cities. Rather than replacing parks with manicured lawns, planners introduce native wildflower meadows, permeable wetlands, and connected canopy corridors that allow pollinators and small mammals to migrate across urban grids.</p>';
  const dilrPassage =
    '<p><strong>Caselet:</strong> Four CAT aspirants — A, B, C, and D — solved mocks on Monday, Tuesday, Wednesday, and Thursday (not necessarily in that order). A solved before C. B did not solve on Thursday. D solved immediately after B.</p>';

  const test1Questions = [
    {
      id: 'que_01_01',
      secId: 'sec_01_varc',
      type: 'rc_passage',
      passage: rcPassage,
      prompt: '<p>What is the central contrast highlighted in the passage about urban rewilding?</p>',
      pos: 3,
      neg: 1,
      topic: 'Reading Comprehension',
      diff: 'medium',
      exp: '<p>The passage explicitly contrasts self-sustaining native habitats against manicured lawns.</p>',
      opts: [
        { id: 'opt_01_01_a', label: 'A', html: '<p>Self-sustaining native ecosystems vs. manicured lawns</p>', ok: true },
        { id: 'opt_01_01_b', label: 'B', html: '<p>Commercial skyscrapers vs. agricultural farmland</p>', ok: false },
        { id: 'opt_01_01_c', label: 'C', html: '<p>Suburban sprawl vs. industrial corridors</p>', ok: false },
        { id: 'opt_01_01_d', label: 'D', html: '<p>Private gardens vs. highway construction</p>', ok: false },
      ],
      ansJson: JSON.stringify('opt_01_01_a'),
    },
    {
      id: 'que_01_02',
      secId: 'sec_01_varc',
      type: 'para_jumble',
      passage: null,
      prompt: '<p>Arrange the sentences (1-4) into a coherent paragraph (type the 4-digit sequence, e.g. 2413):</p><p>1. Consequently, early printing houses standardized regional spelling.<br/>2. Before movable type, scribes copied manuscripts with local phonetic variations.<br/>3. Readers across provinces could now exchange pamphlets effortlessly.<br/>4. The arrival of the press transformed linguistic fragmentation into shared literacy.</p>',
      pos: 3,
      neg: 0,
      topic: 'Para Jumbles',
      diff: 'medium',
      exp: '<p>2 introduces pre-print variation, 4 introduces the press, 1 shows the consequence, and 3 shows the outcome: 2413.</p>',
      opts: [],
      ansJson: JSON.stringify('2413'),
    },
    {
      id: 'que_01_03',
      secId: 'sec_01_varc',
      type: 'mcq_single',
      passage: rcPassage,
      prompt: '<p>Which feature enables wildlife movement across urban grids according to the passage?</p>',
      pos: 3,
      neg: 1,
      topic: 'Reading Comprehension',
      diff: 'easy',
      exp: '<p>Connected canopy corridors allow pollinators and small mammals to migrate.</p>',
      opts: [
        { id: 'opt_01_03_a', label: 'A', html: '<p>Paved concrete avenues</p>', ok: false },
        { id: 'opt_01_03_b', label: 'B', html: '<p>Connected canopy corridors</p>', ok: true },
        { id: 'opt_01_03_c', label: 'C', html: '<p>Fenced botanical enclosures</p>', ok: false },
        { id: 'opt_01_03_d', label: 'D', html: '<p>Underground drainage pipes</p>', ok: false },
      ],
      ansJson: JSON.stringify('opt_01_03_b'),
    },
    {
      id: 'que_01_04',
      secId: 'sec_01_dilr',
      type: 'dilr_set',
      passage: dilrPassage,
      prompt: '<p>If A solved on Monday, which day did D solve the mock?</p>',
      pos: 3,
      neg: 1,
      topic: 'Linear Arrangement',
      diff: 'medium',
      exp: '<p>With A on Mon, B cannot be Thu, and D is immediately after B: B=Tue, D=Wed, C=Thu (A before C satisfied).</p>',
      opts: [
        { id: 'opt_01_04_a', label: 'A', html: '<p>Tuesday</p>', ok: false },
        { id: 'opt_01_04_b', label: 'B', html: '<p>Wednesday</p>', ok: true },
        { id: 'opt_01_04_c', label: 'C', html: '<p>Thursday</p>', ok: false },
        { id: 'opt_01_04_d', label: 'D', html: '<p>Cannot be determined</p>', ok: false },
      ],
      ansJson: JSON.stringify('opt_01_04_b'),
    },
    {
      id: 'que_01_05',
      secId: 'sec_01_dilr',
      type: 'mcq_single',
      passage: dilrPassage,
      prompt: '<p>Which of the following CANNOT be the day on which B solved the mock?</p>',
      pos: 3,
      neg: 1,
      topic: 'Linear Arrangement',
      diff: 'easy',
      exp: '<p>The problem explicitly states B did not solve on Thursday (and D is right after B anyway).</p>',
      opts: [
        { id: 'opt_01_05_a', label: 'A', html: '<p>Monday</p>', ok: false },
        { id: 'opt_01_05_b', label: 'B', html: '<p>Tuesday</p>', ok: false },
        { id: 'opt_01_05_c', label: 'C', html: '<p>Wednesday</p>', ok: false },
        { id: 'opt_01_05_d', label: 'D', html: '<p>Thursday</p>', ok: true },
      ],
      ansJson: JSON.stringify('opt_01_05_d'),
    },
    {
      id: 'que_01_06',
      secId: 'sec_01_dilr',
      type: 'tita',
      passage: null,
      prompt: '<p>In a group of 60 students, 35 like Quant, 30 like VARC, and 10 like neither. How many students like both Quant and VARC?</p>',
      pos: 3,
      neg: 0,
      topic: 'Venn Diagrams',
      diff: 'easy',
      exp: '<p>At least one = 60 - 10 = 50. Both = 35 + 30 - 50 = 15.</p>',
      opts: [],
      ansJson: JSON.stringify('15'),
    },
    {
      id: 'que_01_07',
      secId: 'sec_01_qa',
      type: 'mcq_single',
      passage: null,
      prompt: '<p>If $$x^2 - 7x + 12 = 0$$ and $$y = 2x + 1$$, what is the sum of all possible values of $$y$$?</p>',
      pos: 3,
      neg: 1,
      topic: 'Algebra',
      diff: 'easy',
      exp: '<p>Roots of x are 3 and 4. Corresponding y values are 7 and 9, sum = 16.</p>',
      opts: [
        { id: 'opt_01_07_a', label: 'A', html: '<p>14</p>', ok: false },
        { id: 'opt_01_07_b', label: 'B', html: '<p>15</p>', ok: false },
        { id: 'opt_01_07_c', label: 'C', html: '<p>16</p>', ok: true },
        { id: 'opt_01_07_d', label: 'D', html: '<p>18</p>', ok: false },
      ],
      ansJson: JSON.stringify('opt_01_07_c'),
    },
    {
      id: 'que_01_08',
      secId: 'sec_01_qa',
      type: 'tita',
      passage: null,
      prompt: '<p>A shopkeeper marks an article 40% above cost price and offers a 20% discount. What is his profit percentage?</p>',
      pos: 3,
      neg: 0,
      topic: 'Percentages',
      diff: 'easy',
      exp: '<p>1.4 * 0.8 = 1.12 => 12% profit.</p>',
      opts: [],
      ansJson: JSON.stringify('12'),
    },
    {
      id: 'que_01_09',
      secId: 'sec_01_qa',
      type: 'mcq_multi',
      passage: null,
      prompt: '<p>Which of the following numbers divide $$2^{12} - 1$$ completely? (Multiple Select)</p>',
      pos: 3,
      neg: 1,
      topic: 'Number System',
      diff: 'hard',
      exp: '<p>2^12 - 1 = 4095 = 9 * 5 * 7 * 13. So 9 and 13 divide it; 11 and 17 do not.</p>',
      opts: [
        { id: 'opt_01_09_a', label: 'A', html: '<p>9</p>', ok: true },
        { id: 'opt_01_09_b', label: 'B', html: '<p>11</p>', ok: false },
        { id: 'opt_01_09_c', label: 'C', html: '<p>13</p>', ok: true },
        { id: 'opt_01_09_d', label: 'D', html: '<p>17</p>', ok: false },
      ],
      ansJson: JSON.stringify(['opt_01_09_a', 'opt_01_09_c']),
    },
  ];

  test1Questions.forEach((q, idx) => {
    lines.push(
      `INSERT INTO questions (id, test_id, section_id, passage_content, type, prompt_html, positive_marks, negative_marks, correct_answer_json, explanation_html, topic, subtopic, difficulty, sort_order) VALUES (${sqlStr(q.id)}, ${sqlStr(test1Id)}, ${sqlStr(q.secId)}, ${sqlStr(q.passage)}, ${sqlStr(q.type)}, ${sqlStr(q.prompt)}, ${q.pos}, ${q.neg}, ${sqlStr(q.ansJson)}, ${sqlStr(q.exp)}, ${sqlStr(q.topic)}, '', ${sqlStr(q.diff)}, ${idx});`,
    );
    q.opts.forEach((o, oIdx) => {
      lines.push(
        `INSERT INTO options (id, question_id, label, content_html, is_correct, sort_order) VALUES (${sqlStr(o.id)}, ${sqlStr(q.id)}, ${sqlStr(o.label)}, ${sqlStr(o.html)}, ${sqlBool(o.ok)}, ${oIdx});`,
      );
    });
    // Also populate Question Bank
    lines.push(
      `INSERT INTO question_bank (id, type, prompt_html, passage_content, options_json, correct_answer_json, explanation_html, positive_marks, negative_marks, topic, subtopic, difficulty, created_by, created_at) VALUES (${sqlStr(`qb_${idx + 1}`)}, ${sqlStr(q.type)}, ${sqlStr(q.prompt)}, ${sqlStr(q.passage)}, ${sqlStr(JSON.stringify(q.opts.map((o, oi) => ({ label: o.label, contentHtml: o.html, isCorrect: o.ok, sortOrder: oi }))))}, ${sqlStr(q.ansJson)}, ${sqlStr(q.exp)}, ${q.pos}, ${q.neg}, ${sqlStr(q.topic)}, '', ${sqlStr(q.diff)}, ${sqlStr(adminId)}, ${sqlStr(iso(-100))});`,
    );
  });

  // Assign Test #1 to all 3 batches
  for (const b of batchList) {
    lines.push(
      `INSERT INTO test_assignments (id, test_id, batch_id, assigned_by) VALUES (${sqlStr(`asn_t1_${b.id}`)}, ${sqlStr(test1Id)}, ${sqlStr(b.id)}, ${sqlStr(adminId)});`,
    );
  }

  // 5. Test #2: Parsed directly from sample .docx via mammoth + parseDocxHtmlToQuestions!
  const docxBytes = buildSampleDocxBytes();
  const { value: docxHtml } = await mammoth.convertToHtml({ buffer: Buffer.from(docxBytes) });
  const parsedDocx = parseDocxHtmlToQuestions(docxHtml);

  const test2Id = 'tst_docx_02';
  const test2SecId = 'sec_02_qa';
  const test2Total = parsedDocx.questions.reduce((s, q) => s + q.positiveMarks, 0);

  lines.push(
    `INSERT INTO tests (id, title, description, instructions, category, duration_minutes, total_marks, status, window_start, window_end, shuffle_questions, shuffle_options, single_attempt, show_result_mode, show_solutions, results_published, tab_switch_limit, auto_submit_on_tab_limit, created_by, created_at, updated_at) VALUES (${sqlStr(test2Id)}, 'QA Sectional #02 (Word Import)', 'Imported directly from .docx template using Mammoth browser parser.', '<p>Solve carefully within 25 minutes.</p>', 'Quant', 25, ${test2Total}, 'published', ${sqlStr(iso(-24))}, ${sqlStr(iso(72))}, 0, 0, 1, 'immediate', 1, 1, 3, 0, ${sqlStr(adminId)}, ${sqlStr(iso(-36))}, ${sqlStr(iso(-24))});`,
  );
  lines.push(
    `INSERT INTO sections (id, test_id, title, description, time_limit_minutes, sort_order) VALUES (${sqlStr(test2SecId)}, ${sqlStr(test2Id)}, 'Quantitative Aptitude', '', 25, 0);`,
  );

  parsedDocx.questions.forEach((pq, idx) => {
    const qId = `que_02_${idx + 1}`;
    const optRows = pq.options.map((o, oi) => ({
      id: `opt_02_${idx + 1}_${oi}`,
      label: o.label,
      html: o.contentHtml,
      isCorrect: o.isCorrect,
      order: oi,
    }));

    let ansJson = JSON.stringify(pq.correctAnswer);
    if (pq.type === 'mcq_single') {
      const winner = optRows.find((o) => o.isCorrect);
      if (winner) ansJson = JSON.stringify(winner.id);
    } else if (pq.type === 'mcq_multi') {
      ansJson = JSON.stringify(optRows.filter((o) => o.isCorrect).map((o) => o.id));
    }

    lines.push(
      `INSERT INTO questions (id, test_id, section_id, passage_content, type, prompt_html, positive_marks, negative_marks, correct_answer_json, explanation_html, topic, subtopic, difficulty, sort_order) VALUES (${sqlStr(qId)}, ${sqlStr(test2Id)}, ${sqlStr(test2SecId)}, ${sqlStr(pq.passageContent)}, ${sqlStr(pq.type)}, ${sqlStr(pq.promptHtml)}, ${pq.positiveMarks}, ${pq.negativeMarks}, ${sqlStr(ansJson)}, ${sqlStr(pq.explanationHtml)}, ${sqlStr(pq.topic)}, '', ${sqlStr(pq.difficulty)}, ${idx});`,
    );
    for (const o of optRows) {
      lines.push(
        `INSERT INTO options (id, question_id, label, content_html, is_correct, sort_order) VALUES (${sqlStr(o.id)}, ${sqlStr(qId)}, ${sqlStr(o.label)}, ${sqlStr(o.html)}, ${sqlBool(o.isCorrect)}, ${o.order});`,
      );
    }
  });

  for (const b of batchList) {
    lines.push(
      `INSERT INTO test_assignments (id, test_id, batch_id, assigned_by) VALUES (${sqlStr(`asn_t2_${b.id}`)}, ${sqlStr(test2Id)}, ${sqlStr(b.id)}, ${sqlStr(adminId)});`,
    );
  }

  // 6. Test #3: Upcoming VARC Drill
  const test3Id = 'tst_upcoming_03';
  lines.push(
    `INSERT INTO tests (id, title, description, instructions, category, duration_minutes, total_marks, status, window_start, window_end, shuffle_questions, shuffle_options, single_attempt, show_result_mode, show_solutions, results_published, tab_switch_limit, auto_submit_on_tab_limit, created_by, created_at, updated_at) VALUES (${sqlStr(test3Id)}, 'VARC Critical Reasoning Drill #03', 'Upcoming timed VARC speed drill.', '<p>Standard CAT marking applies.</p>', 'VARC', 40, 6, 'published', ${sqlStr(iso(0.5))}, ${sqlStr(iso(96))}, 0, 0, 1, 'immediate', 1, 1, 3, 0, ${sqlStr(adminId)}, ${sqlStr(iso(-10))}, ${sqlStr(iso(-10))});`,
  );
  lines.push(
    `INSERT INTO sections (id, test_id, title, description, time_limit_minutes, sort_order) VALUES ('sec_03_varc', ${sqlStr(test3Id)}, 'VARC', '', 40, 0);`,
  );
  lines.push(
    `INSERT INTO questions (id, test_id, section_id, type, prompt_html, positive_marks, negative_marks, correct_answer_json, explanation_html, topic, difficulty, sort_order) VALUES ('que_03_1', ${sqlStr(test3Id)}, 'sec_03_varc', 'mcq_single', '<p>Which assumption underpins the argument that remote teams collaborate better asynchronously?</p>', 3, 1, ${sqlStr(JSON.stringify('opt_03_1_a'))}, '<p>Deep documentation reduces meeting overhead.</p>', 'Critical Reasoning', 'medium', 0);`,
  );
  lines.push(
    `INSERT INTO options (id, question_id, label, content_html, is_correct, sort_order) VALUES ('opt_03_1_a', 'que_03_1', 'A', '<p>Written documentation captures context without synchronous meetings.</p>', 1, 0), ('opt_03_1_b', 'que_03_1', 'B', '<p>All employees work in the same time zone.</p>', 0, 1);`,
  );
  lines.push(
    `INSERT INTO questions (id, test_id, section_id, type, prompt_html, positive_marks, negative_marks, correct_answer_json, explanation_html, topic, difficulty, sort_order) VALUES ('que_03_2', ${sqlStr(test3Id)}, 'sec_03_varc', 'tita', '<p>Identify the odd sentence out (1-4) in the sequence about behavioural economics: 1. Anchoring biases estimates. 2. Loss aversion magnifies pain. 3. Solar panels convert photons. 4. Framing shifts choices.</p>', 3, 0, ${sqlStr(JSON.stringify('3'))}, '<p>Sentence 3 is about solar energy, unrelated to behavioural economics.</p>', 'Odd One Out', 'easy', 1);`,
  );
  for (const b of batchList) {
    lines.push(
      `INSERT INTO test_assignments (id, test_id, batch_id, assigned_by) VALUES (${sqlStr(`asn_t3_${b.id}`)}, ${sqlStr(test3Id)}, ${sqlStr(b.id)}, ${sqlStr(adminId)});`,
    );
  }

  // 7. Seed completed attempts & results for students 2..6 on Test #1 & Test #2 (leave student1 unattempted on Test #1 so demo login can take it!)
  const scoringQs1 = test1Questions.map((q) => ({
    id: q.id,
    sectionId: q.secId,
    sectionTitle: secs1.find((s) => s.id === q.secId)!.title,
    type: q.type as any,
    positiveMarks: q.pos,
    negativeMarks: q.neg,
    correctAnswerJson: q.ansJson,
    topic: q.topic,
    options: q.opts.map((o) => ({ id: o.id, label: o.label, isCorrect: o.ok })),
  }));

  const completedStudents = [1, 2, 3, 4, 5]; // indices 1..5 => student2..student6
  const scoreRowsForRank: Array<{ resId: string; total: number }> = [];

  for (const idx of completedStudents) {
    const stuId = studentIds[idx];
    const attId = `att_seed_1_${idx}`;
    lines.push(
      `INSERT INTO attempts (id, test_id, student_id, session_token, status, started_at, submitted_at) VALUES (${sqlStr(attId)}, ${sqlStr(test1Id)}, ${sqlStr(stuId)}, 'seed-token', 'submitted', ${sqlStr(iso(-6))}, ${sqlStr(iso(-5))});`,
    );

    const resps = test1Questions.map((q, qIdx) => {
      const makeCorrect = (qIdx + idx) % 3 !== 0;
      let ans: unknown = null;
      if (q.type === 'tita' || q.type === 'para_jumble') {
        ans = makeCorrect ? JSON.parse(q.ansJson) : '99';
      } else if (q.type === 'mcq_multi') {
        ans = makeCorrect ? JSON.parse(q.ansJson) : [q.opts[0].id];
      } else {
        ans = makeCorrect
          ? q.opts.find((o) => o.ok)!.id
          : q.opts.find((o) => !o.ok)!.id;
      }
      const rspId = `rsp_seed_1_${idx}_${qIdx}`;
      lines.push(
        `INSERT INTO responses (id, attempt_id, question_id, answer_json, is_marked_for_review, is_visited, time_spent_seconds) VALUES (${sqlStr(rspId)}, ${sqlStr(attId)}, ${sqlStr(q.id)}, ${sqlStr(JSON.stringify(ans))}, 0, 1, ${35 + qIdx * 8});`,
      );
      return {
        questionId: q.id,
        answerJson: JSON.stringify(ans),
        timeSpentSeconds: 35 + qIdx * 8,
      };
    });

    const summary = scoreAttempt(scoringQs1, resps);
    const resId = `res_seed_1_${idx}`;
    scoreRowsForRank.push({ resId, total: summary.totalScore });
    lines.push(
      `INSERT INTO results (id, attempt_id, test_id, student_id, total_score, max_score, accuracy_pct, correct_count, incorrect_count, unattempted_count, section_breakdown_json, topic_breakdown_json, needs_manual_grading, published_at, computed_at) VALUES (${sqlStr(resId)}, ${sqlStr(attId)}, ${sqlStr(test1Id)}, ${sqlStr(stuId)}, ${summary.totalScore}, ${summary.maxScore}, ${summary.accuracyPct}, ${summary.correctCount}, ${summary.incorrectCount}, ${summary.unattemptedCount}, ${sqlStr(JSON.stringify(summary.sectionBreakdown))}, ${sqlStr(JSON.stringify(summary.topicBreakdown))}, 0, ${sqlStr(iso(-5))}, ${sqlStr(iso(-5))});`,
    );
  }

  scoreRowsForRank.sort((a, b) => b.total - a.total);
  scoreRowsForRank.forEach((r, idx) => {
    const rank = idx + 1;
    const pct = Number((((scoreRowsForRank.length - rank) / (scoreRowsForRank.length - 1)) * 100).toFixed(2));
    lines.push(`UPDATE results SET rank = ${rank}, percentile = ${pct} WHERE id = ${sqlStr(r.resId)};`);
  });

  // Also seed student1 completed result on Test #2 so student1 dashboard has rich score trend & rank!
  const stu1Att2 = 'att_seed_stu1_t2';
  lines.push(
    `INSERT INTO attempts (id, test_id, student_id, session_token, status, started_at, submitted_at) VALUES (${sqlStr(stu1Att2)}, ${sqlStr(test2Id)}, ${sqlStr(studentIds[0])}, 'seed-t2', 'submitted', ${sqlStr(iso(-20))}, ${sqlStr(iso(-19.5))});`,
  );
  lines.push(
    `INSERT INTO results (id, attempt_id, test_id, student_id, total_score, max_score, accuracy_pct, correct_count, incorrect_count, unattempted_count, section_breakdown_json, topic_breakdown_json, rank, percentile, needs_manual_grading, published_at, computed_at) VALUES ('res_seed_stu1_t2', ${sqlStr(stu1Att2)}, ${sqlStr(test2Id)}, ${sqlStr(studentIds[0])}, 8.5, ${test2Total}, 85.0, 2, 0, 1, ${sqlStr(JSON.stringify([{ sectionId: test2SecId, sectionTitle: 'Quantitative Aptitude', score: 8.5, maxScore: test2Total, correct: 2, incorrect: 0, unattempted: 1, timeSpentSeconds: 420 }]))}, ${sqlStr(JSON.stringify([{ topic: 'Algebra', correct: 1, incorrect: 0, unattempted: 0, accuracyPct: 100, score: 3, maxScore: 3 }, { topic: 'Time Speed Distance', correct: 1, incorrect: 0, unattempted: 0, accuracyPct: 100, score: 3, maxScore: 3 }]))}, 2, 92.4, 0, ${sqlStr(iso(-19))}, ${sqlStr(iso(-19))});`,
  );

  // Seed 2 currently active live attempts on Test #1 (student7 & student8) for Live Monitor demo
  for (const liveIdx of [6, 7]) {
    const stuId = studentIds[liveIdx];
    const attId = `att_live_${liveIdx}`;
    lines.push(
      `INSERT INTO attempts (id, test_id, student_id, session_token, status, started_at) VALUES (${sqlStr(attId)}, ${sqlStr(test1Id)}, ${sqlStr(stuId)}, 'live-seed-tok', 'in_progress', ${sqlStr(iso(-0.25))});`,
    );
    lines.push(
      `INSERT INTO attempt_live_state (attempt_id, test_id, student_id, current_question_id, current_section_id, question_index, answered_count, marked_count, last_heartbeat_at, visible_state, tab_switch_count, fullscreen_exit_count, warnings_count, updated_at) VALUES (${sqlStr(attId)}, ${sqlStr(test1Id)}, ${sqlStr(stuId)}, 'que_01_04', 'sec_01_dilr', 3, 3, 1, ${sqlStr(iso(0))}, ${liveIdx === 7 ? "'hidden'" : "'visible'"}, ${liveIdx === 7 ? 3 : 0}, ${liveIdx === 7 ? 1 : 0}, 0, ${sqlStr(iso(0))});`,
    );
    lines.push(
      `INSERT INTO attempt_events (id, attempt_id, type, question_id, metadata_json, created_at) VALUES (${sqlStr(`evt_live_${liveIdx}_1`)}, ${sqlStr(attId)}, 'question_viewed', 'que_01_01', '{}', ${sqlStr(iso(-0.2))}), (${sqlStr(`evt_live_${liveIdx}_2`)}, ${sqlStr(attId)}, 'answer_saved', 'que_01_01', '{}', ${sqlStr(iso(-0.15))});`,
    );
  }

  // 8. Timetable slots
  const ttEntries = [
    ['bat_alpha', 'VARC', 'RC Inference & Tone', 'Prof. Vikramaditya Sen', 'Room A-101 / Zoom #1', 1, '09:00', '10:30', '#6366f1'],
    ['bat_alpha', 'QA', 'Quadratic Equations & Inequalities', 'Prof. Anirudh Rao', 'Room A-101', 2, '10:45', '12:15', '#3b82f6'],
    ['bat_alpha', 'DILR', 'Games & Tournaments', 'Prof. Sneha Iyer', 'Room A-102', 3, '09:00', '10:30', '#8b5cf6'],
    ['bat_alpha', 'QA', 'Time, Speed & Distance', 'Prof. Anirudh Rao', 'Room A-101', 4, '11:00', '12:30', '#3b82f6'],
    ['bat_alpha', 'VARC', 'Para Jumbles & Summaries', 'Prof. Vikramaditya Sen', 'Room A-101', 5, '09:00', '10:30', '#6366f1'],
    ['bat_weekend', 'QA', 'Arithmetic Marathon', 'Prof. Anirudh Rao', 'Hall B-201', 6, '10:00', '13:00', '#3b82f6'],
    ['bat_weekend', 'VARC', 'Editorial Reading Lab', 'Prof. Vikramaditya Sen', 'Hall B-201', 0, '10:00', '12:00', '#6366f1'],
    ['bat_fasttrack', 'DILR', 'CAT Past Year Sets', 'Prof. Sneha Iyer', 'Online Live', 2, '19:00', '20:30', '#8b5cf6'],
    ['bat_fasttrack', 'QA', 'Geometry Sprint', 'Prof. Anirudh Rao', 'Online Live', 4, '19:00', '20:30', '#3b82f6'],
  ] as const;

  ttEntries.forEach((tt, idx) => {
    lines.push(
      `INSERT INTO timetable_slots (id, batch_id, subject, topic, teacher_name, room_or_link, day_of_week, start_time, end_time, color, is_cancelled, is_recurring) VALUES (${sqlStr(`tts_${idx + 1}`)}, ${sqlStr(tt[0])}, ${sqlStr(tt[1])}, ${sqlStr(tt[2])}, ${sqlStr(tt[3])}, ${sqlStr(tt[4])}, ${tt[5]}, ${sqlStr(tt[6])}, ${sqlStr(tt[7])}, ${sqlStr(tt[8])}, 0, 1);`,
    );
  });

  // 9. Attendance (12 days across VARC, DILR, QA; students 3, 9, 15 below 75%!)
  const subjects = ['VARC', 'DILR', 'QA'];
  for (let d = 1; d <= 12; d++) {
    const dt = dateStr(-d);
    const subj = subjects[d % 3];
    for (let sIdx = 0; sIdx < studentIds.length; sIdx++) {
      const stuId = studentIds[sIdx];
      const batchId = batchList[sIdx % 3].id;
      const isLowStudent = sIdx === 2 || sIdx === 8 || sIdx === 14;
      const status = isLowStudent
        ? d % 2 === 0
          ? 'absent'
          : 'present'
        : (sIdx + d) % 7 === 0
          ? 'absent'
          : (sIdx + d) % 9 === 0
            ? 'late'
            : 'present';
      lines.push(
        `INSERT INTO attendance_records (id, student_id, batch_id, date, subject, status, marked_by, updated_at) VALUES (${sqlStr(`attd_${d}_${sIdx}`)}, ${sqlStr(stuId)}, ${sqlStr(batchId)}, ${sqlStr(dt)}, ${sqlStr(subj)}, ${sqlStr(status)}, ${sqlStr(adminId)}, ${sqlStr(iso(-d * 24))});`,
      );
    }
  }

  // 10. Study Materials, Announcements, Doubts, Fees, Audit Logs
  const materials = [
    ['mat_1', 'CAT QA Formula Compendium 2026', 'Complete formulas for Arithmetic, Algebra, Geometry & Modern Math.', 'QA', 'All Quant', 'Link', null, 'https://en.wikipedia.org/wiki/Common_Admission_Test', null],
    ['mat_2', 'VARC 50 High-Frequency RC Passages', 'Curated philosophical, economic, and scientific reading passages with tone keys.', 'VARC', 'Reading Comprehension', 'PDF', null, 'https://arxiv.org/pdf/2103.00020', 'bat_alpha'],
    ['mat_3', 'DILR Arrangement & Matrix Workbook', '25 CAT-level sets with step-by-step grid templates.', 'DILR', 'Arrangements', 'PDF', null, 'https://arxiv.org/pdf/1706.03762', null],
  ] as const;

  for (const m of materials) {
    lines.push(
      `INSERT INTO study_materials (id, title, description, subject, topic, file_type, r2_key, external_url, file_size, batch_id, uploaded_by, created_at) VALUES (${sqlStr(m[0])}, ${sqlStr(m[1])}, ${sqlStr(m[2])}, ${sqlStr(m[3])}, ${sqlStr(m[4])}, ${sqlStr(m[5])}, ${sqlStr(m[6])}, ${sqlStr(m[7])}, 102400, ${sqlStr(m[8])}, ${sqlStr(adminId)}, ${sqlStr(iso(-40))});`,
    );
  }

  lines.push(
    `INSERT INTO announcements (id, title, body, target_type, created_by, created_at) VALUES ('ann_1', 'CAT 2026 Full Mock #01 Window Open', 'Mock #01 is live for all batches. Ensure a stable connection and attempt in one sitting.', 'all', ${sqlStr(adminId)}, ${sqlStr(iso(-10))});`,
  );
  lines.push(
    `INSERT INTO doubts (id, student_id, subject, topic, title, question_text, status, reply_text, replied_by, replied_at, created_at) VALUES ('dbt_1', ${sqlStr(studentIds[0])}, 'QA', 'Algebra', 'Shortcut for symmetric equations x + 1/x', 'Is there a direct identity for x^5 + 1/x^5 given x + 1/x = k?', 'answered', 'Yes! Multiply (x^2 + 1/x^2)(x^3 + 1/x^3) and subtract (x + 1/x).', ${sqlStr(adminId)}, ${sqlStr(iso(-12))}, ${sqlStr(iso(-16))}), ('dbt_2', ${sqlStr(studentIds[1])}, 'VARC', 'Para Jumbles', 'Mandatory pair spotting in 4-sentence TITA', 'How do we verify pronoun antecedents when two sentences start with "This"?', 'open', NULL, NULL, NULL, ${sqlStr(iso(-3))});`,
  );
  lines.push(
    `INSERT INTO payments (id, student_id, title, amount, due_date, paid_date, status, notes) VALUES ('fee_1', ${sqlStr(studentIds[0])}, 'CAT 2026 Full Program — Installment 1', 28000, ${sqlStr(dateStr(-30))}, ${sqlStr(dateStr(-31))}, 'paid', 'UPI Reference #441209'), ('fee_2', ${sqlStr(studentIds[0])}, 'CAT 2026 Test Series Add-on', 4500, ${sqlStr(dateStr(5))}, NULL, 'pending', 'Due next week'), ('fee_3', ${sqlStr(studentIds[2])}, 'CAT 2026 Full Program — Installment 2', 18000, ${sqlStr(dateStr(-5))}, NULL, 'overdue', 'Follow up with parent');`,
  );
  lines.push(
    `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, details_json, created_at) VALUES ('aud_seed_1', ${sqlStr(adminId)}, 'SYSTEM_SEEDED', 'system', 'init', '{"students":20,"batches":3,"tests":3}', ${sqlStr(iso(0))});`,
  );

  const seedSqlPath = path.resolve(process.cwd(), 'db/seed.sql');
  fs.writeFileSync(seedSqlPath, lines.join('\n') + '\n', 'utf8');
  console.log(`Generated ${seedSqlPath} (${lines.length} SQL statements)`);

  if (isLocal || isRemote) {
    const flag = isRemote ? '--remote' : '--local';
    console.log(`Applying seed.sql to D1 (${flag})...`);
    execSync(`npx wrangler d1 execute catalyst-db ${flag} --file=db/seed.sql --yes`, {
      stdio: 'inherit',
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
