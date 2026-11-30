import type {
  DayPhase,
  PersistedN2State,
  RestKind,
  ScheduleDay,
  TaskItem,
  WordBatchInfo,
} from "../types";
import {
  BOOKS,
  LESSONS,
  TOTAL_LESSONS,
  defaultDaysForWordCount,
  formatLessonFull,
  formatUnitLabel,
  getLesson,
  getUnitForLesson,
  getUnitLessons,
  isUnitEndLesson,
} from "./curriculum";
import { addDays, diffDays, formatShortDate, todayStr } from "./dates";
import { getDueCardsUpTo, getScheduledCardsForDate } from "./ebbinghaus";
import { isForceMajeureDate, isRedeemedRestDate, isWeeklyRestDate } from "./points";

export const REVIEW_BUFFER_SAFE_DAYS = 30;

export function getPhasesForDays(days: 1 | 2 | 3): DayPhase[] {
  if (days === 1) return ["Day A"];
  if (days === 3) return ["Day A", "Day B", "Day C"];
  return ["Day A", "Day B"];
}

export function getLessonDays(
  state: Pick<PersistedN2State, "lessonDays" | "paceDaysPerLesson">,
  lessonId: number
): 1 | 2 | 3 {
  const override = state.lessonDays?.[lessonId];
  if (override === 1 || override === 2 || override === 3) return override;
  const wc = getLesson(lessonId)?.wordCount ?? 26;
  return defaultDaysForWordCount(wc);
}

export function getLessonWordCount(
  state: Pick<PersistedN2State, "lessonWordCounts">,
  lessonId: number
): number {
  return state.lessonWordCounts?.[lessonId] ?? getLesson(lessonId)?.wordCount ?? 0;
}

export function phaseIndexFor(phase: DayPhase, totalDays: 1 | 2 | 3): number {
  const phases = getPhasesForDays(totalDays);
  const idx = phases.indexOf(phase);
  if (idx >= 0) return idx;
  if (phase === "Day C") return phases.length - 1;
  if (phase === "Day B") return Math.min(1, phases.length - 1);
  return 0;
}

export function formatPhaseLabel(phase: DayPhase, totalDays: number): string {
  if (phase === "Review Day") return "单元复盘日";
  if (totalDays === 1) return "Day A+B 合并";
  return phase;
}

export function getWordBatch(
  state: Pick<PersistedN2State, "lessonWordCounts">,
  lessonId: number,
  phaseIndex: number,
  phaseTotal: number
): WordBatchInfo {
  const total = getLessonWordCount(state, lessonId);
  const batches = Math.max(1, phaseTotal);
  const perBatch = Math.max(1, Math.ceil(total / batches));
  const batch = Math.min(batches, Math.max(1, phaseIndex + 1));
  const from = Math.min(total, (batch - 1) * perBatch + 1);
  const to = Math.min(total, batch * perBatch);
  return {
    total,
    batches,
    batch,
    size: Math.max(0, to - from + 1),
    from,
    to,
  };
}

export function getRestKindForDate(
  state: Pick<
    PersistedN2State,
    "weeklyRestByWeek" | "redeemedRestDates" | "forceMajeureDates" | "restDates"
  >,
  dateStr: string
): RestKind | null {
  if (isWeeklyRestDate(state, dateStr)) return "weekly";
  if (isRedeemedRestDate(state, dateStr)) return "redeemed";
  if (isForceMajeureDate(state, dateStr)) return "force-majeure";
  if (state.restDates.includes(dateStr)) return "postpone";
  return null;
}

/**
 * Generates an N-day forward schedule starting from `fromDate`.
 * Fixes the v1 unit-review bug completely:
 *  - Respects `dayPhase === "Review Day"` as an explicit pending unit review day.
 *  - Triggers a 1-day unit review after every 4th lesson (4, 8, 12, 16, ..., 80).
 *  - Preserves today's completed check-in on day 0 without skipping tomorrow's phase.
 *  - Never drops unit review when weekly/redeemed rest days or custom tasks are inserted.
 */
export function generateSchedule(
  state: Pick<
    PersistedN2State,
    | "startDate"
    | "currentLesson"
    | "dayPhase"
    | "paceDaysPerLesson"
    | "lessonDays"
    | "unitReviewEnabled"
    | "completedUnitReviews"
    | "restDates"
    | "weeklyRestByWeek"
    | "redeemedRestDates"
    | "forceMajeureDates"
    | "customTasks"
    | "reviewCards"
    | "checkins"
  >,
  fromDate = todayStr(),
  days = 14
): ScheduleDay[] {
  const result: ScheduleDay[] = [];
  const today = todayStr();

  let lesson = state.currentLesson;
  let lessonDays = getLessonDays(state, lesson);
  let allPhases = getPhasesForDays(lessonDays);
  let remainingPhases: DayPhase[] = [];
  let pendingUnitReviewLesson: number | null = null;
  const doneUnitReviews = new Set<number>(state.completedUnitReviews ?? []);

  if (
    state.dayPhase === "Review Day" &&
    state.unitReviewEnabled &&
    isUnitEndLesson(lesson)
  ) {
    pendingUnitReviewLesson = lesson;
    remainingPhases = [];
  } else if (lesson <= TOTAL_LESSONS) {
    const startIdx = phaseIndexFor(state.dayPhase === "Review Day" ? "Day A" : state.dayPhase, lessonDays);
    remainingPhases = allPhases.slice(startIdx);
  }

  const advanceToNextLesson = () => {
    lesson += 1;
    if (lesson <= TOTAL_LESSONS) {
      lessonDays = getLessonDays(state, lesson);
      allPhases = getPhasesForDays(lessonDays);
      remainingPhases = allPhases.slice();
    } else {
      remainingPhases = [];
    }
  };

  for (let i = 0; i < days; i++) {
    const date = addDays(fromDate, i);
    const dayIndex = Math.max(1, diffDays(state.startDate, date) + 1);
    const reviewLessons = getScheduledCardsForDate(state.reviewCards, date).map((item) => ({
      lessonId: item.card.lessonId,
      stageLabel: item.stageLabel,
      isBonus: item.isBonus,
    }));
    const backlogLessons: number[] = [];

    // Day 0: if today was ALREADY checked in, display what was actually completed today
    // without consuming the already-advanced cursor (which represents tomorrow!).
    const todayCheckin = date === today ? state.checkins?.[today] : undefined;
    if (i === 0 && todayCheckin?.completedAt) {
      const doneLesson = todayCheckin.lessonId ?? state.currentLesson;
      const donePhase: DayPhase = todayCheckin.phase ?? "Day A";
      const doneDays = getLessonDays(state, doneLesson);
      const isRev = !!todayCheckin.isReviewDay || donePhase === "Review Day";
      const unit = getUnitForLesson(doneLesson);
      result.push({
        date,
        dayIndex,
        isToday: true,
        type: isRev ? "unit-review" : "learn",
        phase: donePhase,
        phaseLabel: isRev ? `第${unit.index}单元复盘` : formatPhaseLabel(donePhase, doneDays),
        phaseIndex: isRev ? 0 : phaseIndexFor(donePhase, doneDays),
        phaseTotal: isRev ? 1 : doneDays,
        lessonId: doneLesson,
        unitLessons: isRev ? getUnitLessons(doneLesson) : undefined,
        unitIndex: isRev ? unit.index : undefined,
        unitLabel: isRev ? formatUnitLabel(doneLesson) : undefined,
        completedToday: true,
        reviewLessons,
        backlogLessons,
      });
      continue;
    }

    const base = {
      date,
      dayIndex,
      isToday: date === today,
      reviewLessons,
      backlogLessons,
    };

    // Rest day check (weekly free rest > redeemed rest > AI force majeure > plain postpone)
    const restKind = getRestKindForDate(state, date);
    if (restKind) {
      const restLabel =
        restKind === "weekly"
          ? "每周自主休息日 · 不断卡"
          : restKind === "redeemed"
          ? "积分护盾休息 · 不断卡"
          : restKind === "force-majeure"
          ? "急事/不可抗力延后 · 免扣分"
          : "顺延日 · 中断打卡";
      result.push({
        ...base,
        type: "rest",
        restKind,
        phase: "Day A",
        phaseLabel: restLabel,
        phaseIndex: 0,
        phaseTotal: lessonDays,
        lessonId: Math.min(lesson, TOTAL_LESSONS),
      });
      continue;
    }

    // Custom inserted day
    const customTask = state.customTasks?.[date];
    if (customTask) {
      result.push({
        ...base,
        type: "custom",
        phase: "Day A",
        phaseLabel: "专项加塞",
        phaseIndex: 0,
        phaseTotal: 1,
        lessonId: Math.min(lesson, TOTAL_LESSONS),
        customTask,
      });
      continue;
    }

    // Explicit pending unit review (e.g. right after finishing lesson 4, 8, 12, 16...)
    if (pendingUnitReviewLesson !== null) {
      const ul = pendingUnitReviewLesson;
      const unit = getUnitForLesson(ul);
      doneUnitReviews.add(ul);
      pendingUnitReviewLesson = null;
      result.push({
        ...base,
        type: "unit-review",
        phase: "Review Day",
        phaseLabel: `第${unit.index}单元复盘`,
        phaseIndex: 0,
        phaseTotal: 1,
        lessonId: ul,
        unitLessons: getUnitLessons(ul),
        unitIndex: unit.index,
        unitLabel: formatUnitLabel(ul),
      });
      advanceToNextLesson();
      continue;
    }

    // Completed all phases of current lesson -> check if unit review triggers here!
    if (remainingPhases.length === 0 && lesson <= TOTAL_LESSONS) {
      if (state.unitReviewEnabled && isUnitEndLesson(lesson) && !doneUnitReviews.has(lesson)) {
        const ul = lesson;
        const unit = getUnitForLesson(ul);
        doneUnitReviews.add(ul);
        result.push({
          ...base,
          type: "unit-review",
          phase: "Review Day",
          phaseLabel: `第${unit.index}单元复盘`,
          phaseIndex: 0,
          phaseTotal: 1,
          lessonId: ul,
          unitLessons: getUnitLessons(ul),
          unitIndex: unit.index,
          unitLabel: formatUnitLabel(ul),
        });
        advanceToNextLesson();
        continue;
      }
      advanceToNextLesson();
    }

    // Finished entire 80-lesson curriculum
    if (lesson > TOTAL_LESSONS) {
      result.push({
        ...base,
        type: "finished",
        phase: "Review Day",
        phaseLabel: "全书通关 · 进入模考期",
        phaseIndex: 0,
        phaseTotal: 1,
        lessonId: TOTAL_LESSONS,
      });
      continue;
    }

    const phase = remainingPhases[0];
    const phaseIndex = Math.max(0, allPhases.indexOf(phase));
    result.push({
      ...base,
      type: "learn",
      phase,
      phaseLabel: formatPhaseLabel(phase, lessonDays),
      phaseIndex,
      phaseTotal: lessonDays,
      lessonId: lesson,
    });
    remainingPhases = remainingPhases.slice(1);
  }

  return result;
}

export function getTodayPlan(state: PersistedN2State): ScheduleDay {
  return generateSchedule(state, todayStr(), 2)[0];
}

export function getTomorrowPlan(state: PersistedN2State): ScheduleDay {
  return generateSchedule(state, todayStr(), 2)[1];
}

export function calcCompletionForecast(
  state: PersistedN2State,
  fromDate = todayStr()
): { endDate: string; remainingDays: number; remainingLessons: number } {
  const horizon = generateSchedule(state, fromDate, 540);
  const lastActive = [...horizon]
    .reverse()
    .find((d) => d.type === "learn" || d.type === "unit-review");
  const finishedIdx = horizon.findIndex((d) => d.type === "finished");
  const endDate =
    finishedIdx >= 0 ? horizon[finishedIdx].date : lastActive?.date ?? fromDate;
  const remainingDays = Math.max(0, diffDays(fromDate, endDate));
  const doneCount = countCompletedLessons(state);
  return {
    endDate,
    remainingDays,
    remainingLessons: Math.max(0, TOTAL_LESSONS - doneCount),
  };
}

export function calcExamCountdown(state: PersistedN2State) {
  const today = todayStr();
  const days = diffDays(today, state.settings.examDate);
  const forecast = calcCompletionForecast(state, today);
  return {
    days,
    examDate: state.settings.examDate,
    label: state.settings.examLabel,
    finishDate: forecast.endDate,
    finishDays: forecast.remainingDays,
    remainingLessons: forecast.remainingLessons,
    slack: days - forecast.remainingDays,
  };
}

export function countCompletedLessons(state: Pick<PersistedN2State, "lessons">): number {
  let count = 0;
  for (const [, p] of Object.entries(state.lessons)) {
    if (p.status === "completed") count += 1;
  }
  return count;
}

export function getOverallProgress(state: Pick<PersistedN2State, "lessons">) {
  const done = countCompletedLessons(state);
  return {
    done,
    total: TOTAL_LESSONS,
    pct: Math.round((done / TOTAL_LESSONS) * 100),
  };
}

export function getBookProgress(state: Pick<PersistedN2State, "lessons" | "currentLesson">) {
  return BOOKS.map((b) => {
    const bookLessons = LESSONS.filter((l) => l.id >= b.from && l.id <= b.to);
    const done = bookLessons.filter((l) => state.lessons[l.id]?.status === "completed").length;
    const active = state.currentLesson >= b.from && state.currentLesson <= b.to;
    return {
      ...b,
      done,
      total: bookLessons.length,
      active,
      pct: Math.round((done / bookLessons.length) * 100),
    };
  });
}

function batchSummaryText(batch?: WordBatchInfo): string {
  if (!batch || !batch.total) return "本课全部新词";
  return `本课 ${batch.total} 词 · 今日第 ${batch.batch}/${batch.batches} 批（第 ${batch.from}–${batch.to} 词，共 ${batch.size} 个）`;
}

export function getTasksForPhase(
  phase: DayPhase,
  lessonId: number,
  options: { unitLessons?: number[]; words?: WordBatchInfo; customTitle?: string } = {}
): TaskItem[] {
  if (options.customTitle) {
    return [
      {
        id: "X1",
        dim: "grammar",
        dimLabel: "专项",
        title: "专项精讲 + 机械操练",
        detail: options.customTitle,
      },
      {
        id: "X2",
        dim: "practice",
        dimLabel: "练习",
        title: "专项输出 20 题",
        detail: "限时 15 分钟，错题立刻回炉，不追求全对只追求暴露问题",
      },
      {
        id: "X3",
        dim: "vocab",
        dimLabel: "回炉",
        title: "错题本回炉",
        detail: "把本课相关错题重做一遍，仍错的标记为顽固词",
      },
    ];
  }

  const lesson = getLesson(lessonId);
  const w = options.words;

  if (phase === "Review Day") {
    const unitLessons = options.unitLessons ?? getUnitLessons(lessonId);
    const first = unitLessons[0] ?? 1;
    const last = unitLessons[unitLessons.length - 1] ?? lessonId;
    const unit = getUnitForLesson(last);
    const range = `第${first}～${last}课`;
    const colDetail =
      unit.column === "phonetics"
        ? "读单元末「语音语调」专栏：把 4 课的声调核、语调、连读规则各摘 1 条，朗读验证"
        : "读单元末「日本风情」专栏：记 3 个新表达，用自己的话日文复述一遍";
    return [
      {
        id: "R1",
        dim: "text",
        dimLabel: "阅读文",
        title: "单元末 · 阅读文",
        detail: `读${range}后的阅读文，先不查词猜大意，再逐句标出本单元学过的句型`,
      },
      {
        id: "R2",
        dim: "listening",
        dimLabel: "会话",
        title: "单元末 · 实用场景对话",
        detail: "听并跟读实用场景对话，把 4 课的场景串成一段 1 分钟口头复述",
      },
      {
        id: "R3",
        dim: "vocab",
        dimLabel: "词语",
        title: "单元末 · 词语之泉",
        detail: `整理「词语之泉」的分类词（${unit.name}），与${range}生词对照听写一遍`,
      },
      {
        id: "R4",
        dim: "grammar",
        dimLabel: "专栏",
        title:
          unit.column === "phonetics"
            ? "单元末 · 语音语调专栏"
            : "单元末 · 日本风情专栏",
        detail: colDetail,
      },
      {
        id: "R5",
        dim: "practice",
        dimLabel: "自测",
        title: "单元自测 + 复习卡清零",
        detail: `${range} 语法/助词各出 5 题自测，错题记入错题本；把到期复习卡全部过一遍`,
      },
    ];
  }

  if (phase === "Day A") {
    return [
      {
        id: "A1",
        dim: "vocab",
        dimLabel: "单词",
        title: "新词背诵",
        detail: w?.total
          ? `${batchSummaryText(w)}：声调 · 自他动词分类 · 固定助词搭配`
          : "背诵本课全部新词：声调 · 自他动词分类 · 固定助词搭配",
      },
      {
        id: "A2",
        dim: "grammar",
        dimLabel: "语法",
        title: "语法精学",
        detail: lesson
          ? `精学 ${lesson.grammar.length} 条语法并各造 2 句：${lesson.grammar[0]}`
          : "精学本课核心语法并造句",
      },
      {
        id: "A3",
        dim: "text",
        dimLabel: "课文",
        title: "基本课文",
        detail: "熟读基本课文 A/B/C/D，合上书看中文口译回日文",
      },
      {
        id: "A4",
        dim: "listening",
        dimLabel: "听力",
        title: "听力强化",
        detail: w?.size
          ? `盲听今天这 ${w.size} 个生词 + 基本课文录音 2 遍，只抓关键词与语调`
          : "盲听生词 + 基本课文录音 2 遍，只抓关键词与语调",
      },
      {
        id: "A5",
        dim: "practice",
        dimLabel: "练习",
        title: "习题练习 I",
        detail: "完成课后练习 I（基本句型替换），错题随手记",
      },
    ];
  }

  if (phase === "Day B") {
    const unlockedVerbDrill = lessonId >= 14;
    return [
      {
        id: "B1",
        dim: "vocab",
        dimLabel: "单词",
        title: "新词巩固",
        detail: w?.total
          ? `${batchSummaryText(w)} · 先回炉上一批，再看中文说日文抽查`
          : "重点词的词性变形与助词搭配抽查（看中文说日文）",
      },
      {
        id: "B2",
        dim: "grammar",
        dimLabel: "语法",
        title: "语法辨析",
        detail: unlockedVerbDrill
          ? "易混助词对比 + 5 分钟动词变形快问快答（已解锁）"
          : "易混助词对比（动词变形快问快答将在第 14 课后解锁）",
      },
      {
        id: "B3",
        dim: "text",
        dimLabel: "课文",
        title: "应用课文",
        detail: "精读应用课文，背诵 2～3 句高频地道表达",
      },
      {
        id: "B4",
        dim: "listening",
        dimLabel: "听力",
        title: "听力强化",
        detail: "应用课文 Shadowing：1.0x 跟读 → 1.2x 脱稿跟读",
      },
      {
        id: "B5",
        dim: "practice",
        dimLabel: "练习",
        title: "习题练习 II",
        detail: "完成课后练习 II + 同步练习册，记录错题",
      },
    ];
  }

  // Day C
  return [
    {
      id: "C1",
      dim: "vocab",
      dimLabel: "单词",
      title: "整课默写",
      detail: w?.total
        ? `默写本课全部 ${w.total} 词：遮假名写汉字，错词加入顽固词`
        : "本课单词遮假名写汉字，错词加入顽固词",
    },
    {
      id: "C2",
      dim: "grammar",
      dimLabel: "语法",
      title: "语法复述",
      detail: `不看书画出第 ${lessonId} 课语法关系图并复述`,
    },
    {
      id: "C3",
      dim: "text",
      dimLabel: "课文",
      title: "课文朗读",
      detail: "基本课文 + 应用课文朗读录音，自评流畅度",
    },
    {
      id: "C4",
      dim: "listening",
      dimLabel: "听力",
      title: "听写训练",
      detail: "课文听写 10 句，逐句对照原文订正",
    },
    {
      id: "C5",
      dim: "practice",
      dimLabel: "练习",
      title: "整课小测",
      detail: "自出 10 题综合测（词汇 4 + 语法 4 + 听力 2）",
    },
  ];
}

export function getTasksForDay(state: PersistedN2State, day: ScheduleDay): TaskItem[] {
  if (day.type === "custom") {
    return getTasksForPhase("Day A", day.lessonId, {
      customTitle: day.customTask?.title ?? "专项强化",
    });
  }
  const batch =
    day.type === "learn"
      ? getWordBatch(state, day.lessonId, day.phaseIndex, day.phaseTotal)
      : undefined;
  return getTasksForPhase(day.phase, day.lessonId, {
    unitLessons: day.unitLessons,
    words: batch,
  });
}

export interface DailyGrammarFocus {
  lessonId: number;
  stageLabel: string;
  overdueDays: number;
  isBonus: boolean;
  browsedToday: boolean;
  queuedCount: number;
  source: "ebbinghaus" | "upcoming" | "recap";
}

/**
 * Selects STRICTLY ONE lesson per day for direct grammar focus display
 * according to the 1-2-4-7-15 Ebbinghaus forgetting curve.
 * - If today's grammar lesson was already browsed, stays locked to that lesson for today.
 * - Otherwise picks the highest-priority due Ebbinghaus card (overflow queued cleanly to later days).
 * - If none due today, picks the soonest upcoming active card or cycles recent studied lessons.
 */
export function getDailyGrammarFocus(
  state: PersistedN2State,
  today = todayStr()
): DailyGrammarFocus {
  const rec = state.checkins?.[today];
  const due = getDueCardsUpTo(state.reviewCards, today);

  if (rec?.grammarReviewedLessonId) {
    return {
      lessonId: rec.grammarReviewedLessonId,
      stageLabel: rec.grammarReviewedStage ?? "已览",
      overdueDays: 0,
      isBonus: false,
      browsedToday: true,
      queuedCount: due.filter((d) => d.card.lessonId !== rec.grammarReviewedLessonId).length,
      source: "ebbinghaus",
    };
  }

  if (due.length > 0) {
    const top = due[0];
    return {
      lessonId: top.card.lessonId,
      stageLabel: top.stageLabel,
      overdueDays: top.overdueDays,
      isBonus: top.isBonus,
      browsedToday: false,
      queuedCount: Math.max(0, due.length - 1),
      source: "ebbinghaus",
    };
  }

  // Next upcoming non-archived review card
  const upcoming = state.reviewCards
    .filter((c) => !c.archived)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.lessonId - b.lessonId);
  if (upcoming.length > 0) {
    const top = upcoming[0];
    const stageIdx = Math.min(top.stage, 4);
    const labels = ["D1", "D2", "D4", "D7", "D15"];
    return {
      lessonId: top.lessonId,
      stageLabel: labels[stageIdx] ?? "D1",
      overdueDays: 0,
      isBonus: false,
      browsedToday: false,
      queuedCount: 0,
      source: "upcoming",
    };
  }

  // Deterministic recap across studied lessons (1..currentLesson)
  const poolMax = Math.max(1, Math.min(TOTAL_LESSONS, state.currentLesson));
  const dayNum = Math.abs(diffDays(state.startDate, today));
  const lessonId = Math.max(1, poolMax - (dayNum % poolMax));
  return {
    lessonId,
    stageLabel: "回溯",
    overdueDays: 0,
    isBonus: false,
    browsedToday: false,
    queuedCount: 0,
    source: "recap",
  };
}

export interface TodayReviewRow {
  key: string;
  lessonId: number;
  stageLabel: string;
  kind: "srs" | "new";
  isBonus: boolean;
  overdueDays: number;
  cardId?: string;
  words: number;
}

export function getTodayReviewQueue(state: PersistedN2State, day: ScheduleDay): TodayReviewRow[] {
  const rows: TodayReviewRow[] = [];
  const seen = new Set<number>();

  for (const r of day.reviewLessons) {
    const card = state.reviewCards.find((c) => c.lessonId === r.lessonId && !c.archived);
    rows.push({
      key: `srs-${r.lessonId}-${r.stageLabel}`,
      lessonId: r.lessonId,
      stageLabel: r.stageLabel,
      kind: "srs",
      isBonus: r.isBonus,
      overdueDays: 0,
      cardId: card?.id,
      words: card?.words ?? getLessonWordCount(state, r.lessonId),
    });
    seen.add(r.lessonId);
  }

  for (const due of getDueCardsUpTo(state.reviewCards, day.date)) {
    if (seen.has(due.card.lessonId)) continue;
    rows.push({
      key: `due-${due.card.id}`,
      lessonId: due.card.lessonId,
      stageLabel: due.stageLabel,
      kind: "srs",
      isBonus: due.isBonus,
      overdueDays: due.overdueDays,
      cardId: due.card.id,
      words: due.card.words ?? getLessonWordCount(state, due.card.lessonId),
    });
    seen.add(due.card.lessonId);
  }

  if (
    day.type === "learn" &&
    (day.phase === "Day A" || day.phaseTotal === 1) &&
    !seen.has(day.lessonId)
  ) {
    rows.unshift({
      key: `new-${day.lessonId}`,
      lessonId: day.lessonId,
      stageLabel: "新学",
      kind: "new",
      isBonus: false,
      overdueDays: 0,
      words: getLessonWordCount(state, day.lessonId),
    });
  }

  return rows;
}

export interface PostponeImpact {
  days: number;
  consecutive: number;
  daysToExam: number;
  examLabel: string;
  remainingLessons: number;
  finishDays: number;
  finishDate: string;
  slackBefore: number;
  slackAfter: number;
  availableBefore: number;
  availableAfter: number;
  daysPerLessonBudget: number;
  risk: "ok" | "tight" | "risk" | "impossible";
}

export function evaluatePostponeImpact(
  state: PersistedN2State,
  extraDays: number,
  today = todayStr()
): PostponeImpact {
  const addedDates = Array.from({ length: Math.max(0, extraDays) }, (_, i) => addDays(today, i));
  const mergedRest = Array.from(new Set([...state.restDates, ...addedDates]));
  const before = calcCompletionForecast(state, today);
  const after = calcCompletionForecast({ ...state, restDates: mergedRest }, today);
  const daysToExam = diffDays(today, state.settings.examDate);
  const remainingLessons = Math.max(1, TOTAL_LESSONS - countCompletedLessons(state));
  const slackBefore = daysToExam - before.remainingDays;
  const slackAfter = daysToExam - after.remainingDays;
  const availableBefore = slackBefore - REVIEW_BUFFER_SAFE_DAYS;
  const availableAfter = slackAfter - REVIEW_BUFFER_SAFE_DAYS;
  const daysPerLessonBudget = Number(((daysToExam - REVIEW_BUFFER_SAFE_DAYS) / remainingLessons).toFixed(2));
  const risk: PostponeImpact["risk"] =
    availableAfter < -14
      ? "impossible"
      : availableAfter < 0
      ? "risk"
      : availableAfter < 14
      ? "tight"
      : "ok";

  const weekAgo = addDays(today, -7);
  const recentPostpones = (state.postpones ?? []).filter((d) => d > weekAgo && d <= today).length;

  return {
    days: extraDays,
    consecutive: recentPostpones,
    daysToExam,
    examLabel: state.settings.examLabel,
    remainingLessons,
    finishDays: after.remainingDays,
    finishDate: after.endDate,
    slackBefore,
    slackAfter,
    availableBefore,
    availableAfter,
    daysPerLessonBudget,
    risk,
  };
}

export function buildCoachContextPayload(state: PersistedN2State) {
  const today = todayStr();
  const plan14 = generateSchedule(state, today, 14);
  const todayPlan = plan14[0];
  const lesson = getLesson(state.currentLesson);
  const batch = getWordBatch(state, state.currentLesson, todayPlan.phaseIndex, todayPlan.phaseTotal);
  const impact = evaluatePostponeImpact(state, 0, today);

  return {
    today,
    coachContext: state.coachContext,
    examDate: state.settings.examDate,
    currentLesson: state.currentLesson,
    currentLessonTitle: formatLessonFull(state.currentLesson),
    dayPhase: state.dayPhase,
    points: state.points,
    progress: `${countCompletedLessons(state)}/${TOTAL_LESSONS} 课`,
    todayPlan: {
      type: todayPlan.type,
      phase: todayPlan.phase,
      phaseLabel: todayPlan.phaseLabel,
      wordsPerDay: `${batch.total} 词 ÷ ${batch.batches} 天 = 今日 ${batch.size} 词`,
    },
    postponeStats: {
      daysToExam: impact.daysToExam,
      finishDate: formatShortDate(impact.finishDate),
      slackDays: impact.slackAfter,
      availableForReview: impact.availableAfter,
      risk: impact.risk,
    },
    upcomingSchedule: plan14.slice(0, 7).map((d) => ({
      date: d.date,
      type: d.type,
      lessonId: d.lessonId,
      phase: d.phaseLabel,
    })),
    currentGrammar: lesson?.grammar ?? [],
    recentMistakes: state.mistakes.slice(-15).map((m) => ({
      type: m.type,
      front: m.front,
      note: m.note,
      lessonId: m.lessonId,
    })),
  };
}
