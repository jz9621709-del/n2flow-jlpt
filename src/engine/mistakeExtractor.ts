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
  reading: "词汇 / 读音",
  listening: "听力盲区",
};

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
  if (/读音|假名|发音|汉字|词库检索|是什么意思|什么意思|词义|单词/.test(text)) {
    return "reading";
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
];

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
  let front = headingMatch
    ? stripMarkdown(headingMatch[1])
        .replace(/^词库检索[「「]?/, "")
        .replace(/[」」]$/, "")
    : stripMarkdown(question ?? "");
  if (!front) front = "AI 答疑错题";
  if (front.length > 42) front = `${front.slice(0, 41)}…`;

  const tables = parseMarkdownTables(trimmed);
  let table: MistakeTable | undefined = tables[0]
    ? {
        title: headingMatch ? `${front} · 对比详表` : "详细对照表",
        ...tables[0],
      }
    : extractBulletComparisonTable(trimmed) ?? undefined;

  const examples = extractExamplesFromMarkdown(trimmed);
  const type = inferMistakeType(combinedText);
  let lessonId = extractLessonIdFromText(
    combinedText,
    fallbackLessonId ?? state.currentLesson
  );

  // Extract concise 1-line summary note (skip bare lead-ins ending in colon when richer content follows)
  let fallbackNote = "";
  let note = "";
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const t = rawLine.trim();
    if (!t || t.startsWith("###") || t.startsWith("|") || /^>/.test(t)) continue;
    const clean = stripMarkdown(t);
    if (clean.length < 6) continue;
    const clipped = clean.length > 82 ? `${clean.slice(0, 81)}…` : clean;
    if (!fallbackNote) fallbackNote = clipped;
    if (!/[：:]$/.test(clean)) {
      note = clipped;
      break;
    }
  }
  if (!note) note = fallbackNote || front;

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
  const cleanSearch = stripMarkdown(
    (question ?? front).replace(
      /是什么意思|什么意思|怎么读|读音|翻译|查一下|是什么|查词|查|区分|怎么用/g,
      ""
    )
  ).trim();
  const vocabHits = cleanSearch.length >= 1 && cleanSearch.length <= 16 ? findMatchingVocab(cleanSearch, 4) : [];

  let reading: string | undefined;
  let meaning: string | undefined;
  if (vocabHits.length > 0 && type === "reading") {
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
  const norm = normalizeToken(cleaned);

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
      type: "reading",
      front: top.kanji ? `${top.kanji}（${top.kana}）` : top.kana,
      note: `${top.cn} · 出自第 ${top.lessonId} 课`,
      lessonId: top.lessonId,
      detail: {
        reading: top.kana,
        meaning: top.cn,
        mistakePoint: `注意拼写与假名读音：${top.kanji ? `${top.kanji} → ${top.kana}` : top.kana}`,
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
      return {
        type: inferMistakeType(cleaned),
        front: cleaned,
        note: `L${l.id}《${l.title}》重点难点复盘`,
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
  const front = parts[0]?.trim() || cleaned;
  const note = parts.slice(1).join(" · ").trim() || "通过 AI 私教快捷收录的重点错题";

  return {
    type: inferMistakeType(cleaned),
    front,
    note,
    lessonId: extractLessonIdFromText(cleaned, state.currentLesson),
    detail: {
      meaning: note !== front ? note : undefined,
      sourceQuestion: rawTopic,
      mistakePoint: "建议结合当日课文例句与自测遮挡模式反复巩固",
    },
  };
}

/** Expands any MistakeItem (AI-generated or legacy manual) into rich table & metadata sections for NotebookPage. */
export function buildDisplaySheetForMistake(m: MistakeItem): MistakeDisplaySheet {
  const lesson = getLesson(m.lessonId);
  const d = m.detail;

  const infoRows: MistakeInfoRow[] = [
    {
      label: "考点词条",
      value: m.front,
      ...(hasJapaneseKana(m.front) ? { speakText: m.front } : {}),
    },
    {
      label: "分类来源",
      value: `${MISTAKE_TYPE_LABEL[m.type]} · ${SOURCE_LABEL[m.source]}`,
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
  } else if (m.note) {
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
  if (d?.sourceQuestion && d.sourceQuestion !== m.front) {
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
    const cleanFront = m.front.replace(/[（(][^）)]+[）)]/g, "").trim();
    const vocabHits = findMatchingVocab(cleanFront, 4);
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
