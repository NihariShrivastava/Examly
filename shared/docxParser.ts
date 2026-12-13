import type { QuestionType } from './constants.ts';

export interface ParsedDocxOption {
  label: string;
  contentHtml: string;
  isCorrect: boolean;
}

export interface ParsedDocxQuestion {
  tempId: string;
  rawNumber: string;
  sectionName: string;
  type: QuestionType;
  promptHtml: string;
  passageGroupId?: string | null;
  passageContent?: string | null;
  options: ParsedDocxOption[];
  correctAnswer: string | string[];
  positiveMarks: number;
  negativeMarks: number;
  explanationHtml: string;
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
  warnings: string[];
  hasError: boolean;
}

export interface DocxParseResult {
  sections: string[];
  questions: ParsedDocxQuestion[];
  unparsableBlocks: Array<{ blockIndex: number; preview: string; reason: string }>;
}

const QUESTION_START_RE = /^(?:Q(?:uestion)?\.?\s*(\d+)[.):]?(?:\s+(.*))?|\(?(\d+)[.):]\s+(.+))$/i;
const OPTION_LINE_RE = /^\(?([A-F])[).:\]]\s+(.+)$/i;
const INLINE_OPTIONS_RE = /(?:^|\s)\(?([A-F])[).:\]]\s+/g;
const ANSWER_RE = /^(?:Correct\s*(?:Answer|Option)|Answer|Ans|Key)\s*(?::-|[:.\-–—])\s*(.+)$/i;
const YOUR_ANSWER_PLACEHOLDER_RE = /^Your\s+Answer\s*[:\-]\s*[_\-.\s]*$/i;
const MARKS_RE = /^(?:Marks|Positive\s*Marks|\+Marks)\s*:\s*([+-]?\d+(?:\.\d+)?)$/i;
const NEGATIVE_RE = /^(?:Negative(?:\s*Marks)?|-Marks)\s*:\s*([+-]?\d+(?:\.\d+)?)$/i;
const EXPLANATION_RE = /^(?:Explanation|Solution|Sol)\s*:\s*(.+)$/i;
const TOPIC_RE = /^(?:Topic|Subject)\s*:\s*(.+)$/i;
const DIFFICULTY_RE = /^(?:Difficulty|Level)\s*:\s*(easy|medium|hard)$/i;
const PASSAGE_RE =
  /^(?:(?:RC\s*)?Passage(?:\s*\d+)?|Directions?(?:\s+for\s+(?:Q(?:uestions?)?\.?\s*\d+[^:]*))?|Comprehension|Case\s*Study|Caselet|DILR\s*Set(?:\s*\d+)?|Set\s*\d+|Read\s+the\s+following\s+(?:passage|information|data|caselet)[^:]*)(?:\s*\([^)]+\))?\s*[:\-–—]?\s*(.*)$/i;
const PASSAGE_RANGE_RE = /(?:Q(?:uestions?)?\.?\s*)?(\d+)\s*(?:[-–—]|to)\s*(?:Q(?:uestions?)?\.?\s*)?(\d+)/i;
const SECTION_HEADING_RE = /^(?:SECTION|PART)\s+(?:[IVX0-9]+|[A-Z])(?:\s*[—–\-:]\s*|\s+)(.+)$/i;
const ANSWER_SECTION_RE =
  /^(?:(?:PART|SECTION)\s+(?:[IVX0-9]+|[A-Z])\s*[:\-–—.|]?\s*)?(?:(?:(?:QUICK\s+)?ANSWER\s*KEY|ANSWERS?\s*(?:KEY|SHEET)|KEY\s+TO\s+(?:QUESTIONS|TEST|PAPER)|(?:HINTS?\s*(?:&|AND)\s*)?(?:DETAILED\s+)?SOLUTIONS?(?:\s*(?:&|AND)\s*(?:ANSWER\s*KEY|EXPLANATIONS?))|STEP-BY-STEP\s+EXPLANATIONS?|CORRECT\s+ANSWERS?|ANSWERS?\s*(?:&|AND)\s*(?:DETAILED\s+)?(?:EXPLANATIONS?|SOLUTIONS?))\b.*|(?:ANSWERS?|SOLUTIONS?|KEY)(?:\s*\([^)]+\))?\s*[:\-–—.]?)$/i;

function isAnswerSectionHeading(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 100 || t.endsWith('?')) return false;
  return ANSWER_SECTION_RE.test(t);
}
const PART_HEADING_RE = /^PART\s+[IVX0-9]+\s*[:\-–—.]\s*.+$/i;
const ANSWER_SUBHEADING_RE =
  /^(?:Quick\s+Answer\s+Key(?:\s+Reference)?|Step-by-Step\s+Explanations?|Detailed\s+Solutions?|Answer\s+Key|VARC|DILR|LRDI|Quant(?:itative\s+Aptitude)?|Verbal\s+Ability)\s*[:\-–—.]?$/i;

function stripHtmlTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<t[dh][^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Splits mammoth-converted HTML into logical block items while keeping <table> and <img> intact.
 */
function extractHtmlBlocks(html: string): Array<{ text: string; html: string }> {
  const blocks: Array<{ text: string; html: string }> = [];
  // Match top-level p, li, h1-h6, table, blockquote
  const tagRe = /<(p|li|h[1-6]|table|blockquote)[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(html)) !== null) {
    const tag = match[1].toLowerCase();
    const fullHtml = match[0];
    const innerHtml = match[2];
    if (tag === 'table') {
      blocks.push({ text: `[TABLE] ${stripHtmlTags(innerHtml).trim()}`, html: fullHtml });
    } else {
      // A single <p> in Word might contain Shift+Enter <br/> line breaks
      const parts = innerHtml.split(/<br\s*\/?>/i);
      for (const part of parts) {
        const cleanText = stripHtmlTags(part).trim();
        const trimmedHtml = part.trim();
        if (cleanText.length > 0 || /<img\b/i.test(trimmedHtml)) {
          blocks.push({ text: cleanText, html: `<p>${trimmedHtml}</p>` });
        }
      }
    }
  }

  if (blocks.length === 0 && html.trim().length > 0) {
    // Plain text fallback
    for (const line of html.split(/\r?\n/)) {
      const t = stripHtmlTags(line).trim();
      if (t) blocks.push({ text: t, html: `<p>${t}</p>` });
    }
  }

  return blocks;
}

function splitInlineOptions(text: string): Array<{ label: string; content: string }> {
  const matches: Array<{ label: string; index: number; fullMatchLen: number }> = [];
  INLINE_OPTIONS_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_OPTIONS_RE.exec(text)) !== null) {
    matches.push({
      label: m[1].toUpperCase(),
      index: m.index,
      fullMatchLen: m[0].length,
    });
  }
  if (matches.length < 2) return [];
  const res: Array<{ label: string; content: string }> = [];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index + matches[i].fullMatchLen;
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
    res.push({
      label: matches[i].label,
      content: text.slice(start, end).trim(),
    });
  }
  return res;
}

interface AnswerKeyEntry {
  answer?: string;
  topic?: string;
  explanationHtml: string;
}

function parseQuestionHeaderMeta(rest: string): {
  hintedType?: QuestionType;
  topic?: string;
  remainingText: string;
} {
  const trimmed = rest.trim();
  const bracketMatch = /^\[([^\]]+)\]\s*(.*)$/.exec(trimmed);
  if (!bracketMatch) {
    return { remainingText: trimmed };
  }
  const tag = bracketMatch[1];
  const remainingText = bracketMatch[2].trim();

  let hintedType: QuestionType | undefined;
  if (/true\s*\/?\s*false/i.test(tag)) {
    hintedType = 'true_false';
  } else if (/\btita\b|\bnumeric\b/i.test(tag)) {
    hintedType = 'tita';
  } else if (/multi/i.test(tag)) {
    hintedType = 'mcq_multi';
  }

  let topic: string | undefined;
  const parts = tag.split(/[•|]/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    topic = parts[parts.length - 1];
  } else if (parts.length === 1 && !hintedType) {
    topic = parts[0];
  }

  return { hintedType, topic, remainingText };
}

function mergeAnswerKeyEntry(
  map: Map<string, AnswerKeyEntry>,
  qNum: string,
  patch: Partial<AnswerKeyEntry>,
) {
  const key = String(Number(qNum));
  const existing = map.get(key) ?? { explanationHtml: '' };
  if (patch.answer && !existing.answer) {
    existing.answer = patch.answer;
  } else if (patch.answer) {
    existing.answer = patch.answer;
  }
  if (patch.topic && !existing.topic) {
    existing.topic = patch.topic;
  }
  if (patch.explanationHtml) {
    existing.explanationHtml += patch.explanationHtml;
  }
  map.set(key, existing);
}

function parseAnswerTableHtml(tableHtml: string, map: Map<string, AnswerKeyEntry>) {
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(tableHtml)) !== null) {
    const cells: string[] = [];
    const cellRe = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowMatch[1])) !== null) {
      cells.push(stripHtmlTags(cellMatch[1]).replace(/\s+/g, ' ').trim());
    }
    if (cells.length < 2) continue;
    const numMatch = /^(?:Q(?:uestion)?\.?\s*)?(\d+)[.)]?$/i.exec(cells[0]);
    if (!numMatch) continue;
    const ans = cells[cells.length - 1].trim();
    if (!ans) continue;
    const topic = cells.length >= 4 && cells[2] ? cells[2] : undefined;
    mergeAnswerKeyEntry(map, numMatch[1], { answer: ans, topic });
  }
}

function stripTrailingTopicParen(raw: string): { answer: string; topic?: string } {
  const m = /^(.+?)\s{1,}\((.+)\)\s*$/.exec(raw.trim());
  if (m && m[1].trim().length > 0) {
    return { answer: m[1].trim(), topic: m[2].trim() };
  }
  return { answer: raw.trim() };
}

function applyAnswerAndValidate(q: ParsedDocxQuestion, negativeExplicit: boolean) {
  const warnings: string[] = [];
  const rawAns = typeof q.correctAnswer === 'string' ? q.correctAnswer.trim() : '';

  // Detect True / False either from header tag or from answer being True/False with no options
  if (q.type === 'true_false' || (q.options.length === 0 && /^(?:true|false)$/i.test(rawAns))) {
    q.type = 'true_false';
    if (q.options.length === 0) {
      q.options = [
        { label: 'A', contentHtml: 'True', isCorrect: false },
        { label: 'B', contentHtml: 'False', isCorrect: false },
      ];
    }
    if (!rawAns) {
      warnings.push('Missing Answer line (e.g., Answer: True).');
    } else {
      const norm = rawAns.toLowerCase();
      const targetLabel =
        norm === 'true' || norm === 't' || norm === 'a'
          ? 'A'
          : norm === 'false' || norm === 'f' || norm === 'b'
            ? 'B'
            : null;
      if (!targetLabel) {
        warnings.push(`Answer "${rawAns}" is not valid for True / False.`);
      } else {
        q.correctAnswer = targetLabel;
        for (const opt of q.options) {
          opt.isCorrect = opt.label.toUpperCase() === targetLabel;
        }
      }
    }
  } else if (q.options.length >= 2) {
    if (!rawAns) {
      warnings.push('Missing Answer line (e.g., Answer: B).');
    } else {
      const optionLabels = new Set(q.options.map((o) => o.label.toUpperCase()));
      let tokens: string[] = [];

      // Normalize prefixes like "Option B", "Options A & C", "(B) Consistency", "B) 30", "B. Consistency"
      const strippedPrefix = rawAns
        .replace(/^(?:correct\s+)?options?\s*(?:is|are|:|-)?\s*/i, '')
        .trim();

      // Check if it's a single leading option label followed by option text, e.g. "(B) Consistency", "B) 30", "B. Text", "B - Text"
      const singleWithTextMatch = /^\(?([A-F])\)?[).:\-\]]\s+\S+/i.exec(strippedPrefix);
      if (singleWithTextMatch && optionLabels.has(singleWithTextMatch[1].toUpperCase())) {
        tokens = [singleWithTextMatch[1].toUpperCase()];
      } else {
        // Otherwise extract all option-letter tokens separated by commas, &, "and", or spaces
        const rawTokens = strippedPrefix
          .replace(/\band\b/gi, ',')
          .replace(/[()[\]]/g, ' ')
          .split(/[,&\s]+/)
          .map((t) => t.replace(/[).:\-]+$/, '').trim().toUpperCase())
          .filter(Boolean);

        const labelTokens = rawTokens.filter((t) => optionLabels.has(t));
        tokens = labelTokens.length > 0 ? Array.from(new Set(labelTokens)) : rawTokens;
      }

      if (tokens.length > 1) {
        q.type = 'mcq_multi';
        q.correctAnswer = tokens;
      } else if (q.type !== 'rc_passage') {
        q.type = 'mcq_single';
        q.correctAnswer = tokens[0];
      }

      let matchedAny = false;
      for (const opt of q.options) {
        if (tokens.includes(opt.label.toUpperCase())) {
          opt.isCorrect = true;
          matchedAny = true;
        } else {
          opt.isCorrect = false;
        }
      }
      if (!matchedAny) {
        warnings.push(
          `Answer "${rawAns}" does not match any option (${q.options.map((o) => o.label).join(', ')}).`,
        );
      }
    }
  } else {
    // No options => TITA / Short Answer
    if (q.type !== 'rc_passage') {
      q.type = 'tita';
    }
    if (!negativeExplicit) {
      q.negativeMarks = 0;
    }
    if (!rawAns) {
      warnings.push('No options found and no Answer line detected.');
    }
  }

  q.warnings = warnings;
  q.hasError = warnings.length > 0;
}

export function parseDocxHtmlToQuestions(
  html: string,
  defaults: { positiveMarks?: number; negativeMarks?: number } = {},
): DocxParseResult {
  const defaultPos = defaults.positiveMarks ?? 3;
  const defaultNeg = defaults.negativeMarks ?? 1;
  const blocks = extractHtmlBlocks(html);

  const questions: ParsedDocxQuestion[] = [];
  const questionNums: string[] = [];
  const negativeExplicitFlags: boolean[] = [];
  const unparsableBlocks: Array<{ blockIndex: number; preview: string; reason: string }> = [];
  const answerKeyMap = new Map<string, AnswerKeyEntry>();

  let activePassage: string | null = null;
  let activePassageGroupId: string | null = null;
  let activePassageStartNum: number | null = null;
  let activePassageEndNum: number | null = null;
  let passageCounter = 0;
  let activeSectionName = 'Section 1';
  let activeSectionTopic = 'General';
  const discoveredSections: string[] = [];
  let collectingPassage = false;
  let inAnswerSection = false;
  let activeAnswerNum: string | null = null;
  let current: ParsedDocxQuestion | null = null;
  let currentNum = '';
  let currentNegExplicit = false;
  let activeField: 'prompt' | 'explanation' | 'option' | null = null;

  const finalizeCurrent = () => {
    if (!current) return;
    applyAnswerAndValidate(current, currentNegExplicit);
    questions.push(current);
    questionNums.push(currentNum);
    negativeExplicitFlags.push(currentNegExplicit);
    current = null;
    currentNum = '';
    currentNegExplicit = false;
    activeField = null;
  };

  for (let i = 0; i < blocks.length; i++) {
    const { text, html: blockHtml } = blocks[i];

    // Enter Answer Key / Detailed Solutions section at the end of the document
    if (isAnswerSectionHeading(text)) {
      finalizeCurrent();
      collectingPassage = false;
      inAnswerSection = true;
      activeAnswerNum = null;
      continue;
    }

    if (inAnswerSection) {
      if (ANSWER_SUBHEADING_RE.test(text)) {
        activeAnswerNum = null;
        continue;
      }

      if (blockHtml.trim().toLowerCase().startsWith('<table')) {
        parseAnswerTableHtml(blockHtml, answerKeyMap);
        continue;
      }

      // Pipe-delimited table row (e.g. "| 1 | Numeric (TITA) | Number Systems | 75 |")
      if (text.includes('|')) {
        const cells = text
          .split('|')
          .map((c) => c.trim())
          .filter(Boolean);
        if (cells.length >= 2) {
          const numMatch = /^(?:Q(?:uestion)?\.?\s*)?(\d+)[.)]?$/i.exec(cells[0]);
          if (numMatch) {
            const ans = cells[cells.length - 1];
            const topic = cells.length >= 4 ? cells[2] : undefined;
            mergeAnswerKeyEntry(answerKeyMap, numMatch[1], { answer: ans, topic });
            continue;
          }
          if (/^Q\.?\s*No\.?/i.test(cells[0])) continue;
        }
      }

      // Multi-column PDF answer key line, e.g. "1. (a)  2. (b)  3. (c)  4. (d)" or "1-A 2-B 3-C"
      const multiKeyRe = /(?:^|\s)(?:Q\.?\s*)?(\d+)\s*(?:[:\-–—.)\]]|\s)\s*\(?([A-F]|True|False|\d+(?:\.\d+)?)\)?(?=\s|$|,|;)/gi;
      const multiMatches = Array.from(text.matchAll(multiKeyRe));
      if (multiMatches.length >= 2) {
        for (const mm of multiMatches) {
          mergeAnswerKeyEntry(answerKeyMap, mm[1], { answer: mm[2].trim() });
        }
        continue;
      }

      // "Q1. Correct Answer: 75  (Number Systems)" or "Q1. Answer: C — The passage argues..." or "Ans 1: (B)"
      const solAnsMatch =
        /^(?:Q(?:uestion)?\.?\s*|Sol(?:ution)?\.?\s*|Ans(?:wer)?\.?\s*)?(\d+)[.):]?\s+(?:Correct\s*(?:Answer|Option)|Answer|Ans|Key)\s*[:\-]\s*(.+)$/i.exec(
          text,
        );
      if (solAnsMatch) {
        const qNum = solAnsMatch[1];
        const rawVal = solAnsMatch[2].trim();
        const inlineExpMatch = /^(.+?)\s+(?:—|–|-)\s+(.+)$/.exec(rawVal);
        const ansPart = inlineExpMatch ? inlineExpMatch[1].trim() : rawVal;
        const inlineExpHtml = inlineExpMatch ? `<p>${inlineExpMatch[2].trim()}</p>` : '';
        const { answer, topic } = stripTrailingTopicParen(ansPart);
        mergeAnswerKeyEntry(answerKeyMap, qNum, {
          answer,
          topic,
          explanationHtml: inlineExpHtml || undefined,
        });
        activeAnswerNum = String(Number(qNum));
        continue;
      }

      // Solution line starting directly with option letter + optional explanation, e.g. "Q1 (B) The passage...", "1. (b) Since...", "Q13 (B)"
      const solOptMatch =
        /^(?:(?:Q(?:uestion)?\.?\s*|Sol(?:ution)?\.?\s*)(\d+)[.):]?|(\d+)[.):])\s*\(?([A-F])\)?(?:[).:\-–—]|\s+(?:—|–|-)?)?\s*(.*)$/i.exec(
          text,
        );
      if (solOptMatch) {
        const qNum = solOptMatch[1] ?? solOptMatch[2];
        const ansLetter = solOptMatch[3].toUpperCase();
        const expRest = (solOptMatch[4] ?? '').trim();
        mergeAnswerKeyEntry(answerKeyMap, qNum, {
          answer: ansLetter,
          explanationHtml: expRest ? `<p>${expRest}</p>` : undefined,
        });
        activeAnswerNum = String(Number(qNum));
        continue;
      }

      // "Q1. ..." or "Solution 1: ..." inside Explanations section
      const solStartMatch = /^(?:Q(?:uestion)?\.?\s*|Sol(?:ution)?\.?\s*)(\d+)[.):]?\s*(.*)$/i.exec(text);
      if (solStartMatch) {
        const qNum = solStartMatch[1];
        activeAnswerNum = String(Number(qNum));
        const rest = solStartMatch[2].trim();
        if (rest) {
          // If rest is just "(b)" or "B" or "75", treat as answer rather than explanation
          if (/^\(?([A-F])\)?\.?$/i.test(rest) || /^(?:true|false|\d+(?:\.\d+)?)$/i.test(rest)) {
            mergeAnswerKeyEntry(answerKeyMap, qNum, { answer: rest.replace(/[().]/g, '') });
          } else {
            mergeAnswerKeyEntry(answerKeyMap, qNum, { explanationHtml: `<p>${rest}</p>` });
          }
        }
        continue;
      }

      // PDF-flattened Quick Answer Key table row: "1 Numeric (TITA) Number Systems 75"
      const pdfRowMatch =
        /^(\d+)\s+(?:Numeric\s*\(?TITA\)?|True\s*\/\s*False|MCQ(?:\s*\([^)]+\))?|TITA|Short\s*Answer)\b.*\s+([A-Za-z0-9.\-+/%]+)\s*$/i.exec(
          text,
        );
      if (pdfRowMatch) {
        mergeAnswerKeyEntry(answerKeyMap, pdfRowMatch[1], { answer: pdfRowMatch[2].trim() });
        continue;
      }

      // Compact key line: "1. B" / "1. (b)" / "1 - 75" / "1) True"
      const compactKeyMatch = /^(?:Q\.?\s*)?(\d+)\s*[:\-–—.)\]]\s*([A-Za-z0-9.,\s&/\-+%()[\]]{1,40})$/i.exec(text);
      if (compactKeyMatch) {
        const val = compactKeyMatch[2].trim();
        if (!activeAnswerNum || /^\(?([A-F])\)?\.?$/i.test(val) || /^(?:true|false|\d+(?:\.\d+)?)$/i.test(val)) {
          mergeAnswerKeyEntry(answerKeyMap, compactKeyMatch[1], { answer: val });
          continue;
        }
      }

      // Continuation paragraph of the active solution
      if (activeAnswerNum) {
        mergeAnswerKeyEntry(answerKeyMap, activeAnswerNum, { explanationHtml: blockHtml });
      }
      continue;
    }

    // Section heading (e.g. "Section I — VARC (Questions 1–10)" or "SECTION I VERBAL ABILITY & READING COMPREHENSION (VARC)")
    const secMatch = SECTION_HEADING_RE.exec(text);
    if (secMatch) {
      finalizeCurrent();
      collectingPassage = false;
      activePassage = null;
      activePassageGroupId = null;
      activePassageStartNum = null;
      activePassageEndNum = null;
      const rawSec = secMatch[1].trim();
      const cleanSec = rawSec.replace(/\s*\((?:Questions?|Q\.?)\s*\d+[^)]*\)\s*$/i, '').trim() || rawSec || 'Section 1';
      activeSectionName = cleanSec;
      activeSectionTopic = cleanSec;
      if (!discoveredSections.includes(cleanSec)) {
        discoveredSections.push(cleanSec);
      }
      continue;
    }

    // Passage header
    const passMatch = PASSAGE_RE.exec(text);
    if (passMatch) {
      finalizeCurrent();
      collectingPassage = true;
      passageCounter += 1;
      activePassageGroupId = `grp_import_${passageCounter}`;
      const rangeMatch = PASSAGE_RANGE_RE.exec(text);
      activePassageStartNum = rangeMatch ? Number(rangeMatch[1]) : null;
      activePassageEndNum = rangeMatch ? Number(rangeMatch[2]) : null;
      activePassage = passMatch[1] ? `<p>${passMatch[1]}</p>` : '';
      continue;
    }

    // Auto-detect Answer Key block even if heading was missing/mangled
    if (questions.length > 0) {
      const multiKeyCheckRe = /(?:^|\s)(?:Q\.?\s*)?(\d+)\s*(?:[:\-–—.)\]]|\s)\s*\(?([A-F]|True|False)\)?(?=\s|$|,|;)/gi;
      const multiCheck = Array.from(text.matchAll(multiKeyCheckRe));
      if (multiCheck.length >= 2 && multiCheck.every((m) => questionNums.includes(String(Number(m[1]))))) {
        finalizeCurrent();
        collectingPassage = false;
        inAnswerSection = true;
        activeAnswerNum = null;
        for (const mm of multiCheck) {
          mergeAnswerKeyEntry(answerKeyMap, mm[1], { answer: mm[2].trim() });
        }
        continue;
      }
    }

    // Question start
    const qMatch = QUESTION_START_RE.exec(text);
    if (qMatch) {
      const hasExplicitQPrefix = Boolean(qMatch[1]);
      const qNumDigits = qMatch[1] ?? qMatch[3] ?? String(questions.length + 1);
      const qNumVal = Number(qNumDigits);
      const restText = (qMatch[2] ?? qMatch[4] ?? '').trim();

      // Numbered clues inside a passage (e.g. "1. P sits..." inside "DIRECTIONS (QUESTIONS 9-10)") are part of the passage, NOT questions!
      if (
        collectingPassage &&
        !hasExplicitQPrefix &&
        ((activePassageStartNum !== null && qNumVal < activePassageStartNum) ||
          (questions.length > 0 && qNumVal <= Number(questionNums[questionNums.length - 1])))
      ) {
        activePassage = (activePassage ?? '') + blockHtml;
        continue;
      }

      // If this looks like "1. (b)" or "Q1. B" and Q1 was already parsed, it's an Answer Key line, NOT a new question!
      if (
        questionNums.includes(String(qNumVal)) &&
        (/^\(?([A-F])\)?\.?$/i.test(restText) || /^(?:true|false)$/i.test(restText))
      ) {
        finalizeCurrent();
        collectingPassage = false;
        inAnswerSection = true;
        activeAnswerNum = null;
        mergeAnswerKeyEntry(answerKeyMap, String(qNumVal), { answer: restText.replace(/[().]/g, '') });
        continue;
      }

      collectingPassage = false;
      finalizeCurrent();
      if (activePassageEndNum !== null && qNumVal > activePassageEndNum) {
        activePassage = null;
        activePassageGroupId = null;
        activePassageStartNum = null;
        activePassageEndNum = null;
      }
      const meta = parseQuestionHeaderMeta(restText);

      const rawNum = `Q${qNumVal}`;
      let promptHtml = '';
      if (meta.remainingText) {
        // Keep original inline formatting when no bracket metadata stripped it, otherwise wrap remaining text
        promptHtml =
          meta.remainingText === restText
            ? blockHtml.replace(/^(<p[^>]*>)\s*(?:Q(?:uestion)?\.?\s*\d+[.):]?|\(?\d+[.):])\s*/i, '$1')
            : `<p>${meta.remainingText}</p>`;
      }

      if (!discoveredSections.includes(activeSectionName)) {
        discoveredSections.push(activeSectionName);
      }

      current = {
        tempId: `docx-q-${questions.length + 1}`,
        rawNumber: rawNum,
        sectionName: activeSectionName,
        type: activePassage ? 'rc_passage' : (meta.hintedType ?? 'mcq_single'),
        promptHtml,
        passageGroupId: activePassage ? activePassageGroupId : null,
        passageContent: activePassage,
        options: [],
        correctAnswer: '',
        positiveMarks: defaultPos,
        negativeMarks: defaultNeg,
        explanationHtml: '',
        topic: meta.topic || activeSectionTopic,
        difficulty: 'medium',
        warnings: [],
        hasError: false,
      };
      currentNum = String(Number(qNumDigits));
      currentNegExplicit = false;
      activeField = 'prompt';
      continue;
    }

    if (collectingPassage && !current) {
      activePassage = (activePassage ?? '') + blockHtml;
      continue;
    }

    if (!current) {
      if (PART_HEADING_RE.test(text)) continue;
      // Ignore leading title/instructions unless it looks like an orphan option/answer
      if (OPTION_LINE_RE.test(text) || ANSWER_RE.test(text)) {
        unparsableBlocks.push({
          blockIndex: i,
          preview: text.slice(0, 80),
          reason: 'Option or Answer appeared before any question number (Q1. / 1.).',
        });
      }
      continue;
    }

    // Ignore blank "Your Answer: ____________" lines in practice sheets
    if (YOUR_ANSWER_PLACEHOLDER_RE.test(text)) {
      continue;
    }

    // Metadata lines inside a question
    const ansMatch = ANSWER_RE.exec(text);
    if (ansMatch) {
      current.correctAnswer = ansMatch[1].trim();
      activeField = null;
      continue;
    }

    const marksMatch = MARKS_RE.exec(text);
    if (marksMatch) {
      current.positiveMarks = Math.abs(Number(marksMatch[1]));
      activeField = null;
      continue;
    }

    const negMatch = NEGATIVE_RE.exec(text);
    if (negMatch) {
      current.negativeMarks = Math.abs(Number(negMatch[1]));
      currentNegExplicit = true;
      activeField = null;
      continue;
    }

    const expMatch = EXPLANATION_RE.exec(text);
    if (expMatch) {
      current.explanationHtml = blockHtml.replace(/^(<p[^>]*>)\s*(?:Explanation|Solution|Sol)\s*:\s*/i, '$1');
      activeField = 'explanation';
      continue;
    }

    const topicMatch = TOPIC_RE.exec(text);
    if (topicMatch) {
      current.topic = topicMatch[1].trim();
      activeField = null;
      continue;
    }

    const diffMatch = DIFFICULTY_RE.exec(text);
    if (diffMatch) {
      current.difficulty = diffMatch[1].toLowerCase() as 'easy' | 'medium' | 'hard';
      activeField = null;
      continue;
    }

    // Check inline multiple options on a single line (e.g. "A) 10   B) 20   C) 30   D) 40")
    const inlineOpts = splitInlineOptions(text);
    if (inlineOpts.length >= 2) {
      for (const opt of inlineOpts) {
        current.options.push({
          label: opt.label,
          contentHtml: `<p>${opt.content}</p>`,
          isCorrect: false,
        });
      }
      activeField = 'option';
      continue;
    }

    // Single option line
    const optMatch = OPTION_LINE_RE.exec(text);
    if (optMatch) {
      const label = optMatch[1].toUpperCase();
      const isMarkedCorrect = /(?:\s*(?:✓|✔|\[correct\]|\(correct\)))\s*$/i.test(optMatch[2]);
      const contentHtml = blockHtml
        .replace(/^(<p[^>]*>)\s*\(?[A-F][).:\]]\s*/i, '$1')
        .replace(/\s*(?:✓|✔|\[correct\]|\(correct\))\s*(<\/p>)$/i, '$1');
      if (isMarkedCorrect && !current.correctAnswer) {
        current.correctAnswer = label;
      }
      current.options.push({
        label,
        contentHtml: contentHtml || `<p>${optMatch[2]}</p>`,
        isCorrect: false,
      });
      activeField = 'option';
      continue;
    }

    // Continuation lines (tables, images, multi-paragraph prompts/explanations)
    if (activeField === 'explanation') {
      current.explanationHtml += blockHtml;
    } else if (activeField === 'option' && current.options.length > 0) {
      current.options[current.options.length - 1].contentHtml += blockHtml;
    } else {
      current.promptHtml += blockHtml;
    }
  }

  finalizeCurrent();

  // Merge answers, topics, and explanations from Part II Answer Key / Solutions section
  if (answerKeyMap.size > 0) {
    for (let idx = 0; idx < questions.length; idx++) {
      const q = questions[idx];
      const entry = answerKeyMap.get(questionNums[idx]);
      if (!entry) continue;

      if (entry.answer && (!q.correctAnswer || (typeof q.correctAnswer === 'string' && !q.correctAnswer.trim()))) {
        q.correctAnswer = entry.answer;
      }
      if (entry.topic && q.topic === 'General') {
        q.topic = entry.topic;
      }
      if (entry.explanationHtml && !q.explanationHtml.trim()) {
        q.explanationHtml = entry.explanationHtml;
      }
      applyAnswerAndValidate(q, negativeExplicitFlags[idx]);
    }
  }

  return {
    sections: discoveredSections.length > 0 ? discoveredSections : ['Section 1'],
    questions,
    unparsableBlocks,
  };
}
