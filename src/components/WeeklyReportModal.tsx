import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  Check,
  Flame,
  Gift,
  Heart,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import type { WeeklyReport } from "../types";
import { useN2Store } from "../store/useN2Store";
import {
  addDays,
  formatShortDate,
  getWeekKey,
  todayStr,
  weekdayShort,
} from "../engine/dates";
import { getProtectedRestSet } from "../engine/points";
import {
  generateWeeklyReport,
  getWeekDatesForKey,
  isWeekEligibleForReward,
} from "../engine/weeklyReport";
import { AnimatedNumber, GlassModal } from "./SwissUI";
import { burstFromEvent } from "./SparkBurst";

const GRADE_STYLE: Record<
  WeeklyReport["metrics"]["grade"],
  { pill: string; ring: string; label: string }
> = {
  S: {
    pill: "bg-gradient-to-r from-rose-500 to-amber-400 text-white shadow-sm",
    ring: "text-amber-300",
    label: "S · 满格巅峰",
  },
  A: {
    pill: "bg-gradient-to-r from-emerald-500 to-teal-400 text-white shadow-sm",
    ring: "text-emerald-300",
    label: "A · 稳健高质",
  },
  B: {
    pill: "bg-gradient-to-r from-blue-500 to-cyan-400 text-white shadow-sm",
    ring: "text-sky-300",
    label: "B · 在轨蓄力",
  },
  C: {
    pill: "bg-amber-500/90 text-white shadow-sm",
    ring: "text-amber-300",
    label: "C · 波动回血",
  },
  D: {
    pill: "bg-white/18 text-white/90",
    ring: "text-rose-300",
    label: "D · 亟待重启",
  },
};

export function WeeklyReportModal({
  open,
  onClose,
  initialWeekKey = null,
  onGoCoach,
}: {
  open: boolean;
  onClose: () => void;
  initialWeekKey?: string | null;
  onGoCoach?: () => void;
}) {
  const state = useN2Store();
  const today = todayStr();
  const currentWeekKey = getWeekKey(today);
  const prevWeekKey = getWeekKey(addDays(today, -7));

  const [selectedWeekKey, setSelectedWeekKey] = useState<string>(currentWeekKey);
  const [generating, setGenerating] = useState(false);
  const autoGenAttemptedRef = useRef<string | null>(null);

  const weekOptions = useMemo(() => {
    const keys = new Set<string>([currentWeekKey, prevWeekKey]);
    for (const r of state.weeklyReports ?? []) {
      keys.add(r.weekKey);
    }
    if (initialWeekKey) keys.add(initialWeekKey);
    return Array.from(keys)
      .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
      .slice(0, 8);
  }, [currentWeekKey, prevWeekKey, state.weeklyReports, initialWeekKey]);

  const activeReport = useMemo(
    () => (state.weeklyReports ?? []).find((r) => r.weekKey === selectedWeekKey) ?? null,
    [state.weeklyReports, selectedWeekKey]
  );

  // Choose initial week when modal opens
  useEffect(() => {
    if (!open) {
      autoGenAttemptedRef.current = null;
      return;
    }
    const unread = (useN2Store.getState().weeklyReports ?? []).find((r) => !r.read);
    const target = initialWeekKey ?? unread?.weekKey ?? currentWeekKey;
    setSelectedWeekKey(target);
  }, [open, initialWeekKey, currentWeekKey]);

  // Mark read when viewing a saved report
  useEffect(() => {
    if (!open || !activeReport || activeReport.read) return;
    useN2Store.getState().markWeeklyReportRead(activeReport.weekKey);
  }, [open, activeReport]);

  const handleGenerate = useCallback(
    async (
      weekKey: string,
      options: { showToast?: boolean; event?: React.MouseEvent<HTMLButtonElement> } = {}
    ) => {
      if (generating) return;
      setGenerating(true);
      try {
        const latest = useN2Store.getState();
        const nowStr = todayStr();
        const dates = getWeekDatesForKey(weekKey, nowStr);
        const asOfDate = dates[6] < nowStr ? dates[6] : nowStr;
        const generated = await generateWeeklyReport(latest, weekKey, {
          trigger: "manual",
          asOfDate,
        });
        const grantReward = isWeekEligibleForReward(weekKey, nowStr);
        const saved = useN2Store
          .getState()
          .saveWeeklyReport({ ...generated, read: true }, { grantReward });

        if (saved.pointsGranted > 0) {
          if (options.event) {
            burstFromEvent(options.event, { tone: "prism", count: 18, spread: 78 });
          }
          useN2Store
            .getState()
            .toast(`周报结算完成！获赠 AI 周报奖励 +${saved.pointsGranted} PTS`, "ok");
        } else if (options.showToast) {
          useN2Store
            .getState()
            .toast(
              saved.report.mode === "ai"
                ? "已用在线大模型刷新本周 AI 周报"
                : "已根据最新打卡与积分数据刷新周报",
              "ok"
            );
        }
      } finally {
        setGenerating(false);
      }
    },
    [generating]
  );

  // Auto-generate once when opening a week that doesn't have a saved report yet
  useEffect(() => {
    if (!open || activeReport || generating) return;
    if (autoGenAttemptedRef.current === selectedWeekKey) return;
    autoGenAttemptedRef.current = selectedWeekKey;
    void handleGenerate(selectedWeekKey, { showToast: false });
  }, [open, activeReport, generating, selectedWeekKey, handleGenerate]);

  const protectedSet = useMemo(() => getProtectedRestSet(state), [state]);
  const selectedDates = useMemo(
    () => activeReport?.metrics.dates ?? getWeekDatesForKey(selectedWeekKey, today),
    [activeReport, selectedWeekKey, today]
  );
  const eligibleForRewardNow = isWeekEligibleForReward(selectedWeekKey, today);

  const labelForWeek = (wk: string) => {
    if (wk === currentWeekKey) return "本周";
    if (wk === prevWeekKey) return "上周";
    return wk.slice(5);
  };

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      index={`AI WEEKLY REPORT // ${selectedWeekKey}`}
      title="AI 学习周报 · 复盘与激励"
      subtitle="综合积分与打卡深度自动分析 · 每周末自动推送并发放小额周奖"
    >
      {/* Week Switcher Pills */}
      <div className="no-scrollbar mb-4 flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {weekOptions.map((wk) => {
          const rep = (state.weeklyReports ?? []).find((r) => r.weekKey === wk);
          const active = wk === selectedWeekKey;
          return (
            <button
              key={wk}
              type="button"
              onClick={() => setSelectedWeekKey(wk)}
              className={`swiss-press relative inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] font-bold transition-all ${
                active
                  ? "bg-swiss-ink text-white shadow-glass-ink"
                  : "border border-white/90 bg-white/80 text-swiss-ink2 hover:bg-white"
              }`}
            >
              <span>{labelForWeek(wk)}</span>
              {rep && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[9.5px] ${
                    active ? "bg-white/18 text-white" : "bg-swiss-ink/[0.06] text-swiss-ink3"
                  }`}
                >
                  {rep.metrics.grade}
                </span>
              )}
              {rep && !rep.read && (
                <span className="h-1.5 w-1.5 rounded-full bg-swiss-red shadow-[0_0_6px_rgba(225,29,72,0.7)]" />
              )}
            </button>
          );
        })}
      </div>

      {generating && !activeReport ? (
        <div className="flex flex-col items-center justify-center rounded-[26px] border border-white/90 bg-white/80 py-14 text-center">
          <RefreshCw size={22} className="animate-spin text-swiss-red" />
          <p className="mt-3 text-[13.5px] font-bold text-swiss-ink">
            AI 私教正在细读你的打卡与积分轨迹…
          </p>
          <p className="mt-1 font-mono text-[10.5px] text-swiss-ink3">
            {state.settings.ai.apiKey.trim() ? "ONLINE LLM ANALYSIS" : "SMART PERSONA ENGINE"}
          </p>
        </div>
      ) : activeReport ? (
        <div className="space-y-4">
          {/* Dark Obsidian Hero Card */}
          <div className="liquid-card-ink relative overflow-hidden p-5">
            <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-gradient-to-br from-rose-500/35 via-indigo-500/25 to-transparent blur-2xl" />
            <div className="relative flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="swiss-index text-white/55">
                    {formatShortDate(activeReport.startDate)} – {formatShortDate(activeReport.endDate)}
                  </span>
                  <span className="rounded-full bg-white/12 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-white/80">
                    {activeReport.mode === "ai" ? "ONLINE AI" : "SMART COACH"}
                  </span>
                  {activeReport.trigger === "auto" && (
                    <span className="rounded-full bg-rose-500/25 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-rose-200">
                      周末自动推送
                    </span>
                  )}
                </div>
                <h4 className="mt-2.5 text-[16.5px] font-bold leading-snug tracking-[-0.02em] text-white">
                  {activeReport.headline}
                </h4>
              </div>

              <div className="shrink-0 text-right">
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-extrabold ${
                    GRADE_STYLE[activeReport.metrics.grade].pill
                  }`}
                >
                  {GRADE_STYLE[activeReport.metrics.grade].label}
                </span>
                <div className="mt-1.5 flex items-baseline justify-end gap-0.5 font-mono tnum">
                  <AnimatedNumber
                    value={activeReport.metrics.qualityScore}
                    className="text-[28px] font-extrabold leading-none text-white"
                  />
                  <span className="text-[10.5px] text-white/50">/100</span>
                </div>
              </div>
            </div>

            {/* Weekly Keywords */}
            <div className="relative mt-3.5 flex flex-wrap gap-1.5">
              {activeReport.keywords.map((kw, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  <span className="text-rose-400">#</span>
                  {kw}
                </span>
              ))}
            </div>

            {/* Reward Status Ribbon */}
            <div className="relative mt-4 rounded-[18px] border border-white/12 bg-white/[0.08] px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11.5px] font-bold text-white">
                  <Gift size={13} className="text-amber-300" />
                  {activeReport.rewardAwarded
                    ? activeReport.rewardPoints > 0
                      ? `本周周报奖励 +${activeReport.rewardPoints} PTS 已入账`
                      : "本周奖励 0 PTS · 下周重启再领"
                    : `周末结算预计奖励 +${activeReport.rewardPoints} PTS`}
                </span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[9.5px] font-bold ${
                    activeReport.rewardAwarded
                      ? activeReport.rewardPoints > 0
                        ? "bg-emerald-500/25 text-emerald-300"
                        : "bg-white/12 text-white/70"
                      : "bg-amber-400/25 text-amber-200"
                  }`}
                >
                  {activeReport.rewardAwarded
                    ? "SETTLED"
                    : eligibleForRewardNow
                    ? "可结算"
                    : "周中预览"}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-white/75">
                {activeReport.rewardReason}
              </p>
            </div>
          </div>

          {/* 7-Day Mon–Sun Micro Matrix */}
          <div className="rounded-[22px] border border-white/90 bg-white/80 p-3.5">
            <div className="mb-2 flex items-center justify-between px-0.5">
              <span className="swiss-index text-swiss-ink3">MON — SUN // 每日轨迹</span>
              <span className="font-mono text-[10px] text-swiss-ink3">
                蓝 MOJi · 绿 多邻国 · 紫 语法
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {selectedDates.map((d) => {
                const rec = state.checkins?.[d];
                const checked = !!rec?.completedAt;
                const taskCount = rec?.taskIds?.length ?? 0;
                const isRest = !checked && protectedSet.has(d);
                const isPostpone = !checked && !isRest && state.restDates.includes(d);
                const isFuture = d > today;
                const isMissed = !checked && !isRest && !isPostpone && d < today && d >= state.startDate;
                const hasMoji = !!(rec?.mojitestReviewDone || rec?.mojitestNewDone);
                const hasDuo = !!rec?.duolingoDone;
                const hasGrammar = !!rec?.grammarPointsAwarded;

                return (
                  <div
                    key={d}
                    className={`flex flex-col items-center rounded-[14px] border px-1 py-2 text-center ${
                      checked
                        ? "border-swiss-emerald/30 bg-swiss-emeraldSoft/85"
                        : isRest
                        ? "border-swiss-cobalt/25 bg-swiss-cobaltSoft/80"
                        : isPostpone
                        ? "border-swiss-amber/30 bg-swiss-amberSoft/80"
                        : isMissed
                        ? "border-swiss-red/25 bg-swiss-redSoft/75"
                        : "border-swiss-line bg-white/70 opacity-65"
                    }`}
                  >
                    <span className="font-mono text-[9.5px] font-semibold text-swiss-ink3">
                      {weekdayShort(d)}
                    </span>
                    <div className="mt-1 flex h-5 items-center justify-center">
                      {checked ? (
                        <span className="inline-flex items-center gap-0.5 font-mono text-[10.5px] font-extrabold text-swiss-emerald">
                          <Check size={10} strokeWidth={3} />
                          {taskCount}
                        </span>
                      ) : isRest ? (
                        <ShieldCheck size={12} className="text-swiss-cobalt" />
                      ) : isPostpone ? (
                        <span className="font-mono text-[9.5px] font-bold text-swiss-amber">延</span>
                      ) : isMissed ? (
                        <span className="font-mono text-[9.5px] font-bold text-swiss-red">漏</span>
                      ) : (
                        <span className="font-mono text-[10px] text-swiss-ink3/50">
                          {isFuture ? "·" : "—"}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center justify-center gap-0.5">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          hasMoji ? "bg-swiss-cobalt" : "bg-swiss-ink/[0.08]"
                        }`}
                      />
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          hasDuo ? "bg-swiss-emerald" : "bg-swiss-ink/[0.08]"
                        }`}
                      />
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          hasGrammar ? "bg-violet-500" : "bg-swiss-ink/[0.08]"
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4 Compact Telemetry Cards */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-[20px] border border-white/90 bg-white/80 p-3.5">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-swiss-ink3">
                <Flame size={11} className="text-swiss-red" />
                主线出勤
              </div>
              <p className="mt-1.5 font-mono text-[18px] font-extrabold leading-none text-swiss-ink tnum">
                {activeReport.metrics.checkinDays} 天
              </p>
              <p className="mt-1 text-[10.5px] text-swiss-ink3">
                均 {activeReport.metrics.avgTasksPerCheckin} 项/日 · 漏{" "}
                {activeReport.metrics.missedDays} 天
              </p>
            </div>

            <div className="rounded-[20px] border border-white/90 bg-white/80 p-3.5">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-swiss-ink3">
                <Award size={11} className="text-swiss-cobalt" />
                本周净积分
              </div>
              <p
                className={`mt-1.5 font-mono text-[18px] font-extrabold leading-none tnum ${
                  activeReport.metrics.pointsNet >= 0 ? "text-swiss-emerald" : "text-swiss-red"
                }`}
              >
                {activeReport.metrics.pointsNet >= 0
                  ? `+${activeReport.metrics.pointsNet}`
                  : activeReport.metrics.pointsNet}{" "}
                P
              </p>
              <p className="mt-1 text-[10.5px] text-swiss-ink3">
                赚 +{activeReport.metrics.pointsEarned} · 扣 -{activeReport.metrics.pointsPenalized}
              </p>
            </div>

            <div className="rounded-[20px] border border-white/90 bg-white/80 p-3.5">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-swiss-ink3">
                <Sparkles size={11} className="text-swiss-emerald" />
                拓展矩阵
              </div>
              <p className="mt-1.5 font-mono text-[13.5px] font-extrabold leading-tight text-swiss-ink tnum">
                MOJi {activeReport.metrics.mojiReviewDays}/{activeReport.metrics.mojiNewDays} · 多邻国{" "}
                {activeReport.metrics.duolingoDays}
              </p>
              <p className="mt-1 text-[10.5px] text-swiss-ink3">
                语法 {activeReport.metrics.grammarBrowseDays} 天 · 错题 +{activeReport.metrics.mistakesAdded}
              </p>
            </div>

            <div className="rounded-[20px] border border-white/90 bg-white/80 p-3.5">
              <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-swiss-ink3">
                <TrendingUp size={11} className="text-swiss-amber" />
                进度与余量
              </div>
              <p className="mt-1.5 font-mono text-[18px] font-extrabold leading-none text-swiss-ink tnum">
                +{activeReport.metrics.lessonsAdvanced} 课
              </p>
              <p className="mt-1 text-[10.5px] text-swiss-ink3">
                总 {activeReport.metrics.overallDone}/{activeReport.metrics.overallTotal} ·{" "}
                {activeReport.metrics.examSlackDays >= 0
                  ? `余 ${activeReport.metrics.examSlackDays}d`
                  : `缺 ${-activeReport.metrics.examSlackDays}d`}
              </p>
            </div>
          </div>

          {/* 4 Human Coach Evaluation Sections */}
          <div className="space-y-2.5">
            <div className="rounded-[20px] border border-white/90 bg-white/85 p-4">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold tracking-[0.08em] text-swiss-cobalt">
                <Target size={12} />
                01 · 进度评价
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-swiss-ink">
                {activeReport.progressReview}
              </p>
            </div>

            <div className="rounded-[20px] border border-white/90 bg-white/85 p-4">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold tracking-[0.08em] text-swiss-ink">
                <Sparkles size={12} className="text-swiss-red" />
                02 · 打卡质量诊断
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-swiss-ink">
                {activeReport.qualityReview}
              </p>
            </div>

            <div className="rounded-[20px] border border-swiss-emerald/25 bg-swiss-emeraldSoft/80 p-4">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold tracking-[0.08em] text-swiss-emerald">
                <Heart size={12} />
                03 · 本周亮点 · 给你鼓掌
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-swiss-ink">
                {activeReport.encouragement}
              </p>
            </div>

            <div className="rounded-[20px] border border-swiss-red/20 bg-swiss-redSoft/80 p-4">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold tracking-[0.08em] text-swiss-red">
                <AlertTriangle size={12} />
                04 · 下周敦促 · 行动建议
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-swiss-ink">
                {activeReport.nudge}
              </p>
            </div>
          </div>

          {/* Footer Action Row */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={generating}
              onClick={(e) => void handleGenerate(selectedWeekKey, { showToast: true, event: e })}
              className="swiss-btn-ghost flex flex-1 items-center justify-center gap-1.5 py-2.5 text-[12px] font-bold text-swiss-ink disabled:opacity-50"
            >
              <RefreshCw size={13} className={generating ? "animate-spin" : ""} />
              {generating
                ? "分析中…"
                : !activeReport.rewardAwarded && eligibleForRewardNow
                ? "立即结算周报并领奖"
                : "刷新最新分析"}
            </button>
            {onGoCoach && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoCoach();
                }}
                className="swiss-btn-ink flex flex-1 items-center justify-center gap-1.5 py-2.5 text-[12px] font-bold"
              >
                <MessageSquare size={13} />
                和私教聊聊
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-[24px] border border-white/90 bg-white/80 p-6 text-center">
          <p className="text-[13.5px] font-bold text-swiss-ink">该周尚未生成周报</p>
          <p className="mt-1 text-[11.5px] text-swiss-ink3">
            点击下方按钮，AI 私教将立刻分析该周打卡与积分表现。
          </p>
          <button
            type="button"
            onClick={(e) => void handleGenerate(selectedWeekKey, { showToast: true, event: e })}
            className="swiss-btn-primary mt-4 inline-flex items-center gap-1.5 px-5 py-2.5 text-[12.5px] font-bold"
          >
            <Sparkles size={14} />
            立即生成 {selectedWeekKey} 周报
          </button>
        </div>
      )}
    </GlassModal>
  );
}
