import tutorFaqRaw from "../data/tutorFaq.json";
import type {
  AIPatch,
  AISettings,
  ChatMessage,
  MistakeDraft,
  MistakeType,
  PersistedN2State,
} from "../types";
import { LESSONS, formatLessonFull, getLesson } from "./curriculum";
import { addDays, diffDays, formatShortDate, getWeekKey, parseDate, todayStr } from "./dates";
import {
  buildMistakeDraftFromExchange,
  buildMistakeDraftFromTopic,
  findMatchingFaq,
  normalizeMistakeType,
} from "./mistakeExtractor";
import { buildLocalWeeklyReport, formatWeeklyReportMarkdown } from "./weeklyReport";
import { calcMultiDayRedeemQuotes, calcRedeemQuote, getWeeklyRestDate } from "./points";
import {
  REVIEW_BUFFER_SAFE_DAYS,
  buildCoachContextPayload,
  evaluatePostponeImpact,
  getLessonDays,
  getLessonWordCount,
} from "./scheduler";

interface FAQEntry {
  keys: string[];
  title: string;
  answer: string;
}

const FAQ_LIST = tutorFaqRaw as FAQEntry[];

const MISTAKE_LABELS: Record<MistakeType, string> = {
  particle: "助词误用",
  conjugation: "动词变形",
  meaning: "词汇 / 词义",
  listening: "听力盲区",
};

function normalizeQuery(s: string): string {
  return s.toLowerCase().replace(/[\s　？?。、，,!！「」『』()（）]/g, "");
}

function searchVocab(query: string, limit = 6) {
  const q = normalizeQuery(query);
  if (q.length < 1) return [];
  const hits: Array<{ lessonId: number; kana: string; kanji: string; cn: string; pos?: string }> =
    [];
  for (const l of LESSONS) {
    for (const v of l.vocab) {
      if (
        normalizeQuery(v.kana).includes(q) ||
        (v.kanji && normalizeQuery(v.kanji).includes(q)) ||
        normalizeQuery(v.cn).includes(q)
      ) {
        hits.push({ lessonId: l.id, ...v });
        if (hits.length >= limit) return hits;
      }
    }
  }
  return hits;
}

function matchLocalKnowledge(state: PersistedN2State, input: string): string | null {
  const faq = findMatchingFaq(input);
  if (faq) {
    return `### ${faq.title}\n\n${faq.answer}`;
  }

  const lessonMatch = input.match(/第\s*(\d{1,2})\s*课/);
  if (lessonMatch && /语法|讲什么|内容|单词|词表/.test(input)) {
    const id = Math.min(80, Math.max(1, parseInt(lessonMatch[1], 10)));
    const l = getLesson(id);
    if (l) {
      return `### ${formatLessonFull(id)}\n\n- 级别：**${l.level}** · 词量：**${l.wordCount} 词**\n- 核心语法：\n${l.grammar
        .map((g, i) => `  ${i + 1}. ${g}`)
        .join("\n")}\n- 前 6 个代表词：${l.vocab
        .slice(0, 6)
        .map((v) => `${v.kanji || v.kana}（${v.kana} · ${v.cn}）`)
        .join("、")}`;
    }
  }

  const cleanTerm = input
    .replace(/是什么意思|什么意思|怎么读|读音|翻译|查一下|是什么|查词|查/g, "")
    .trim();
  if (cleanTerm.length >= 1 && cleanTerm.length <= 16) {
    const hits = searchVocab(cleanTerm, 6);
    if (hits.length > 0) {
      const table = [
        "| 日文 | 假名 | 中文 | 出处 |",
        "| --- | --- | --- | --- |",
        ...hits.map(
          (h) => `| **${h.kanji || h.kana}** | ${h.kana} | ${h.cn} | 第${h.lessonId}课 |`
        ),
      ].join("\n");
      return `### 词库检索「${cleanTerm}」\n\n在 5,805 词新标日词库中找到 ${hits.length} 条匹配：\n\n${table}`;
    }
  }

  const cur = getLesson(state.currentLesson);
  return `### 本地规则引擎回复\n\n这个问题更适合接入在线大模型自由回答（可在「错题·设置 → 系统设置 → AI 接口」填写 OpenAI / Gemini / DeepSeek Key）。\n\n离线模式下我可以直接帮你：\n- **查语法对比**：如「に 和 で 怎么区分」「は 和 が」「动词て形变形」「自他动词」\n- **查 5,805 词库**：直接输入日语单词或中文词义\n- **一键收录错题本**：问完语法或单词后点击「一键加入错题本」，或直接说「把这个加入错题本」\n- **积分代购顺延 / 休息**：如「帮我顺延 1 天」「昨天忘打卡帮我补签」（自动按商店实时动态价扣分）\n- **急事/不可抗力直调日期**：如「生病发烧，有急事需要整段延后 5 天」「期末周推迟到 12 月 10 号」（免扣积分直接调期）\n\n当前所在课程：**${
    cur ? formatLessonFull(cur.id) : `第${state.currentLesson}课`
  }**。`;
}

function parseCnOrInt(token: string): number | null {
  if (/^\d+$/.test(token)) return parseInt(token, 10);
  const map: Record<string, number> = {
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
    十: 10,
    半: 1,
  };
  return map[token] ?? null;
}

function parseDurationDays(input: string, fallback = 1, maxDays = 60): number {
  const weekMatch = input.match(/([0-9一二两三四五六七八九十]+)\s*(?:周|星期|礼拜)/);
  if (weekMatch) {
    const n = parseCnOrInt(weekMatch[1]) ?? 1;
    return Math.min(maxDays, Math.max(1, n * 7));
  }
  const dayMatch = input.match(/([0-9一二两三四五六七八九十]+)\s*(?:天|日)/);
  if (dayMatch) {
    const n = parseCnOrInt(dayMatch[1]) ?? fallback;
    return Math.min(maxDays, Math.max(1, n));
  }
  if (/半个月|半月/.test(input)) return 15;
  if (/一个月|1个月|整月/.test(input)) return 30;
  return fallback;
}

/** Parses an explicit target date like "2026-12-10", "12月10日", "12/10", "明天", "后天" */
function parseTargetDate(input: string, today = todayStr()): string | null {
  const iso = input.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${String(Number(iso[2])).padStart(2, "0")}-${String(Number(iso[3])).padStart(
      2,
      "0"
    )}`;
  }
  const md = input.match(/(?:到|至|从)?\s*(\d{1,2})\s*(?:月|\/)\s*(\d{1,2})\s*(?:日|号)?/);
  if (md) {
    const month = Number(md[1]);
    const day = Number(md[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const now = parseDate(today);
      let year = now.getFullYear();
      const cand = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      if (cand <= today) {
        year += 1;
        return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      }
      return cand;
    }
  }
  if (/大后天/.test(input)) return addDays(today, 3);
  if (/后天/.test(input)) return addDays(today, 2);
  if (/明天/.test(input)) return addDays(today, 1);
  return null;
}

const EMERGENCY_REGEX =
  /急事|不可抗力|生病|发烧|感冒|住院|手术|受伤|不舒服|身体不适|出差|通宵|考试周|期末|期中|答辩|家事|家里有事|突发|紧急|整段延后|大幅延后|整体推迟|整段推迟|暂停一段时间|长假|返乡/;

export interface TutorResponse {
  reply: string;
  schedule_updated: boolean;
  updated_state?: AIPatch;
  suggestedMistake?: MistakeDraft;
  mode: "local" | "ai";
}

const ADD_MISTAKE_REGEX =
  /(?:(?:加|添|收|记|存|放|弄)(?:入|进|到|录)?\s*(?:我的)?错题本?|帮我记(?:下来|一下|住)?(?:到?错题)?)/;
const GENERIC_MISTAKE_REF_REGEX =
  /^(?:(?:这|那|刚才|刚刚|刚问|上面|上文|上一|前面|上述|该)(?:个|条|位|段|道|点|些)?(?:的)?\s*)*(?:东西|内容|知识点|要点|考点|问题|解答|回答|回复|解释|解析|题目|题|词条|单词|词|语法|句子|例子|它)?$/;

function extractInlineMistakeTopic(input: string): string | null {
  const quoted = input.match(/[「『"“]([^」』"”]{1,50})[」』"”]/);
  if (quoted && !ADD_MISTAKE_REGEX.test(quoted[1])) {
    return quoted[1].trim();
  }
  const stripped = input
    .replace(/(?:请|麻烦|帮我|把|将)/g, " ")
    .replace(
      /(?:加(?:入|进|到)|收(?:录|藏)到?|记(?:录|入|到|下来)|存(?:入|进|到)|添加(?:到|进)?|放(?:进|入|到))\s*(?:我的)?错题本?/g,
      " "
    )
    .replace(/[？?！!。，,\s]+/g, " ")
    .trim();
  if (!stripped || GENERIC_MISTAKE_REF_REGEX.test(stripped)) {
    return null;
  }
  return stripped;
}

export function runLocalTutor(
  state: PersistedN2State,
  input: string,
  history: ChatMessage[] = []
): TutorResponse {
  const today = todayStr();
  const curLesson = getLesson(state.currentLesson);
  const curDays = getLessonDays(state, state.currentLesson);
  const curWords = getLessonWordCount(state, state.currentLesson);

  // 0. Mistake Notebook API: natural-language add from previous answer or inline topic
  if (ADD_MISTAKE_REGEX.test(input)) {
    const inlineTopic = extractInlineMistakeTopic(input);
    let draft: MistakeDraft | null = null;

    if (inlineTopic) {
      draft = buildMistakeDraftFromTopic(inlineTopic, state);
    } else {
      for (let i = history.length - 1; i >= 0; i--) {
        const msg = history[i];
        if (msg.role !== "assistant") continue;
        const prevUser = i > 0 && history[i - 1].role === "user" ? history[i - 1] : undefined;
        const candidate =
          msg.suggestedMistake ??
          buildMistakeDraftFromExchange({
            question: prevUser?.content,
            reply: msg.content,
            state,
          });
        if (candidate) {
          draft = candidate;
          break;
        }
      }
    }

    if (!draft) {
      return {
        reply: `### 暂无历史问答可收录\n\n请先向我提问一个具体语法或单词（例如「に 和 で 怎么区分」），或直接指定词条让我帮你建档：\n- 「把 **荷物** 加入错题本」\n- 「把 **〜わけにはいかない：情理上不能做** 收录到错题本」`,
        schedule_updated: false,
        mode: "local",
      };
    }

    const detailCols = [
      draft.detail?.reading ? `假名：${draft.detail.reading}` : "",
      draft.detail?.table ? `含 ${draft.detail.table.rows.length} 行对比详表` : "",
      draft.detail?.examples?.length ? `含 ${draft.detail.examples.length} 句例句` : "",
    ]
      .filter(Boolean)
      .join(" · ");

    const table = [
      "| 收录字段 | 归档内容 |",
      "| --- | --- |",
      `| 核心结论 | **${draft.front}** |`,
      `| 错题分类 | ${MISTAKE_LABELS[draft.type]} |`,
      `| 所属课程 | 第 ${draft.lessonId ?? state.currentLesson} 课 |`,
      `| 补充要点 | ${draft.note || "已附详细解析"} |`,
      ...(detailCols ? [`| 附带详表 | ${detailCols} |`] : []),
    ].join("\n");

    return {
      reply: `### 已加入错题本「${draft.front}」\n\n已自动整理为可展开的结构化详情档案，前往「错题 · 设置」点击词条即可展开完整表格：\n\n${table}`,
      schedule_updated: true,
      updated_state: { addMistakes: [draft] },
      mode: "local",
    };
  }

  // 0b. Weekly Report summary request
  if (/周报|本周总结|上周总结|一周总结|复盘这周|这周表现|本周表现/.test(input)) {
    const wantsPrev = /上周/.test(input);
    const targetDate = wantsPrev ? addDays(today, -7) : today;
    const wk = getWeekKey(targetDate);
    const existing = (state.weeklyReports ?? []).find((r) => r.weekKey === wk);
    const report =
      existing ??
      buildLocalWeeklyReport(state, wk, {
        trigger: "manual",
        asOfDate: wantsPrev ? addDays(today, -1) : today,
      });
    return {
      reply: `${formatWeeklyReportMarkdown(report)}\n\n点击右上角 **「周报」** 可展开完整可视化周报卡片与历史周报。`,
      schedule_updated: false,
      mode: "local",
    };
  }

  // 1. Word count adjustment
  const wordMatch = input.match(/(\d{1,3})\s*(?:个?词|单词)/);
  if (wordMatch && /改成|设为|校准|一共|共|调整/.test(input)) {
    const lessonMatch = input.match(/第\s*(\d{1,2})\s*课/);
    const targetLesson = lessonMatch
      ? Math.min(80, Math.max(1, parseInt(lessonMatch[1], 10)))
      : state.currentLesson;
    const count = Math.max(1, Math.min(200, parseInt(wordMatch[1], 10)));
    const targetDays = getLessonDays(state, targetLesson);
    return {
      reply: `### 已校准第 ${targetLesson} 课词量为 ${count} 词\n\n- 每日分批：**约 ${Math.ceil(
        count / targetDays
      )} 词／天**（本课 ${targetDays} 天）\n- 今日任务文案与艾宾浩斯队列已同步更新`,
      schedule_updated: true,
      updated_state: { wordCount: { lessonId: targetLesson, count } },
      mode: "local",
    };
  }

  // 2. Single lesson days adjustment
  const singleDayMatch = input.match(/第\s*(\d{1,2})\s*课.*([123一二三])\s*天/);
  if (singleDayMatch) {
    const targetLesson = Math.min(80, Math.max(1, parseInt(singleDayMatch[1], 10)));
    const dMap: Record<string, 1 | 2 | 3> = { "1": 1, "2": 2, "3": 3, 一: 1, 二: 2, 三: 3 };
    const days = dMap[singleDayMatch[2]] ?? 2;
    return {
      reply: `### 已把第 ${targetLesson} 课设为 ${days} 天\n\n- 仅修改这一课，不影响其他课程默认节奏\n- 16 天排期与每 4 课单元复盘日已自动重算`,
      schedule_updated: true,
      updated_state: { lessonDays: { lessonId: targetLesson, days } },
      mode: "local",
    };
  }

  // 3. Global pace adjustment
  const globalMatch = input.match(/(?:全部|全局|所有课?).*([123一二三])\s*天/);
  if (globalMatch) {
    const dMap: Record<string, 1 | 2 | 3> = { "1": 1, "2": 2, "3": 3, 一: 1, 二: 2, 三: 3 };
    const days = dMap[globalMatch[1]] ?? 2;
    return {
      reply: `### 已把全部 80 课统一设为 ${days} 天／课\n\n- 排期与预计完工日已重算\n- 第 4、8、12、16… 课后的单元复盘日保留不变`,
      schedule_updated: true,
      updated_state: { paceDaysPerLesson: days },
      mode: "local",
    };
  }

  // 4. EMERGENCY / FORCE MAJEURE DIRECT DATE RESCHEDULE (0 PTS deducted!)
  if (
    EMERGENCY_REGEX.test(input) &&
    /推迟|延后|顺延|延期|请假|暂停|调整日期|恢复|休息|改期|没法学|学不了/.test(input)
  ) {
    const parsedResume = parseTargetDate(input, today);
    const hasExplicitUntil = /到|至|恢复/.test(input) && !!parsedResume && parsedResume > today;
    const days = hasExplicitUntil
      ? Math.max(1, diffDays(today, parsedResume!))
      : parseDurationDays(input, 3, 60);
    const resumeDate = hasExplicitUntil ? parsedResume! : addDays(today, days);
    const impact = evaluatePostponeImpact(state, days, today);
    const shortReason = input.slice(0, 28).replace(/\s+/g, " ");

    const table = [
      "| 调整项 | 详情 |",
      "| --- | --- |",
      `| 通道类型 | **急事 / 不可抗力特批通道（免扣积分 · 0 PTS）** |`,
      `| 保护延后天数 | **${days} 天**（期间不触发未打卡扣分、不断连击） |`,
      `| 预计恢复学习日 | **${resumeDate}**（${formatShortDate(resumeDate)}） |`,
      `| 调整后预计完工 | ${formatShortDate(impact.finishDate)}（考前余量 **${impact.availableAfter} 天**） |`,
    ].join("\n");

    return {
      reply: `### 已为你直接调整学习日期（不可抗力免扣分）\n\n先安心处理眼前的急事或好好休养，学习进度已经帮你整体无缝后移：\n\n${table}\n\n> 等 **${formatShortDate(
        resumeDate
      )}** 状态恢复后直接回来接着学即可；如果提前空出时间想提早恢复，随时告诉我！`,
      schedule_updated: true,
      updated_state: {
        forceMajeureShift: hasExplicitUntil
          ? { resumeDate, reason: shortReason }
          : { days, reason: shortReason },
      },
      mode: "local",
    };
  }

  // 5. Yesterday Recovery via AI -> Auto-charges exact store dynamic price!
  if (/补签|补卡|恢复连击|昨日漏/.test(input)) {
    const quote = calcRedeemQuote(state, "recover_yesterday", today);
    if (state.points < quote.finalCost) {
      return {
        reply: `### 积分不足，暂无法通过私教代购「昨日补签护盾」\n\n- 当前商店实时价格：**${
          quote.finalCost
        } PTS**${quote.multiplier > 1 ? `（含防连休溢价 ${quote.multiplier}x）` : ""}\n- 你当前余额：**${
          state.points
        } PTS**（还差 **${quote.finalCost - state.points} PTS**）\n\n> 先完成今日主线 + MOJiTest 复习/新学 + 多邻国（+2）+ 语法浏览攒分后再来兑换；若是突发急事/不可抗力导致断卡，请说明具体原因。`,
        schedule_updated: false,
        mode: "local",
      };
    }
    return {
      reply: `### 已自动扣除商店积分 ${quote.finalCost} PTS 代购「昨日补签护盾」\n\n- 消耗：**-${
        quote.finalCost
      } PTS**${quote.multiplier > 1 ? `（溢价 ${quote.multiplier}x）` : "（原价 1.0x）"}\n- 昨日连击链条已修补，若昨日触发了自动扣分也将一并退还\n- 预计剩余余额：**${
        state.points - quote.finalCost
      } PTS**`,
      schedule_updated: true,
      updated_state: { storeRedeem: { rewardId: "recover_yesterday" } },
      mode: "local",
    };
  }

  // 6. Normal Postpone / Rest Request -> MUST auto-charge exact store dynamic price!
  if (/顺延|推迟|延期|太累|没空|请假|休息|不想学|偷懒/.test(input) && !/加速|加快/.test(input)) {
    const days = parseDurationDays(input, 1, 7);
    const wantsRest = /休息|放假/.test(input) && !/顺延/.test(input);
    const rewardId = wantsRest ? "extra_rest_day" : "postpone_1d";
    const productName = wantsRest ? "额外自主休息日" : "顺延 1 天券";
    const requestedDate = parseTargetDate(input, today) ?? today;

    const { quotes, totalCost } = calcMultiDayRedeemQuotes(state, rewardId, days, requestedDate);
    const impact = evaluatePostponeImpact(state, days, today);
    const weeklyRest = getWeeklyRestDate(state, today);

    const quoteLines = quotes
      .map(
        (q, idx) =>
          `| 第 ${idx + 1} 天（${formatShortDate(q.targetDate)}） | **${q.finalCost} PTS** | ${
            q.multiplier > 1 ? `溢价 ${q.multiplier}x（${q.reasons.join("；")}）` : "原价 1.0x"
          } |`
      )
      .join("\n");

    const table = [
      "| 生效日期 | 商店实时价 | 溢价说明 |",
      "| --- | --- | --- |",
      quoteLines,
    ].join("\n");

    if (state.points < totalCost) {
      return {
        reply: `### 积分不足，无法直接执行本次${wantsRest ? "休息" : "顺延"}\n\n向私教申请普通顺延/休息会自动按**积分商店实时价格**扣费（含防连休溢价）：\n\n${table}\n\n- 本次共计需：**${totalCost} PTS**｜当前余额：**${
          state.points
        } PTS**（还差 **${totalCost - state.points} PTS**）\n\n### 可选替代方案\n${
          !weeklyRest
            ? "- **用免费额度**：你本周的「1 天免费自主休息日」还没用，直接点今日看板的「去选择」即可免费休 1 天且不断卡！\n"
            : ""
        }- **先攒够积分**：完成今日主线 + MOJiTest 复习/新学（+15）+ 多邻国（+2）+ 语法直呈浏览（+4）快速攒分。\n- **急事 / 不可抗力特批**：如果确实遇到**生病、出差、考试周、家事等不可抗力**需要推迟或整段大幅延后，直接把原因告诉我，我可以直接免积分帮你调期！`,
        schedule_updated: false,
        mode: "local",
      };
    }

    return {
      reply: `### 已按商店实时价自动扣除 ${totalCost} PTS 完成「${productName}」× ${
        quotes.length
      }\n\n${table}\n\n- 剩余积分：**${
        state.points - totalCost
      } PTS**｜${
        rewardId === "postpone_1d"
          ? "主线已顺延，免触发未打卡自动扣分，但**连续打卡已中断**（明日打卡将从第 1 天重新累计；若需不断卡请兑换「额外自主休息日」）"
          : "受护盾保护，不会打断连续打卡，也不会触发未打卡自动扣分"
      }\n- 调整后预计 **${formatShortDate(
        impact.finishDate
      )}** 学完全书（考前总复习余量 **${impact.availableAfter} 天**，安全线 ${REVIEW_BUFFER_SAFE_DAYS} 天）`,
      schedule_updated: true,
      updated_state: {
        storeRedeem: {
          rewardId,
          days: quotes.length,
          targetDate: requestedDate,
        },
      },
      mode: "local",
    };
  }

  // 7. Speed up current lesson
  if (/加速|加快|压缩|今天学完/.test(input)) {
    if (curDays <= 1) {
      return {
        reply: `### 第 ${state.currentLesson} 课已是 1 天合并模式\n\n本课共 ${curWords} 词，单课已是最快节奏。可以说「全部 1 天」来整体提速。`,
        schedule_updated: false,
        mode: "local",
      };
    }
    const nextDays = (curDays - 1) as 1 | 2;
    return {
      reply: `### 已提速：第 ${state.currentLesson} 课压缩为 ${nextDays} 天\n\n- 每日词量从 ${Math.ceil(
        curWords / curDays
      )} 词调整为 **${Math.ceil(curWords / nextDays)} 词**\n- 预计完工日提前 ${
        curDays - nextDays
      } 天`,
      schedule_updated: true,
      updated_state: { lessonDays: { lessonId: state.currentLesson, days: nextDays } },
      mode: "local",
    };
  }

  // 8. Jump lesson
  const jumpMatch = input.match(/第\s*(\d{1,2})\s*课/);
  if (jumpMatch && /跳到|从第|开始学|切换/.test(input)) {
    const id = Math.min(80, Math.max(1, parseInt(jumpMatch[1], 10)));
    return {
      reply: `### 已将主线切换至第 ${id} 课\n\n- ${formatLessonFull(id)}\n- 阶段设为 **Day A**，路线图已同步重算`,
      schedule_updated: true,
      updated_state: { currentLesson: id, dayPhase: "Day A" },
      mode: "local",
    };
  }

  // 9. Insert custom focus day
  if (/加塞|专项|强化|太难|吃不消/.test(input)) {
    const topic = /变形|て形|ない形|た形/.test(input)
      ? "动词变形专项强化与 20 词听写"
      : /听力|聴解/.test(input)
      ? "听力精听专项：关键词抓取 + Shadowing"
      : /助词|に|で|を/.test(input)
      ? "助词对比专项：に / で / を / が 辨析 30 题"
      : "专项强化与错题回炉";
    const fullTitle = `第${state.currentLesson}课 ${topic}`;
    return {
      reply: `### 已在明日插入 1 天专项强化日\n\n**${fullTitle}**\n\n- 主线进度自动顺延 1 天，单元复盘日与艾宾浩斯队列已保留重算`,
      schedule_updated: true,
      updated_state: { customInsertedTask: fullTitle },
      mode: "local",
    };
  }

  // 10. Mistake profiling
  if (/错题|薄弱|分析|测试题|出题|测验/.test(input)) {
    const recent = state.mistakes.slice(-30);
    const counts: Record<MistakeType, number> = {
      particle: 0,
      conjugation: 0,
      meaning: 0,
      listening: 0,
    };
    for (const m of recent) counts[normalizeMistakeType(m.type)] += 1;
    const sorted = (Object.entries(counts) as Array<[MistakeType, number]>).sort(
      (a, b) => b[1] - a[1]
    );
    const top = sorted[0];
    const grammars = [
      ...(curLesson?.grammar ?? []),
      ...(getLesson(state.currentLesson + 1)?.grammar ?? []),
    ].slice(0, 4);

    return {
      reply: `### 最近错题画像\n\n| 类型 | 数量 | 优先级 |\n| --- | --- | --- |\n${sorted
        .map(
          ([k, v]) =>
            `| ${MISTAKE_LABELS[k]} | ${v} | ${v === 0 ? "—" : v >= 3 ? "高优先" : "观察中"} |`
        )
        .join("\n")}\n\n${
        top[1] === 0
          ? "目前错题样本较少，建议先在「今日看板 → 快速记录」攒 3～5 条错题。"
          : `当前最大短板是 **${MISTAKE_LABELS[top[0]]}**，建议重点回炉。`
      }\n\n### 即时造句抽查\n\n${grammars
        .map((g, i) => `${i + 1}. 用 **${g}** 造一句贴近日常/职场场景的日文。`)
        .join("\n")}`,
      schedule_updated: false,
      mode: "local",
    };
  }

  const fallbackReply =
    matchLocalKnowledge(state, input) ?? "请再具体描述一下你的日语问题或排期需求。";
  const suggestedMistake =
    buildMistakeDraftFromExchange({ question: input, reply: fallbackReply, state }) ?? undefined;

  return {
    reply: fallbackReply,
    schedule_updated: false,
    ...(suggestedMistake ? { suggestedMistake } : {}),
    mode: "local",
  };
}

function detectProvider(ai: AISettings): "openai" | "gemini" {
  if (ai.provider === "openai" || ai.provider === "gemini") return ai.provider;
  const u = (ai.baseUrl || "").toLowerCase();
  if (u.includes("generativelanguage.googleapis.com") || ai.model.toLowerCase().startsWith("gemini")) {
    return "gemini";
  }
  return "openai";
}

function stripSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function parseJsonReply(raw: string): {
  reply: string;
  schedule_updated: boolean;
  updated_state?: AIPatch;
} {
  const trimmed = raw.trim();
  const tryParse = (s: string) => {
    try {
      const obj = JSON.parse(s);
      if (obj && typeof obj === "object" && typeof obj.reply === "string") {
        return {
          reply: obj.reply,
          schedule_updated: !!obj.schedule_updated,
          updated_state: obj.updated_state,
        };
      }
    } catch {
      return null;
    }
    return null;
  };

  const direct = tryParse(trimmed);
  if (direct) return direct;

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) {
    const parsed = tryParse(fenced[1]);
    if (parsed) return parsed;
  }

  return { reply: trimmed, schedule_updated: false };
}

export async function callRemoteTutor(
  state: PersistedN2State,
  history: ChatMessage[],
  userPrompt: string
): Promise<TutorResponse> {
  const ai = state.settings.ai;
  if (!ai.apiKey.trim()) {
    return runLocalTutor(state, userPrompt, history);
  }

  const provider = detectProvider(ai);
  const sysPrompt = `你是 N2-Flow 的专属日语备考私教与排期规划师，精通《新标准日本语》80 课。
回答务必简洁、有结构（尽量在首段给出精炼的「**核心结论**：…」陈述句总结，并附 Markdown 对比/变形/词义表格与带中文括号翻译的日文例句，方便一键归档至错题本）。
【严格积分、调期与错题本接口规则】
1. 如果用户提出**普通顺延、休息、补签**要求，必须自动通过商店扣分，返回 JSON：
   {"reply":"Markdown回复（告知将按商店实时动态价自动扣分；其中 postpone_1d 顺延 1 天券会中断连续打卡但免自动扣分，extra_rest_day 额外自主休息日受护盾保护不断卡）","schedule_updated":true,"updated_state":{"storeRedeem":{"rewardId":"postpone_1d|extra_rest_day|recover_yesterday","days":1,"targetDate":"YYYY-MM-DD"}}}
2. 仅当用户说明**急事或不可抗力因素**（生病、出差、考试周、家事、突发紧急状况等）需要推迟或整段大幅延后时，使用免扣分特批调期通道，返回 JSON：
   {"reply":"Markdown回复","schedule_updated":true,"updated_state":{"forceMajeureShift":{"days":5,"resumeDate":"YYYY-MM-DD(可选)","reason":"简短原因"}}}
3. 如果用户明确要求**把刚学到的单词/语法/易错点加入或记录到错题本**（如"把这个加入错题本"、"帮我记进错题本"），返回结构化 JSON 写入错题本（务必尽量填写 detailed table 与 examples）：
   {"reply":"Markdown确认回复","schedule_updated":true,"updated_state":{"addMistakes":[{"type":"particle|conjugation|meaning|listening","front":"AI消化总结的精炼陈述句核心结论(15-55字，严禁照搬用户提问或写成疑问句，直接写核心释义/区分结论/变形规律)","note":"互补的易错点或简短例句(陈述句)","lessonId":14,"detail":{"reading":"假名(可选)","meaning":"核心释义(可选)","grammarRule":"接续或变形规则(可选)","mistakePoint":"最容易踩坑点","memoryTip":"速记口诀(可选)","sourceQuestion":"原提问(可选，仅展开详情时展示)","examples":[{"jp":"日文例句","cn":"中文翻译","note":"要点(可选)"}],"table":{"title":"对比/变形详表","headers":["列1","列2","列3"],"rows":[["数据1","数据2","数据3"]]},"markdownDetail":"完整Markdown解析(可选)"}}]}}
4. 其余语法/查词问题直接返回 Markdown 回复即可。`;

  const ctxJson = JSON.stringify(buildCoachContextPayload(state));
  const cleanedHistory =
    history.length > 0 &&
    history[history.length - 1].role === "user" &&
    history[history.length - 1].content === userPrompt
      ? history.slice(0, -1)
      : history;
  const recent = cleanedHistory.slice(-6).map((m) => ({ role: m.role, content: m.content }));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  try {
    if (provider === "gemini") {
      const base = stripSlash(ai.baseUrl || "https://generativelanguage.googleapis.com");
      const endpoint = base.includes(":generateContent")
        ? base
        : `${base}/v1beta/models/${encodeURIComponent(
            ai.model || "gemini-2.0-flash"
          )}:generateContent?key=${encodeURIComponent(ai.apiKey.trim())}`;

      const contents = [
        { role: "user", parts: [{ text: `【当前学习状态】\n${ctxJson}` }] },
        ...recent.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
        { role: "user", parts: [{ text: userPrompt }] },
      ];

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sysPrompt }] },
          contents,
          generationConfig: { temperature: ai.temperature ?? 0.7 },
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const text =
        data?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text ?? "")
          .join("") ?? "";
      if (!text) throw new Error("空响应");
      const parsed = parseJsonReply(text);
      const suggestedMistake = !parsed.updated_state?.addMistakes?.length
        ? buildMistakeDraftFromExchange({ question: userPrompt, reply: parsed.reply, state }) ?? undefined
        : undefined;
      return { ...parsed, ...(suggestedMistake ? { suggestedMistake } : {}), mode: "ai" };
    }

    const base = stripSlash(ai.baseUrl || "https://api.openai.com/v1");
    const endpoint = base.includes("/chat/completions") ? base : `${base}/chat/completions`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${ai.apiKey.trim()}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: ai.model || "gpt-4o-mini",
        temperature: ai.temperature ?? 0.7,
        messages: [
          { role: "system", content: sysPrompt },
          { role: "user", content: `【当前学习状态】\n${ctxJson}` },
          ...recent,
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content ?? "";
    if (!text) throw new Error("空响应");
    const parsed = parseJsonReply(text);
    const suggestedMistake = !parsed.updated_state?.addMistakes?.length
      ? buildMistakeDraftFromExchange({ question: userPrompt, reply: parsed.reply, state }) ?? undefined
      : undefined;
    return { ...parsed, ...(suggestedMistake ? { suggestedMistake } : {}), mode: "ai" };
  } finally {
    clearTimeout(timer);
  }
}

export async function testAIConnection(
  ai: AISettings
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const start = Date.now();
  if (!ai.apiKey.trim()) {
    return { ok: false, latencyMs: 0, message: "请先填写 API Key" };
  }
  const provider = detectProvider(ai);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    if (provider === "gemini") {
      const base = stripSlash(ai.baseUrl || "https://generativelanguage.googleapis.com");
      const endpoint = base.includes(":generateContent")
        ? base
        : `${base}/v1beta/models/${encodeURIComponent(
            ai.model || "gemini-2.0-flash"
          )}:generateContent?key=${encodeURIComponent(ai.apiKey.trim())}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: "请只回复：连接成功" }] }],
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { ok: true, latencyMs: Date.now() - start, message: "Gemini 接口连接成功" };
    }
    const base = stripSlash(ai.baseUrl || "https://api.openai.com/v1");
    const endpoint = base.includes("/chat/completions") ? base : `${base}/chat/completions`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${ai.apiKey.trim()}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: ai.model || "gpt-4o-mini",
        messages: [{ role: "user", content: "请只回复：连接成功" }],
        max_tokens: 30,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { ok: true, latencyMs: Date.now() - start, message: "OpenAI 兼容接口连接成功" };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      message: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}
