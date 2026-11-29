import { useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coffee,
  Flame,
  Headphones,
  Info,
  Layers,
  PenLine,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
} from "lucide-react";
import type { MistakeType } from "../types";
import { useN2Store } from "../store/useN2Store";
import { useCloudStore } from "../store/useCloudStore";
import {
  formatLessonFull,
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
import { stageDescription } from "../engine/ebbinghaus";
import {
  DAILY_GRAMMAR_BROWSE_POINTS,
  MOJITEST_COMBO_BONUS,
  MOJITEST_NEW_POINTS,
  MOJITEST_REVIEW_POINTS,
  calcStreak,
  getWeeklyRestDate,
  previewTodayCheckinPoints,
} from "../engine/points";
import {
  calcExamCountdown,
  getDailyGrammarFocus,
  getLessonDays,
  getLessonWordCount,
  getOverallProgress,
  getTasksForDay,
  getTodayPlan,
  getTomorrowPlan,
  getWordBatch,
} from "../engine/scheduler";
import { GlassModal, ProgressRing, SectionHeader, SwissTag } from "../components/SwissUI";
import { VocabDrawer } from "../components/VocabDrawer";

const DIM_ICONS = {
  vocab: BookOpen,
  grammar: Sparkles,
  text: PenLine,
  listening: Headphones,
  practice: Target,
};

const MISTAKE_TYPES: Array<{ key: MistakeType; label: string }> = [
  { key: "particle", label: "助词误用" },
  { key: "conjugation", label: "动词变形" },
  { key: "reading", label: "单词读音" },
  { key: "listening", label: "听力盲区" },
];

export function TodayPage({
  onOpenPoints,
  onOpenWeeklyRest,
  onOpenSync,
  onOpenCover,
}: {
  onOpenPoints: () => void;
  onOpenWeeklyRest: () => void;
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
  const doneTaskCount = todayDone
    ? tasks.length
    : tasks.filter((t) => checkedIds.includes(t.id)).length;
  const allTasksDone = tasks.length > 0 && doneTaskCount === tasks.length;

  const mojiReviewDone = !!checkinRec?.mojitestReviewDone;
  const mojiNewDone = !!checkinRec?.mojitestNewDone;
  const mojiCount = (mojiReviewDone ? 1 : 0) + (mojiNewDone ? 1 : 0);

  const rewardPreview = useMemo(
    () =>
      previewTodayCheckinPoints(
        state,
        { allTasksDone, isUnitReview: todayPlan.type === "unit-review" },
        today
      ),
    [state, allTasksDone, todayPlan.type, today]
  );

  const weeklyRestDate = getWeeklyRestDate(state, today);
  const lesson = getLesson(todayPlan.lessonId);
  const isRestDay = todayPlan.type === "rest";
  const isUnitReview = todayPlan.type === "unit-review";
  const curLessonDays = getLessonDays(state, todayPlan.lessonId);
  const curLessonWordCount = getLessonWordCount(state, todayPlan.lessonId);

  const [editWordCount, setEditWordCount] = useState(curLessonWordCount);

  const examPresets = [
    { date: "2027-07-04", label: "2027年7月 N2", short: "2027 · 07" },
    { date: "2027-12-05", label: "2027年12月 N2", short: "2027 · 12" },
  ];

  const handleCheckIn = () => {
    const res = state.checkIn(today);
    if (res.enteredUnitReview) {
      state.toast(
        `主线打卡完成 +${res.pointsAwarded} PTS！明日进入「${formatUnitLabel(res.enteredUnitReview)}」单元复盘日`,
        "ok"
      );
    } else if (res.pointsAwarded > 0) {
      state.toast(`今日主线打卡完成！获得 +${res.pointsAwarded} PTS`, "ok");
    }
  };

  const handleMojitestToggle = (kind: "review" | "new") => {
    const res = state.toggleMojitest(kind, today);
    const label = kind === "review" ? "MOJiTest 单词复习" : "MOJiTest 单词新学";
    if (res.done) {
      if (res.comboTriggered) {
        state.toast(`MOJiTest 复习 + 新学双修达成！获得 +${res.pointsAwarded} PTS`, "ok");
      } else if (res.pointsAwarded > 0) {
        state.toast(`${label}已完成！获得 +${res.pointsAwarded} PTS`, "ok");
      } else {
        state.toast(`已勾选 ${label}`, "info");
      }
    } else {
      state.toast(`已取消勾选 ${label}`, "info");
    }
  };

  const handleGrammarBrowse = (rating: "easy" | "hard") => {
    const res = state.completeDailyGrammarBrowse(
      grammarFocus.lessonId,
      grammarFocus.stageLabel,
      rating,
      today
    );
    if (res.pointsAwarded > 0) {
      state.toast(
        rating === "easy"
          ? `第 ${grammarFocus.lessonId} 课语法已浏览掌握！获得 +${res.pointsAwarded} PTS`
          : `已标记明日继续强化第 ${grammarFocus.lessonId} 课语法（+${res.pointsAwarded} PTS）`,
        "ok"
      );
    }
  };

  const handleAddMistake = () => {
    if (!mFront.trim()) return;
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

  return (
    <div className="space-y-4 pb-[178px]">
      {/* ===== SWISS 2-ROW MASTHEAD (RESTORED & PARALLEL TIGHTENED ROW 2) ===== */}
      <header className="anim-enter px-4 pt-3.5">
        {/* Row 1: Swiss Brand Mark + Ultra-Clean Cloud Sync Telemetry */}
        <div className="flex items-center justify-between border-b border-swiss-line pb-2">
          <button
            type="button"
            onClick={onOpenCover}
            title="返回液态玻璃封面"
            className="group flex items-center gap-2 transition hover:opacity-80"
          >
            <span className="h-2.5 w-2.5 rounded-[2px] bg-swiss-red transition-transform group-hover:scale-110" />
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
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-swiss-emerald opacity-40" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-swiss-emerald" />
                </span>
                <span className="font-mono tracking-[0.06em] text-swiss-ink2 group-hover:text-swiss-ink">
                  CLOUD
                </span>
                <span className="text-swiss-ink3/60">·</span>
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

        {/* Row 2: Narrowed Parallel Date & Unified Segmented Frosted Bar */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <h1 className="font-mono text-[26px] font-extrabold leading-none tracking-[-0.04em] text-swiss-ink tnum">
              {String(todayDate.getMonth() + 1).padStart(2, "0")}.
              {String(todayDate.getDate()).padStart(2, "0")}
            </h1>
            <span className="text-[12px] font-semibold leading-none text-swiss-ink2">
              {weekdayCn(today)}
            </span>
            <span className="font-mono text-[10.5px] font-medium leading-none text-swiss-ink3">
              · {todayDate.getFullYear()}
            </span>
          </div>

          <div className="glass-panel flex items-stretch divide-x divide-swiss-line overflow-hidden rounded-[12px]">
            <button
              type="button"
              onClick={onOpenPoints}
              className="flex items-baseline gap-1 px-2.5 py-1.5 transition hover:bg-white/75"
              title="打开积分与兑换商店"
            >
              <span className="font-mono text-[13.5px] font-extrabold leading-none text-swiss-ink tnum">
                {state.points}
              </span>
              <span className="font-mono text-[9px] font-bold text-swiss-red">PTS</span>
            </button>

            <button
              type="button"
              onClick={onOpenWeeklyRest}
              className="flex items-center gap-1 px-2.5 py-1.5 transition hover:bg-white/75"
              title={streak.todayProtectedRest ? "今日休假护盾保护中，不断卡" : "连续打卡天数"}
            >
              {streak.todayProtectedRest ? (
                <ShieldCheck size={12} className="text-swiss-cobalt" />
              ) : (
                <Flame size={12} className="text-swiss-red" />
              )}
              <span className="font-mono text-[13px] font-extrabold leading-none text-swiss-ink tnum">
                {streak.current}
              </span>
              <span className="text-[10px] font-semibold text-swiss-ink3">天</span>
            </button>
          </div>
        </div>
      </header>

      {/* ===== 00 // COUNTDOWN & KPI SWISS GRID CARD ===== */}
      <section className="anim-enter-d1 px-4">
        <div className="glass-panel overflow-hidden rounded-[24px]">
          <div className="grid grid-cols-[1fr_114px] divide-x divide-swiss-line">
            <div className="p-4">
              <p className="swiss-index text-swiss-ink3">TARGET // {exam.label}</p>
              <div className="mt-1.5 flex items-baseline gap-1.5">
                <span className="font-mono text-[44px] font-extrabold leading-none tracking-[-0.05em] text-swiss-ink tnum">
                  {exam.days}
                </span>
                <span className="text-[12px] font-semibold text-swiss-ink3">DAYS LEFT</span>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-swiss-ink2">
                预计{" "}
                <strong className="font-mono font-bold text-swiss-ink">
                  {formatShortDate(exam.finishDate)}
                </strong>{" "}
                学完 80 课 ·{" "}
                <span
                  className={
                    exam.slack >= 30
                      ? "font-semibold text-swiss-emerald"
                      : "font-semibold text-swiss-red"
                  }
                >
                  {exam.slack >= 0 ? `余 ${exam.slack} 天缓冲` : `紧缺 ${-exam.slack} 天`}
                </span>
              </p>
            </div>

            <div className="flex flex-col justify-center gap-1.5 bg-white/45 p-2.5">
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
                    onClick={() => {
                      state.setExam(preset.date, preset.label);
                      state.toast(`目标考试已切换为 ${preset.label}`, "info");
                    }}
                    className={`rounded-xl px-2.5 py-2 text-left transition ${
                      active
                        ? "bg-swiss-ink text-white shadow-glass-dark"
                        : "border border-swiss-line bg-white/75 text-swiss-ink2 hover:bg-white"
                    }`}
                  >
                    <span className="block font-mono text-[9.5px] opacity-70">{preset.short}</span>
                    <span className="mt-0.5 block font-mono text-[12.5px] font-bold tnum">
                      {dLeft}d
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3-Column Metrics Strip */}
          <div className="grid grid-cols-3 divide-x divide-swiss-line border-t border-swiss-line bg-white/35">
            <div className="px-3.5 py-2.5">
              <p className="text-[10px] font-medium text-swiss-ink3">课程进度</p>
              <p className="mt-0.5 flex items-baseline gap-1">
                <span className="font-mono text-[17px] font-bold text-swiss-ink tnum">
                  {overall.done}
                </span>
                <span className="font-mono text-[10.5px] text-swiss-ink3">/ {overall.total}</span>
              </p>
            </div>
            <div className="px-3.5 py-2.5">
              <p className="text-[10px] font-medium text-swiss-ink3">MOJi · 语法</p>
              <p className="mt-0.5 flex items-baseline gap-1">
                <span className="font-mono text-[17px] font-bold text-swiss-ink tnum">
                  {mojiCount}/2
                </span>
                <span
                  className={`text-[10px] font-semibold ${
                    grammarFocus.browsedToday ? "text-swiss-emerald" : "text-swiss-cobalt"
                  }`}
                >
                  {grammarFocus.browsedToday ? "语法✓" : "语法待览"}
                </span>
              </p>
            </div>
            <button
              onClick={onOpenPoints}
              className="px-3.5 py-2.5 text-left transition hover:bg-white/60"
            >
              <p className="text-[10px] font-medium text-swiss-ink3">主线打卡奖励</p>
              <p className="mt-0.5 flex items-baseline gap-1">
                <span className="font-mono text-[17px] font-bold text-swiss-red tnum">
                  +{rewardPreview.total}
                </span>
                <span className="font-mono text-[10px] text-swiss-ink3">PTS</span>
              </p>
            </button>
          </div>

          {/* Progress Bar + Weekly Rest Quick Strip */}
          <div className="border-t border-swiss-line px-4 pb-3.5 pt-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[10.5px]">
              <span className="font-semibold text-swiss-ink2">
                总通关率 <b className="font-mono text-swiss-ink">{overall.pct}%</b>
                <span className="mx-1.5 text-swiss-ink3">·</span>
                {lessonsUntilUnitReview === 0 ? (
                  <span className="font-semibold text-swiss-cobalt">单元复盘日已触发</span>
                ) : (
                  <span className="text-swiss-ink3">
                    距第 {Math.ceil(nextUnitEnd / 4)} 单元复盘（L{nextUnitEnd}后）还差{" "}
                    <b className="font-mono text-swiss-ink">{lessonsUntilUnitReview}</b> 课
                  </span>
                )}
              </span>
            </div>
            <div className="h-[6px] overflow-hidden rounded-full bg-swiss-ink/[0.08]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-swiss-red via-rose-500 to-orange-500 transition-all duration-700"
                style={{ width: `${Math.max(4, overall.pct)}%` }}
              />
            </div>

            {/* Weekly Self-Selected Rest Day Bar */}
            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-swiss-cobalt/15 bg-gradient-to-r from-blue-50/80 via-white/70 to-white/60 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <Coffee size={14} className="shrink-0 text-swiss-cobalt" />
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-bold text-swiss-ink">
                    {weeklyRestDate
                      ? `本周休息日：${formatShortDate(weeklyRestDate)}（周${weekdayShort(weeklyRestDate)}）`
                      : "本周可自主选 1 天免费休息日"}
                  </p>
                  <p className="text-[10px] text-swiss-ink3">
                    受护盾保护，不打断连续打卡 · 当前连击 {streak.current} 天
                  </p>
                </div>
              </div>
              <button
                onClick={onOpenWeeklyRest}
                className="shrink-0 rounded-lg bg-swiss-cobalt px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:opacity-90"
              >
                {weeklyRestDate ? "修改" : "去选择"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ===== 01 // TODAY'S MAIN QUEST ===== */}
      <section className="anim-enter-d2 px-4">
        <SectionHeader
          index="01"
          title="今日主线"
          sub={
            todayDone
              ? `今日已打卡 · 明日预告：${
                  tomorrowPlan.type === "unit-review"
                    ? tomorrowPlan.unitLabel
                    : tomorrowPlan.type === "rest"
                    ? tomorrowPlan.phaseLabel
                    : `${formatLessonShort(tomorrowPlan.lessonId)} ${tomorrowPlan.phaseLabel}`
                }`
              : isUnitReview
              ? "每 4 课自动触发 · 巩固整个单元的阅读、会话与语法"
              : isRestDay
              ? "主线已暂停顺延，安心休息不断卡"
              : `新标日 ${lesson?.level ?? "N5"} · 第 ${lesson?.unit ?? 1} 单元`
          }
          right={
            !isRestDay && !isUnitReview && !todayDone && (
              <button
                onClick={() => {
                  setEditWordCount(curLessonWordCount);
                  setShowAdjustModal(true);
                }}
                className="swiss-btn-ghost inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
              >
                <SlidersHorizontal size={12} />
                调整本课
              </button>
            )
          }
        />

        <div className="glass-panel rounded-[24px] p-4">
          {isRestDay ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SwissTag
                      tone={
                        todayPlan.restKind === "weekly"
                          ? "cobalt"
                          : todayPlan.restKind === "force-majeure"
                          ? "emerald"
                          : "amber"
                      }
                    >
                      <ShieldCheck size={11} />
                      {todayPlan.restKind === "weekly"
                        ? "每周自主休息日 · 不断卡"
                        : todayPlan.restKind === "redeemed"
                        ? "积分护盾休息 · 不断卡"
                        : todayPlan.restKind === "force-majeure"
                        ? "急事/不可抗力延后 · 免扣分"
                        : "顺延休息日"}
                    </SwissTag>
                  </div>
                  <h3 className="mt-2 text-[17px] font-bold tracking-tight text-swiss-ink">
                    今天好好充电，主线自动顺延至明日
                  </h3>
                  <p className="mt-1 text-[12px] leading-relaxed text-swiss-ink2">
                    你的连续打卡纪录（<b>{streak.current} 天</b>）正受护盾保护，不会清零。如果轻松有余力，也可以随手把下方 MOJiTest 或今日一课语法浏览顺手点亮拿积分。
                  </p>
                </div>
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-swiss-cobaltSoft text-swiss-cobalt">
                  <Coffee size={22} />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-swiss-line bg-white/70 px-3 py-2 text-[11.5px]">
                <span className="text-swiss-ink3">
                  明日恢复：<b className="text-swiss-ink">{formatLessonFull(tomorrowPlan.lessonId)}</b>{" "}
                  ({tomorrowPlan.phaseLabel})
                </span>
                {todayPlan.restKind === "weekly" && (
                  <button
                    onClick={onOpenWeeklyRest}
                    className="font-semibold text-swiss-cobalt hover:underline"
                  >
                    改期/取消
                  </button>
                )}
              </div>
            </div>
          ) : isUnitReview ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SwissTag tone="cobalt">每 4 课单元复盘日</SwissTag>
                    <SwissTag tone="red">通关 +15 PTS</SwissTag>
                    {todayDone && <SwissTag tone="emerald">今日已完成 ✓</SwissTag>}
                  </div>
                  <h3 className="mt-2 text-[17px] font-bold tracking-tight text-swiss-ink">
                    {todayPlan.unitLabel ?? formatUnitLabel(todayPlan.lessonId)}
                  </h3>
                  <p className="mt-1 text-[12px] text-swiss-ink2">
                    覆盖范围：第 {todayPlan.unitLessons?.[0]}–
                    {todayPlan.unitLessons?.[todayPlan.unitLessons.length - 1]} 课综合复盘（阅读文 · 场景对话 · 词语之泉 · 语法自测）
                  </p>
                </div>
                <ProgressRing
                  value={Math.round((doneTaskCount / Math.max(1, tasks.length)) * 100)}
                  color="#1D4ED8"
                >
                  <span className="font-mono text-[11px] font-bold text-swiss-ink tnum">
                    {doneTaskCount}/{tasks.length}
                  </span>
                </ProgressRing>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SwissTag tone="red">
                      {todayPlan.phaseLabel} · 第 {todayPlan.phaseIndex + 1}/{todayPlan.phaseTotal} 天
                    </SwissTag>
                    <SwissTag tone="ink">{formatLessonShort(todayPlan.lessonId)}</SwissTag>
                    {isUnitEndLesson(todayPlan.lessonId) && (
                      <SwissTag tone="cobalt">学完触发单元复盘</SwissTag>
                    )}
                    {todayDone && <SwissTag tone="emerald">今日已打卡 ✓</SwissTag>}
                  </div>
                  <h3 className="mt-2 text-[17px] font-bold leading-snug tracking-[-0.02em] text-swiss-ink">
                    {lesson?.title ?? `第 ${todayPlan.lessonId} 课`}
                  </h3>
                  <p className="mt-1 font-mono text-[11px] text-swiss-ink3">
                    共 {wordBatch.total} 词 ÷ {wordBatch.batches} 天 · 今日第 {wordBatch.batch} 批（第{" "}
                    {wordBatch.from}–{wordBatch.to} 词，共 {wordBatch.size} 词）
                  </p>
                </div>

                <ProgressRing
                  value={Math.round((doneTaskCount / Math.max(1, tasks.length)) * 100)}
                >
                  <span className="font-mono text-[11px] font-bold text-swiss-ink tnum">
                    {doneTaskCount}/{tasks.length}
                  </span>
                </ProgressRing>
              </div>

              {lesson && lesson.grammar.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {lesson.grammar.map((g, idx) => (
                    <span
                      key={idx}
                      className="rounded-lg border border-swiss-line bg-white/75 px-2 py-1 font-jp text-[11px] font-medium text-swiss-ink2"
                    >
                      {g}
                    </span>
                  ))}
                </div>
              )}

              {todayDone && (
                <div className="mt-3 flex items-center justify-between rounded-xl border border-swiss-emerald/25 bg-swiss-emeraldSoft px-3 py-2 text-[11.5px] text-swiss-ink">
                  <span className="flex items-center gap-1.5 font-semibold text-swiss-emerald">
                    <CheckCircle2 size={14} /> 今日主线已打卡（+{checkinRec?.pointsAwarded ?? 0} PTS）
                  </span>
                  <span className="flex items-center gap-1 font-medium text-swiss-ink2">
                    明日 <ArrowRight size={12} />{" "}
                    {tomorrowPlan.type === "unit-review"
                      ? `第${tomorrowPlan.unitIndex}单元复盘`
                      : tomorrowPlan.type === "rest"
                      ? "休息日"
                      : `L${tomorrowPlan.lessonId} ${tomorrowPlan.phaseLabel}`}
                  </span>
                </div>
              )}

              {lesson && lesson.vocab.length > 0 && (
                <div className="mt-3 border-t border-swiss-line pt-2.5">
                  <button
                    onClick={() => setShowVocab((v) => !v)}
                    className="flex w-full items-center justify-between text-[12px] font-semibold text-swiss-ink hover:text-swiss-red"
                  >
                    <span className="flex items-center gap-1.5">
                      <BookOpen size={14} className="text-swiss-red" />
                      本课词表 · 今日第 {wordBatch.batch} 批 {wordBatch.size} 词（含发音 & 自测遮罩）
                    </span>
                    {showVocab ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>
                  {showVocab && (
                    <VocabDrawer vocab={lesson.vocab} batch={wordBatch} defaultBatchOnly />
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ===== 02 // MOJITEST CROSS-STUDY + DAILY 1-LESSON EBBINGHAUS GRAMMAR ===== */}
      <section className="anim-enter-d2 px-4">
        <SectionHeader
          index="02"
          title="MOJiTest 交叉词库 · 每日一课语法"
          sub="与主线并行推进：MOJiTest 打卡领主力词库积分 · 每天直呈 1 课记忆曲线语法重点"
          right={
            <button
              onClick={() => setShowAlgoModal(true)}
              className="swiss-btn-ghost inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold"
            >
              <Info size={12} /> 规则说明
            </button>
          }
        />

        <div className="space-y-3">
          {/* Part A: MOJiTest Daily Dual Checkoff Card */}
          <div className="glass-panel rounded-[22px] p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="swiss-index text-swiss-cobalt">MOJITEST // 每日单词打卡</span>
              </div>
              <SwissTag tone={mojiCount === 2 ? "emerald" : "ink"}>
                {mojiCount === 2
                  ? `双修达成 +${MOJITEST_REVIEW_POINTS + MOJITEST_NEW_POINTS + MOJITEST_COMBO_BONUS} PTS`
                  : `双完成额外 +${MOJITEST_COMBO_BONUS} PTS`}
              </SwissTag>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {/* Review Toggle */}
              <button
                onClick={() => handleMojitestToggle("review")}
                className={`group flex flex-col justify-between rounded-2xl border p-3 text-left transition-all ${
                  mojiReviewDone
                    ? "border-swiss-emerald/35 bg-swiss-emeraldSoft shadow-sm"
                    : "border-swiss-line bg-white/75 hover:border-swiss-ink/30 hover:bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-md border transition ${
                      mojiReviewDone
                        ? "border-swiss-emerald bg-swiss-emerald text-white"
                        : "border-swiss-ink/25 bg-white"
                    }`}
                  >
                    {mojiReviewDone && <Check size={13} strokeWidth={3} />}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-swiss-emerald">
                    +{MOJITEST_REVIEW_POINTS} PTS
                  </span>
                </div>
                <div className="mt-2.5">
                  <p className="text-[13px] font-bold text-swiss-ink">MOJiTest 单词复习</p>
                  <p className="mt-0.5 text-[10.5px] text-swiss-ink3">
                    {mojiReviewDone ? "今日复习已打卡 ✓" : "完成今日 MOJi 复习任务"}
                  </p>
                </div>
              </button>

              {/* New Words Toggle */}
              <button
                onClick={() => handleMojitestToggle("new")}
                className={`group flex flex-col justify-between rounded-2xl border p-3 text-left transition-all ${
                  mojiNewDone
                    ? "border-swiss-cobalt/35 bg-swiss-cobaltSoft shadow-sm"
                    : "border-swiss-line bg-white/75 hover:border-swiss-ink/30 hover:bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-md border transition ${
                      mojiNewDone
                        ? "border-swiss-cobalt bg-swiss-cobalt text-white"
                        : "border-swiss-ink/25 bg-white"
                    }`}
                  >
                    {mojiNewDone && <Check size={13} strokeWidth={3} />}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-swiss-cobalt">
                    +{MOJITEST_NEW_POINTS} PTS
                  </span>
                </div>
                <div className="mt-2.5">
                  <p className="text-[13px] font-bold text-swiss-ink">MOJiTest 单词新学</p>
                  <p className="mt-0.5 text-[10.5px] text-swiss-ink3">
                    {mojiNewDone ? "今日新词已打卡 ✓" : "完成今日 MOJi 新学词组"}
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Part B: Single-Lesson Ebbinghaus Grammar Focus (DIRECTLY PRESENTED) */}
          <div className="glass-panel rounded-[22px] p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <SwissTag tone={grammarFocus.browsedToday ? "emerald" : "red"}>
                    <Layers size={10} /> 记忆曲线 · {grammarFocus.stageLabel}
                  </SwissTag>
                  <SwissTag tone="ink">每日 1 课语法直呈</SwissTag>
                  {grammarFocus.overdueDays > 0 && !grammarFocus.browsedToday && (
                    <SwissTag tone="amber">优先复习</SwissTag>
                  )}
                </div>
                <h3 className="mt-2 text-[15px] font-bold tracking-tight text-swiss-ink">
                  {formatLessonFull(grammarFocus.lessonId)}
                </h3>
                <p className="mt-0.5 text-[11px] text-swiss-ink3">
                  {stageDescription(grammarFocus.stageLabel) || "按艾宾浩斯遗忘曲线精选今日单课语法"}
                  {grammarFocus.queuedCount > 0 &&
                    ` · 其余 ${grammarFocus.queuedCount} 课已平滑排入后续天数`}
                </p>
              </div>
              <span className="shrink-0 rounded-lg border border-swiss-line bg-white/80 px-2 py-1 font-mono text-[10.5px] font-bold text-swiss-ink">
                +{DAILY_GRAMMAR_BROWSE_POINTS} PTS
              </span>
            </div>

            {/* Directly Rendered Core Grammar Points (No hidden accordion!) */}
            {grammarLesson && grammarLesson.grammar.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {grammarLesson.grammar.map((point, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2.5 rounded-xl border border-swiss-line bg-white/80 px-3 py-2.5"
                  >
                    <span className="mt-0.5 font-mono text-[10.5px] font-bold text-swiss-red">
                      0{idx + 1}
                    </span>
                    <p className="flex-1 font-jp text-[13px] font-semibold leading-snug text-swiss-ink">
                      {point}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Optional quick vocab peek for this grammar lesson */}
            {grammarLesson && grammarLesson.vocab.length > 0 && (
              <div className="mt-2.5">
                <button
                  onClick={() => setShowGrammarVocab((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-swiss-ink3 hover:text-swiss-ink"
                >
                  {showGrammarVocab ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  {showGrammarVocab
                    ? "收起本课参考词表"
                    : `顺便看一眼第 ${grammarLesson.id} 课词表（${grammarLesson.vocab.length} 词）`}
                </button>
                {showGrammarVocab && (
                  <VocabDrawer
                    vocab={grammarLesson.vocab}
                    defaultBatchOnly={false}
                    maxHeightClass="max-h-[220px]"
                  />
                )}
              </div>
            )}

            {/* Browse Complete Action Row */}
            <div className="mt-3.5 border-t border-swiss-line pt-3">
              {grammarFocus.browsedToday ? (
                <div className="flex items-center justify-between rounded-xl border border-swiss-emerald/25 bg-swiss-emeraldSoft px-3 py-2 text-[12px] font-semibold text-swiss-emerald">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 size={15} /> 今日语法重点已浏览完成
                  </span>
                  <span className="font-mono text-[11px]">+{DAILY_GRAMMAR_BROWSE_POINTS} PTS 已入账</span>
                </div>
              ) : (
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <button
                    onClick={() => handleGrammarBrowse("easy")}
                    className="swiss-btn-ink flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-bold"
                  >
                    <CheckCircle2 size={14} className="text-emerald-400" />
                    浏览完成 · 已记住 (+{DAILY_GRAMMAR_BROWSE_POINTS} PTS)
                  </button>
                  <button
                    onClick={() => handleGrammarBrowse("hard")}
                    className="swiss-btn-ghost rounded-xl px-3 py-2.5 text-[11.5px] font-semibold text-swiss-amber"
                  >
                    有点模糊 · 明日再推
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ===== 03 // FIVE-DIMENSION TASK CHECKLIST ===== */}
      {!isRestDay && (
        <section className="anim-enter-d3 px-4">
          <SectionHeader
            index="03"
            title="五维任务清单"
            sub={`全部勾选完成主线打卡额外奖 +5 PTS · 已完成 ${doneTaskCount}/${tasks.length}`}
            right={
              !todayDone && (
                <button
                  onClick={() => {
                    tasks.forEach((t) => state.setTaskDone(today, t.id, !allTasksDone));
                  }}
                  className="text-[11px] font-semibold text-swiss-ink2 hover:text-swiss-red"
                >
                  {allTasksDone ? "取消全选" : "一键全选"}
                </button>
              )
            }
          />

          <div className="glass-panel divide-y divide-swiss-line overflow-hidden rounded-[22px]">
            {tasks.map((task, idx) => {
              const checked = todayDone || checkedIds.includes(task.id);
              const Icon = DIM_ICONS[task.dim];
              return (
                <button
                  key={task.id}
                  onClick={() => state.toggleTask(task.id)}
                  disabled={todayDone}
                  className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition ${
                    checked ? "bg-white/55" : "hover:bg-white/80"
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-all ${
                      checked
                        ? "border-swiss-red bg-swiss-red text-white shadow-sm"
                        : "border-swiss-ink/25 bg-white"
                    }`}
                  >
                    {checked && <Check size={13} strokeWidth={3} />}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-semibold text-swiss-ink3">
                        0{idx + 1}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded bg-swiss-ink/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-swiss-ink2">
                        <Icon size={10} />
                        {task.dimLabel}
                      </span>
                      <span
                        className={`text-[13px] font-bold transition ${
                          checked ? "text-swiss-ink3 line-through" : "text-swiss-ink"
                        }`}
                      >
                        {task.title}
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-[11.5px] leading-relaxed ${
                        checked ? "text-swiss-ink3/70" : "text-swiss-ink2"
                      }`}
                    >
                      {task.detail}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* ===== 04 // QUICK MISTAKE CAPTURE ===== */}
      <section className="px-4">
        <SectionHeader index="04" title="快速记录错题" sub="学到卡壳的助词、变形或读音随手记下" />
        <div className="glass-panel rounded-[22px] p-3.5">
          <div className="flex flex-wrap gap-1.5">
            {MISTAKE_TYPES.map((t) => (
              <button
                key={t.key}
                onClick={() => setMType(t.key)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  mType === t.key
                    ? "bg-swiss-ink text-white"
                    : "border border-swiss-line bg-white/70 text-swiss-ink2 hover:bg-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="mt-2.5 space-y-2">
            <input
              value={mFront}
              onChange={(e) => setMFront(e.target.value)}
              placeholder="原句 / 易错点（如：部屋で猫がいます → 部屋に）"
              className="swiss-input w-full rounded-xl px-3 py-2 text-[12px]"
            />
            <div className="flex gap-2">
              <input
                value={mNote}
                onChange={(e) => setMNote(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddMistake()}
                placeholder="错因备注（可选）"
                className="swiss-input flex-1 rounded-xl px-3 py-2 text-[12px]"
              />
              <button
                onClick={handleAddMistake}
                disabled={!mFront.trim()}
                className="swiss-btn-ink inline-flex shrink-0 items-center gap-1 rounded-xl px-3.5 py-2 text-[12px] font-semibold disabled:opacity-40"
              >
                <Plus size={14} /> 存入
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ===== FLOATING GLASS CHECK-IN ACTION BAR ===== */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[78px] z-30 mx-auto w-full max-w-[560px] px-4 safe-b">
        <div className="glass-panel pointer-events-auto flex items-center gap-2 rounded-[20px] p-2 shadow-glass-lg">
          <button
            onClick={onOpenWeeklyRest}
            className="swiss-btn-ghost flex shrink-0 items-center gap-1.5 rounded-[14px] px-3 py-2.5 text-[11.5px] font-bold text-swiss-ink"
          >
            <Calendar size={14} className="text-swiss-cobalt" />
            <span>休息日</span>
          </button>

          {todayDone ? (
            <button
              onClick={onOpenPoints}
              className="flex flex-1 items-center justify-center gap-2 rounded-[14px] bg-swiss-emerald py-2.5 text-[13px] font-bold text-white shadow-sm transition hover:opacity-95"
            >
              <CheckCircle2 size={16} />
              今日已打卡 · 积分中心 ({state.points} PTS)
            </button>
          ) : isRestDay ? (
            <button
              onClick={onOpenPoints}
              className="flex flex-1 items-center justify-center gap-2 rounded-[14px] bg-swiss-cobalt py-2.5 text-[13px] font-bold text-white shadow-sm"
            >
              <ShieldCheck size={16} />
              今日休息中 · 连续打卡受保护
            </button>
          ) : (
            <button
              onClick={handleCheckIn}
              className="swiss-btn-primary flex flex-1 items-center justify-center gap-2 rounded-[14px] py-2.5 text-[13px] font-bold"
            >
              <Sparkles size={15} />
              <span>
                {allTasksDone
                  ? `完成今日主线打卡 (+${rewardPreview.total} PTS)`
                  : `直接打卡 (${doneTaskCount}/${tasks.length} · +${rewardPreview.total} PTS)`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* ===== MODAL: ADJUST CURRENT LESSON ===== */}
      <GlassModal
        open={showAdjustModal}
        onClose={() => setShowAdjustModal(false)}
        index={`LESSON ${todayPlan.lessonId}`}
        title={`调整本课 · ${formatLessonShort(todayPlan.lessonId)}`}
        subtitle="仅影响当前这一课，其余课程与每 4 课单元复盘日保持不变"
      >
        <div className="space-y-4">
          <div>
            <p className="text-[12px] font-bold text-swiss-ink">本课分配天数</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {([1, 2, 3] as const).map((d) => (
                <button
                  key={d}
                  onClick={() => {
                    state.setLessonDays(todayPlan.lessonId, d);
                    state.toast(`第 ${todayPlan.lessonId} 课已设为 ${d} 天`, "ok");
                  }}
                  className={`rounded-xl border py-3 text-center transition ${
                    curLessonDays === d
                      ? "border-swiss-red bg-swiss-redSoft font-bold text-swiss-red"
                      : "border-swiss-line bg-white/80 text-swiss-ink2"
                  }`}
                >
                  <span className="block font-mono text-[16px] font-bold">{d} 天</span>
                  <span className="text-[10px] opacity-75">
                    {d === 1 ? "Day A+B 合并" : d === 2 ? "Day A → B" : "Day A → B → C"}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[12px] font-bold text-swiss-ink">
              本课词量校准（当前默认 {lesson?.wordCount ?? 0} 词）
            </p>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={200}
                value={editWordCount}
                onChange={(e) => setEditWordCount(Number(e.target.value) || 1)}
                className="swiss-input w-28 rounded-xl px-3 py-2 font-mono text-[14px] font-bold"
              />
              <button
                onClick={() => {
                  state.setWordCount(todayPlan.lessonId, editWordCount);
                  state.toast(`第 ${todayPlan.lessonId} 课词量已更新为 ${editWordCount} 词`, "ok");
                  setShowAdjustModal(false);
                }}
                className="swiss-btn-ink flex-1 rounded-xl py-2 text-[12.5px] font-semibold"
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
        index="RULES // 交叉词库 + 单课语法"
        title="MOJiTest 交叉学习与记忆曲线说明"
      >
        <div className="space-y-2.5 text-[12px] leading-relaxed text-swiss-ink2">
          <p>
            <b>1. MOJiTest 每日词库双轨打卡（最高 +15 PTS/天）</b>：与《新标日》主线并行，每天在 MOJiTest 完成单词复习（+6 PTS）与新学（+6 PTS）后点亮对应卡片，两项都完成再奖 +3 PTS。
          </p>
          <p>
            <b>2. 艾宾浩斯每日单课语法直呈（+4 PTS/天）</b>：系统按{" "}
            <b className="font-mono text-swiss-ink">D1 → D2 → D4 → D7 → D15</b>{" "}
            记忆曲线每天只精选 <b>1 课</b>的核心语法直接呈现，避免多课堆叠造成负担；浏览完成点击即可领 +4 PTS 并推进周期。
          </p>
          <p className="rounded-xl border border-swiss-cobalt/20 bg-swiss-cobaltSoft p-2.5 text-[11.5px] text-swiss-ink">
            <b>3. 每 4 课单元复盘机制</b>：学完第 4、8、12、16…80 课最后一天打卡后，次日自动触发单元复盘日（通关奖 +15 PTS）。
          </p>
        </div>
      </GlassModal>
    </div>
  );
}
