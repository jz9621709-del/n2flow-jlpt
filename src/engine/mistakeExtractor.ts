import tutorFaqRaw from "../data/tutorFaq.json";
import type {
  MistakeDetail,
  MistakeDraft,
  MistakeExample,
  MistakeItem,
  MistakeTable,
  MistakeType,
  PersistedN2State,
} from "../types";
import { LESSONS, getLesson } from "./curriculum";

interface FAQEntry {
  keys: string[];
  title: string;
  answer: string;
}

const FAQ_LIST = tutorFaqRaw as FAQEntry[];

const MISTAKE_TYPE_LABEL: Record<MistakeType, string> = {
  particle: "助词 / 语法",
  conjugation: "动词变形",
  meaning: "词汇 / 词义",
  listening: "听力盲区",
};

/** Maps legacy mistake types (e.g. "reading") seamlessly to "meaning". */
export function normalizeMistakeType(raw: unknown): MistakeType {
  if (raw === "meaning" || raw === "reading") return "meaning";
  if (raw === "particle" || raw === "conjugation" || raw === "listening") return raw;
  return "particle";
}

const SOURCE_LABEL: Record<MistakeItem["source"], string> = {
  ai: "AI 私教收录",
  review: "艾宾浩斯遗忘回流",
  manual: "手动快速记录",
};

const KANA_REGEX = /[\u3040-\u309f\u30a0-\u30ff]/;

export interface MistakeInfoRow {
  label: string;
  value: string;
  speakText?: string;
  highlight?: "red" | "cobalt" | "emerald" | "amber";
}

export interface MistakeDisplaySheet {
  infoRows: MistakeInfoRow[];
  table: MistakeTable | null;
  examples: MistakeExample[];
  markdownDetail?: string;
}

/** Returns true when text contains Japanese kana (safe trigger for JP TTS controls). */
export function hasJapaneseKana(text: string): boolean {
  return KANA_REGEX.test(text);
}

function stripMarkdown(s: string): string {
  return s
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^[#>*\-\s·]+/, "")
    .trim();
}

function normalizeToken(s: string): string {
  return s.toLowerCase().replace(/[\s　？?。、，,!！「」『』()（）/／・]/g, "");
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Matches FAQ entries by longest specific key so single-kana particles never hijack multi-kana words like "はず". */
export function findMatchingFaq(input: string): FAQEntry | null {
  const q = normalizeToken(input);
  if (!q) return null;

  let best: FAQEntry | null = null;
  let bestScore = 0;

  for (const item of FAQ_LIST) {
    let itemScore = 0;
    for (const rawKey of item.keys) {
      const k = normalizeToken(rawKey);
      if (!k) continue;
      if (k.length === 1) {
        const standalone = new RegExp(
          `(?<![\\u3040-\\u309f\\u30a0-\\u30ff])${escapeRegex(k)}(?![\\u3040-\\u309f\\u30a0-\\u30ff])`,
          "i"
        );
        if (standalone.test(input)) {
          itemScore = Math.max(itemScore, 1);
        }
      } else if (q.includes(k)) {
        itemScore = Math.max(itemScore, k.length);
      }
    }
    if (itemScore > bestScore) {
      bestScore = itemScore;
      best = item;
    }
  }

  return best;
}

/** Infers mistake category from question + explanation text. */
export function inferMistakeType(text: string): MistakeType {
  if (/听力|聴解|听不懂|语速|听写|shadowing/i.test(text)) return "listening";
  if (
    /变形|て形|た形|ない形|ます形|可能形|被动|使役|假定|意志|命令|五段|一段|自动词|他动词|音便/.test(
      text
    )
  ) {
    return "conjugation";
  }
  if (/词库检索|是什么意思|什么意思|词义|释义|含义|中文意思|中文释义|近义词|反义词|词汇|单词/.test(text)) {
    return "meaning";
  }
  if (
    !/助词|接续|句型|语法/.test(text) &&
    /翻译|读音|假名|发音|汉字/.test(text)
  ) {
    return "meaning";
  }
  return "particle";
}

/** Parses all pipe-delimited Markdown tables cleanly into structured objects. */
export function parseMarkdownTables(md: string): MistakeTable[] {
  const lines = md.split(/\r?\n/);
  const tables: MistakeTable[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (line.startsWith("|") && i + 1 < lines.length && lines[i + 1].trim().startsWith("|")) {
      const rawRows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cells = lines[i]
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => stripMarkdown(c));
        rawRows.push(cells);
        i += 1;
      }
      if (rawRows.length >= 3) {
        const headers = rawRows[0].filter((h) => h.length > 0);
        const body = rawRows
          .slice(2)
          .filter((r) => r.some((cell) => cell.length > 0 && !/^[\s:-]+$/.test(cell)))
          .map((r) => r.slice(0, Math.max(1, headers.length)));
        if (headers.length > 0 && body.length > 0) {
          tables.push({ headers, rows: body });
        }
      }
      continue;
    }
    i += 1;
  }

  return tables;
}

/** Extracts bullet point comparisons ("**key**：desc" or "key → desc") into a tidy table when no Markdown table exists. */
function extractBulletComparisonTable(md: string): MistakeTable | null {
  const rows: string[][] = [];
  for (const rawLine of md.split(/\r?\n/)) {
    const line = rawLine.trim();
    const boldColon = line.match(/^(?:[-·]|\d+\.)\s+\*\*([^*]+)\*\*\s*[：:—\-]\s*(.+)$/);
    if (boldColon) {
      const left = boldColon[1].trim();
      const right = stripMarkdown(boldColon[2]);
      if (left && right) {
        rows.push([left, right]);
      }
    } else {
      const arrowBullet = line.match(/^(?:[-·]|\d+\.)\s+(.+?)\s*(?:→|=>)\s*(.+)$/);
      if (arrowBullet) {
        const left = stripMarkdown(arrowBullet[1]);
        const right = stripMarkdown(arrowBullet[2]);
        if (left && right) {
          rows.push([left, right]);
        }
      }
    }
    if (rows.length >= 8) break;
  }
  if (rows.length < 2) return null;
  return {
    title: "要点辨析对照表",
    headers: ["语法 / 规则", "核心说明与示例"],
    rows,
  };
}

/** Extracts Japanese example sentence pairs from Markdown replies, deduplicated by JP text. */
export function extractExamplesFromMarkdown(md: string): MistakeExample[] {
  const examples: MistakeExample[] = [];
  const seen = new Set<string>();

  const pushUnique = (jpRaw: string, cnRaw: string, noteRaw?: string) => {
    const jp = stripMarkdown(jpRaw)
      .replace(/^["「『]+|["」』]+$/g, "")
      .trim();
    const cn = stripMarkdown(cnRaw).trim();
    if (!jp || !hasJapaneseKana(jp) || jp.length < 3 || jp.length > 68) return;
    if (seen.has(jp)) return;
    seen.add(jp);
    examples.push({
      jp,
      cn: cn || "参见下方解析",
      ...(noteRaw ? { note: stripMarkdown(noteRaw) } : {}),
    });
  };

  for (const rawLine of md.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("###") || /^\|[\s\-:|]+\|$/.test(line)) continue;

    // 1. Japanese phrase + parenthesized Chinese translation: e.g. 部屋に猫がいます（猫在房间里）
    const parenMatches = line.matchAll(
      /([\u3040-\u30ff\u4e00-\u9fafー〜～][^（()\n|]{2,46}?[。！？\u3040-\u30ff\u4e00-\u9faf])（([^）]{2,40})）/g
    );
    for (const m of parenMatches) {
      const jpPart = m[1].replace(/^\*\*|\*\*$/g, "").trim();
      const cnPart = m[2].trim();
      if (hasJapaneseKana(jpPart) && !/^[（(]/.test(jpPart) && !hasJapaneseKana(cnPart)) {
        pushUnique(jpPart, cnPart);
      }
    }

    // 2. Quoted JP followed by → meaning: 「彼は来るはずだ」→ 他应该会来
    const arrowMatch = line.match(
      /[「『]?([\u3040-\u30ff\u4e00-\u9fafー][^「」\n]{2,42}?[。！？]?)[」』]?\s*(?:→|=>|＝|=)\s*["“]?([^\n|]{2,48})/
    );
    if (arrowMatch && hasJapaneseKana(arrowMatch[1]) && !hasJapaneseKana(arrowMatch[2])) {
      pushUnique(arrowMatch[1], arrowMatch[2]);
    }

    if (examples.length >= 6) break;
  }

  return examples.slice(0, 6);
}

/** Extracts lesson number (1..80) from text if explicitly mentioned. */
export function extractLessonIdFromText(text: string, fallback: number): number {
  const cnMatch = text.match(/第\s*(\d{1,2})\s*课/);
  if (cnMatch) {
    const id = parseInt(cnMatch[1], 10);
    if (id >= 1 && id <= 80) return id;
  }
  const lMatch = text.match(/\bL(\d{1,2})\b/i);
  if (lMatch) {
    const id = parseInt(lMatch[1], 10);
    if (id >= 1 && id <= 80) return id;
  }
  return Math.min(80, Math.max(1, fallback));
}

function findMatchingVocab(query: string, limit = 5) {
  const q = normalizeToken(query);
  if (!q) return [];
  const exact: Array<{ lessonId: number; kana: string; kanji: string; cn: string; pos?: string }> =
    [];
  const partial: typeof exact = [];

  for (const lesson of LESSONS) {
    for (const v of lesson.vocab) {
      const kNorm = normalizeToken(v.kana);
      const jNorm = normalizeToken(v.kanji || "");
      const cNorm = normalizeToken(v.cn);
      if (kNorm === q || (jNorm && jNorm === q)) {
        exact.push({ lessonId: lesson.id, ...v });
      } else if (
        q.length >= 2 &&
        (kNorm.includes(q) || (jNorm && jNorm.includes(q)) || cNorm.includes(q))
      ) {
        partial.push({ lessonId: lesson.id, ...v });
      }
      if (exact.length + partial.length >= limit * 2) break;
    }
  }
  return [...exact, ...partial].slice(0, limit);
}

function extractMatchingLine(md: string, pattern: RegExp, maxLen = 90): string | undefined {
  for (const rawLine of md.split(/\r?\n/)) {
    const line = stripMarkdown(rawLine);
    if (!line || rawLine.trim().startsWith("###") || rawLine.trim().startsWith("|")) continue;
    if (pattern.test(line)) {
      return line.length > maxLen ? `${line.slice(0, maxLen - 1)}…` : line;
    }
  }
  return undefined;
}

const NON_KNOWLEDGE_SIGNATURES = [
  "### 积分不足",
  "### 本地规则引擎回复",
  "### 已为你直接调整学习日期",
  "### 已按商店实时价",
  "### 已校准第",
  "### 已把第",
  "### 已把全部",
  "### 已提速",
  "### 已将主线切换",
  "### 已在明日插入",
  "### 已加入错题本",
  "### 最近错题画像",
  "### 已自动扣除",
  "### 请先问一个问题",
  "### 暂无历史问答可收录",
  "### 本周 AI 学习周报",
];

const QUESTION_OUTER_REGEX =
  /^(?:请问|帮我|麻烦|我想问|请问一下|问一下|能告诉我|查一下)|(?:怎么区分|怎么用|怎么读|怎么念|怎么写|怎么变|如何区分|如何用|如何记忆|是什么意思|什么意思|啥意思|为什么|为何|区别是什么|有啥区别|有什么区别|哪里不一样|怎么选|选哪个|用哪个|能否|可以吗|怎么办|(?:吗|呢)\s*[？?]?)$/;

const BOILERPLATE_LINE_REGEX =
  /^(?:很好的问题|好问题|好的[，,！!。]?$|当然可以|当然[，,！!]|没问题[，,！!。]?$|明白了|收到|以下是|下面为你|下面帮你|接下来为你|为你整理|具体来说[，,：:\s]*$|我们可以这样看|关于这个问题|已自动整理|已为你整理|在\s*[\d,]+\s*词.*找到)/;

/** Returns true when text looks like a user question or lookup prompt rather than a declarative takeaway. */
export function isQuestionLikeText(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (/[?？]\s*$/.test(t)) return true;
  const withoutQuotes = t.replace(/[「『"“][^」』"”]*[」』"”]/g, "").trim();
  return QUESTION_OUTER_REGEX.test(withoutQuotes || t);
}

/** Returns true when text is a bare lead-in ending in a colon or conversational filler. */
export function isBoilerplateLeadIn(text: string): boolean {
  const t = text.trim();
  if (t.length < 4) return true;
  if (/[：:]\s*$/.test(t)) return true;
  return BOILERPLATE_LINE_REGEX.test(t);
}

function clipClean(text: string, maxLen: number): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (s.length <= maxLen) return s;
  const minCut = Math.floor(maxLen * 0.62);
  for (const sep of ["。", "；", "，", "; ", ", "]) {
    const idx = s.lastIndexOf(sep, maxLen - 1);
    if (idx >= minCut) {
      return sep === "。" ? s.slice(0, idx + 1) : `${s.slice(0, idx).trimEnd()}…`;
    }
  }
  return `${s.slice(0, maxLen - 1).trimEnd()}…`;
}

function isSameOrContained(a: string, b: string): boolean {
  const na = normalizeToken(a);
  const nb = normalizeToken(b);
  if (!na || !nb) return false;
  return na === nb || (na.length >= 8 && nb.includes(na)) || (nb.length >= 8 && na.includes(nb));
}

function cleanCandidateLine(raw: string): string {
  return stripMarkdown(raw)
    .replace(/^(?:[-·*]|\d+\.)\s+/, "")
    .trim();
}

function extractDeclarativeTakeaways({
  trimmed,
  headingTitle,
  type,
  vocabHits,
  table,
  examples,
  mistakePoint,
  memoryTip,
  grammarRule,
}: {
  trimmed: string;
  headingTitle: string;
  type: MistakeType;
  vocabHits: Array<{ lessonId: number; kana: string; kanji: string; cn: string; pos?: string }>;
  table?: MistakeTable;
  examples: MistakeExample[];
  mistakePoint?: string;
  memoryTip?: string;
  grammarRule?: string;
}): { front: string; note: string } {
  const cleanHeading =
    headingTitle && !isQuestionLikeText(headingTitle) && !isBoilerplateLeadIn(headingTitle)
      ? headingTitle
      : "";

  const lines = trimmed.split(/\r?\n/);
  const proseCandidates: string[] = [];
  const ruleBullets: string[] = [];

  let explicitConclusion = "";
  let firstProseSubstantive = "";

  for (const rawLine of lines) {
    const t = rawLine.trim();
    if (!t || t.startsWith("###") || t.startsWith("|") || /^>/.test(t) || /^[-*_]{3,}$/.test(t)) {
      continue;
    }

    const isBullet = /^(?:[-·*]|\d+\.)\s+/.test(t);
    const clean = cleanCandidateLine(t);
    if (!clean || isQuestionLikeText(clean) || isBoilerplateLeadIn(clean)) {
      continue;
    }

    // Priority 1: Explicit AI conclusion line
    if (!explicitConclusion) {
      const conclMatch = clean.match(
        /^(?:核心结论|一句话总结|一句话记法|核心总结|总结|结论|核心区别|核心释义|要点总结|速记口诀|速记|核心)\s*[：:]\s*(.+)$/
      );
      if (conclMatch) {
        const body = conclMatch[1].trim();
        if (body && !isQuestionLikeText(body) && !isBoilerplateLeadIn(body)) {
          explicitConclusion = body.length >= 8 ? body : clean;
        }
      }
    }

    if (isBullet) {
      const kvBullet = t.match(/^(?:[-·*]|\d+\.)\s+\*\*([^*]+)\*\*\s*[：:—\-]\s*(.+)$/);
      const arrowBullet = !kvBullet
        ? t.match(/^(?:[-·*]|\d+\.)\s+(.+?)\s*(?:→|=>)\s*(.+)$/)
        : null;
      const colonBullet =
        !kvBullet && !arrowBullet
          ? t.match(/^(?:[-·*]|\d+\.)\s+([^：:]{1,22})[：:]\s*(.+)$/)
          : null;

      if (kvBullet) {
        const left = stripMarkdown(kvBullet[1]);
        const right = stripMarkdown(kvBullet[2]);
        if (left && right && !isQuestionLikeText(right)) {
          ruleBullets.push(`${left}：${right}`);
        }
      } else if (arrowBullet) {
        const left = stripMarkdown(arrowBullet[1]);
        const right = stripMarkdown(arrowBullet[2]);
        if (left && right && !isQuestionLikeText(right)) {
          ruleBullets.push(`${left} → ${right}`);
        }
      } else if (colonBullet) {
        const left = stripMarkdown(colonBullet[1]);
        const right = stripMarkdown(colonBullet[2]);
        if (
          left &&
          right &&
          !/^(?:⚠️|易错|注意|提示|误区|坑)/.test(left) &&
          !isQuestionLikeText(right)
        ) {
          ruleBullets.push(`${left}：${right}`);
        }
      }
      if (ruleBullets.length === 0) {
        proseCandidates.push(clean);
      }
    } else {
      proseCandidates.push(clean);
      if (
        !firstProseSubstantive &&
        ruleBullets.length === 0 &&
        (clean.length >= 14 ||
          (clean.length >= 8 &&
            /(?:是|表示|指|用于|接|区别|强调|相当于|规则|意思|。)/.test(clean)))
      ) {
        firstProseSubstantive = clean;
      }
    }
  }

  let headline = "";
  let vocabNote = "";

  // Priority 1: Explicit conclusion line
  if (explicitConclusion) {
    headline = explicitConclusion;
  }

  // Priority 2: Vocab lookup match
  if (!headline && vocabHits.length > 0 && (type === "meaning" || trimmed.includes("词库检索"))) {
    const top = vocabHits[0];
    headline = top.kanji ? `${top.kanji}（${top.kana}）：${top.cn}` : `${top.kana}：${top.cn}`;
    vocabNote = `${top.pos ? `${top.pos} · ` : ""}出自第 ${top.lessonId} 课${
      vocabHits.length > 1 ? `（关联 ${vocabHits.length} 个词条）` : ""
    }`;
  }

  // Priority 3: Substantive prose before bullets -> parallel bullet synthesis -> other prose -> table -> fields
  if (!headline && firstProseSubstantive) {
    headline = firstProseSubstantive;
  }

  if (!headline && ruleBullets.length >= 2) {
    const condensed = ruleBullets
      .slice(0, 3)
      .map((b) =>
        b
          .replace(/(?:（[^）]{5,}）|\([^)]{5,}\))/g, "")
          .replace(/\s*⚠️.*$/, "")
          .trim()
      )
      .filter(Boolean);
    const joined = condensed.join("；");
    headline =
      cleanHeading && cleanHeading.length <= 14 && !joined.includes(cleanHeading)
        ? `${cleanHeading}：${joined}`
        : joined;
  }

  if (!headline && ruleBullets.length === 1) {
    headline = ruleBullets[0];
  }

  if (!headline && proseCandidates.length > 0) {
    const preferred =
      proseCandidates.find(
        (p) =>
          p.length >= 8 &&
          /(?:是|表示|指|用于|接|变|→|＝|=|区别|强调|相当于|意思|规则|不|都)/.test(p)
      ) ?? proseCandidates[0];
    headline = preferred;
  }

  if (!headline && table && table.rows.length > 0) {
    const rowSummary = table.rows
      .slice(0, 3)
      .map((r) => (r.length >= 2 ? `${r[0]}：${r[1]}` : r[0]))
      .filter(Boolean)
      .join("；");
    if (rowSummary) {
      headline =
        cleanHeading && cleanHeading.length <= 14 && !rowSummary.includes(cleanHeading)
          ? `${cleanHeading}：${rowSummary}`
          : rowSummary;
    }
  }

  if (!headline) {
    headline = memoryTip || grammarRule || mistakePoint || cleanHeading || "AI 解析重点存档";
  }

  const front = clipClean(headline, 66);

  // Complementary subline (never repeats headline, never question/boilerplate)
  const exampleHint =
    examples.length > 0 ? `例：${examples[0].jp}（${examples[0].cn}）` : "";
  const tableHint =
    table && table.rows.length > 0 && table.rows[0].length >= 2
      ? `${table.rows[0][0]}：${table.rows[0][1]}`
      : "";
  const notePool = [
    vocabNote,
    mistakePoint,
    memoryTip,
    grammarRule,
    ...proseCandidates.slice(0, 4),
    exampleHint,
    tableHint,
  ];

  let note = "";
  for (const cand of notePool) {
    if (!cand) continue;
    const c = cand.trim();
    if (!c || isQuestionLikeText(c) || isBoilerplateLeadIn(c)) continue;
    if (isSameOrContained(c, front)) continue;
    note = clipClean(c, 82);
    break;
  }

  return { front, note };
}

/** Converts a Coach Q&A exchange into a richly structured MistakeDraft ready for 1-click saving. */
export function buildMistakeDraftFromExchange({
  question,
  reply,
  state,
  fallbackLessonId,
}: {
  question?: string;
  reply: string;
  state: Pick<PersistedN2State, "currentLesson">;
  fallbackLessonId?: number;
}): MistakeDraft | null {
  const trimmed = reply.trim();
  if (trimmed.length < 16) return null;
  if (NON_KNOWLEDGE_SIGNATURES.some((sig) => trimmed.includes(sig))) {
    return null;
  }

  const combinedText = `${question ?? ""}\n${trimmed}`;
  const headingMatch = trimmed.match(/^###\s+(.+)$/m);
  const headingTitle = headingMatch
    ? stripMarkdown(headingMatch[1])
        .replace(/^词库检索[「「]?/, "")
        .replace(/[」」]$/, "")
        .trim()
    : "";

  const tables = parseMarkdownTables(trimmed);
  let table: MistakeTable | undefined = tables[0]
    ? {
        title: headingTitle ? `${headingTitle} · 对比详表` : "详细对照表",
        ...tables[0],
      }
    : extractBulletComparisonTable(trimmed) ?? undefined;

  const examples = extractExamplesFromMarkdown(trimmed);
  const type = inferMistakeType(combinedText);
  let lessonId = extractLessonIdFromText(
    combinedText,
    fallbackLessonId ?? state.currentLesson
  );

  const mistakePoint = extractMatchingLine(
    trimmed,
    /容易错|易错|注意|别被|坑|误区|特殊形|例外|区别|避免|不能|不是|⚠️/,
    110
  );
  const memoryTip = extractMatchingLine(
    trimmed,
    /口诀|记法|记住|速记|一句话|按行记|视角|规则/,
    110
  );
  const grammarRule = extractMatchingLine(
    trimmed,
    /接续|词尾|普通形|连用形|词干|自动词|他动词|主语|对象/,
    110
  );

  // Enrich vocab details if topic matches a curriculum entry
  const quotedInQuestion = question?.match(/[「『"“]([^」』"”]{1,16})[」』"”]/);
  const rawSearchSource =
    headingTitle || quotedInQuestion?.[1] || question || "";
  const cleanSearch = stripMarkdown(
    rawSearchSource.replace(
      /是什么意思|什么意思|怎么读|读音|翻译|查一下|是什么|查词|查|区分|怎么用/g,
      ""
    )
  )
    .replace(/[「」『』"“”？?！!。，,啊呀呢吗吧\s]+/g, "")
    .trim();
  const vocabHits =
    cleanSearch.length >= 1 && cleanSearch.length <= 16 ? findMatchingVocab(cleanSearch, 4) : [];

  let reading: string | undefined;
  let meaning: string | undefined;
  if (vocabHits.length > 0 && (type === "meaning" || trimmed.includes("词库检索"))) {
    const top = vocabHits[0];
    reading = top.kana;
    meaning = top.cn;
    lessonId = top.lessonId;
    if (!table) {
      table = {
        title: `词库检索「${top.kanji || top.kana}」详表`,
        headers: ["日文", "假名", "词性", "中文释义", "所属课次"],
        rows: vocabHits.map((h) => [
          h.kanji || h.kana,
          h.kana,
          h.pos || "—",
          h.cn,
          `第 ${h.lessonId} 课`,
        ]),
      };
    }
  }

  const { front, note } = extractDeclarativeTakeaways({
    trimmed,
    headingTitle,
    type,
    vocabHits,
    table,
    examples,
    mistakePoint,
    memoryTip,
    grammarRule,
  });

  const detail: MistakeDetail = {
    ...(reading ? { reading } : {}),
    ...(meaning ? { meaning } : {}),
    ...(grammarRule ? { grammarRule } : {}),
    ...(mistakePoint ? { mistakePoint } : {}),
    ...(memoryTip ? { memoryTip } : {}),
    ...(question?.trim() ? { sourceQuestion: question.trim() } : {}),
    ...(examples.length > 0 ? { examples } : {}),
    ...(table ? { table } : {}),
    markdownDetail: trimmed,
  };

  return {
    type,
    front,
    note,
    lessonId,
    detail,
  };
}

/** Builds a detailed MistakeDraft directly from an inline user topic such as "荷物" or "に 和 で". */
export function buildMistakeDraftFromTopic(
  rawTopic: string,
  state: Pick<PersistedN2State, "currentLesson">
): MistakeDraft {
  const cleaned = rawTopic.replace(/[「」『』"“”']/g, "").trim();

  // 1. Check FAQ entries first (longest key / exact boundary match)
  const matchedFaq = findMatchingFaq(cleaned);
  if (matchedFaq) {
    const reply = `### ${matchedFaq.title}\n\n${matchedFaq.answer}`;
    const draft = buildMistakeDraftFromExchange({
      question: cleaned,
      reply,
      state,
    });
    if (draft) return draft;
  }

  // 2. Check curriculum vocab (5,805 words)
  const vocabHits = findMatchingVocab(cleaned, 5);
  if (vocabHits.length > 0) {
    const top = vocabHits[0];
    return {
      type: "meaning",
      front: clipClean(
        top.kanji ? `${top.kanji}（${top.kana}）：${top.cn}` : `${top.kana}：${top.cn}`,
        66
      ),
      note: `${top.pos ? `${top.pos} · ` : ""}出自第 ${top.lessonId} 课`,
      lessonId: top.lessonId,
      detail: {
        reading: top.kana,
        meaning: top.cn,
        mistakePoint: `注意词义与假名：${top.kanji ? `${top.kanji}（${top.kana}）→ ${top.cn}` : `${top.kana} → ${top.cn}`}`,
        sourceQuestion: rawTopic,
        table: {
          title: `新标日词库匹配详表（共 ${vocabHits.length} 项）`,
          headers: ["日文", "假名", "词性", "中文释义", "所属课次"],
          rows: vocabHits.map((h) => [
            h.kanji || h.kana,
            h.kana,
            h.pos || "—",
            h.cn,
            `第 ${h.lessonId} 课`,
          ]),
        },
      },
    };
  }

  // 3. Check explicit lesson reference
  const lessonMatch = cleaned.match(/第\s*(\d{1,2})\s*课/);
  if (lessonMatch) {
    const id = Math.min(80, Math.max(1, parseInt(lessonMatch[1], 10)));
    const l = getLesson(id);
    if (l) {
      const grammarSummary = l.grammar.slice(0, 2).join("；");
      return {
        type: inferMistakeType(cleaned),
        front: clipClean(
          grammarSummary
            ? `第 ${l.id} 课核心句型：${grammarSummary}`
            : `第 ${l.id} 课《${l.title}》重点难点复盘`,
          66
        ),
        note: `L${l.id}《${l.title}》（${l.book} · ${l.level}）`,
        lessonId: l.id,
        detail: {
          sourceQuestion: rawTopic,
          grammarRule: l.grammar[0],
          table: {
            title: `第 ${l.id} 课核心语法一览`,
            headers: ["序号", "语法 / 句型考点", "等级"],
            rows: l.grammar.map((g, idx) => [String(idx + 1).padStart(2, "0"), g, l.level]),
          },
        },
      };
    }
  }

  // 4. Generic split on colon / dash
  const parts = cleaned.split(/\s*[:：—]\s*/);
  const headPart = parts[0]?.trim() || cleaned;
  const tailPart = parts.slice(1).join(" · ").trim();
  const front = tailPart ? clipClean(`${headPart}：${tailPart}`, 66) : clipClean(headPart, 66);
  const note = tailPart ? "重点难点对比存档" : "通过 AI 私教快捷收录的重点错题";

  return {
    type: inferMistakeType(cleaned),
    front,
    note,
    lessonId: extractLessonIdFromText(cleaned, state.currentLesson),
    detail: {
      meaning: tailPart || undefined,
      sourceQuestion: rawTopic,
      mistakePoint: "建议结合当日课文例句与自测遮挡模式反复巩固",
    },
  };
}

function deriveSummaryFromDetailFields(
  d: MistakeDetail | undefined,
  rawFront: string,
  rawNote: string
): { headline: string; subline?: string } {
  const pool: string[] = [];
  if (d?.meaning && rawFront && !isQuestionLikeText(rawFront) && rawFront.length <= 16) {
    pool.push(`${rawFront}：${d.meaning}`);
  }
  if (d?.meaning) pool.push(d.meaning);
  if (rawNote && !isQuestionLikeText(rawNote) && !isBoilerplateLeadIn(rawNote)) {
    pool.push(rawNote);
  }
  if (d?.memoryTip) pool.push(d.memoryTip);
  if (d?.grammarRule) pool.push(d.grammarRule);
  if (d?.mistakePoint) pool.push(d.mistakePoint);
  if (d?.table && d.table.rows.length > 0) {
    const rowSummary = d.table.rows
      .slice(0, 3)
      .map((r) => (r.length >= 2 ? `${r[0]}：${r[1]}` : r[0]))
      .filter(Boolean)
      .join("；");
    if (rowSummary) pool.push(rowSummary);
  }
  if (d?.examples && d.examples.length > 0) {
    pool.push(`例：${d.examples[0].jp}（${d.examples[0].cn}）`);
  }

  const cleanCandidates = pool
    .map((x) => x.trim())
    .filter((x) => x.length >= 4 && !isQuestionLikeText(x) && !isBoilerplateLeadIn(x));

  const headline = cleanCandidates[0] ? clipClean(cleanCandidates[0], 66) : rawFront;
  const sub = cleanCandidates.find((c, idx) => idx > 0 && !isSameOrContained(c, headline));
  return {
    headline,
    ...(sub ? { subline: clipClean(sub, 82) } : {}),
  };
}

/** Sanitizes an AI-provided MistakeDraft so collapsed headline is always a declarative takeaway, never a user question. */
export function sanitizeAIMistakeDraft(draft: MistakeDraft): MistakeDraft {
  const type = normalizeMistakeType(draft.type);
  const rawFront = (draft.front || "").trim();
  const rawNote = (draft.note || "").trim();
  const srcQ = draft.detail?.sourceQuestion?.trim();

  const frontLooksBad =
    !rawFront ||
    isQuestionLikeText(rawFront) ||
    isBoilerplateLeadIn(rawFront) ||
    (!!srcQ && isSameOrContained(rawFront, srcQ));

  let front = rawFront;
  let note = rawNote;
  const nextDetail: MistakeDetail = { ...(draft.detail ?? {}) };

  if (frontLooksBad) {
    if (rawFront && !nextDetail.sourceQuestion) {
      nextDetail.sourceQuestion = rawFront;
    }
    if (nextDetail.markdownDetail) {
      const rebuilt = buildMistakeDraftFromExchange({
        question: nextDetail.sourceQuestion,
        reply: nextDetail.markdownDetail,
        state: { currentLesson: draft.lessonId ?? 1 },
        fallbackLessonId: draft.lessonId,
      });
      if (rebuilt && !isQuestionLikeText(rebuilt.front) && !isBoilerplateLeadIn(rebuilt.front)) {
        front = rebuilt.front;
        if (!note || isQuestionLikeText(note) || isBoilerplateLeadIn(note) || isSameOrContained(note, front)) {
          note = rebuilt.note;
        }
      }
    }
    if (!front || isQuestionLikeText(front) || isBoilerplateLeadIn(front) || (!!srcQ && isSameOrContained(front, srcQ))) {
      const derived = deriveSummaryFromDetailFields(nextDetail, rawFront, rawNote);
      front = derived.headline;
      if (!note || isQuestionLikeText(note) || isBoilerplateLeadIn(note) || isSameOrContained(note, front)) {
        note = derived.subline ?? "";
      }
    }
  } else if (nextDetail.meaning && rawFront.length <= 12 && !/[：:=→是]/.test(rawFront)) {
    front = clipClean(`${rawFront}：${nextDetail.meaning}`, 66);
  }

  if (note && (isQuestionLikeText(note) || isBoilerplateLeadIn(note) || isSameOrContained(note, front))) {
    const derived = deriveSummaryFromDetailFields(nextDetail, front, "");
    note = derived.subline ?? (derived.headline !== front ? derived.headline : "");
  }

  return {
    ...draft,
    type,
    front: clipClean(front || "AI 解析重点存档", 66),
    note: note ? clipClean(note, 82) : "",
    detail: Object.keys(nextDetail).length > 0 ? nextDetail : undefined,
  };
}

/** Returns the collapsed card summary for any MistakeItem; guarantees AI entries display useful declarative info. */
export function getCollapsedSummaryForMistake(m: MistakeItem): {
  headline: string;
  subline?: string;
} {
  if (m.source !== "ai") {
    return {
      headline: m.front,
      ...(m.note ? { subline: m.note } : {}),
    };
  }

  const rawFront = (m.front || "").trim();
  const rawNote = (m.note || "").trim();
  const srcQ = m.detail?.sourceQuestion?.trim();

  const frontValid =
    !!rawFront &&
    !isQuestionLikeText(rawFront) &&
    !isBoilerplateLeadIn(rawFront) &&
    (!srcQ || !isSameOrContained(rawFront, srcQ)) &&
    !(m.detail?.meaning && rawFront.length <= 12 && !/[：:=→是]/.test(rawFront));

  if (frontValid) {
    let subline: string | undefined;
    if (
      rawNote &&
      !isQuestionLikeText(rawNote) &&
      !isBoilerplateLeadIn(rawNote) &&
      !isSameOrContained(rawNote, rawFront)
    ) {
      subline = clipClean(rawNote, 82);
    } else {
      const ex = m.detail?.examples?.[0];
      const fallbackPool = [
        m.detail?.mistakePoint,
        m.detail?.memoryTip,
        m.detail?.grammarRule,
        m.detail?.meaning,
        ex ? `例：${ex.jp}（${ex.cn}）` : undefined,
      ];
      const pick = fallbackPool.find(
        (c) =>
          !!c &&
          !isQuestionLikeText(c) &&
          !isBoilerplateLeadIn(c) &&
          !isSameOrContained(c, rawFront)
      );
      if (pick) subline = clipClean(pick, 82);
    }
    return {
      headline: rawFront,
      ...(subline ? { subline } : {}),
    };
  }

  if (m.detail?.markdownDetail) {
    const rebuilt = buildMistakeDraftFromExchange({
      question: srcQ,
      reply: m.detail.markdownDetail,
      state: { currentLesson: m.lessonId },
      fallbackLessonId: m.lessonId,
    });
    if (rebuilt && !isQuestionLikeText(rebuilt.front) && !isBoilerplateLeadIn(rebuilt.front)) {
      return {
        headline: rebuilt.front,
        ...(rebuilt.note && !isSameOrContained(rebuilt.note, rebuilt.front)
          ? { subline: rebuilt.note }
          : {}),
      };
    }
  }

  return deriveSummaryFromDetailFields(m.detail, rawFront, rawNote);
}

/** Expands any MistakeItem (AI-generated or legacy manual) into rich table & metadata sections for NotebookPage. */
export function buildDisplaySheetForMistake(m: MistakeItem): MistakeDisplaySheet {
  const lesson = getLesson(m.lessonId);
  const d = m.detail;
  const normalizedType = normalizeMistakeType(m.type);
  const headline =
    m.source === "ai" ? getCollapsedSummaryForMistake(m).headline : m.front;

  const infoRows: MistakeInfoRow[] = [
    {
      label: m.source === "ai" ? "核心结论" : "考点词条",
      value: headline,
      ...(hasJapaneseKana(headline) ? { speakText: headline } : {}),
    },
    {
      label: "分类来源",
      value: `${MISTAKE_TYPE_LABEL[normalizedType]} · ${SOURCE_LABEL[m.source]}`,
      highlight: m.source === "ai" ? "cobalt" : m.source === "review" ? "amber" : undefined,
    },
    {
      label: "所属课程",
      value: lesson
        ? `第 ${lesson.id} 课《${lesson.title}》（${lesson.book} · ${lesson.level}）`
        : `第 ${m.lessonId} 课`,
    },
  ];

  if (d?.reading) {
    infoRows.push({
      label: "读音假名",
      value: d.reading,
      ...(hasJapaneseKana(d.reading) ? { speakText: d.reading } : {}),
    });
  }
  if (d?.meaning) {
    infoRows.push({ label: "核心释义", value: d.meaning });
  } else if (m.note && !isSameOrContained(m.note, headline) && !isBoilerplateLeadIn(m.note)) {
    infoRows.push({ label: "要点摘要", value: m.note });
  }
  if (d?.grammarRule) {
    infoRows.push({ label: "接续规则", value: d.grammarRule });
  }
  if (d?.mistakePoint) {
    infoRows.push({ label: "易错避坑", value: d.mistakePoint, highlight: "red" });
  }
  if (d?.memoryTip) {
    infoRows.push({ label: "速记口诀", value: d.memoryTip, highlight: "emerald" });
  }
  if (d?.sourceQuestion && !isSameOrContained(d.sourceQuestion, headline)) {
    infoRows.push({ label: "原提问", value: d.sourceQuestion });
  }
  infoRows.push({
    label: "记录状态",
    value: `${m.date} 收录 · ${m.mastered ? "已掌握" : "待巩固复盘"}`,
    highlight: m.mastered ? "emerald" : undefined,
  });

  // Resolve detailed structured table (prefer saved detail.table, else auto-enrich from curriculum!)
  let table: MistakeTable | null =
    d?.table && d.table.headers.length > 0 && d.table.rows.length > 0 ? d.table : null;

  if (!table) {
    const cleanFront = headline
      .replace(/[（(][^）)]+[）)]/g, "")
      .replace(/[：:].*$/, "")
      .trim();
    const vocabHits = cleanFront.length >= 1 && cleanFront.length <= 24 ? findMatchingVocab(cleanFront, 4) : [];
    if (vocabHits.length > 0) {
      table = {
        title: "关联词库详表",
        headers: ["日文", "假名", "词性", "中文释义", "课次"],
        rows: vocabHits.map((h) => [
          h.kanji || h.kana,
          h.kana,
          h.pos || "—",
          h.cn,
          `L${h.lessonId}`,
        ]),
      };
    } else if (lesson && lesson.grammar.length > 0) {
      table = {
        title: `第 ${lesson.id} 课语法对照表（${lesson.book}）`,
        headers: ["序号", "本课核心语法考点", "分级"],
        rows: lesson.grammar.map((g, idx) => [
          String(idx + 1).padStart(2, "0"),
          g,
          lesson.level,
        ]),
      };
    }
  }

  return {
    infoRows,
    table,
    examples: d?.examples ?? [],
    markdownDetail: d?.markdownDetail,
  };
}
