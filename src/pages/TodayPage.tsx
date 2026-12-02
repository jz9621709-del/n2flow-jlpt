import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Coffee,
  FileBarChart2,
  Flame,
  Gift,
  Info,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Undo2,
} from "lucide-react";
import type { MistakeType } from "../types";
import { useN2Store } from "../store/useN2Store";
import { useCloudStore } from "../store/useCloudStore";
import {
  formatLessonShort,
  formatUnitLabel,
  getLesson,
  isUnitEndLesson,
} from "../engine/curriculum";
import {
  formatShortDate,
  parseDate,
  todayStr,
  weekdayCn,
  weekdayShort,
} from "../engine/dates";
import {
  DAILY_GRAMMAR_BROWSE_POINTS,
  DUOLINGO_POINTS,
  FULL_TASK_BONUS,
  MAX_LESSON_POINTS_DAYS,
  MOJITEST_COMBO_BONUS,
  MOJITEST_NEW_POINTS,
  MOJITEST_REVIEW_POINTS,
  PER_EXTRA_TASK_BONUS,
  calcStreak,
  countPriorLessonStudyDays,
  getWeeklyRestDate,
  previewTodayCheckinPoints,
} from "../engine/points";
import {
  calcExamCountdown,
  getDailyGrammarFocus,
  getLessonDays,
  getLessonWordCount,
  getOverallProgress,
  getPrevCompletedTaskMap,
  getTasksForDay,
  getTodayPlan,
  getTomorrowPlan,
  getWordBatch,
} from "../engine/scheduler";
import {
  AnimatedNumber,
  GlassModal,
  LiquidCard,
  ProgressRing,
  SectionHeader,
  SmoothCollapse,
  SwissCheckbox,
  SwissSegmented,
  SwissTag,
} from "../components/SwissUI";
import { burstFromEvent } from "../components/SparkBurst";
import { VocabDrawer } from "../components/VocabDrawer";

const MISTAKE_TYPES: Array<{ key: MistakeType; label: string }> = [
  { key: "particle", label: "助词" },
  { key: "conjugation", label: "变形" },
  { key: "meaning", label: "词义" },
  { key: "listening", label: "听力" },
];

export function TodayPage({
  onOpenPoints,
  onOpenWeeklyRest,
  onOpenWeeklyReport,
  onOpenSync,
  onOpenCover,
}: {
  onOpenPoints: () => void;
  onOpenWeeklyRest: () => void;
  onOpenWeeklyReport: (weekKey?: string) => void;
  onOpenSync: () => void;
  onOpenCover: () => void;
}) {
  const state = useN2Store();
  const cloudStatus = useCloudStore((s) => s.status);
  const cloudEnabled = useCloudStore((s) => s.config.enabled);
  const [showVocab, setShowVocab] = useState(false);
  const [showGrammarVocab, setShowGrammarVocab] = useState(false);
  const [showAlgoModal, setShowAlgoModal] = useState(false);
  const [showAdjustModal, setShowAdjustModal] = useState(false);

  const [mType, setMType] = useState<MistakeType>("particle");
  const [mFront, setMFront] = useState("");
  const [mNote, setMNote] = useState("");

  const today = todayStr();
  const todayDate = parseDate(today);
  const todayPlan = useMemo(() => getTodayPlan(state), [state]);
  const tomorrowPlan = useMemo(() => getTomorrowPlan(state), [state]);
  const tasks = useMemo(() => getTasksForDay(state, todayPlan), [state, todayPlan]);
  const grammarFocus = useMemo(() => getDailyGrammarFocus(state, today), [state, today]);
  const grammarLesson = getLesson(grammarFocus.lessonId);
  const streak = useMemo(() => calcStreak(state, today), [state, today]);
  const overall = useMemo(() => getOverallProgress(state), [state]);
  const exam = useMemo(() => calcExamCountdown(state), [state]);
  const wordBatch = useMemo(
    () =>
      getWordBatch(state, todayPlan.lessonId, todayPlan.phaseIndex, todayPlan.phaseTotal),
    [state, todayPlan]
  );

  const checkinRec = state.checkins[today];
  const checkedIds = checkinRec?.taskIds ?? [];
  const todayDone = !!checkinRec?.completedAt;
  const isLearnDay = todayPlan.type === "learn";
  const prevCompletedMap = useMemo(
    () => (isLearnDay ? getPrevCompletedTaskMap(state, todayPlan.lessonId, today) : {}),
    [isLearnDay, state, todayPlan.lessonId, today]
  );
  const validTaskIds = useMemo(() => new Set(tasks.map((t) => t.id)), [tasks]);
  const todayCheckedIds = useMemo(
    () => checkedIds.filter((id) => validTaskIds.has(id) && !prevCompletedMap[id]),
    [checkedIds, validTaskIds, prevCompletedMap]
  );
  const remainingTasks = useMemo(
    () => tasks.filter((t) => !prevCompletedMap[t.id]),
    [tasks, prevCompletedMap]
  );
  const prevCompletedCount = tasks.length - remainingTasks.length;
  const doneTaskCount = prevCompletedCount + todayCheckedIds.length;
  const allTasksDone = tasks.length > 0 && doneTaskCount === tasks.length;
  const priorLessonDays = isLearnDay ? countPriorLessonStudyDays(state, todayPlan.lessonId, today) : 0;
  const overLessonDayCap =
    isLearnDay &&
    (todayDone ? !!checkinRec?.overLessonDayCap : priorLessonDays >= MAX_LESSON_POINTS_DAYS);

  const mojiReviewDone = !!checkinRec?.mojitestReviewDone;
  const mojiNewDone = !!checkinRec?.mojitestNewDone;
  const mojiCount = (mojiReviewDone ? 1 : 0) + (mojiNewDone ? 1 : 0);
  const duolingoDone = !!checkinRec?.duolingoDone;
  const unreadWeeklyReport = useMemo(
    () => (state.weeklyReports ?? []).find((r) => !r.read) ?? null,
    [state.weeklyReports]
  );

  const rewardPreview = useMemo(
    () =>
      previewTodayCheckinPoints(
        state,
        {
          todayCheckedCount: todayCheckedIds.length,
          allTasksDone,
          isUnitReview: todayPlan.type === "unit-review",
          overLessonDayCap,
        },
        today
      ),
    [state, todayCheckedIds.length, allTasksDone, todayPlan.type, overLessonDayCap, today]
  );

  const weeklyRestDate = getWeeklyRestDate(state, today);
  const lesson = getLesson(todayPlan.lessonId);
  const isRestDay = todayPlan.type === "rest";
  const isPostponeDay = isRestDay && todayPlan.restKind === "postpone";
  const isUnitReview = todayPlan.type === "unit-review";
  const curLessonDays = getLessonDays(state, todayPlan.lessonId);
  const curLessonWordCount = getLessonWordCount(state, todayPlan.lessonId);

  const [editWordCount, setEditWordCount] = useState(curLessonWordCount);

  const examPresets = [
    { date: "2027-07-04", label: "2027年7月 N2", short: "27.07" },
    { date: "2027-12-05", label: "2027年12月 N2", short: "27.12" },
  ];

  const handleCheckIn = (e: React.MouseEvent<HTMLButtonElement>) => {
    const res = state.checkIn(today);
    if (!res.ok) {
      state.toast(res.message ?? "请至少勾选 1 项任务后再完成打卡", "warn");
      return;
    }
    burstFromEvent(e, { tone: "prism", count: 22, spread: 96 });
    if (res.overLessonDayCap) {
      state.toast("今日已打卡（本课超3天仅保连击 · +0 PTS）", "info");
    } else if (res.enteredUnitReview) {
      state.toast(
        `主线打卡完成 +${res.pointsAwarded} PTS！明日进入「${formatUnitLabel(res.enteredUnitReview)}」单元复盘日`,
        "ok"
      );
    } else if (res.lessonCompleted) {
      state.toast(
        `本课全清并打卡 +${res.pointsAwarded} PTS！明日开启下一课`,
        "ok"
      );
    } else if (res.pointsAwarded > 0) {
      state.toast(`今日主线打卡完成！获得 +${res.pointsAwarded} PTS`, "ok");
    }
  };

  const handleUndoCheckIn = () => {
    const res = state.undoCheckIn(today, { clearTodayTasks: false });
    if (!res.ok) return;
    state.toast(
      res.pointsRefunded > 0
        ? `已撤销今日主线打卡 · 退回 -${res.pointsRefunded} PTS`
        : "已撤销今日主线打卡",
      "info"
    );
  };

  const handleMojitestToggle = (
    kind: "review" | "new",
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    const res = state.toggleMojitest(kind, today);
    const label = kind === "review" ? "MOJiTest 复习" : "MOJiTest 新学";
    if (res.done) {
      burstFromEvent(e, {
        tone: res.comboTriggered ? "prism" : kind === "review" ? "emerald" : "cobalt",
        count: res.comboTriggered ? 20 : 11,
        spread: res.comboTriggered ? 84 : 52,
      });
      if (res.comboTriggered) {
        state.toast(`MOJiTest 双修达成！+${res.pointsAwarded} PTS`, "ok");
      } else if (res.pointsAwarded > 0) {
        state.toast(`${label}完成 · +${res.pointsAwarded} PTS`, "ok");
      } else {
        state.toast(`已勾选 ${label}`, "info");
      }
    } else {
      if (res.pointsAwarded < 0) {
        state.toast(`已取消 ${label} · 已退回 ${res.pointsAwarded} PTS`, "info");
      } else {
        state.toast(`已取消 ${label}`, "info");
      }
    }
  };

  const handleDuolingoToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const res = state.toggleDuolingo(today);
    if (res.done) {
      burstFromEvent(e, { tone: "emerald", count: 10, spread: 48 });
      state.toast(
        res.pointsAwarded > 0
          ? `多邻国每日打卡完成 · +${res.pointsAwarded} PTS`
          : "已勾选多邻国每日打卡",
        "ok"
      );
    } else {
      state.toast(
        res.pointsAwarded < 0
          ? `已取消多邻国打卡 · 已退回 ${res.pointsAwarded} PTS`
          : "已取消多邻国打卡",
        "info"
      );
    }
  };

  const handleGrammarBrowse = (
    rating: "easy" | "hard",
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    burstFromEvent(e, {
      tone: rating === "easy" ? "emerald" : "prism",
      count: 14,
      spread: 62,
    });
    const res = state.completeDailyGrammarBrowse(
      grammarFocus.lessonId,
      grammarFocus.stageLabel,
      rating,
      today
    );
    if (res.pointsAwarded > 0) {
      state.toast(
        rating === "easy"
          ? `L${grammarFocus.lessonId} 语法已掌握 · +${res.pointsAwarded} PTS`
          : `L${grammarFocus.lessonId} 语法已排入明日强化 · +${res.pointsAwarded} PTS`,
        "ok"
      );
    }
  };

  const handleAddMistake = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!mFront.trim()) return;
    burstFromEvent(e, { tone: "cobalt", count: 8, spread: 40 });
    state.addMistake({
      type: mType,
      front: mFront.trim(),
      note: mNote.trim(),
      lessonId: todayPlan.lessonId,
    });
    setMFront("");
    setMNote("");
    state.toast("已收录至错题本", "ok");
  };

  const nextUnitEnd = Math.ceil(state.currentLesson / 4) * 4;
  const lessonsUntilUnitReview =
    state.dayPhase === "Review Day" ? 0 : Math.max(0, nextUnitEnd - state.currentLesson);
  const taskProgressPct = Math.round((doneTaskCount / Math.max(1, tasks.length)) * 100);

  return (
    <div className="space-y-6 pb-[174px]">
      {/* ===== CANONICAL 2-ROW PARALLEL MASTHEAD ===== */}
      <header className="anim-enter px-4 pt-3.5">
        {/* Row 1: Brand Mark + Minimal Borderless Cloud Status */}
        <div className="flex items-center justify-between border-b border-swiss-line pb-2">
          <button
            type="button"
            onClick={onOpenCover}
            title="返回液态玻璃封面"
            className="group flex items-center gap-2 transition hover:opacity-75 active:scale-95"
          >
            <span className="h-2.5 w-2.5 rounded-[3px] bg-swiss-red shadow-sm transition-transform duration-300 group-hover:scale-110" />
            <span className="swiss-index text-swiss-ink">N2-FLOW</span>
            <span className="font-mono text-[10px] text-swiss-ink3">/ 2.1</span>
          </button>

          <button
            type="button"
            onClick={onOpenSync}
            title="云端同步状态与多端设置"
            className="group flex items-center gap-1.5 py-0.5 text-[10.5px] font-medium text-swiss-ink3 transition hover:text-swiss-ink"
          >
            {!cloudEnabled ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-swiss-ink3/40" />
                <span className="font-mono tracking-[0.06em]">LOCAL</span>
              </>
            ) : cloudStatus === "pushing" || cloudStatus === "pulling" ? (
              <>
                <RefreshCw size={10} className="animate-spin text-swiss-cobalt" />
                <span className="font-mono tracking-[0.05em] text-swiss-cobalt">SYNCING</span>
              </>
            ) : cloudStatus === "synced" ? (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-swiss-emerald" />
                <span className="font-mono tracking-[0.06em] text-swiss-ink2 group-hover:text-swiss-ink">
                  CLOUD
                </span>
                <span className="text-swiss-ink3/50">·</span>
                <span className="text-[10.5px] text-swiss-ink3 group-hover:text-swiss-ink2">
                  已同步
                </span>
              </>
            ) : (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-swiss-amber" />
                <span className="font-mono tracking-[0.05em] text-swiss-amber">待同步</span>
              </>
            )}
          </button>
        </div>

        {/* Row 2: Strictly Parallel Date + Unified Frosted Pill Capsule */}
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <h1 className="font-mono text-[26px] font-extrabold leading-none tracking-[-0.04em] text-swiss-ink tnum">
              {String(todayDate.getMonth() + 1).padStart(2, "0")}.
              {String(todayDate.getDate()).padStart(2, "0")}
            </h1>
            <span className="text-[12.5px] font-semibold leading-none text-swiss-ink2">
              {weekdayCn(today)}
            </span>
            <span className="font-mono text-[10.5px] font-medium leading-none text-swiss-ink3">
              · {todayDate.getFullYear()}
            </span>
          </div>

          <div className="liquid-pill flex items-stretch divide-x divide-swiss-line overflow-hidden rounded-full">
            <button
              type="button"
              onClick={onOpenPoints}
              className="flex items-baseline gap-1 px-3 py-1.5 transition hover:bg-white/75"
              title="打开积分与兑换商店"
            >
              <AnimatedNumber
                value={state.points}
                className="font-mono text-[13.5px] font-extrabold leading-none text-swiss-ink"
              />
              <span className="font-mono text-[9px] font-bold text-swiss-red">PTS</span>
            </button>

            <button
              type="button"
              onClick={onOpenWeeklyRest}
              className="flex items-center gap-1 px-3 py-1.5 transition hover:bg-white/75"
              title={streak.todayProtectedRest ? "今日休假护盾保护中，不断卡" : "连续打卡天数"}
            >
              {streak.todayProtectedRest ? (
                <ShieldCheck size={12} className="text-swiss-cobalt" />
              ) : (
                <Flame size={12} className="text-swiss-red" />
              )}
              <AnimatedNumber
                value={streak.current}
                className="font-mono text-[13px] font-extrabold leading-none text-swiss-ink"
              />
              <span className="text-[10px] font-semibold text-swiss-ink3">天</span>
            </button>
          </div>
        </div>
      </header>

      {/* ===== 00 // LIQUID GLASS COUNTDOWN & TELEMETRY HERO ===== */}
      <section className="anim-enter-d1 px-4">
        <LiquidCard>
          <div className="grid grid-cols-[1fr_102px] gap-3 p-5 pb-4">
            <div>
              <p className="swiss-index text-swiss-ink3">TARGET // {exam.label}</p>
              <div className="mt-2.5 flex items-baseline gap-2">
                <AnimatedNumber
                  value={exam.days}
                  className="font-mono text-[58px] font-extrabold leading-[0.88] tracking-[-0.06em] text-swiss-ink sm:text-[64px]"
                />
                <span className="font-mono text-[11px] font-bold tracking-[0.16em] text-swiss-red">
                  DAYS
                </span>
              </div>
              <div className="mt-3 flex items-center gap-2 font-mono text-[11px] text-swiss-ink2 tnum">
                <span>完课 {formatShortDate(exam.finishDate)}</span>
                <span className="text-swiss-ink3/40">·</span>
                <span
                  className={
                    exam.slack >= 30
                      ? "font-bold text-swiss-emerald"
                      : "font-bold text-swiss-red"
                  }
                >
                  {exam.slack >= 0 ? `余 ${exam.slack}d` : `缺 ${-exam.slack}d`}
                </span>
              </div>
            </div>

            {/* Concentric Rounded Exam Switcher Pills */}
            <div className="flex flex-col justify-center gap-2">
              {examPresets.map((preset) => {
                const active = state.settings.examDate === preset.date;
                const dLeft = Math.max(
                  0,
                  Math.round(
                    (parseDate(preset.date).getTime() - parseDate(today).getTime()) / 86_400_000
                  )
                );
                return (
                  <button
                    key={preset.date}
                    type="button"
                    onClick={() => {
                      state.setExam(preset.date, preset.label);
                      state.toast(`目标考试已切换为 ${preset.label}`, "info");
                    }}
                    className={`swiss-press rounded-[18px] px-3 py-2 text-left transition-all ${
                      active
                        ? "bg-gradient-to-br from-[#202430] to-[#111318] text-white shadow-glass-ink"
                        : "border border-white/90 bg-white/75 text-swiss-ink2 hover:bg-white"
                    }`}
                  >
                    <span className="block font-mono text-[9.5px] opacity-65">{preset.short}</span>
                    <span className="mt-0.5 block font-mono text-[13.5px] font-bold leading-none tnum">
                      {dLeft}d
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Flowing Prism Progress Bar */}
          <div className="px-5 pb-4">
            <div className="h-[6px] w-full overflow-hidden rounded-full bg-swiss-ink/[0.06]">
              <div
                className="liquid-progress-fill h-full rounded-full transition-all duration-700"
                style={{
                  width: `${Math.max(5, overall.pct)}%`,
                  transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              />
            </div>
          </div>

          {/* 3-Column Translucent KPI Strip */}
          <div className="grid grid-cols-3 divide-x divide-swiss-line border-t border-swiss-line bg-white/35">
            <div className="px-4 py-3">
              <p className="font-mono text-[9.5px] font-semibold tracking-[0.12em] text-swiss-ink3">
                PROGRESS
              </p>
              <div className="mt-1 flex items-baseline gap-1 font-mono tnum">
                <span className="text-[19px] font-extrabold leading-none text-swiss-ink">
                  {overall.done}
                </span>
                <span className="text-[11px] text-swiss-ink3">/{overall.total}</span>
              </div>
            </div>

            <div className="px-4 py-3">
              <p className="font-mono text-[9.5px] font-semibold tracking-[0.12em] text-swiss-ink3">
                MOJI · 拓展
              </p>
              <div className="mt-1 flex items-center gap-2 font-mono tnum">
                <span className="text-[19px] font-extrabold leading-none text-swiss-ink">
                  {mojiCount}/2
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    title={duolingoDone ? "多邻国今日已打卡 (+2P)" : "多邻国今日待打卡 (+2P)"}
                    className={`h-2 w-2 rounded-full ${
                      duolingoDone
                        ? "bg-swiss-emerald shadow-[0_0_8px_rgba(5,150,105,0.6)]"
                        : "bg-swiss-ink3/30"
                    }`}
                  />
                  <span
                    title={grammarFocus.browsedToday ? "今日语法已完成" : "今日语法待浏览"}
                    className={`h-2 w-2 rounded-full ${
                      grammarFocus.browsedToday
                        ? "bg-swiss-emerald shadow-[0_0_8px_rgba(5,150,105,0.6)]"
                        : "bg-swiss-cobalt shadow-[0_0_8px_rgba(37,99,235,0.5)]"
                    }`}
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenPoints}
              className="swiss-press px-4 py-3 text-left transition hover:bg-white/60"
            >
              <p className="font-mono text-[9.5px] font-semibold tracking-[0.12em] text-swiss-ink3">
                REWARD
              </p>
              <div className="mt-1 flex items-baseline gap-0.5 font-mono tnum">
                <span className="text-[19px] font-extrabold leading-none text-swiss-red">
                  +{todayDone ? checkinRec?.pointsAwarded ?? rewardPreview.total : rewardPreview.total}
                </span>
                <span className="text-[10px] font-bold text-swiss-ink3">P</span>
              </div>
            </button>
          </div>

          {/* Minimalist Single-Line Weekly Rest & Unit Row */}
          <button
            type="button"
            onClick={onOpenWeeklyRest}
            className="swiss-row-interactive flex w-full items-center justify-between gap-2 border-t border-swiss-line bg-white/45 px-5 py-3 text-left"
          >
            <div className="flex min-w-0 items-center gap-2 text-[11.5px]">
              <Coffee size={13} className="shrink-0 text-swiss-cobalt" />
              <span className="truncate font-semibold text-swiss-ink">
                {weeklyRestDate
                  ? `本周休息 ${formatShortDate(weeklyRestDate)} 周${weekdayShort(weeklyRestDate)}`
                  : "本周休息日未选"}
              </span>
              <span className="text-swiss-ink3/40">·</span>
              <span className="shrink-0 font-mono text-[10.5px] text-swiss-ink3">
                {lessonsUntilUnitReview === 0 ? "复盘日" : `距复盘 ${lessonsUntilUnitReview} 课`}
              </span>
            </div>
            <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-swiss-cobaltSoft px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-swiss-cobalt">
              {weeklyRestDate ? "修改" : "设置"}
              <ArrowRight size={10} />
            </span>
          </button>
        </LiquidCard>
      </section>

      {/* ===== WEEKEND AUTO-PUSH AI WEEKLY REPORT BANNER ===== */}
      {unreadWeeklyReport && (
        <section className="anim-enter-d2 px-4">
          <LiquidCard className="!border-swiss-red/25 !bg-gradient-to-br !from-white/95 !to-swiss-redSoft/70">
            <button
              type="button"
              onClick={() => onOpenWeeklyReport(unreadWeeklyReport.weekKey)}
              className="swiss-press flex w-full items-start justify-between gap-3 p-4 text-left"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <SwissTag tone="red">
                    <Sparkles size={10} />
                    周末 AI 周报已送达
                  </SwissTag>
                  <SwissTag tone="ink">
                    {unreadWeeklyReport.metrics.grade} 级 · {unreadWeeklyReport.metrics.qualityScore}分
                  </SwissTag>
                  {unreadWeeklyReport.rewardAwarded && unreadWeeklyReport.rewardPoints > 0 && (
                    <SwissTag tone="emerald">
                      <Gift size={10} />+{unreadWeeklyReport.rewardPoints}P 已入账
                    </SwissTag>
                  )}
                </div>
                <p className="mt-2 text-[14px] font-bold leading-snug text-swiss-ink">
                  {unreadWeeklyReport.headline}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {unreadWeeklyReport.keywords.slice(0, 3).map((kw, idx) => (
                    <span
                      key={idx}
                      className="rounded-full bg-white/85 px-2 py-0.5 font-mono text-[10px] font-semibold text-swiss-ink2"
                    >
                      #{kw}
                    </span>
                  ))}
                </div>
              </div>
              <span className="mt-1 inline-flex shrink-0 items-center gap-1 rounded-full bg-swiss-ink px-3 py-1.5 font-mono text-[10.5px] font-bold text-white shadow-glass-ink">
                查看
                <ArrowRight size={11} />
              </span>
            </button>
          </LiquidCard>
        </section>
      )}

      {/* ===== 01 // TODAY'S MAIN QUEST & 5D CHECKLIST ===== */}
      <section className="anim-enter-d2 px-4">
        <SectionHeader
          index="01"
          title="今日主线"
          right={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenWeeklyReport(unreadWeeklyReport?.weekKey)}
                className="liquid-pill relative inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold text-swiss-ink2 hover:text-swiss-ink"
              >
                <FileBarChart2 size={11} className="text-swiss-red" />
                AI 周报
                {unreadWeeklyReport && (
                  <span className="h-1.5 w-1.5 rounded-full bg-swiss-red shadow-[0_0_6px_rgba(225,29,72,0.75)]" />
                )}
              </button>
              {!isRestDay && !isUnitReview && !todayDone && (
                <button
                  type="button"
                  onClick={() => {
                    setEditWordCount(curLessonWordCount);
                    setShowAdjustModal(true);
                  }}
                  className="liquid-pill inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold text-swiss-ink2"
                >
                  <SlidersHorizontal size={11} />
                  调整
                </button>
              )}
            </div>
          }
        />

        <LiquidCard>
          {isRestDay ? (
            <div className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <SwissTag
                    tone={
                      todayPlan.restKind === "weekly"
                        ? "cobalt"
                        : todayPlan.restKind === "force-majeure"
                        ? "emerald"
                        : isPostponeDay
                        ? "red"
                        : "amber"
                    }
                  >
                    {isPostponeDay ? <AlertTriangle size={10} /> : <ShieldCheck size={10} />}
                    {todayPlan.restKind === "weekly"
                      ? "自主休息"
                      : todayPlan.restKind === "redeemed"
                      ? "护盾休息"
                      : todayPlan.restKind === "force-majeure"
                      ? "急事调期"
                      : "顺延 · 断卡"}
                  </SwissTag>
                  <h3 className="mt-3 text-[20px] font-bold tracking-[-0.025em] text-swiss-ink">
                    {isPostponeDay ? "今日顺延 · 打卡已中断" : "今日休假 · 主线顺延"}
                  </h3>
                  <p className="mt-1.5 text-[12.5px] text-swiss-ink2">
                    {isPostponeDay ? (
                      <>
                        连续打卡已重置（免未打卡扣分）· 明日{" "}
                        <b className="text-swiss-ink">{formatLessonShort(tomorrowPlan.lessonId)}</b> 从第 1 天起算
                      </>
                    ) : (
                      <>
                        连击 <b className="font-mono text-swiss-ink">{streak.current}</b> 天受护盾保护 · 明日{" "}
                        <b className="text-swiss-ink">{formatLessonShort(tomorrowPlan.lessonId)}</b>
                      </>
                    )}
                  </p>
                </div>
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[18px] ${
                    isPostponeDay
                      ? "bg-swiss-redSoft text-swiss-red"
                      : "bg-swiss-cobaltSoft text-swiss-cobalt"
                  }`}
                >
                  {isPostponeDay ? <AlertTriangle size={20} /> : <Coffee size={20} />}
                </div>
              </div>

              {todayPlan.restKind === "weekly" && (
                <div className="mt-4 border-t border-swiss-line pt-3">
                  <button
                    type="button"
                    onClick={onOpenWeeklyRest}
                    className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-swiss-cobalt hover:underline"
                  >
                    改期或取消休息日 <ArrowRight size={11} />
                  </button>
                </div>
              )}
            </div>
          ) : isUnitReview ? (
            <div className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5">
                    <SwissTag tone="cobalt">UNIT {todayPlan.unitIndex}</SwissTag>
                    <SwissTag tone="red">+15 PTS</SwissTag>
                    {todayDone && <SwissTag tone="emerald">已打卡</SwissTag>}
                  </div>
                  <h3 className="mt-2.5 text-[20px] font-bold leading-snug tracking-[-0.025em] text-swiss-ink">
                    {todayPlan.unitLabel ?? formatUnitLabel(todayPlan.lessonId)}
                  </h3>
                  <p className="mt-1 font-mono text-[11px] text-swiss-ink3">
                    L{todayPlan.unitLessons?.[0]}–L
                    {todayPlan.unitLessons?.[todayPlan.unitLessons.length - 1]} · 阅读 · 会话 · 词语 · 自测
                  </p>
                </div>
                <ProgressRing value={taskProgressPct} color="#2563EB" size={48}>
                  <span className="font-mono text-[11px] font-bold text-swiss-ink tnum">
                    {doneTaskCount}/{tasks.length}
                  </span>
                </ProgressRing>
              </div>
            </div>
          ) : (
            <div>
              <div className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <SwissTag tone="red">
                        L{String(todayPlan.lessonId).padStart(2, "0")} · {todayPlan.phaseLabel}
                      </SwissTag>
                      <span className="font-mono text-[10.5px] font-semibold text-swiss-ink3 tnum">
                        {todayPlan.phaseIndex + 1}/{todayPlan.phaseTotal}
                      </span>
                      {todayDone && <SwissTag tone="emerald">已打卡</SwissTag>}
                      {overLessonDayCap && <SwissTag tone="amber">超3天 · 0P</SwissTag>}
                    </div>

                    <h3 className="mt-2.5 text-[21px] font-bold leading-[1.24] tracking-[-0.03em] text-swiss-ink">
                      {lesson?.title ?? `第 ${todayPlan.lessonId} 课`}
                    </h3>

                    <p className="mt-1.5 font-mono text-[11px] text-swiss-ink3 tnum">
                      {lesson?.book} · 词批 {wordBatch.from}–{wordBatch.to}（{wordBatch.size} 词）
                      {isUnitEndLesson(todayPlan.lessonId) ? " · 课后单元复盘" : ""}
                    </p>
                  </div>

                  <ProgressRing value={taskProgressPct} color="#E11D48" size={48}>
                    <span className="font-mono text-[11px] font-bold text-swiss-ink tnum">
                      {doneTaskCount}/{tasks.length}
                    </span>
                  </ProgressRing>
                </div>

                {/* Soft Frosted Grammar Chips */}
                {lesson && lesson.grammar.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {lesson.grammar.map((g, idx) => (
                      <span
                        key={idx}
                        className="rounded-full border border-white/95 bg-white/80 px-3 py-1 font-jp text-[11.5px] font-medium text-swiss-ink shadow-sm"
                      >
                        {g}
                      </span>
                    ))}
                  </div>
                )}

                {todayDone && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-swiss-emeraldSoft px-3.5 py-2.5 text-[11.5px]">
                    <span className="flex items-center gap-1.5 font-semibold text-swiss-emerald">
                      <CheckCircle2 size={14} /> 已打卡 +{checkinRec?.pointsAwarded ?? 0} PTS
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="flex items-center gap-1 font-mono text-[11px] text-swiss-ink2">
                        明日 <ArrowRight size={11} />{" "}
                        {tomorrowPlan.type === "unit-review"
                          ? `第${tomorrowPlan.unitIndex}单元复盘`
                          : tomorrowPlan.type === "rest"
                          ? "休息日"
                          : `L${tomorrowPlan.lessonId} ${tomorrowPlan.phaseLabel}`}
                      </span>
                      <button
                        type="button"
                        onClick={handleUndoCheckIn}
                        className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-0.5 text-[10.5px] font-bold text-swiss-ink2 shadow-sm transition hover:bg-white hover:text-swiss-red"
                      >
                        <Undo2 size={10} />
                        撤销
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Smooth-Expanding Lesson Vocab Drawer */}
              {lesson && lesson.vocab.length > 0 && (
                <div className="border-t border-swiss-line bg-white/35">
                  <button
                    type="button"
                    onClick={() => setShowVocab((v) => !v)}
                    className="swiss-row-interactive flex w-full items-center justify-between px-5 py-3 text-[12px] font-semibold text-swiss-ink"
                  >
                    <span className="flex items-center gap-2">
                      <span className="rounded-full bg-swiss-redSoft px-2 py-0.5 font-mono text-[9.5px] font-bold text-swiss-red">
                        VOCAB
                      </span>
                      <span>本课词表 · 今日 {wordBatch.size} 词</span>
                    </span>
                    <ChevronDown
                      size={15}
                      className={`text-swiss-ink3 transition-transform duration-300 ${
                        showVocab ? "rotate-180 text-swiss-ink" : ""
                      }`}
                    />
                  </button>
                  <SmoothCollapse open={showVocab}>
                    <div className="px-4 pb-4">
                      <VocabDrawer vocab={lesson.vocab} batch={wordBatch} defaultBatchOnly />
                    </div>
                  </SmoothCollapse>
                </div>
              )}
            </div>
          )}
        </LiquidCard>

        {/* Five-Dimension Expressive Glass Checklist */}
        {!isRestDay && (
          <div className="mt-3.5">
            <div className="mb-2 flex items-center justify-between px-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] font-bold tracking-[0.12em] text-swiss-ink3">
                  五维任务
                </span>
                {overLessonDayCap ? (
                  <SwissTag tone="amber">超3天 · 仅保连击 (+0P)</SwissTag>
                ) : (
                  <SwissTag tone="red">
                    每多1项 +{PER_EXTRA_TASK_BONUS}P · 全清 +{FULL_TASK_BONUS}P
                  </SwissTag>
                )}
              </div>
              {!todayDone && remainingTasks.length > 0 && (() => {
                const allRemDone = remainingTasks.every((t) => todayCheckedIds.includes(t.id));
                return (
                  <button
                    type="button"
                    onClick={(e) => {
                      if (!allRemDone) {
                        burstFromEvent(e, { tone: "prism", count: 14, spread: 64 });
                      }
                      remainingTasks.forEach((t) => state.setTaskDone(today, t.id, !allRemDone));
                    }}
                    className="text-[11px] font-semibold text-swiss-ink2 transition hover:text-swiss-red"
                  >
                    {allRemDone ? "取消全选" : "一键全选"}
                  </button>
                );
              })()}
            </div>

            <LiquidCard>
              <div className="divide-y divide-swiss-line">
                {tasks.map((task, idx) => {
                  const prevDoneDate = isLearnDay ? prevCompletedMap[task.id] : undefined;
                  const checkedToday = todayCheckedIds.includes(task.id);
                  const checked = !!prevDoneDate || checkedToday;

                  return (
                    <button
                      key={task.id}
                      type="button"
                      disabled={!!prevDoneDate}
                      onClick={(e) => {
                        const res = state.toggleTask(task.id);
                        if (!todayDone) {
                          if (res.checked) {
                            burstFromEvent(e, { tone: "red", count: 9, spread: 44 });
                          }
                          return;
                        }
                        if (res.checkinUndone) {
                          state.toast(
                            `已取消最后一项任务，今日打卡已撤销${
                              res.pointsDelta < 0 ? ` · 退回 ${res.pointsDelta} PTS` : ""
                            }`,
                            "info"
                          );
                        } else if (res.pointsDelta > 0) {
                          burstFromEvent(e, {
                            tone: res.lessonCompleted ? "prism" : "emerald",
                            count: res.lessonCompleted ? 18 : 10,
                            spread: res.lessonCompleted ? 78 : 50,
                          });
                          state.toast(
                            res.lessonCompleted
                              ? `本课全清！+${res.pointsDelta} PTS，明日进入下一课`
                              : `追加完成「${task.title}」· +${res.pointsDelta} PTS`,
                            "ok"
                          );
                        } else if (res.pointsDelta < 0) {
                          state.toast(
                            `已取消「${task.title}」· 退回 ${res.pointsDelta} PTS`,
                            "info"
                          );
                        } else if (res.lessonCompleted) {
                          state.toast("本课已全清（超3天仅保连击）· 明日进入下一课", "ok");
                        }
                      }}
                      className={`swiss-row-interactive group flex w-full items-start gap-3.5 px-4 py-3.5 text-left ${
                        prevDoneDate
                          ? "cursor-default bg-swiss-emeraldSoft/35"
                          : checked
                          ? "bg-white/30"
                          : ""
                      }`}
                    >
                      <div className="pt-0.5">
                        <SwissCheckbox checked={checked} tone={prevDoneDate ? "emerald" : "red"} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="flex min-w-0 items-baseline gap-2">
                            <span className="font-mono text-[10px] font-semibold text-swiss-ink3">
                              0{idx + 1}
                            </span>
                            <span
                              className={`text-[14px] font-semibold tracking-[-0.015em] transition-colors ${
                                checked ? "text-swiss-ink3 line-through" : "text-swiss-ink"
                              }`}
                            >
                              {task.title}
                            </span>
                          </div>
                          {prevDoneDate ? (
                            <span className="shrink-0 rounded-full bg-swiss-emeraldSoft px-2 py-0.5 font-mono text-[9.5px] font-semibold text-swiss-emerald">
                              已于 {formatShortDate(prevDoneDate)} 完成
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-swiss-ink/[0.05] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-swiss-ink3">
                              {task.dimLabel}
                              {!overLessonDayCap && !checked && todayCheckedIds.length >= 1
                                ? ` +${PER_EXTRA_TASK_BONUS}P`
                                : ""}
                            </span>
                          )}
                        </div>
                        <p
                          className={`mt-1 text-[12px] leading-relaxed transition-opacity ${
                            checked ? "text-swiss-ink3/65" : "text-swiss-ink2"
                          }`}
                        >
                          {task.detail}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </LiquidCard>
          </div>
        )}
      </section>

      {/* ===== 02 // MOJITEST + DUOLINGO + DAILY 1-LESSON EBBINGHAUS GRAMMAR ===== */}
      <section className="anim-enter-d3 px-4">
        <SectionHeader
          index="02"
          title="词库 · 拓展 · 语法"
          right={
            <button
              type="button"
              onClick={() => setShowAlgoModal(true)}
              className="liquid-pill inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold text-swiss-ink2"
            >
              <Info size={11} />
              规则
            </button>
          }
        />

        {/* Part A: MOJiTest Plump Rounded Liquid Glass Tiles */}
        <div className="grid grid-cols-2 gap-3">
          <LiquidCard
            className={`!rounded-[24px] transition-all duration-300 ${
              mojiReviewDone ? "!border-swiss-emerald/35 !bg-swiss-emeraldSoft/85" : ""
            }`}
          >
            <button
              type="button"
              onClick={(e) => handleMojitestToggle("review", e)}
              className="swiss-press group flex w-full flex-col justify-between p-4 text-left"
            >
              <div className="flex items-center justify-between">
                <SwissCheckbox checked={mojiReviewDone} tone="emerald" />
                <span className="rounded-full bg-swiss-emeraldSoft px-2 py-0.5 font-mono text-[10.5px] font-bold text-swiss-emerald">
                  +{MOJITEST_REVIEW_POINTS}P
                </span>
              </div>
              <div className="mt-5">
                <p className="text-[15px] font-bold tracking-[-0.02em] text-swiss-ink">
                  MOJi 复习
                </p>
                <p className="mt-0.5 font-mono text-[10px] font-medium text-swiss-ink3">
                  {mojiReviewDone ? "DONE ✓" : "DAILY REVIEW"}
                </p>
              </div>
            </button>
          </LiquidCard>

          <LiquidCard
            className={`!rounded-[24px] transition-all duration-300 ${
              mojiNewDone ? "!border-swiss-cobalt/35 !bg-swiss-cobaltSoft/85" : ""
            }`}
          >
            <button
              type="button"
              onClick={(e) => handleMojitestToggle("new", e)}
              className="swiss-press group flex w-full flex-col justify-between p-4 text-left"
            >
              <div className="flex items-center justify-between">
                <SwissCheckbox checked={mojiNewDone} tone="cobalt" />
                <span className="rounded-full bg-swiss-cobaltSoft px-2 py-0.5 font-mono text-[10.5px] font-bold text-swiss-cobalt">
                  +{MOJITEST_NEW_POINTS}P
                </span>
              </div>
              <div className="mt-5">
                <p className="text-[15px] font-bold tracking-[-0.02em] text-swiss-ink">
                  MOJi 新学
                </p>
                <p className="mt-0.5 font-mono text-[10px] font-medium text-swiss-ink3">
                  {mojiCount === 2
                    ? `双修 +${MOJITEST_COMBO_BONUS}P ✓`
                    : mojiNewDone
                    ? "DONE ✓"
                    : `双修 +${MOJITEST_COMBO_BONUS}P`}
                </p>
              </div>
            </button>
          </LiquidCard>
        </div>

        {/* Part A2: Duolingo Daily Checkoff Card */}
        <LiquidCard
          className={`mt-3 !rounded-[22px] transition-all duration-300 ${
            duolingoDone ? "!border-swiss-emerald/35 !bg-swiss-emeraldSoft/85" : ""
          }`}
        >
          <button
            type="button"
            onClick={handleDuolingoToggle}
            className="swiss-press group flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
          >
            <div className="flex min-w-0 items-center gap-3">
              <SwissCheckbox checked={duolingoDone} tone="emerald" />
              <div className="min-w-0">
                <p className="text-[14.5px] font-bold tracking-[-0.02em] text-swiss-ink">
                  多邻国打卡
                </p>
                <p className="mt-0.5 font-mono text-[10px] font-medium text-swiss-ink3">
                  {duolingoDone ? "DUOLINGO · 已完成 ✓" : "DUOLINGO · 每日轻练打卡"}
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-swiss-emeraldSoft px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-swiss-emerald">
              +{DUOLINGO_POINTS}P
            </span>
          </button>
        </LiquidCard>

        {/* Part B: Single-Lesson Ebbinghaus Grammar Glass Card */}
        <LiquidCard className="mt-3">
          <div className="flex items-start justify-between gap-3 border-b border-swiss-line p-5 pb-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <SwissTag tone={grammarFocus.browsedToday ? "emerald" : "red"}>
                  SRS · {grammarFocus.stageLabel}
                </SwissTag>
                {grammarFocus.overdueDays > 0 && !grammarFocus.browsedToday && (
                  <SwissTag tone="amber">优先</SwissTag>
                )}
                {grammarFocus.queuedCount > 0 && (
                  <span className="font-mono text-[10px] text-swiss-ink3">
                    +{grammarFocus.queuedCount} 顺排
                  </span>
                )}
              </div>
              <h3 className="mt-2 text-[16px] font-bold tracking-[-0.02em] text-swiss-ink">
                {formatLessonShort(grammarFocus.lessonId)}
                {grammarLesson?.title ? ` · ${grammarLesson.title}` : ""}
              </h3>
            </div>
            <span className="shrink-0 rounded-full border border-white/95 bg-white/85 px-2.5 py-1 font-mono text-[11px] font-bold text-swiss-ink shadow-sm">
              +{DAILY_GRAMMAR_BROWSE_POINTS}P
            </span>
          </div>

          {/* Airy Numbered Japanese Grammar Strips */}
          {grammarLesson && grammarLesson.grammar.length > 0 && (
            <div className="divide-y divide-swiss-line">
              {grammarLesson.grammar.map((point, idx) => (
                <div key={idx} className="flex items-baseline gap-3.5 px-5 py-3.5">
                  <span className="font-mono text-[10.5px] font-bold text-swiss-red">
                    0{idx + 1}
                  </span>
                  <p className="flex-1 font-jp text-[14px] font-medium leading-relaxed text-swiss-ink">
                    {point}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Smooth Collapsible Reference Vocab */}
          {grammarLesson && grammarLesson.vocab.length > 0 && (
            <div className="border-t border-swiss-line bg-white/30">
              <button
                type="button"
                onClick={() => setShowGrammarVocab((v) => !v)}
                className="swiss-row-interactive flex w-full items-center justify-between px-5 py-2.5 text-[11.5px] font-semibold text-swiss-ink2"
              >
                <span>参考词表（L{grammarLesson.id} · {grammarLesson.vocab.length} 词）</span>
                <ChevronDown
                  size={14}
                  className={`text-swiss-ink3 transition-transform duration-300 ${
                    showGrammarVocab ? "rotate-180 text-swiss-ink" : ""
                  }`}
                />
              </button>
              <SmoothCollapse open={showGrammarVocab}>
                <div className="px-4 pb-3.5">
                  <VocabDrawer
                    vocab={grammarLesson.vocab}
                    defaultBatchOnly={false}
                    maxHeightClass="max-h-[220px]"
                  />
                </div>
              </SmoothCollapse>
            </div>
          )}

          {/* Action Footer */}
          <div className="border-t border-swiss-line bg-white/45 p-4">
            {grammarFocus.browsedToday ? (
              <div className="flex items-center justify-between gap-2 rounded-[16px] bg-swiss-emeraldSoft px-3.5 py-2 text-[12px] font-semibold text-swiss-emerald">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 size={14} /> 今日语法已掌握 (+{DAILY_GRAMMAR_BROWSE_POINTS} PTS)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const res = state.undoDailyGrammarBrowse(today);
                    if (res.ok) {
                      state.toast(
                        `已取消今日语法浏览 · 退回 -${res.pointsRefunded} PTS`,
                        "info"
                      );
                    }
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 text-[11px] font-bold text-swiss-ink2 shadow-sm transition hover:bg-white hover:text-swiss-red"
                >
                  <Undo2 size={11} />
                  取消勾选
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <button
                  type="button"
                  onClick={(e) => handleGrammarBrowse("easy", e)}
                  className="swiss-btn-ink flex items-center justify-center gap-1.5 py-2.5 text-[12.5px] font-semibold"
                >
                  <CheckCircle2 size={14} className="text-emerald-400" />
                  已掌握 · +{DAILY_GRAMMAR_BROWSE_POINTS}P
                </button>
                <button
                  type="button"
                  onClick={(e) => handleGrammarBrowse("hard", e)}
                  className="swiss-btn-ghost px-4 py-2.5 text-[12px] font-semibold text-swiss-amber"
                >
                  明日再推
                </button>
              </div>
            )}
          </div>
        </LiquidCard>
      </section>

      {/* ===== 03 // QUICK MISTAKE CAPTURE ===== */}
      <section className="anim-enter-d4 px-4">
        <SectionHeader index="03" title="速记错题" />

        <LiquidCard className="p-4">
          <div className="space-y-3">
            <SwissSegmented
              value={mType}
              onChange={setMType}
              options={MISTAKE_TYPES}
            />
            <input
              value={mFront}
              onChange={(e) => setMFront(e.target.value)}
              placeholder="原句 / 易错点（如：部屋で猫がいます → 部屋に）"
              className="swiss-input w-full px-3.5 py-2.5 text-[12.5px]"
            />
            <div className="flex gap-2">
              <input
                value={mNote}
                onChange={(e) => setMNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && mFront.trim()) {
                    state.addMistake({
                      type: mType,
                      front: mFront.trim(),
                      note: mNote.trim(),
                      lessonId: todayPlan.lessonId,
                    });
                    setMFront("");
                    setMNote("");
                    state.toast("已收录至错题本", "ok");
                  }
                }}
                placeholder="错因备注（可选）"
                className="swiss-input flex-1 px-3.5 py-2.5 text-[12.5px]"
              />
              <button
                type="button"
                onClick={handleAddMistake}
                disabled={!mFront.trim()}
                className="swiss-btn-ink inline-flex shrink-0 items-center gap-1 px-4 py-2.5 text-[12px] font-semibold disabled:opacity-35"
              >
                <Plus size={14} /> 存入
              </button>
            </div>
          </div>
        </LiquidCard>
      </section>

      {/* ===== FLOATING LIQUID GLASS CHECK-IN CAPSULE (PORTALED TO VIEWPORT -> PERMANENTLY FIXED, ZERO RETRACTION) ===== */}
      {typeof document !== "undefined" &&
        createPortal(
          <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[#F2F4F8]/80 via-[#F2F4F8]/45 to-transparent pt-6">
            <div className="mx-auto w-full max-w-[560px] px-3 pb-[calc(78px+env(safe-area-inset-bottom))]">
              <div className="liquid-dock pointer-events-auto flex items-center gap-2 rounded-[24px] p-1.5">
                <button
                  type="button"
                  onClick={onOpenWeeklyRest}
                  className="swiss-btn-ghost flex shrink-0 items-center gap-1.5 !rounded-[18px] px-3.5 py-2.5 text-[11.5px] font-bold"
                >
                  <Calendar size={13} className="text-swiss-cobalt" />
                  <span>休息日</span>
                </button>

                {todayDone ? (
                  <div className="flex flex-1 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onOpenPoints}
                      className="swiss-press flex flex-1 items-center justify-center gap-1.5 rounded-[18px] bg-gradient-to-r from-emerald-500 to-swiss-emerald py-2.5 text-[12.5px] font-bold text-white shadow-sm"
                    >
                      <CheckCircle2 size={15} />
                      已打卡 · {state.points} PTS
                    </button>
                    <button
                      type="button"
                      onClick={handleUndoCheckIn}
                      className="swiss-btn-ghost flex shrink-0 items-center gap-1 !rounded-[18px] px-3 py-2.5 text-[11.5px] font-bold text-swiss-ink2 hover:text-swiss-red"
                      title="撤销今日打卡并退回积分"
                    >
                      <Undo2 size={13} />
                      撤销
                    </button>
                  </div>
                ) : isRestDay ? (
                  <button
                    type="button"
                    onClick={onOpenPoints}
                    className={`swiss-press flex flex-1 items-center justify-center gap-2 rounded-[18px] py-2.5 text-[13px] font-bold text-white shadow-sm ${
                      isPostponeDay
                        ? "bg-gradient-to-r from-amber-500 to-rose-500"
                        : "bg-gradient-to-r from-blue-500 to-swiss-cobalt"
                    }`}
                  >
                    {isPostponeDay ? <AlertTriangle size={15} /> : <ShieldCheck size={15} />}
                    {isPostponeDay ? "今日已顺延 · 连续打卡已中断" : "今日休息中 · 护盾保护"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCheckIn}
                    className={`flex flex-1 items-center justify-center gap-2 py-2.5 text-[13px] font-bold ${
                      todayCheckedIds.length === 0
                        ? "rounded-[18px] bg-swiss-subtle text-swiss-ink3"
                        : "swiss-btn-primary"
                    }`}
                  >
                    <Sparkles size={14} />
                    <span className="tnum">
                      {todayCheckedIds.length === 0
                        ? "请先勾选至少 1 项任务再打卡"
                        : overLessonDayCap
                        ? `完成打卡 (超3天仅保连击 · +0 PTS)`
                        : isLearnDay && allTasksDone
                        ? `本课全清并打卡 (+${rewardPreview.total} PTS)`
                        : `主线打卡 (今日 ${todayCheckedIds.length} 项 · +${rewardPreview.total} PTS)`}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ===== MODAL: ADJUST CURRENT LESSON ===== */}
      <GlassModal
        open={showAdjustModal}
        onClose={() => setShowAdjustModal(false)}
        index={`LESSON ${todayPlan.lessonId}`}
        title={`调整本课 · ${formatLessonShort(todayPlan.lessonId)}`}
        subtitle="仅影响当前一课，单元复盘节奏保持不变"
      >
        <div className="space-y-5">
          <div>
            <p className="font-mono text-[10.5px] font-bold tracking-[0.12em] text-swiss-ink3">
              本课天数
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {([1, 2, 3] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    state.setLessonDays(todayPlan.lessonId, d);
                    state.toast(`第 ${todayPlan.lessonId} 课已设为 ${d} 天`, "ok");
                  }}
                  className={`swiss-press rounded-[18px] border py-3 text-center transition-all ${
                    curLessonDays === d
                      ? "border-swiss-red bg-swiss-red text-white shadow-glass-red"
                      : "border-white/90 bg-white/80 text-swiss-ink2 hover:bg-white"
                  }`}
                >
                  <span className="block font-mono text-[18px] font-bold tnum">{d} 天</span>
                  <span className="mt-0.5 block font-mono text-[10px] opacity-75">
                    {d === 1 ? "Day A+B" : d === 2 ? "Day A → B" : "A → B → C"}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-swiss-line pt-4">
            <p className="font-mono text-[10.5px] font-bold tracking-[0.12em] text-swiss-ink3">
              词量校准（默认 {lesson?.wordCount ?? 0}）
            </p>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={200}
                value={editWordCount}
                onChange={(e) => setEditWordCount(Number(e.target.value) || 1)}
                className="swiss-input w-28 px-3.5 py-2.5 font-mono text-[15px] font-bold tnum"
              />
              <button
                type="button"
                onClick={() => {
                  state.setWordCount(todayPlan.lessonId, editWordCount);
                  state.toast(`第 ${todayPlan.lessonId} 课词量已更新为 ${editWordCount} 词`, "ok");
                  setShowAdjustModal(false);
                }}
                className="swiss-btn-ink flex-1 py-2.5 text-[12.5px] font-semibold"
              >
                保存词量
              </button>
            </div>
          </div>
        </div>
      </GlassModal>

      {/* ===== MODAL: DUAL-TRACK & EBBINGHAUS RULES ===== */}
      <GlassModal
        open={showAlgoModal}
        onClose={() => setShowAlgoModal(false)}
        index="RULES // 02"
        title="词库双轨与记忆曲线规则"
      >
        <div className="divide-y divide-swiss-line overflow-hidden rounded-[22px] border border-white/90 bg-white/80 text-[12.5px] leading-relaxed text-swiss-ink2">
          <div className="p-4">
            <p className="font-mono text-[10.5px] font-bold text-swiss-cobalt">
              01 · 五维主线递进积分 & 3 天上限
            </p>
            <p className="mt-1">
              每日至少勾选 1 项五维任务才可打卡；同一课每项仅需勾选 1 次，每多选 1 项额外{" "}
              <b className="font-mono text-swiss-ink">+2P</b>、5 项全清额外{" "}
              <b className="font-mono text-swiss-ink">+3P</b> 并直接开启下一课；若未勾选完 5 项次日继续本课，单课超过 3 天后打卡仅保连击不断（+0P）。
            </p>
          </div>
          <div className="p-4">
            <p className="font-mono text-[10.5px] font-bold text-swiss-cobalt">
              02 · MOJITEST、多邻国与每日单课语法（均可撤回退分）
            </p>
            <p className="mt-1">
              MOJi 复习 +6P、新学 +6P、双修 +3P；多邻国每日打卡 +{DUOLINGO_POINTS}P；艾宾浩斯每日单课语法 +4P。主线打卡、任务勾选、MOJi、多邻国与语法均支持撤回并自动退回对应积分。
            </p>
          </div>
          <div className="p-4">
            <p className="font-mono text-[10.5px] font-bold text-swiss-ink">
              03 · 每 4 课单元复盘日（+15 PTS）
            </p>
            <p className="mt-1">
              学完第 4、8、12、16…80 课 5 项全部完成打卡后，次日自动触发单元综合复盘，遇休息日顺延不丢失。
            </p>
          </div>
        </div>
      </GlassModal>
    </div>
  );
}
