import { describe, it, expect } from 'vitest';
import { parseDocxHtmlToQuestions } from '../shared/docxParser.ts';

describe('Word (.docx) Question Parser', () => {
  it('parses MCQs with options, answer, marks, negative, and explanation', () => {
    const html = `
      <p>Q1. What is 15% of 200?</p>
      <p>A) 20</p>
      <p>B) 30</p>
      <p>C) 25</p>
      <p>D) 35</p>
      <p>Answer: B</p>
      <p>Marks: 3</p>
      <p>Negative: 1</p>
      <p>Explanation: 0.15 * 200 = 30.</p>
    `;

    const result = parseDocxHtmlToQuestions(html);
    expect(result.questions).toHaveLength(1);
    const q = result.questions[0];
    expect(q.type).toBe('mcq_single');
    expect(q.options).toHaveLength(4);
    expect(q.options[1].isCorrect).toBe(true);
    expect(q.positiveMarks).toBe(3);
    expect(q.negativeMarks).toBe(1);
    expect(q.hasError).toBe(false);
  });

  it('detects TITA questions when no options are present', () => {
    const html = `
      <p>Q2. Find the remainder when 2^10 is divided by 7.</p>
      <p>Answer: 2</p>
      <p>Marks: 3</p>
      <p>Negative: 0</p>
    `;

    const result = parseDocxHtmlToQuestions(html);
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].type).toBe('tita');
    expect(result.questions[0].correctAnswer).toBe('2');
    expect(result.questions[0].negativeMarks).toBe(0);
  });

  it('parses inline options on a single line and flags missing answers', () => {
    const html = `
      <p>Q3. Pick the odd one out.</p>
      <p>A) Alpha B) Beta C) Gamma D) Chair</p>
    `;

    const result = parseDocxHtmlToQuestions(html);
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].options).toHaveLength(4);
    expect(result.questions[0].hasError).toBe(true);
    expect(result.questions[0].warnings.length).toBeGreaterThan(0);
  });

  it('parses Part I questions + Part II Answer Key & Detailed Solutions without duplicating questions', () => {
    const html = `
      <p>CAT Quantitative Aptitude &amp; LRDI Practice Set 2</p>
      <p>PART I: PRACTICE QUESTIONS</p>
      <p>Question 1  [Numeric (TITA) • Number Systems]</p>
      <p>Let N be a positive integer such that the sum of all positive divisors of N is 124. What is N?</p>
      <p>Your Answer: ________________________</p>
      <p>Question 2  [True / False • Algebra &amp; Inequalities]</p>
      <p>True or False: For all real values of x, y, and z, x^2 + 4y^2 + 9z^2 >= 2xy + 6yz + 3zx.</p>
      <p>Your Answer: ________________________</p>
      <p>Question 5  [True / False • Averages &amp; Statistics]</p>
      <p>True or False: The maximum possible value of the largest integer is 45.</p>
      <p>Your Answer: ________________________</p>
      <p>Question 10  [Numeric (TITA) • Data Interpretation (Percentage Change)]</p>
      <p>What is the total number of tasks across Alpha and Beta combined in Q2?</p>
      <p>Your Answer: ________________________</p>
      <p>PART II: ANSWER KEY &amp; DETAILED SOLUTIONS</p>
      <p>Quick Answer Key Reference</p>
      <table>
        <tr><th>Q. No.</th><th>Question Format</th><th>Topic Area</th><th>Correct Answer</th></tr>
        <tr><td>1</td><td>Numeric (TITA)</td><td>Number Systems</td><td>75</td></tr>
        <tr><td>2</td><td>True / False</td><td>Algebra &amp; Inequalities</td><td>True</td></tr>
        <tr><td>5</td><td>True / False</td><td>Averages &amp; Statistics</td><td>False</td></tr>
        <tr><td>10</td><td>Numeric (TITA)</td><td>Data Interpretation (Percentage Change)</td><td>98</td></tr>
      </table>
      <p>Step-by-Step Explanations</p>
      <p>Q1. Correct Answer: 75  (Number Systems)</p>
      <p>Therefore, N = 5^2 * 3 = 75.</p>
      <p>Q2. Correct Answer: True  (Algebra &amp; Inequalities)</p>
      <p>Sum of squares is always non-negative. Hence, True.</p>
      <p>Q5. Correct Answer: False  (Averages &amp; Statistics)</p>
      <p>Maximum value is 60 (not 45). Hence, False.</p>
      <p>Q10. Correct Answer: 98  (Data Interpretation (Percentage Change))</p>
      <p>Combined Q2 tasks = 50 + 48 = 98.</p>
    `;

    const result = parseDocxHtmlToQuestions(html);
    expect(result.questions).toHaveLength(4);
    expect(result.questions.every((q) => !q.hasError)).toBe(true);

    expect(result.questions[0].type).toBe('tita');
    expect(result.questions[0].correctAnswer).toBe('75');
    expect(result.questions[0].topic).toBe('Number Systems');
    expect(result.questions[0].promptHtml).not.toContain('Your Answer');
    expect(result.questions[0].explanationHtml).toContain('75');

    expect(result.questions[1].type).toBe('true_false');
    expect(result.questions[1].correctAnswer).toBe('A');
    expect(result.questions[1].options.map((o) => o.isCorrect)).toEqual([true, false]);

    expect(result.questions[2].type).toBe('true_false');
    expect(result.questions[2].correctAnswer).toBe('B');
    expect(result.questions[2].options.map((o) => o.isCorrect)).toEqual([false, true]);

    expect(result.questions[3].type).toBe('tita');
    expect(result.questions[3].correctAnswer).toBe('98');
    expect(result.questions[3].topic).toBe('Data Interpretation (Percentage Change)');
  });

  it('parses Section I/II/III + Set passages + Answer Key & Explanations with em-dash explanations', () => {
    const html = `
      <p>CAT Mock Practice Set</p>
      <p>Section I — VARC (Questions 1–10)</p>
      <p>1. What is the central idea?</p>
      <p>A. Road widening is always ineffective.</p>
      <p>B. Congestion is caused only by poor driving habits.</p>
      <p>C. Transport solutions should account for how people change their behaviour.</p>
      <p>D. Public transport is the only solution.</p>
      <p>Section II — DILR (Questions 11–20)</p>
      <p>Set 1 (Q11–15): Five students A, B, C, D and E scored different marks.</p>
      <p>11. Who scored the highest?</p>
      <p>A. A</p>
      <p>B. B</p>
      <p>C. C</p>
      <p>D. D</p>
      <p>Section III — Quantitative Aptitude (Questions 21–30)</p>
      <p>30. A number is first increased by 20% and then decreased by 20%.</p>
      <p>A. No change</p>
      <p>B. 2% decrease</p>
      <p>C. 4% decrease</p>
      <p>D. 4% increase</p>
      <p>Answer Key &amp; Explanations</p>
      <p>VARC</p>
      <p>Q1. Answer: C — The passage argues that policy must account for behavioural responses over time.</p>
      <p>DILR</p>
      <p>Q11. Answer: D — The order is D &gt; C &gt; A &gt; B &gt; E.</p>
      <p>Quantitative Aptitude</p>
      <p>Q30. Answer: C — Taking 100: after +20% it is 120; after -20% it is 96, a net 4% decrease.</p>
    `;

    const result = parseDocxHtmlToQuestions(html);
    expect(result.questions).toHaveLength(3);
    expect(result.questions.every((q) => !q.hasError)).toBe(true);

    expect(result.questions[0].topic).toBe('VARC');
    expect(result.questions[0].correctAnswer).toBe('C');
    expect(result.questions[0].options[2].isCorrect).toBe(true);
    expect(result.questions[0].options[3].contentHtml).not.toContain('Section II');
    expect(result.questions[0].explanationHtml).toContain('behavioural responses');

    expect(result.questions[1].topic).toBe('DILR');
    expect(result.questions[1].passageContent).toContain('Five students A, B, C, D and E');
    expect(result.questions[1].correctAnswer).toBe('D');
    expect(result.questions[1].options[3].isCorrect).toBe(true);
    expect(result.questions[1].options[3].contentHtml).not.toContain('Section III');

    expect(result.questions[2].topic).toBe('Quantitative Aptitude');
    expect(result.questions[2].correctAnswer).toBe('C');
    expect(result.questions[2].options[2].isCorrect).toBe(true);
    expect(result.questions[2].options[3].contentHtml).not.toContain('Answer Key');
  });

  it('extracts correct options from PDF-style Answer: (B) Text, Option B, multi-column Answer Key, and checkmarks', () => {
    const html = `
      <p>1. What is 2 + 2?</p>
      <p>(a) 3</p>
      <p>(b) 4</p>
      <p>(c) 5</p>
      <p>(d) 6</p>
      <p>Ans: (b) 4</p>
      <p>2. Capital of France?</p>
      <p>A) Berlin</p>
      <p>B) Madrid</p>
      <p>C) Paris</p>
      <p>D) Rome</p>
      <p>Correct Option: C</p>
      <p>3. Which is a prime number?</p>
      <p>A) 4</p>
      <p>B) 9</p>
      <p>C) 11 ✓</p>
      <p>D) 15</p>
      <p>4. Largest planet?</p>
      <p>(A) Mars</p>
      <p>(B) Jupiter</p>
      <p>(C) Venus</p>
      <p>(D) Mercury</p>
      <p>5. Boiling point of water in C?</p>
      <p>(A) 50</p>
      <p>(B) 90</p>
      <p>(C) 100</p>
      <p>(D) 120</p>
      <p>ANSWER KEY</p>
      <p>4. (b)   5. (c)</p>
    `;

    const result = parseDocxHtmlToQuestions(html);
    expect(result.questions).toHaveLength(5);
    expect(result.questions.every((q) => !q.hasError)).toBe(true);

    expect(result.questions[0].type).toBe('mcq_single');
    expect(result.questions[0].correctAnswer).toBe('B');
    expect(result.questions[0].options[1].isCorrect).toBe(true);

    expect(result.questions[1].correctAnswer).toBe('C');
    expect(result.questions[1].options[2].isCorrect).toBe(true);

    expect(result.questions[2].correctAnswer).toBe('C');
    expect(result.questions[2].options[2].isCorrect).toBe(true);
    expect(result.questions[2].options[2].contentHtml).not.toContain('✓');

    expect(result.questions[3].correctAnswer).toBe('B');
    expect(result.questions[3].options[1].isCorrect).toBe(true);

    expect(result.questions[4].correctAnswer).toBe('C');
    expect(result.questions[4].options[2].isCorrect).toBe(true);
  });

  it('auto-detects sections, linked passage ranges with passageGroupId, and marks answer key options', () => {
    const html = `
      <p>Section A — VARC (Questions 1–3)</p>
      <p>Directions (Q1–Q2): Read the following passage carefully.</p>
      <p>Urban forests cool down city blocks by up to 4 degrees Celsius.</p>
      <p>1. By how much can urban forests cool city blocks?</p>
      <p>(A) 1 degree</p>
      <p>(B) 4 degrees</p>
      <p>(C) 10 degrees</p>
      <p>(D) 15 degrees</p>
      <p>2. Which word best describes the effect?</p>
      <p>(A) Heating</p>
      <p>(B) Cooling</p>
      <p>(C) Drying</p>
      <p>(D) Flooding</p>
      <p>3. Standalone grammar question after passage range.</p>
      <p>(A) Option A</p>
      <p>(B) Option B</p>
      <p>Section B — Quantitative Aptitude</p>
      <p>4. What is 12 * 12?</p>
      <p>(A) 120</p>
      <p>(B) 144</p>
      <p>ANSWER KEY (Practice Paper)</p>
      <p>1. (b)  2. (b)  3. (a)  4. (b)</p>
    `;

    const result = parseDocxHtmlToQuestions(html);
    expect(result.sections).toEqual(['VARC', 'Quantitative Aptitude']);
    expect(result.questions).toHaveLength(4);
    expect(result.questions.every((q) => !q.hasError)).toBe(true);

    // Q1 & Q2 share passageGroupId and passageContent in VARC
    expect(result.questions[0].sectionName).toBe('VARC');
    expect(result.questions[0].passageGroupId).toBeTruthy();
    expect(result.questions[0].passageGroupId).toBe(result.questions[1].passageGroupId);
    expect(result.questions[0].passageContent).toContain('Urban forests cool down');
    expect(result.questions[0].options[1].isCorrect).toBe(true);
    expect(result.questions[1].options[1].isCorrect).toBe(true);

    // Q3 is outside Q1-Q2 range, so passage cleared
    expect(result.questions[2].passageGroupId).toBeNull();
    expect(result.questions[2].passageContent).toBeNull();
    expect(result.questions[2].options[0].isCorrect).toBe(true);

    // Q4 is in Quantitative Aptitude
    expect(result.questions[3].sectionName).toBe('Quantitative Aptitude');
    expect(result.questions[3].options[1].isCorrect).toBe(true);
  });

  it('never turns Answer Key lines into fake questions even with subtitles or missing headings', () => {
    const html = `
      <p>1. First question?</p>
      <p>(A) Alpha</p>
      <p>(B) Beta</p>
      <p>2. Second question?</p>
      <p>(A) Gamma</p>
      <p>(B) Delta</p>
      <p>Answer Key - CAT Mock Paper 2026</p>
      <p>1. (b)</p>
      <p>2. (a)</p>
    `;

    const result = parseDocxHtmlToQuestions(html);
    expect(result.questions).toHaveLength(2);
    expect(result.questions[0].options[1].isCorrect).toBe(true);
    expect(result.questions[1].options[0].isCorrect).toBe(true);

    const htmlNoHeading = `
      <p>1. First question?</p>
      <p>(A) Alpha</p>
      <p>(B) Beta</p>
      <p>2. Second question?</p>
      <p>(A) Gamma</p>
      <p>(B) Delta</p>
      <p>1. (b)</p>
      <p>2. (a)</p>
    `;
    const result2 = parseDocxHtmlToQuestions(htmlNoHeading);
    expect(result2.questions).toHaveLength(2);
    expect(result2.questions[0].options[1].isCorrect).toBe(true);
    expect(result2.questions[1].options[0].isCorrect).toBe(true);
  });

  it('parses the exact 15-question 3-section CAT Mock PDF with passage clues 1-5 and Q1 (B) answer table', () => {
    const html = `
      <p>Common Admission Test (CAT) — Mock Question Paper</p>
      <p>SECTION I VERBAL ABILITY &amp; READING COMPREHENSION (VARC)</p>
      <p>DIRECTIONS (QUESTIONS 1–3): READ THE PASSAGE CAREFULLY AND ANSWER THE QUESTIONS THAT FOLLOW.</p>
      <p>For decades, behavioral economists have challenged the classical assumption.</p>
      <p>Q1. According to the passage, why does institutional inertia often persist?</p>
      <p>(A) Individuals lack access.</p>
      <p>(B) Potential disadvantages of change are perceived more acutely.</p>
      <p>(C) Classical economic models.</p>
      <p>(D) Cognitive heuristics eliminate.</p>
      <p>Q2. Which of the following best describes the relationship?</p>
      <p>(A) Cognitive heuristics are deliberate.</p>
      <p>(B) Status quo bias is a specific manifestation.</p>
      <p>(C) Status quo bias precedes.</p>
      <p>(D) Mutually exclusive.</p>
      <p>Q3. The author's primary purpose in the passage is to:</p>
      <p>(A) argue for abandonment.</p>
      <p>(B) quantify exact losses.</p>
      <p>(C) explain the psychological mechanisms.</p>
      <p>(D) propose a framework.</p>
      <p>Q4. Para-Summary: Select the option that best captures the essence.</p>
      <p>(A) Strict exclusionary reserves.</p>
      <p>(B) Modern ecology favors integrating sustainable human land use.</p>
      <p>(C) Rotational grazing only.</p>
      <p>(D) Early conservationists ignored.</p>
      <p>Q5. Odd Sentence Out: Four sentences related to a topic are given below.</p>
      <p>(A) Epigraphy allows historians.</p>
      <p>(B) Stone inscriptions.</p>
      <p>(C) Modern digital typography.</p>
      <p>(D) Royal edicts.</p>
      <p>SECTION II DATA INTERPRETATION &amp; LOGICAL REASONING (DILR)</p>
      <p>DIRECTIONS (QUESTIONS 6–8): STUDY THE TABLE BELOW AND ANSWER THE QUESTIONS THAT FOLLOW.</p>
      <p>Region Quarter 1 (Q1) Quarter 2 (Q2) Quarter 3 (Q3) Quarter 4 (Q4)</p>
      <p>North Zone 120 150 180 150</p>
      <p>Q6. What is the percentage contribution of the West Zone?</p>
      <p>(A) 30.00%</p>
      <p>(B) 33.33%</p>
      <p>(C) 35.50%</p>
      <p>(D) 37.50%</p>
      <p>Q7. Which region recorded the highest percentage growth?</p>
      <p>(A) North Zone</p>
      <p>(B) South Zone</p>
      <p>(C) East Zone</p>
      <p>(D) West Zone</p>
      <p>Q8. What is the ratio of total sales?</p>
      <p>(A) 12 : 13</p>
      <p>(B) 15 : 16</p>
      <p>(C) 6 : 7</p>
      <p>(D) 1 : 1</p>
      <p>DIRECTIONS (QUESTIONS 9–10): READ THE LOGICAL CONDITIONS BELOW AND ANSWER THE QUESTIONS.</p>
      <p>Five executives—P, Q, R, S, and T—are seated in a single row facing North.</p>
      <p>1. P sits immediately to the left of the Marketing executive.</p>
      <p>2. R sits at one of the extreme ends of the row and works in IT.</p>
      <p>3. Exactly two people sit between R and S, who works in Finance.</p>
      <p>4. Q sits immediately to the right of S.</p>
      <p>5. The Operations executive sits at the exact center of the row.</p>
      <p>Q9. Who among the following works in the Operations department?</p>
      <p>(A) P</p>
      <p>(B) Q</p>
      <p>(C) S</p>
      <p>(D) T</p>
      <p>Q10. Which department does P belong to?</p>
      <p>(A) HR; 1st from the left</p>
      <p>(B) HR; 2nd from the left</p>
      <p>(C) Marketing; 3rd from the left</p>
      <p>(D) Operations; 3rd from the left</p>
      <p>SECTION III QUANTITATIVE APTITUDE (QA)</p>
      <p>Q11. A merchant marks up the cost price by 40%.</p>
      <p>(A) 0.8% Profit</p>
      <p>(B) 0.8% Loss</p>
      <p>(C) 1.2% Profit</p>
      <p>(D) 2.0% Loss</p>
      <p>Q12. Pipes A and B can fill an empty cistern.</p>
      <p>(A) 8 hours</p>
      <p>(B) 9 hours</p>
      <p>(C) 10 hours</p>
      <p>(D) 12 hours</p>
      <p>Q13. If log2(x - 1) + log2(x + 1) = 3, what is x?</p>
      <p>(A) 2</p>
      <p>(B) 3</p>
      <p>(C) 4</p>
      <p>(D) 9</p>
      <p>Q14. A 60-liter mixture contains milk and water.</p>
      <p>(A) 10 liters</p>
      <p>(B) 12 liters</p>
      <p>(C) 15 liters</p>
      <p>(D) 18 liters</p>
      <p>Q15. How many distinct 4-digit even numbers?</p>
      <p>(A) 36</p>
      <p>(B) 42</p>
      <p>(C) 48</p>
      <p>(D) 54</p>
      <p>ANSWER KEY SOLUTIONS &amp; EXPLANATIONS</p>
      <p>Q. No.</p>
      <p>Correct</p>
      <p>Option</p>
      <p>Concise Explanation</p>
      <p>Q1 (B) The second paragraph states that individuals frame disadvantages of change.</p>
      <p>Q2 (B) The first paragraph notes that cognitive heuristics introduce biases.</p>
      <p>Q3 (C) The passage focuses on explaining how cognitive heuristics work.</p>
      <p>Q4 (B) The text contrasts early exclusionary conservation.</p>
      <p>Q5 (C) Sentences A, B, and D discuss ancient epigraphy.</p>
      <p>Q6 (B) Zone totals: North = 600, West Zone share = 33.33%.</p>
      <p>Q7 (A) Growth from Q1 to Q3: North = 50%.</p>
      <p>Q8 (A) Q2 total = 600, Q4 total = 650. Ratio = 12 : 13.</p>
      <p>Q9 (D) From left to right, the unique valid arrangement.</p>
      <p>Q10 (A) Following the valid seating order from left to right.</p>
      <p>Q11 (A) Let CP = 100. Net profit = 0.8%.</p>
      <p>Q12 (C) Net part filled per hour = 1/10. Total time = 10 hours.</p>
      <p>Q13 (B)</p>
      <p>log2[(x - 1)(x + 1)] = 3 =&gt; x = 3.</p>
      <p>Q14 (B) Initial milk = 36 L. Water to add = 12 liters.</p>
      <p>Q15 (B) Thousands digit can be 5, 6, or 8. Total = 42.</p>
    `;

    const result = parseDocxHtmlToQuestions(html);
    expect(result.sections).toEqual([
      'VERBAL ABILITY & READING COMPREHENSION (VARC)',
      'DATA INTERPRETATION & LOGICAL REASONING (DILR)',
      'QUANTITATIVE APTITUDE (QA)',
    ]);
    expect(result.questions).toHaveLength(15);
    expect(result.questions.every((q) => !q.hasError)).toBe(true);
    expect(result.questions.map((q) => q.correctAnswer)).toEqual([
      'B', 'B', 'C', 'B', 'C',
      'B', 'A', 'A', 'D', 'A',
      'A', 'C', 'B', 'B', 'B',
    ]);
    expect(result.questions[8].passageContent).toContain('P sits immediately to the left');
    expect(result.questions[8].passageContent).toContain('Operations executive sits at the exact center');
    expect(result.questions[12].explanationHtml).toContain('x = 3');
  });
});
