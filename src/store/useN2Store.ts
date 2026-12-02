import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  AIPatch,
  AISettings,
  AppSettings,
  ChatMessage,
  CheckinRecord,
  DayPhase,
  LessonProgress,
  MistakeDetail,
  MistakeItem,
  MistakeType,
  PersistedN2State,
  PointsLedgerEntry,
  ReviewRating,
  ToastItem,
  WeeklyReport,
} from "../types";
import { TOTAL_LESSONS, getLesson, isUnitEndLesson } from "../engine/curriculum";
import { addDays, diffDays, firstSundayOf, getWeekKey, todayStr } from "../engine/dates";
import { applyReviewFeedback, createReviewCard } from "../engine/ebbinghaus";
import { normalizeMistakeType, sanitizeAIMistakeDraft } from "../engine/mistakeExtractor";
import {
  DAILY_GRAMMAR_BROWSE_POINTS,
  DUOLINGO_POINTS,
  MAX_LESSON_POINTS_DAYS,
  MISSED_DAY_PENALTY_BASE,
  MISSED_DAY_PENALTY_CONSECUTIVE,
  MOJITEST_COMBO_BONUS,
  MOJITEST_NEW_POINTS,
  MOJITEST_REVIEW_POINTS,
  REDEEM_CATALOG,
  type RedeemPriceQuote,
  type RewardId,
  calcCheckinTaskBonus,
  calcMultiDayRedeemQuotes,
  calcRedeemQuote,
  calcStreak,
  countPriorLessonStudyDays,
  getProtectedRestSet,
  previewTodayCheckinPoints,
} from "../engine/points";
import {
  getLessonDays,
  getLessonWordCount,
  getPhasesForDays,
  getPrevCompletedTaskMap,
  getTasksForDay,
  getTodayPlan,
} from "../engine/scheduler";

const DEFAULT_SETTINGS: AppSettings = {
  examDate: firstSundayOf(2027, 7),
  examLabel: "2027年7月 N2",
  reminderTime: "08:00",
  notificationsEnabled: false,
  paceDaysPerLesson: 2,
  ai: {
    provider: "auto",
    baseUrl: "https://api.openai.com/v1",
    apiKey: "",
    model: "gpt-4o-mini",
    temperature: 0.7,
  },
};

function makeId(prefix = "id"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeMistakeList(list: MistakeItem[] | undefined): MistakeItem[] {
  if (!Array.isArray(list)) return [];
  return list.map((m) => ({
    ...m,
    type: normalizeMistakeType(m.type),
  }));
}

function appendUniqueRestDates(list: string[], fromDate: string, count: number): string[] {
  const next = [...list];
  let cursor = fromDate;
  let added = 0;
  let guard = 0;
  while (added < count && guard < 365) {
    if (!next.includes(cursor)) {
      next.push(cursor);
      added += 1;
    }
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return next.sort();
}

/**
 * Calibrated seed state synced to user's mobile progress:
 * - Completed Lessons 1..12 (12/80 = 15%, including Unit 1/2/3 reviews: L4, L8, L12)
 * - Current Lesson: 第13课 (29 words -> 2 days: Day A + Day B)
 * - Day A of Lesson 13 already checked in (yesterday), so today is Lesson 13 Day B (第2/2天)!
 * - Active Ebbinghaus cards for Lesson 13 (D1 due today) & Lesson 12 (D2) & Lesson 11 (D4)
 * - Starting points balance: 60 PTS (balanced for higher redemption difficulty 150/210/250 PTS)
 */
export function createSyncedInitialState(): PersistedN2State {
  const today = todayStr();
  const yesterday = addDays(today, -1);
  const startDate = addDays(today, -24);

  const lessons: Record<number, LessonProgress> = {};
  for (let i = 1; i <= 12; i++) {
    lessons[i] = { id: i, status: "completed", stars: 5 };
  }
  lessons[13] = {
    id: 13,
    status: "in_progress",
    dayADoneAt: yesterday,
  };

  const card13 = createReviewCard(13, yesterday, getLesson(13)?.wordCount);
  const card12 = {
    ...createReviewCard(12, addDays(today, -3), getLesson(12)?.wordCount),
    stage: 1,
    dueDate: today,
    totalReviews: 1,
    lastResult: "easy" as const,
    lastReviewedAt: addDays(today, -2),
  };
  const card11 = {
    ...createReviewCard(11, addDays(today, -5), getLesson(11)?.wordCount),
    stage: 2,
    dueDate: addDays(today, 1),
    totalReviews: 2,
    lastResult: "easy" as const,
    lastReviewedAt: addDays(today, -3),
  };

  const seedPoints = 60;
  const seedLedger: PointsLedgerEntry[] = [
    {
      id: "seed-sync-l13",
      date: yesterday,
      createdAt: new Date(Date.now() - 86_400_000).toISOString(),
      delta: seedPoints,
      balanceAfter: seedPoints,
      reason: "手机端进度同步初始结余（第 1–12 课通关 + 第 13 课 Day A）",
      kind: "seed",
    },
  ];

  return {
    version: 2,
    startDate,
    currentLesson: 13,
    dayPhase: "Day B",
    paceDaysPerLesson: 2,
    lessonDays: {},
    lessonWordCounts: {},
    postpones: [],
    unitReviewEnabled: true,
    completedUnitReviews: [4, 8, 12],
    lessons,
    reviewCards: [card13, card12, card11],
    restDates: [],
    weeklyRestByWeek: {},
    redeemedRestDates: [],
    forceMajeureDates: [],
    penalizedDates: {},
    lastPenaltySettledDate: yesterday,
    points: seedPoints,
    pointsLedger: seedLedger,
    reviewPointsByDate: {},
    customTasks: {},
    checkins: {
      [yesterday]: {
        date: yesterday,
        taskIds: ["A1", "A2", "A3", "A4", "A5"],
        completedAt: new Date(Date.now() - 86_400_000).toISOString(),
        isReviewDay: false,
        lessonId: 13,
        phase: "Day A",
        pointsAwarded: 15,
      },
    },
    mistakes: [],
    chats: [],
    weeklyReports: [],
    coachContext: "",
    settings: DEFAULT_SETTINGS,
    installedHintDismissed: false,
  };
}

interface N2Store extends PersistedN2State {
  toasts: ToastItem[];
  lastPointsGain: { amount: number; stamp: number } | null;

  toast: (text: string, tone?: "ok" | "info" | "warn") => void;
  dropToast: (id: string) => void;

  /** Automatically checks & deducts points for unexcused missed past check-in days */
  settleMissedDays: (today?: string) => { missedDates: string[]; totalDeducted: number };

  setTaskDone: (date: string, taskId: string, done: boolean) => void;
  toggleTask: (taskId: string) => {
    checked: boolean;
    pointsDelta: number;
    checkinUndone?: boolean;
    lessonCompleted?: boolean;
    overLessonDayCap?: boolean;
  };
  checkIn: (date?: string) => {
    ok: boolean;
    pointsAwarded: number;
    enteredUnitReview: number | null;
    lessonCompleted?: boolean;
    overLessonDayCap?: boolean;
    message?: string;
  };
  undoCheckIn: (
    date?: string,
    options?: { clearTodayTasks?: boolean }
  ) => { ok: boolean; pointsRefunded: number };

  toggleMojitest: (
    kind: "review" | "new",
    date?: string
  ) => { done: boolean; pointsAwarded: number; comboTriggered: boolean };

  toggleDuolingo: (date?: string) => { done: boolean; pointsAwarded: number };

  completeDailyGrammarBrowse: (
    lessonId: number,
    stageLabel: string,
    rating?: "easy" | "hard",
    date?: string
  ) => { pointsAwarded: number };
  undoDailyGrammarBrowse: (date?: string) => { ok: boolean; pointsRefunded: number };

  reviewFeedback: (lessonId: number, rating: ReviewRating) => void;

  setWeeklyRestDay: (dateStr: string) => { ok: boolean; message: string };
  clearWeeklyRestDay: (dateStr: string) => void;

  redeemReward: (
    rewardId: RewardId,
    targetDate?: string
  ) => { ok: boolean; message: string };

  /** Charged automatically when AI executes normal postpone/rest/recovery requests */
  redeemBatchByAI: (
    rewardId: RewardId,
    days?: number,
    targetDate?: string
  ) => {
    ok: boolean;
    totalCost: number;
    quotes: RedeemPriceQuote[];
    dates: string[];
    message: string;
  };

  /** Direct date adjustment by AI for genuine emergencies / force majeure (0 PTS) */
  applyForceMajeureReschedule: (options: {
    days?: number;
    resumeDate?: string;
    reason: string;
  }) => { dates: string[]; resumeDate: string };

  shiftSchedule: (days: number) => void;
  addCustomTask: (date: string, title: string, note?: string, source?: "manual" | "ai") => void;
  removeCustomTask: (date: string) => void;
  setPace: (days: 1 | 2 | 3) => void;
  applyDaysToAll: (days: 1 | 2 | 3 | null) => void;
  setLessonDays: (lessonId: number, days: 1 | 2 | 3) => void;
  setWordCount: (lessonId: number, count: number) => void;
  setDayPhase: (phase: DayPhase) => void;
  jumpToLesson: (lessonId: number, phase?: DayPhase) => void;
  triggerUnitReview: (endLessonId: number) => void;
  toggleUnitReview: () => void;

  addMistake: (item: {
    type: MistakeType;
    front: string;
    note: string;
    lessonId?: number;
    source?: "manual" | "review" | "ai";
    detail?: MistakeDetail;
  }) => MistakeItem;
  toggleMastered: (id: string) => void;
  removeMistake: (id: string) => void;

  pushChat: (msg: ChatMessage) => void;
  patchChatMessage: (id: string, patch: Partial<ChatMessage>) => void;
  removeChatMessage: (id: string) => void;
  clearChat: () => void;
  setCoachContext: (ctx: string) => void;
  saveWeeklyReport: (
    report: WeeklyReport,
    options?: { grantReward?: boolean }
  ) => { report: WeeklyReport; pointsGranted: number };
  markWeeklyReportRead: (weekKey: string) => void;
  applyAIPatch: (patch: AIPatch) => {
    applied: string[];
    rejected?: string;
    addedMistakeIds?: string[];
  };

  setExam: (date: string, label: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  updateAISettings: (patch: Partial<AISettings>) => void;
  calibrateProgress: (lessonId: number, phase: DayPhase, checkedInDayA?: boolean) => void;
  importData: (raw: Partial<PersistedN2State>) => void;
  applyCloudSnapshot: (raw: Partial<PersistedN2State>) => void;
  resetAll: () => void;
  dismissInstallHint: () => void;
}

export const useN2Store = create<N2Store>()(
  persist(
    (set, get) => ({
      ...createSyncedInitialState(),
      toasts: [],
      lastPointsGain: null,

      toast: (text, tone = "ok") => {
        const id = makeId("t");
        set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
        setTimeout(() => {
          set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
        }, 3200);
      },

      dropToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

      settleMissedDays: (today = todayStr()) => {
        const state = get();
        const yesterday = addDays(today, -1);

        // First-time upgrade guard: initialize watermark to yesterday without retroactive shock
        if (!state.lastPenaltySettledDate) {
          set({ lastPenaltySettledDate: yesterday });
          return { missedDates: [], totalDeducted: 0 };
        }

        if (state.lastPenaltySettledDate >= yesterday) {
          return { missedDates: [], totalDeducted: 0 };
        }

        const totalGap = diffDays(state.lastPenaltySettledDate, yesterday);
        const startCursor =
          totalGap > 30 ? addDays(yesterday, -29) : addDays(state.lastPenaltySettledDate, 1);

        const protectedSet = getProtectedRestSet(state);
        const nextPenalized: Record<string, number> = { ...(state.penalizedDates ?? {}) };
        let runningPoints = state.points;
        let totalDeducted = 0;
        const missedDates: string[] = [];
        const newEntries: PointsLedgerEntry[] = [];

        let cursor = startCursor;
        for (let guard = 0; guard < 35 && cursor <= yesterday; guard++) {
          const alreadyPenalized = nextPenalized[cursor] !== undefined;
          const checkedIn = !!state.checkins[cursor]?.completedAt;
          const excused =
            protectedSet.has(cursor) || state.restDates.includes(cursor);

          if (!alreadyPenalized && !checkedIn && !excused) {
            const prevDay = addDays(cursor, -1);
            const consecutiveMiss = nextPenalized[prevDay] !== undefined;
            const rawPenalty = consecutiveMiss
              ? MISSED_DAY_PENALTY_CONSECUTIVE
              : MISSED_DAY_PENALTY_BASE;
            const actualDeduct = Math.min(runningPoints, rawPenalty);
            runningPoints = Math.max(0, runningPoints - actualDeduct);
            totalDeducted += actualDeduct;
            nextPenalized[cursor] = actualDeduct;
            missedDates.push(cursor);
            newEntries.push({
              id: makeId("pen"),
              date: cursor,
              createdAt: new Date().toISOString(),
              delta: -actualDeduct,
              balanceAfter: runningPoints,
              reason: `当日未上线打卡自动扣分（${cursor}${
                consecutiveMiss ? " · 连续漏卡加重" : ""
              }${actualDeduct < rawPenalty ? " · 已扣至 0 分" : ""}）`,
              kind: "penalty",
            });
          }
          cursor = addDays(cursor, 1);
        }

        set({
          lastPenaltySettledDate: yesterday,
          points: runningPoints,
          penalizedDates: nextPenalized,
          pointsLedger:
            newEntries.length > 0
              ? [...newEntries.reverse(), ...state.pointsLedger].slice(0, 80)
              : state.pointsLedger,
        });

        return { missedDates, totalDeducted };
      },

      setTaskDone: (date, taskId, done) =>
        set((s) => {
          const prev = s.checkins[date] ?? { date, taskIds: [] };
          const nextIds = new Set(prev.taskIds);
          if (done) nextIds.add(taskId);
          else nextIds.delete(taskId);
          return {
            checkins: {
              ...s.checkins,
              [date]: { ...prev, taskIds: [...nextIds] },
            },
          };
        }),

      toggleTask: (taskId) => {
        const today = todayStr();
        const state = get();
        const plan = getTodayPlan(state);
        const tasks = getTasksForDay(state, plan);
        const targetTask = tasks.find((t) => t.id === taskId);
        if (!targetTask) {
          return { checked: false, pointsDelta: 0 };
        }

        const isLearn = plan.type === "learn";
        const isUnitReview = plan.type === "unit-review";
        const prevCompletedMap = isLearn
          ? getPrevCompletedTaskMap(state, plan.lessonId, today)
          : {};

        // Tasks finished on an earlier study day stay locked completed
        if (prevCompletedMap[taskId]) {
          return { checked: true, pointsDelta: 0 };
        }

        const rec = state.checkins[today];
        const validIds = new Set(tasks.map((t) => t.id));
        const beforeTodayIds = (rec?.taskIds ?? []).filter(
          (id) => validIds.has(id) && !prevCompletedMap[id]
        );
        const already = beforeTodayIds.includes(taskId);
        const nextChecked = !already;

        if (!rec?.completedAt) {
          get().setTaskDone(today, taskId, nextChecked);
          return { checked: nextChecked, pointsDelta: 0 };
        }

        // Post-checkin toggle: auto-adds or auto-refunds incremental points & updates lesson completion!
        const afterTodayIds = nextChecked
          ? [...beforeTodayIds, taskId]
          : beforeTodayIds.filter((id) => id !== taskId);

        if (afterTodayIds.length === 0) {
          const undone = get().undoCheckIn(today, { clearTodayTasks: true });
          return {
            checked: false,
            pointsDelta: -undone.pointsRefunded,
            checkinUndone: true,
          };
        }

        const isDoneNow = (ids: string[]) =>
          tasks.length > 0 && tasks.every((t) => !!prevCompletedMap[t.id] || ids.includes(t.id));
        const beforeAllDone = isDoneNow(beforeTodayIds);
        const afterAllDone = isDoneNow(afterTodayIds);

        const baseLessonId = rec.lessonId ?? plan.lessonId;
        const isCapped =
          isLearn &&
          (!!rec.overLessonDayCap ||
            countPriorLessonStudyDays(state, baseLessonId, today) >= MAX_LESSON_POINTS_DAYS);

        const beforeBonus = calcCheckinTaskBonus(beforeTodayIds.length, beforeAllDone, isCapped);
        const afterBonus = calcCheckinTaskBonus(afterTodayIds.length, afterAllDone, isCapped);
        const rawDelta =
          afterBonus.extraTaskBonus +
          afterBonus.fullTaskBonus -
          (beforeBonus.extraTaskBonus + beforeBonus.fullTaskBonus);
        const actualDelta =
          rawDelta >= 0 ? rawDelta : -Math.min(state.points, Math.abs(rawDelta));
        const nextBalance = Math.max(0, state.points + actualDelta);

        const ledgerAdds: PointsLedgerEntry[] = [];
        if (actualDelta !== 0) {
          ledgerAdds.push({
            id: makeId("pts"),
            date: today,
            createdAt: new Date().toISOString(),
            delta: actualDelta,
            balanceAfter: nextBalance,
            reason:
              actualDelta > 0
                ? `追加任务「${targetTask.title}」${
                    afterBonus.fullTaskBonus > beforeBonus.fullTaskBonus ? " + 本课全清" : ""
                  }`
                : `取消任务「${targetTask.title}」（退回积分）`,
            kind: isUnitReview ? "unit" : "checkin",
          });
        }

        const nextLessons = { ...state.lessons };
        let nextCurrentLesson = state.currentLesson;
        let nextDayPhase = state.dayPhase;
        let lessonCompleted = false;

        if (isLearn) {
          const curProg: LessonProgress = {
            ...(nextLessons[baseLessonId] ?? { id: baseLessonId, status: "in_progress" }),
            completedTasks: { ...(nextLessons[baseLessonId]?.completedTasks ?? {}) },
          };
          if (nextChecked) {
            curProg.completedTasks![taskId] = today;
          } else {
            delete curProg.completedTasks![taskId];
          }

          if (afterAllDone) {
            lessonCompleted = true;
            curProg.dayBDoneAt = today;
            curProg.status = "completed";
            curProg.stars = 5;

            const alreadyDoneUnit = (state.completedUnitReviews ?? []).includes(baseLessonId);
            if (state.unitReviewEnabled && isUnitEndLesson(baseLessonId) && !alreadyDoneUnit) {
              nextCurrentLesson = baseLessonId;
              nextDayPhase = "Review Day";
            } else {
              nextCurrentLesson = Math.min(TOTAL_LESSONS, baseLessonId + 1);
              nextDayPhase = "Day A";
              if (!nextLessons[nextCurrentLesson]) {
                nextLessons[nextCurrentLesson] = { id: nextCurrentLesson, status: "in_progress" };
              }
            }
          } else {
            curProg.status = "in_progress";
            delete curProg.dayBDoneAt;
            const lessonDaysCount = getLessonDays(state, baseLessonId);
            const phases = getPhasesForDays(lessonDaysCount);
            const basePhase = rec.phase ?? plan.phase;
            const phaseIdx = phases.indexOf(basePhase) >= 0 ? phases.indexOf(basePhase) : 0;
            nextCurrentLesson = baseLessonId;
            nextDayPhase = phases[Math.min(phaseIdx + 1, phases.length - 1)];
          }
          nextLessons[baseLessonId] = curProg;
        }

        set({
          checkins: {
            ...state.checkins,
            [today]: {
              ...rec,
              taskIds: afterTodayIds,
              pointsAwarded: Math.max(0, (rec.pointsAwarded ?? 0) + actualDelta),
            },
          },
          lessons: nextLessons,
          currentLesson: nextCurrentLesson,
          dayPhase: nextDayPhase,
          points: nextBalance,
          pointsLedger: [...ledgerAdds, ...state.pointsLedger].slice(0, 80),
          lastPointsGain:
            actualDelta > 0 ? { amount: actualDelta, stamp: Date.now() } : state.lastPointsGain,
        });

        return {
          checked: nextChecked,
          pointsDelta: actualDelta,
          lessonCompleted,
          overLessonDayCap: isCapped,
        };
      },

      toggleMojitest: (kind, date = todayStr()) => {
        const state = get();
        const prev = state.checkins[date] ?? { date, taskIds: [] };
        const isReview = kind === "review";
        const currentlyDone = isReview ? !!prev.mojitestReviewDone : !!prev.mojitestNewDone;
        const nextDone = !currentlyDone;

        const nextRec = {
          ...prev,
          mojitestReviewDone: isReview ? nextDone : !!prev.mojitestReviewDone,
          mojitestNewDone: !isReview ? nextDone : !!prev.mojitestNewDone,
        };

        let delta = 0;
        let comboTriggered = false;
        const ledgerAdds: PointsLedgerEntry[] = [];
        let runningBalance = state.points;

        if (nextDone) {
          if (isReview && !prev.mojitestReviewPointsAwarded) {
            delta += MOJITEST_REVIEW_POINTS;
            runningBalance += MOJITEST_REVIEW_POINTS;
            nextRec.mojitestReviewPointsAwarded = true;
            ledgerAdds.push({
              id: makeId("pts"),
              date,
              createdAt: new Date().toISOString(),
              delta: MOJITEST_REVIEW_POINTS,
              balanceAfter: runningBalance,
              reason: "MOJiTest 今日单词复习打卡",
              kind: "mojitest",
            });
          } else if (!isReview && !prev.mojitestNewPointsAwarded) {
            delta += MOJITEST_NEW_POINTS;
            runningBalance += MOJITEST_NEW_POINTS;
            nextRec.mojitestNewPointsAwarded = true;
            ledgerAdds.push({
              id: makeId("pts"),
              date,
              createdAt: new Date().toISOString(),
              delta: MOJITEST_NEW_POINTS,
              balanceAfter: runningBalance,
              reason: "MOJiTest 今日单词新学打卡",
              kind: "mojitest",
            });
          }

          if (
            nextRec.mojitestReviewDone &&
            nextRec.mojitestNewDone &&
            !prev.mojitestComboAwarded
          ) {
            delta += MOJITEST_COMBO_BONUS;
            runningBalance += MOJITEST_COMBO_BONUS;
            nextRec.mojitestComboAwarded = true;
            comboTriggered = true;
            ledgerAdds.push({
              id: makeId("pts"),
              date,
              createdAt: new Date().toISOString(),
              delta: MOJITEST_COMBO_BONUS,
              balanceAfter: runningBalance,
              reason: "MOJiTest 复习 + 新学双修达成加成",
              kind: "mojitest",
            });
          }
        } else {
          // Unchecking cleanly refunds previously awarded MOJiTest points & combo bonus
          if (isReview && prev.mojitestReviewPointsAwarded) {
            const refund = Math.min(runningBalance, MOJITEST_REVIEW_POINTS);
            delta -= refund;
            runningBalance -= refund;
            nextRec.mojitestReviewPointsAwarded = false;
            if (refund > 0) {
              ledgerAdds.push({
                id: makeId("pts"),
                date,
                createdAt: new Date().toISOString(),
                delta: -refund,
                balanceAfter: runningBalance,
                reason: "取消 MOJiTest 单词复习打卡（退回积分）",
                kind: "mojitest",
              });
            }
          } else if (!isReview && prev.mojitestNewPointsAwarded) {
            const refund = Math.min(runningBalance, MOJITEST_NEW_POINTS);
            delta -= refund;
            runningBalance -= refund;
            nextRec.mojitestNewPointsAwarded = false;
            if (refund > 0) {
              ledgerAdds.push({
                id: makeId("pts"),
                date,
                createdAt: new Date().toISOString(),
                delta: -refund,
                balanceAfter: runningBalance,
                reason: "取消 MOJiTest 单词新学打卡（退回积分）",
                kind: "mojitest",
              });
            }
          }

          if (prev.mojitestComboAwarded) {
            const comboRefund = Math.min(runningBalance, MOJITEST_COMBO_BONUS);
            delta -= comboRefund;
            runningBalance -= comboRefund;
            nextRec.mojitestComboAwarded = false;
            if (comboRefund > 0) {
              ledgerAdds.push({
                id: makeId("pts"),
                date,
                createdAt: new Date().toISOString(),
                delta: -comboRefund,
                balanceAfter: runningBalance,
                reason: "取消 MOJiTest 双修加成（退回积分）",
                kind: "mojitest",
              });
            }
          }
        }

        set({
          checkins: { ...state.checkins, [date]: nextRec },
          points: runningBalance,
          pointsLedger: [...ledgerAdds.reverse(), ...state.pointsLedger].slice(0, 80),
          lastPointsGain: delta > 0 ? { amount: delta, stamp: Date.now() } : state.lastPointsGain,
        });

        return { done: nextDone, pointsAwarded: delta, comboTriggered };
      },

      toggleDuolingo: (date = todayStr()) => {
        const state = get();
        const prev = state.checkins[date] ?? { date, taskIds: [] };
        const nextDone = !prev.duolingoDone;

        const nextRec: CheckinRecord = {
          ...prev,
          duolingoDone: nextDone,
        };

        let delta = 0;
        const ledgerAdds: PointsLedgerEntry[] = [];
        let runningBalance = state.points;

        if (nextDone) {
          if (!prev.duolingoPointsAwarded) {
            delta = DUOLINGO_POINTS;
            runningBalance += DUOLINGO_POINTS;
            nextRec.duolingoPointsAwarded = true;
            ledgerAdds.push({
              id: makeId("pts"),
              date,
              createdAt: new Date().toISOString(),
              delta: DUOLINGO_POINTS,
              balanceAfter: runningBalance,
              reason: "多邻国每日打卡",
              kind: "duolingo",
            });
          }
        } else if (prev.duolingoPointsAwarded) {
          const refund = Math.min(runningBalance, DUOLINGO_POINTS);
          delta = refund > 0 ? -refund : 0;
          runningBalance -= refund;
          nextRec.duolingoPointsAwarded = false;
          if (refund > 0) {
            ledgerAdds.push({
              id: makeId("pts"),
              date,
              createdAt: new Date().toISOString(),
              delta: -refund,
              balanceAfter: runningBalance,
              reason: "取消多邻国每日打卡（退回积分）",
              kind: "duolingo",
            });
          }
        }

        set({
          checkins: { ...state.checkins, [date]: nextRec },
          points: runningBalance,
          pointsLedger: [...ledgerAdds, ...state.pointsLedger].slice(0, 80),
          lastPointsGain: delta > 0 ? { amount: delta, stamp: Date.now() } : state.lastPointsGain,
        });

        return { done: nextDone, pointsAwarded: delta };
      },

      completeDailyGrammarBrowse: (lessonId, stageLabel, rating = "easy", date = todayStr()) => {
        const state = get();
        const prev = state.checkins[date] ?? { date, taskIds: [] };
        if (prev.grammarPointsAwarded) {
          return { pointsAwarded: 0 };
        }

        const existingCard = state.reviewCards.find((c) => c.lessonId === lessonId && !c.archived);
        let nextCards = state.reviewCards;
        let createdCardId: string | undefined;
        const prevCardSnapshot = existingCard
          ? { ...existingCard, bonusDates: [...existingCard.bonusDates] }
          : null;

        if (existingCard) {
          nextCards = state.reviewCards.map((c) =>
            c.lessonId === lessonId && !c.archived ? applyReviewFeedback(c, rating, date) : c
          );
        } else {
          const fresh = createReviewCard(lessonId, date, getLessonWordCount(state, lessonId));
          createdCardId = fresh.id;
          nextCards = [...state.reviewCards, applyReviewFeedback(fresh, rating, date)];
        }

        const delta = DAILY_GRAMMAR_BROWSE_POINTS;
        const nextBalance = state.points + delta;
        const entry: PointsLedgerEntry = {
          id: makeId("pts"),
          date,
          createdAt: new Date().toISOString(),
          delta,
          balanceAfter: nextBalance,
          reason: `每日记忆曲线语法重点浏览 · 第 ${lessonId} 课（${stageLabel}）`,
          kind: "grammar",
        };

        set({
          reviewCards: nextCards,
          checkins: {
            ...state.checkins,
            [date]: {
              ...prev,
              grammarReviewedLessonId: lessonId,
              grammarReviewedStage: stageLabel,
              grammarPointsAwarded: true,
              grammarPrevCardSnapshot: prevCardSnapshot,
              grammarCreatedCardId: createdCardId,
            },
          },
          points: nextBalance,
          pointsLedger: [entry, ...state.pointsLedger].slice(0, 80),
          lastPointsGain: { amount: delta, stamp: Date.now() },
        });

        return { pointsAwarded: delta };
      },

      undoDailyGrammarBrowse: (date = todayStr()) => {
        const state = get();
        const prev = state.checkins[date];
        if (!prev?.grammarPointsAwarded) {
          return { ok: false, pointsRefunded: 0 };
        }

        const refund = Math.min(state.points, DAILY_GRAMMAR_BROWSE_POINTS);
        const nextBalance = Math.max(0, state.points - refund);

        let nextCards = state.reviewCards;
        if (prev.grammarCreatedCardId) {
          nextCards = nextCards.filter((c) => c.id !== prev.grammarCreatedCardId);
        } else if (prev.grammarPrevCardSnapshot) {
          const snap = prev.grammarPrevCardSnapshot;
          nextCards = nextCards.map((c) => (c.id === snap.id ? snap : c));
        }

        const nextRec = { ...prev };
        delete nextRec.grammarReviewedLessonId;
        delete nextRec.grammarReviewedStage;
        delete nextRec.grammarPointsAwarded;
        delete nextRec.grammarPrevCardSnapshot;
        delete nextRec.grammarCreatedCardId;

        const ledgerAdds: PointsLedgerEntry[] = [];
        if (refund > 0) {
          ledgerAdds.push({
            id: makeId("pts"),
            date,
            createdAt: new Date().toISOString(),
            delta: -refund,
            balanceAfter: nextBalance,
            reason: "取消今日语法重点浏览（退回积分）",
            kind: "grammar",
          });
        }

        set({
          reviewCards: nextCards,
          checkins: { ...state.checkins, [date]: nextRec },
          points: nextBalance,
          pointsLedger: [...ledgerAdds, ...state.pointsLedger].slice(0, 80),
        });

        return { ok: true, pointsRefunded: refund };
      },

      checkIn: (date = todayStr()) => {
        const state = get();
        if (state.checkins[date]?.completedAt) {
          return { ok: false, pointsAwarded: 0, enteredUnitReview: null };
        }

        const plan = getTodayPlan(state);
        const tasks = getTasksForDay(state, plan);
        const isLearn = plan.type === "learn";
        const isUnitReview = plan.type === "unit-review";
        const prevCompletedMap = isLearn
          ? getPrevCompletedTaskMap(state, plan.lessonId, date)
          : {};
        const validIds = new Set(tasks.map((t) => t.id));
        const todayCheckedIds = (state.checkins[date]?.taskIds ?? []).filter(
          (id) => validIds.has(id) && !prevCompletedMap[id]
        );

        // Must check at least 1 task today to check in
        if (todayCheckedIds.length < 1) {
          return {
            ok: false,
            pointsAwarded: 0,
            enteredUnitReview: null,
            message: "请至少勾选 1 项任务后再完成打卡",
          };
        }

        const allTasksDone =
          tasks.length > 0 &&
          tasks.every((t) => !!prevCompletedMap[t.id] || todayCheckedIds.includes(t.id));
        const overLessonDayCap =
          isLearn && countPriorLessonStudyDays(state, plan.lessonId, date) >= MAX_LESSON_POINTS_DAYS;

        const reward = previewTodayCheckinPoints(
          state,
          {
            todayCheckedCount: todayCheckedIds.length,
            allTasksDone,
            isUnitReview,
            overLessonDayCap,
          },
          date
        );
        const newBalance = state.points + reward.total;

        const ledgerAdds: PointsLedgerEntry[] = [];
        if (reward.total > 0) {
          const reasonParts = [`第 ${reward.nextStreak} 天主线连击打卡（今日 ${todayCheckedIds.length} 项）`];
          if (reward.extraTaskBonus > 0) reasonParts.push(`加练 +${reward.extraTaskBonus}`);
          if (reward.fullTaskBonus > 0) reasonParts.push(`全清 +${reward.fullTaskBonus}`);
          if (reward.unitBonus > 0) reasonParts.push("单元复盘通关 +15");
          ledgerAdds.push({
            id: makeId("pts"),
            date,
            createdAt: new Date().toISOString(),
            delta: reward.total,
            balanceAfter: newBalance,
            reason: reasonParts.join(" · "),
            kind: isUnitReview ? "unit" : "checkin",
          });
        }

        const prevLessonProg = state.lessons[plan.lessonId]
          ? {
              ...state.lessons[plan.lessonId],
              completedTasks: { ...(state.lessons[plan.lessonId].completedTasks ?? {}) },
            }
          : undefined;
        const preSnapshot: NonNullable<CheckinRecord["preCheckinSnapshot"]> = {
          currentLesson: state.currentLesson,
          dayPhase: state.dayPhase,
          ...(prevLessonProg ? { lessonProgress: prevLessonProg } : {}),
          completedUnitReviews: [...(state.completedUnitReviews ?? [])],
        };

        const baseRecord = {
          ...(state.checkins[date] ?? { date, taskIds: todayCheckedIds }),
          taskIds: todayCheckedIds,
          completedAt: new Date().toISOString(),
          isReviewDay: isUnitReview,
          lessonId: plan.lessonId,
          phase: plan.phase,
          pointsAwarded: reward.total,
          baseCheckinPoints: reward.base + reward.streakBonus,
          overLessonDayCap,
          preCheckinSnapshot: preSnapshot,
        };

        let enteredUnitReview: number | null = null;

        if (isUnitReview) {
          const completedUnits = Array.from(
            new Set([...(state.completedUnitReviews ?? []), plan.lessonId])
          ).sort((a, b) => a - b);
          const nextLesson = Math.min(TOTAL_LESSONS + 1, plan.lessonId + 1);
          const nextLessons = { ...state.lessons };
          if (nextLesson <= TOTAL_LESSONS && !nextLessons[nextLesson]) {
            nextLessons[nextLesson] = { id: nextLesson, status: "in_progress" };
          }
          set({
            checkins: { ...state.checkins, [date]: baseRecord },
            completedUnitReviews: completedUnits,
            lessons: nextLessons,
            currentLesson: Math.min(TOTAL_LESSONS, nextLesson),
            dayPhase: "Day A",
            points: newBalance,
            pointsLedger: [...ledgerAdds, ...state.pointsLedger].slice(0, 80),
            lastPointsGain:
              reward.total > 0 ? { amount: reward.total, stamp: Date.now() } : state.lastPointsGain,
          });
          return {
            ok: true,
            pointsAwarded: reward.total,
            enteredUnitReview: null,
            lessonCompleted: false,
            overLessonDayCap: false,
          };
        }

        if (!isLearn) {
          set({
            checkins: { ...state.checkins, [date]: baseRecord },
            points: newBalance,
            pointsLedger: [...ledgerAdds, ...state.pointsLedger].slice(0, 80),
            lastPointsGain:
              reward.total > 0 ? { amount: reward.total, stamp: Date.now() } : state.lastPointsGain,
          });
          return {
            ok: true,
            pointsAwarded: reward.total,
            enteredUnitReview: null,
            lessonCompleted: false,
            overLessonDayCap: false,
          };
        }

        const lessonId = plan.lessonId;
        const phase = plan.phase;
        const phaseTotal = (plan.phaseTotal || state.paceDaysPerLesson) as 1 | 2 | 3;
        const phases = getPhasesForDays(phaseTotal);
        const phaseIdx = plan.phaseIndex;

        const nextLessons = { ...state.lessons };
        const curProg: LessonProgress = {
          ...(nextLessons[lessonId] ?? { id: lessonId, status: "in_progress" }),
          completedTasks: { ...(nextLessons[lessonId]?.completedTasks ?? {}) },
        };
        for (const tid of todayCheckedIds) {
          curProg.completedTasks![tid] = date;
        }
        if (!curProg.dayADoneAt && (phase === "Day A" || phaseTotal === 1)) {
          curProg.dayADoneAt = date;
        }

        let nextCards = state.reviewCards;
        if (!nextCards.some((c) => c.lessonId === lessonId && !c.archived)) {
          const newCard = createReviewCard(lessonId, date, getLessonWordCount(state, lessonId));
          preSnapshot.createdReviewCardId = newCard.id;
          nextCards = [...nextCards, newCard];
        }

        // Strict 5-item completion rule:
        // Only completing all 5 dimensions advances tomorrow to the next lesson (or Unit Review);
        // otherwise, even on the scheduled last day, tomorrow stays on this incomplete lesson!
        const lessonCompleted = allTasksDone;
        let nextCurrentLesson = state.currentLesson;
        let nextDayPhase: DayPhase = state.dayPhase;

        if (lessonCompleted) {
          curProg.dayBDoneAt = date;
          curProg.status = "completed";
          curProg.stars = 5;

          const alreadyDoneUnit = (state.completedUnitReviews ?? []).includes(lessonId);
          if (state.unitReviewEnabled && isUnitEndLesson(lessonId) && !alreadyDoneUnit) {
            nextCurrentLesson = lessonId;
            nextDayPhase = "Review Day";
            enteredUnitReview = lessonId;
          } else {
            nextCurrentLesson = Math.min(TOTAL_LESSONS, lessonId + 1);
            nextDayPhase = "Day A";
            if (!nextLessons[nextCurrentLesson]) {
              nextLessons[nextCurrentLesson] = { id: nextCurrentLesson, status: "in_progress" };
            }
          }
        } else {
          curProg.status = "in_progress";
          delete curProg.dayBDoneAt;
          nextCurrentLesson = lessonId;
          nextDayPhase = phases[Math.min(phaseIdx + 1, phases.length - 1)];
        }
        nextLessons[lessonId] = curProg;

        set({
          checkins: { ...state.checkins, [date]: baseRecord },
          lessons: nextLessons,
          reviewCards: nextCards,
          currentLesson: nextCurrentLesson,
          dayPhase: nextDayPhase,
          points: newBalance,
          pointsLedger: [...ledgerAdds, ...state.pointsLedger].slice(0, 80),
          lastPointsGain:
            reward.total > 0 ? { amount: reward.total, stamp: Date.now() } : state.lastPointsGain,
        });

        return {
          ok: true,
          pointsAwarded: reward.total,
          enteredUnitReview,
          lessonCompleted,
          overLessonDayCap,
        };
      },

      undoCheckIn: (date = todayStr(), options = {}) => {
        const state = get();
        const rec = state.checkins[date];
        if (!rec?.completedAt) {
          return { ok: false, pointsRefunded: 0 };
        }

        const refund = Math.min(state.points, Math.max(0, rec.pointsAwarded ?? 0));
        const nextBalance = Math.max(0, state.points - refund);
        const snap = rec.preCheckinSnapshot;

        const nextLessons = { ...state.lessons };
        const targetLessonId = rec.lessonId ?? snap?.currentLesson;
        if (targetLessonId) {
          if (snap?.lessonProgress) {
            nextLessons[targetLessonId] = {
              ...snap.lessonProgress,
              completedTasks: { ...(snap.lessonProgress.completedTasks ?? {}) },
            };
          } else if (nextLessons[targetLessonId]) {
            const cur = nextLessons[targetLessonId];
            const cleanedTasks: Record<string, string> = {};
            for (const [tid, d] of Object.entries(cur.completedTasks ?? {})) {
              if (d !== date) cleanedTasks[tid] = d;
            }
            nextLessons[targetLessonId] = {
              ...cur,
              status: "in_progress",
              completedTasks: cleanedTasks,
            };
            delete nextLessons[targetLessonId].dayBDoneAt;
          }
        }

        let nextCards = state.reviewCards;
        if (snap?.createdReviewCardId) {
          nextCards = nextCards.filter((c) => c.id !== snap.createdReviewCardId);
        }

        const nextRec = { ...rec };
        delete nextRec.completedAt;
        delete nextRec.pointsAwarded;
        delete nextRec.baseCheckinPoints;
        delete nextRec.overLessonDayCap;
        delete nextRec.preCheckinSnapshot;
        if (options.clearTodayTasks) {
          nextRec.taskIds = [];
        }

        const ledgerAdds: PointsLedgerEntry[] = [];
        if (refund > 0) {
          ledgerAdds.push({
            id: makeId("pts"),
            date,
            createdAt: new Date().toISOString(),
            delta: -refund,
            balanceAfter: nextBalance,
            reason: "撤销今日主线打卡（退回积分）",
            kind: rec.isReviewDay ? "unit" : "checkin",
          });
        }

        set({
          checkins: { ...state.checkins, [date]: nextRec },
          lessons: nextLessons,
          reviewCards: nextCards,
          currentLesson: snap?.currentLesson ?? state.currentLesson,
          dayPhase: snap?.dayPhase ?? state.dayPhase,
          completedUnitReviews: snap?.completedUnitReviews ?? state.completedUnitReviews,
          points: nextBalance,
          pointsLedger: [...ledgerAdds, ...state.pointsLedger].slice(0, 80),
        });

        return { ok: true, pointsRefunded: refund };
      },

      reviewFeedback: (lessonId, rating) =>
        set((s) => {
          const today = todayStr();
          const nextCards = s.reviewCards.map((c) =>
            c.lessonId === lessonId && !c.archived ? applyReviewFeedback(c, rating, today) : c
          );
          const nextMistakes =
            rating === "forgot"
              ? [
                  ...s.mistakes,
                  {
                    id: makeId("mk"),
                    createdAt: new Date().toISOString(),
                    date: today,
                    type: "meaning" as const,
                    front: `第 ${lessonId} 课语法/词汇遗忘`,
                    note: "艾宾浩斯复习反馈为「完全遗忘」，已重置 1-2-4-7-15 周期",
                    lessonId,
                    mastered: false,
                    source: "review" as const,
                  },
                ]
              : s.mistakes;

          return {
            reviewCards: nextCards,
            mistakes: nextMistakes,
          };
        }),

      setWeeklyRestDay: (dateStr) => {
        const state = get();
        const wk = getWeekKey(dateStr);
        const existing = state.weeklyRestByWeek?.[wk];
        const today = todayStr();

        if (state.checkins[dateStr]?.completedAt) {
          return { ok: false, message: "该日期已完成打卡，无需设为休息日" };
        }
        if (existing && existing !== dateStr && existing < today) {
          return {
            ok: false,
            message: `本周免费休息日已于 ${existing} 使用完毕，可用积分兑换额外休息日`,
          };
        }
        set({
          weeklyRestByWeek: {
            ...state.weeklyRestByWeek,
            [wk]: dateStr,
          },
        });
        return {
          ok: true,
          message:
            existing && existing !== dateStr
              ? `本周自主休息日已改期至 ${dateStr}（不断连续打卡）`
              : `已将 ${dateStr} 设为本周自主休息日（不会打断打卡）`,
        };
      },

      clearWeeklyRestDay: (dateStr) =>
        set((s) => {
          const wk = getWeekKey(dateStr);
          if (s.weeklyRestByWeek?.[wk] !== dateStr) return {};
          const next = { ...s.weeklyRestByWeek };
          delete next[wk];
          return { weeklyRestByWeek: next };
        }),

      redeemReward: (rewardId, targetDate = todayStr()) => {
        const state = get();
        const item = REDEEM_CATALOG.find((r) => r.id === rewardId);
        if (!item) return { ok: false, message: "未知兑换项" };

        const today = todayStr();
        const quote = calcRedeemQuote(state, rewardId, targetDate);
        const finalCost = quote.finalCost;
        const chosenDate = quote.targetDate;
        const surgeNote = quote.multiplier > 1 ? ` · 动态溢价 ${quote.multiplier}x` : "";

        if (rewardId === "recover_yesterday") {
          const streak = calcStreak(state, today);
          if (!streak.yesterdayMissed) {
            return { ok: false, message: "昨日未发生断卡，无需消耗补签护盾" };
          }
          if (state.points < finalCost) {
            return {
              ok: false,
              message: `积分不足：当前需 ${finalCost} PTS${surgeNote}，仅有 ${state.points} PTS（还差 ${
                finalCost - state.points
              } PTS）`,
            };
          }
          let nextBalance = state.points - finalCost;
          const entries: PointsLedgerEntry[] = [
            {
              id: makeId("pts"),
              date: today,
              createdAt: new Date().toISOString(),
              delta: -finalCost,
              balanceAfter: nextBalance,
              reason: `兑换「${item.title}」（修补 ${chosenDate}${surgeNote}）`,
              kind: "redeem",
            },
          ];

          // Automatically refund yesterday's missed-day penalty if one was deducted!
          const nextPenalized = { ...(state.penalizedDates ?? {}) };
          const prevPenalty = nextPenalized[chosenDate] ?? 0;
          if (prevPenalty > 0) {
            nextBalance += prevPenalty;
            delete nextPenalized[chosenDate];
            entries.unshift({
              id: makeId("pts"),
              date: today,
              createdAt: new Date().toISOString(),
              delta: prevPenalty,
              balanceAfter: nextBalance,
              reason: `昨日补签生效 · 退还 ${chosenDate} 自动扣分`,
              kind: "redeem",
            });
          }

          set({
            points: nextBalance,
            penalizedDates: nextPenalized,
            pointsLedger: [...entries, ...state.pointsLedger].slice(0, 80),
            redeemedRestDates: Array.from(new Set([...state.redeemedRestDates, chosenDate])).sort(),
            restDates: state.restDates.filter((d) => d !== chosenDate),
          });
          return {
            ok: true,
            message: `已消耗 ${finalCost} PTS${surgeNote} 修补 ${chosenDate}${
              prevPenalty > 0 ? `（并退还昨日扣分 +${prevPenalty} PTS）` : ""
            }，连续打卡已恢复！`,
          };
        }

        const protectedSet = getProtectedRestSet(state);
        if (rewardId === "extra_rest_day") {
          if (protectedSet.has(chosenDate)) {
            return { ok: false, message: `${chosenDate} 已经是受保护的休息日了` };
          }
          if (state.checkins[chosenDate]?.completedAt) {
            return { ok: false, message: `${chosenDate} 已完成打卡，请选择其他日期` };
          }
        }

        if (state.points < finalCost) {
          return {
            ok: false,
            message: `积分不足：当前需 ${finalCost} PTS${surgeNote}，仅有 ${state.points} PTS（还差 ${
              finalCost - state.points
            } PTS）`,
          };
        }

        const nextBalance = state.points - finalCost;
        const isPostpone = rewardId === "postpone_1d";
        const entry: PointsLedgerEntry = {
          id: makeId("pts"),
          date: today,
          createdAt: new Date().toISOString(),
          delta: -finalCost,
          balanceAfter: nextBalance,
          reason: isPostpone
            ? `兑换「${item.title}」（生效日 ${chosenDate} · 连击已中断${surgeNote}）`
            : `兑换「${item.title}」（生效日 ${chosenDate}${surgeNote}）`,
          kind: "redeem",
        };

        if (isPostpone) {
          set({
            points: nextBalance,
            pointsLedger: [entry, ...state.pointsLedger].slice(0, 80),
            restDates: Array.from(new Set([...state.restDates, chosenDate])).sort(),
            postpones: [...(state.postpones ?? []), chosenDate],
          });
          return {
            ok: true,
            message: `兑换成功！${chosenDate} 已设为顺延日，连续打卡已中断（-${finalCost} PTS${surgeNote}）`,
          };
        }

        set({
          points: nextBalance,
          pointsLedger: [entry, ...state.pointsLedger].slice(0, 80),
          redeemedRestDates: Array.from(new Set([...state.redeemedRestDates, chosenDate])).sort(),
          restDates: state.restDates.filter((d) => d !== chosenDate),
        });
        return {
          ok: true,
          message: `兑换成功！${chosenDate} 已设为护盾休息日（不断卡 · -${finalCost} PTS${surgeNote}）`,
        };
      },

      redeemBatchByAI: (rewardId, days = 1, targetDate = todayStr()) => {
        const state = get();
        const item = REDEEM_CATALOG.find((r) => r.id === rewardId) ?? REDEEM_CATALOG[0];
        const today = todayStr();

        if (rewardId === "recover_yesterday") {
          const quote = calcRedeemQuote(state, "recover_yesterday", today);
          const res = get().redeemReward("recover_yesterday", today);
          return {
            ok: res.ok,
            totalCost: quote.finalCost,
            quotes: [quote],
            dates: res.ok ? [quote.targetDate] : [],
            message: res.message,
          };
        }

        const { quotes, totalCost } = calcMultiDayRedeemQuotes(state, rewardId, days, targetDate);
        if (state.points < totalCost) {
          return {
            ok: false,
            totalCost,
            quotes,
            dates: [],
            message: `积分不足：AI 代购 ${quotes.length} 天「${item.title}」需 ${totalCost} PTS，当前仅有 ${
              state.points
            } PTS（还差 ${totalCost - state.points} PTS）`,
          };
        }

        let runningBalance = state.points;
        const addedDates: string[] = [];
        const newEntries: PointsLedgerEntry[] = [];
        const isPostpone = rewardId === "postpone_1d";

        for (const q of quotes) {
          runningBalance -= q.finalCost;
          addedDates.push(q.targetDate);
          const surge = q.multiplier > 1 ? ` · 溢价 ${q.multiplier}x` : "";
          newEntries.push({
            id: makeId("pts"),
            date: today,
            createdAt: new Date().toISOString(),
            delta: -q.finalCost,
            balanceAfter: runningBalance,
            reason: isPostpone
              ? `AI 私教代购「${item.title}」（生效日 ${q.targetDate} · 连击中断${surge}）`
              : `AI 私教代购「${item.title}」（生效日 ${q.targetDate}${surge}）`,
            kind: "redeem",
          });
        }

        if (isPostpone) {
          set({
            points: runningBalance,
            pointsLedger: [...newEntries.reverse(), ...state.pointsLedger].slice(0, 80),
            restDates: Array.from(new Set([...state.restDates, ...addedDates])).sort(),
            postpones: [...(state.postpones ?? []), ...addedDates],
          });

          return {
            ok: true,
            totalCost,
            quotes,
            dates: addedDates,
            message: `已自动扣除商店积分 ${totalCost} PTS（${addedDates.join("、")} 已设为顺延日 · 连续打卡将中断）`,
          };
        }

        const addedSet = new Set(addedDates);
        set({
          points: runningBalance,
          pointsLedger: [...newEntries.reverse(), ...state.pointsLedger].slice(0, 80),
          redeemedRestDates: Array.from(new Set([...state.redeemedRestDates, ...addedDates])).sort(),
          restDates: state.restDates.filter((d) => !addedSet.has(d)),
        });

        return {
          ok: true,
          totalCost,
          quotes,
          dates: addedDates,
          message: `已自动扣除商店积分 ${totalCost} PTS（${addedDates.join("、")} 已设为护盾休息）`,
        };
      },

      applyForceMajeureReschedule: ({ days, resumeDate, reason }) => {
        const state = get();
        const today = todayStr();
        const datesToProtect: string[] = [];

        if (resumeDate && resumeDate > today) {
          const span = Math.min(90, Math.max(1, diffDays(today, resumeDate)));
          for (let i = 0; i < span; i++) {
            const d = addDays(today, i);
            if (!state.checkins[d]?.completedAt) datesToProtect.push(d);
          }
        } else {
          const count = Math.min(60, Math.max(1, days ?? 1));
          let cursor = state.checkins[today]?.completedAt ? addDays(today, 1) : today;
          let added = 0;
          let guard = 0;
          while (added < count && guard < 120) {
            if (
              !state.checkins[cursor]?.completedAt &&
              !state.forceMajeureDates.includes(cursor)
            ) {
              datesToProtect.push(cursor);
              added += 1;
            }
            cursor = addDays(cursor, 1);
            guard += 1;
          }
        }

        const nextFm = Array.from(
          new Set([...(state.forceMajeureDates ?? []), ...datesToProtect])
        ).sort();
        const lastProtected = datesToProtect[datesToProtect.length - 1] ?? today;
        const finalResumeDate = resumeDate && resumeDate > today ? resumeDate : addDays(lastProtected, 1);

        const auditEntry: PointsLedgerEntry = {
          id: makeId("fm"),
          date: today,
          createdAt: new Date().toISOString(),
          delta: 0,
          balanceAfter: state.points,
          reason: `AI 急事/不可抗力特批调期（${datesToProtect.length} 天免扣分 · ${reason}）`,
          kind: "redeem",
        };

        set({
          forceMajeureDates: nextFm,
          pointsLedger: [auditEntry, ...state.pointsLedger].slice(0, 80),
        });

        return { dates: datesToProtect, resumeDate: finalResumeDate };
      },

      shiftSchedule: (days) =>
        set((s) => {
          const today = todayStr();
          if (days > 0) {
            return {
              restDates: appendUniqueRestDates(s.restDates, today, days),
              postpones: [...(s.postpones ?? []), today],
            };
          }
          if (days < 0) {
            const toRemove = new Set(
              s.restDates
                .filter((d) => d >= today)
                .sort()
                .slice(0, Math.abs(days))
            );
            return { restDates: s.restDates.filter((d) => !toRemove.has(d)) };
          }
          return {};
        }),

      addCustomTask: (date, title, note, source = "manual") =>
        set((s) => ({
          customTasks: {
            ...s.customTasks,
            [date]: { title, note, createdAt: new Date().toISOString(), source },
          },
        })),

      removeCustomTask: (date) =>
        set((s) => {
          const next = { ...s.customTasks };
          delete next[date];
          return { customTasks: next };
        }),

      setPace: (days) =>
        set((s) => {
          const map: Record<number, 1 | 2 | 3> = { ...s.lessonDays };
          for (let i = 1; i <= TOTAL_LESSONS; i++) map[i] = days;
          return {
            paceDaysPerLesson: days,
            lessonDays: map,
            settings: { ...s.settings, paceDaysPerLesson: days },
          };
        }),

      applyDaysToAll: (days) =>
        set(() => {
          if (days === null) return { lessonDays: {} };
          const map: Record<number, 1 | 2 | 3> = {};
          for (let i = 1; i <= TOTAL_LESSONS; i++) map[i] = days;
          return { lessonDays: map };
        }),

      setLessonDays: (lessonId, days) =>
        set((s) => {
          const nextMap = { ...s.lessonDays, [lessonId]: days };
          if (lessonId !== s.currentLesson || s.dayPhase === "Review Day") {
            return { lessonDays: nextMap };
          }
          const phases = getPhasesForDays(days);
          const nextPhase = phases.includes(s.dayPhase) ? s.dayPhase : phases[phases.length - 1];
          return { lessonDays: nextMap, dayPhase: nextPhase };
        }),

      setWordCount: (lessonId, count) =>
        set((s) => {
          const clamped = Math.max(1, Math.min(200, Math.round(count)));
          return {
            lessonWordCounts: { ...s.lessonWordCounts, [lessonId]: clamped },
            reviewCards: s.reviewCards.map((c) =>
              c.lessonId === lessonId && !c.archived ? { ...c, words: clamped } : c
            ),
          };
        }),

      setDayPhase: (phase) => set({ dayPhase: phase }),

      jumpToLesson: (lessonId, phase = "Day A") =>
        set((s) => {
          const clamped = Math.min(TOTAL_LESSONS, Math.max(1, lessonId));
          const requiredDays: 1 | 2 | 3 =
            phase === "Day C" ? 3 : phase === "Day B" ? 2 : 1;
          const curDays = getLessonDays(s, clamped);
          const nextLessonDays =
            curDays < requiredDays
              ? { ...s.lessonDays, [clamped]: requiredDays }
              : s.lessonDays;

          const nextLessons = { ...s.lessons };
          for (let i = 1; i < clamped; i++) {
            nextLessons[i] = { ...(nextLessons[i] ?? { id: i }), id: i, status: "completed" };
          }

          const prevTarget = nextLessons[clamped];
          const wasCompleted = prevTarget?.status === "completed";
          const nextTarget: LessonProgress = wasCompleted
            ? { id: clamped, status: "in_progress" }
            : { ...(prevTarget ?? { id: clamped }), id: clamped, status: "in_progress" };

          if (phase !== "Day A" && !nextTarget.dayADoneAt) {
            nextTarget.dayADoneAt = addDays(todayStr(), -1);
          }
          nextLessons[clamped] = nextTarget;

          const completedUnits = new Set(s.completedUnitReviews ?? []);
          for (let u = 4; u < clamped; u += 4) completedUnits.add(u);
          const filteredUnits = [...completedUnits].filter((u) => u < clamped).sort((a, b) => a - b);

          return {
            currentLesson: clamped,
            dayPhase: phase,
            lessonDays: nextLessonDays,
            lessons: nextLessons,
            completedUnitReviews: filteredUnits,
          };
        }),

      triggerUnitReview: (endLessonId) =>
        set((s) => {
          if (!isUnitEndLesson(endLessonId)) return {};
          const nextCompleted = (s.completedUnitReviews ?? []).filter((id) => id !== endLessonId);
          return {
            currentLesson: endLessonId,
            dayPhase: "Review Day",
            unitReviewEnabled: true,
            completedUnitReviews: nextCompleted,
          };
        }),

      toggleUnitReview: () =>
        set((s) => {
          const nextEnabled = !s.unitReviewEnabled;
          if (!nextEnabled && s.dayPhase === "Review Day") {
            return {
              unitReviewEnabled: false,
              currentLesson: Math.min(TOTAL_LESSONS, s.currentLesson + 1),
              dayPhase: "Day A",
            };
          }
          return { unitReviewEnabled: nextEnabled };
        }),

      addMistake: (item) => {
        const created: MistakeItem = {
          id: makeId("mk"),
          createdAt: new Date().toISOString(),
          date: todayStr(),
          type: normalizeMistakeType(item.type),
          front: item.front.trim(),
          note: item.note.trim(),
          lessonId: Math.min(TOTAL_LESSONS, Math.max(1, item.lessonId ?? get().currentLesson)),
          mastered: false,
          source: item.source ?? "manual",
          ...(item.detail ? { detail: item.detail } : {}),
        };
        set((s) => ({ mistakes: [...s.mistakes, created] }));
        return created;
      },

      toggleMastered: (id) =>
        set((s) => ({
          mistakes: s.mistakes.map((m) => (m.id === id ? { ...m, mastered: !m.mastered } : m)),
        })),

      removeMistake: (id) =>
        set((s) => ({ mistakes: s.mistakes.filter((m) => m.id !== id) })),

      pushChat: (msg) => set((s) => ({ chats: [...s.chats, msg] })),

      patchChatMessage: (id, patch) =>
        set((s) => ({
          chats: s.chats.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        })),

      removeChatMessage: (id) =>
        set((s) => ({ chats: s.chats.filter((c) => c.id !== id) })),

      clearChat: () => set({ chats: [] }),

      setCoachContext: (ctx) => set({ coachContext: ctx.slice(0, 500) }),

      saveWeeklyReport: (incoming, options = {}) => {
        const state = get();
        const list = state.weeklyReports ?? [];
        const existing = list.find((r) => r.weekKey === incoming.weekKey);

        let pointsGranted = 0;
        let nextPoints = state.points;
        let nextLedger = state.pointsLedger;
        let nextLastGain = state.lastPointsGain;

        let finalReport: WeeklyReport;
        if (existing?.rewardAwarded) {
          // Strict idempotency: never double-award points for a week already settled
          finalReport = {
            ...incoming,
            rewardPoints: existing.rewardPoints,
            rewardReason: existing.rewardReason,
            rewardAwarded: true,
            read: incoming.read || existing.read,
          };
        } else if (options.grantReward) {
          const grant = Math.max(0, Math.min(15, Math.round(incoming.rewardPoints || 0)));
          finalReport = {
            ...incoming,
            rewardPoints: grant,
            rewardAwarded: true,
          };
          if (grant > 0) {
            pointsGranted = grant;
            nextPoints = state.points + grant;
            const entry: PointsLedgerEntry = {
              id: makeId("pts"),
              date: todayStr(),
              createdAt: new Date().toISOString(),
              delta: grant,
              balanceAfter: nextPoints,
              reason: `AI 周报奖励（${incoming.weekKey} · ${incoming.metrics.grade}级）：${incoming.rewardReason}`,
              kind: "weekly_report",
            };
            nextLedger = [entry, ...state.pointsLedger].slice(0, 80);
            nextLastGain = { amount: grant, stamp: Date.now() };
          }
        } else {
          finalReport = {
            ...incoming,
            rewardPoints: Math.max(0, Math.min(15, Math.round(incoming.rewardPoints || 0))),
            rewardAwarded: false,
          };
        }

        const nextReports = [
          finalReport,
          ...list.filter((r) => r.weekKey !== finalReport.weekKey),
        ]
          .sort((a, b) => (a.weekKey < b.weekKey ? 1 : a.weekKey > b.weekKey ? -1 : 0))
          .slice(0, 16);

        set({
          weeklyReports: nextReports,
          points: nextPoints,
          pointsLedger: nextLedger,
          lastPointsGain: nextLastGain,
        });

        return { report: finalReport, pointsGranted };
      },

      markWeeklyReportRead: (weekKey) =>
        set((s) => ({
          weeklyReports: (s.weeklyReports ?? []).map((r) =>
            r.weekKey === weekKey && !r.read ? { ...r, read: true } : r
          ),
        })),

      applyAIPatch: (patch) => {
        const applied: string[] = [];
        const addedMistakeIds: string[] = [];
        let rejected: string | undefined;
        const s = get();
        const today = todayStr();
        const next: Partial<PersistedN2State> = {};

        // 1. Emergency / Force Majeure direct reschedule (0 PTS deducted!)
        if (patch.forceMajeureShift) {
          const fm = get().applyForceMajeureReschedule(patch.forceMajeureShift);
          applied.push(
            `不可抗力调期 ${fm.dates.length} 天（${fm.resumeDate} 恢复 · 免扣积分）`
          );
        }

        // 2. Normal paid store redeem routed through dynamic store pricing!
        if (patch.storeRedeem) {
          const res = get().redeemBatchByAI(
            patch.storeRedeem.rewardId,
            patch.storeRedeem.days ?? 1,
            patch.storeRedeem.targetDate ?? today
          );
          if (res.ok) {
            applied.push(`自动扣除商店积分 -${res.totalCost} PTS（${res.dates.join("、")}）`);
          } else {
            rejected = res.message;
          }
        } else if (patch.shiftDays && patch.shiftDays > 0) {
          // Safeguard: even if a remote LLM returns legacy positive shiftDays, enforce store points!
          const res = get().redeemBatchByAI("postpone_1d", patch.shiftDays, today);
          if (res.ok) {
            applied.push(`自动扣除商店积分 -${res.totalCost} PTS（顺延 ${res.dates.length} 天）`);
          } else {
            rejected = res.message;
          }
        } else if (patch.shiftDays && patch.shiftDays < 0) {
          const toRemove = new Set(
            s.restDates
              .filter((d) => d >= today)
              .sort()
              .slice(0, Math.abs(patch.shiftDays))
          );
          next.restDates = s.restDates.filter((d) => !toRemove.has(d));
          applied.push(`提前 ${Math.abs(patch.shiftDays)} 天`);
        }

        if (patch.paceDaysPerLesson && [1, 2, 3].includes(patch.paceDaysPerLesson)) {
          next.paceDaysPerLesson = patch.paceDaysPerLesson;
          next.settings = { ...s.settings, paceDaysPerLesson: patch.paceDaysPerLesson };
          const map: Record<number, 1 | 2 | 3> = { ...s.lessonDays };
          for (let i = 1; i <= TOTAL_LESSONS; i++) map[i] = patch.paceDaysPerLesson;
          next.lessonDays = map;
          applied.push(`全局节奏 → ${patch.paceDaysPerLesson} 天／课`);
        }

        if (patch.currentLesson && patch.currentLesson >= 1 && patch.currentLesson <= TOTAL_LESSONS) {
          next.currentLesson = patch.currentLesson;
          applied.push(`当前课程 → 第 ${patch.currentLesson} 课`);
        }

        if (patch.dayPhase) {
          next.dayPhase = patch.dayPhase;
          applied.push(`今日阶段 → ${patch.dayPhase}`);
        }

        if (patch.lessonDays?.lessonId && [1, 2, 3].includes(patch.lessonDays.days)) {
          const { lessonId, days } = patch.lessonDays;
          next.lessonDays = { ...s.lessonDays, [lessonId]: days };
          if (lessonId === s.currentLesson && s.dayPhase !== "Review Day") {
            const phases = getPhasesForDays(days);
            next.dayPhase = phases.includes(s.dayPhase) ? s.dayPhase : phases[phases.length - 1];
          }
          applied.push(`第 ${lessonId} 课 → ${days} 天`);
        }

        if (patch.wordCount?.lessonId) {
          const { lessonId, count } = patch.wordCount;
          const clamped = Math.max(1, Math.min(200, Math.round(count)));
          next.lessonWordCounts = { ...s.lessonWordCounts, [lessonId]: clamped };
          applied.push(`第 ${lessonId} 课词量 → ${clamped} 词`);
        }

        if (patch.customInsertedTask) {
          const target = s.restDates.includes(addDays(today, 1))
            ? addDays(today, 2)
            : addDays(today, 1);
          next.customTasks = {
            ...s.customTasks,
            [target]: {
              title: patch.customInsertedTask,
              note: "AI 私教插入的专项强化日，主线与单元复盘顺延",
              createdAt: new Date().toISOString(),
              source: "ai",
            },
          };
          applied.push(`插入专项日 ${target}`);
        }

        if (patch.resetReviewForLesson) {
          next.reviewCards = s.reviewCards.map((c) =>
            c.lessonId === patch.resetReviewForLesson
              ? { ...c, stage: 0, dueDate: addDays(today, 1), archived: false }
              : c
          );
          applied.push(`重置第 ${patch.resetReviewForLesson} 课复习周期`);
        }

        if (Object.keys(next).length > 0) {
          set(next);
        }

        // Handle AI Coach structured mistake additions cleanly via addMistake API
        if (Array.isArray(patch.addMistakes) && patch.addMistakes.length > 0) {
          for (const rawItem of patch.addMistakes.slice(0, 10)) {
            const front = typeof rawItem?.front === "string" ? rawItem.front.trim() : "";
            if (!front) continue;
            const type = normalizeMistakeType(rawItem.type);
            const lessonId =
              typeof rawItem.lessonId === "number" && Number.isFinite(rawItem.lessonId)
                ? Math.min(TOTAL_LESSONS, Math.max(1, Math.round(rawItem.lessonId)))
                : undefined;
            const rawDetail = rawItem.detail;
            const cleanTable =
              rawDetail?.table &&
              Array.isArray(rawDetail.table.headers) &&
              rawDetail.table.headers.length > 0 &&
              Array.isArray(rawDetail.table.rows) &&
              rawDetail.table.rows.length > 0
                ? {
                    ...(typeof rawDetail.table.title === "string" && rawDetail.table.title.trim()
                      ? { title: rawDetail.table.title.trim() }
                      : {}),
                    headers: rawDetail.table.headers.map((h) => String(h ?? "").trim()),
                    rows: rawDetail.table.rows
                      .filter((r) => Array.isArray(r) && r.length > 0)
                      .map((r) => r.map((cell) => String(cell ?? "").trim())),
                  }
                : undefined;
            const cleanExamples = Array.isArray(rawDetail?.examples)
              ? rawDetail.examples
                  .filter((ex) => ex && typeof ex.jp === "string" && ex.jp.trim())
                  .slice(0, 8)
                  .map((ex) => ({
                    jp: ex.jp.trim(),
                    cn: typeof ex.cn === "string" ? ex.cn.trim() : "",
                    ...(typeof ex.kana === "string" && ex.kana.trim() ? { kana: ex.kana.trim() } : {}),
                    ...(typeof ex.note === "string" && ex.note.trim() ? { note: ex.note.trim() } : {}),
                  }))
              : undefined;
            const detail: MistakeDetail | undefined = rawDetail
              ? {
                  ...(typeof rawDetail.reading === "string" && rawDetail.reading.trim()
                    ? { reading: rawDetail.reading.trim() }
                    : {}),
                  ...(typeof rawDetail.meaning === "string" && rawDetail.meaning.trim()
                    ? { meaning: rawDetail.meaning.trim() }
                    : {}),
                  ...(typeof rawDetail.grammarRule === "string" && rawDetail.grammarRule.trim()
                    ? { grammarRule: rawDetail.grammarRule.trim() }
                    : {}),
                  ...(typeof rawDetail.mistakePoint === "string" && rawDetail.mistakePoint.trim()
                    ? { mistakePoint: rawDetail.mistakePoint.trim() }
                    : {}),
                  ...(typeof rawDetail.memoryTip === "string" && rawDetail.memoryTip.trim()
                    ? { memoryTip: rawDetail.memoryTip.trim() }
                    : {}),
                  ...(typeof rawDetail.sourceQuestion === "string" && rawDetail.sourceQuestion.trim()
                    ? { sourceQuestion: rawDetail.sourceQuestion.trim() }
                    : {}),
                  ...(typeof rawDetail.markdownDetail === "string" && rawDetail.markdownDetail.trim()
                    ? { markdownDetail: rawDetail.markdownDetail.trim() }
                    : {}),
                  ...(cleanExamples && cleanExamples.length > 0 ? { examples: cleanExamples } : {}),
                  ...(cleanTable ? { table: cleanTable } : {}),
                }
              : undefined;

            const sanitized = sanitizeAIMistakeDraft({
              type,
              front,
              note: typeof rawItem.note === "string" ? rawItem.note.trim() : "",
              lessonId,
              detail,
            });
            const created = get().addMistake({
              type: sanitized.type,
              front: sanitized.front,
              note: sanitized.note,
              lessonId: sanitized.lessonId,
              source: "ai",
              detail: sanitized.detail,
            });
            addedMistakeIds.push(created.id);
            applied.push(
              `加入错题本「${created.front.slice(0, 18)}${created.front.length > 18 ? "…" : ""}」`
            );
          }
        }

        return {
          applied,
          rejected,
          ...(addedMistakeIds.length > 0 ? { addedMistakeIds } : {}),
        };
      },

      setExam: (examDate, examLabel) =>
        set((s) => ({ settings: { ...s.settings, examDate, examLabel } })),

      updateSettings: (patch) =>
        set((s) => ({ settings: { ...s.settings, ...patch } })),

      updateAISettings: (patch) =>
        set((s) => ({ settings: { ...s.settings, ai: { ...s.settings.ai, ...patch } } })),

      calibrateProgress: (lessonId, phase, checkedInDayA = false) =>
        set((s) => {
          const clamped = Math.min(TOTAL_LESSONS, Math.max(1, lessonId));
          const today = todayStr();
          const yesterday = addDays(today, -1);
          const nextLessons: Record<number, LessonProgress> = {};
          for (let i = 1; i < clamped; i++) {
            nextLessons[i] = { id: i, status: "completed", stars: 5 };
          }
          nextLessons[clamped] = {
            id: clamped,
            status: phase === "Review Day" ? "completed" : "in_progress",
            dayADoneAt: checkedInDayA || phase !== "Day A" ? yesterday : undefined,
          };
          const completedUnits: number[] = [];
          for (let u = 4; u < clamped; u += 4) completedUnits.push(u);

          let nextCards = [...s.reviewCards];
          if (
            (checkedInDayA || phase !== "Day A") &&
            !nextCards.some((c) => c.lessonId === clamped && !c.archived)
          ) {
            nextCards.push(createReviewCard(clamped, yesterday, getLessonWordCount(s, clamped)));
          }

          return {
            currentLesson: clamped,
            dayPhase: phase,
            lessons: nextLessons,
            completedUnitReviews: completedUnits,
            reviewCards: nextCards,
          };
        }),

      importData: (raw) =>
        set((s) => {
          const base = createSyncedInitialState();
          const importedLessons = raw.lessons ?? base.lessons;
          const importedCurrent = raw.currentLesson ?? base.currentLesson;
          let completedUnitReviews = raw.completedUnitReviews;
          if (!completedUnitReviews) {
            completedUnitReviews = [];
            for (let u = 4; u < importedCurrent; u += 4) completedUnitReviews.push(u);
          }

          return {
            ...base,
            ...raw,
            version: 2,
            lessons: importedLessons,
            completedUnitReviews,
            weeklyRestByWeek: raw.weeklyRestByWeek ?? s.weeklyRestByWeek ?? {},
            redeemedRestDates: raw.redeemedRestDates ?? s.redeemedRestDates ?? [],
            forceMajeureDates: raw.forceMajeureDates ?? s.forceMajeureDates ?? [],
            penalizedDates: raw.penalizedDates ?? s.penalizedDates ?? {},
            lastPenaltySettledDate:
              raw.lastPenaltySettledDate ?? s.lastPenaltySettledDate ?? addDays(todayStr(), -1),
            points: typeof raw.points === "number" ? raw.points : s.points,
            pointsLedger: Array.isArray(raw.pointsLedger) ? raw.pointsLedger : s.pointsLedger,
            reviewPointsByDate: raw.reviewPointsByDate ?? {},
            mistakes: normalizeMistakeList(raw.mistakes ?? s.mistakes),
            weeklyReports: Array.isArray(raw.weeklyReports)
              ? raw.weeklyReports.slice(0, 16)
              : s.weeklyReports ?? [],
            settings: {
              ...DEFAULT_SETTINGS,
              ...(raw.settings ?? {}),
              ai: {
                ...DEFAULT_SETTINGS.ai,
                ...(raw.settings?.ai ?? {}),
              },
            },
          };
        }),

      applyCloudSnapshot: (raw) =>
        set((s) => {
          const base = createSyncedInitialState();
          const localApiKey = s.settings.ai.apiKey;
          return {
            ...base,
            ...raw,
            version: 2,
            lessons: raw.lessons ?? s.lessons,
            completedUnitReviews: raw.completedUnitReviews ?? s.completedUnitReviews,
            weeklyRestByWeek: raw.weeklyRestByWeek ?? {},
            redeemedRestDates: raw.redeemedRestDates ?? [],
            forceMajeureDates: raw.forceMajeureDates ?? [],
            penalizedDates: raw.penalizedDates ?? {},
            lastPenaltySettledDate:
              raw.lastPenaltySettledDate ?? s.lastPenaltySettledDate ?? addDays(todayStr(), -1),
            points: typeof raw.points === "number" ? raw.points : s.points,
            pointsLedger: Array.isArray(raw.pointsLedger) ? raw.pointsLedger : s.pointsLedger,
            reviewPointsByDate: raw.reviewPointsByDate ?? {},
            mistakes: normalizeMistakeList(raw.mistakes ?? s.mistakes),
            weeklyReports: Array.isArray(raw.weeklyReports)
              ? raw.weeklyReports.slice(0, 16)
              : s.weeklyReports ?? [],
            settings: {
              ...DEFAULT_SETTINGS,
              ...(raw.settings ?? {}),
              ai: {
                ...DEFAULT_SETTINGS.ai,
                ...(raw.settings?.ai ?? {}),
                apiKey: localApiKey || raw.settings?.ai?.apiKey || "",
              },
            },
          };
        }),

      resetAll: () => set(() => ({ ...createSyncedInitialState(), toasts: [] })),

      dismissInstallHint: () => set({ installedHintDismissed: true }),
    }),
    {
      name: "n2flow-store-v2",
      partialize: (state) => {
        const { toasts: _toasts, lastPointsGain: _gain, ...persisted } = state;
        return persisted;
      },
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<PersistedN2State>;
        return {
          ...current,
          ...p,
          completedUnitReviews: p.completedUnitReviews ?? current.completedUnitReviews,
          weeklyRestByWeek: p.weeklyRestByWeek ?? current.weeklyRestByWeek,
          redeemedRestDates: p.redeemedRestDates ?? current.redeemedRestDates,
          forceMajeureDates: p.forceMajeureDates ?? current.forceMajeureDates,
          penalizedDates: p.penalizedDates ?? current.penalizedDates,
          lastPenaltySettledDate:
            p.lastPenaltySettledDate ?? current.lastPenaltySettledDate ?? addDays(todayStr(), -1),
          points: typeof p.points === "number" ? p.points : current.points,
          pointsLedger: p.pointsLedger ?? current.pointsLedger,
          reviewPointsByDate: p.reviewPointsByDate ?? {},
          mistakes: normalizeMistakeList(p.mistakes ?? current.mistakes),
          weeklyReports: Array.isArray(p.weeklyReports)
            ? p.weeklyReports.slice(0, 16)
            : current.weeklyReports ?? [],
          settings: {
            ...DEFAULT_SETTINGS,
            ...(p.settings ?? {}),
            ai: {
              ...DEFAULT_SETTINGS.ai,
              ...(p.settings?.ai ?? {}),
            },
          },
        };
      },
    }
  )
);
