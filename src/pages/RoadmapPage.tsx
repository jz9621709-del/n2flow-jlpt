import { useMemo, useState } from "react";
import {
  CalendarPlus,
  Check,
  Coffee,
  Download,
  Flag,
  Layers,
  Play,
  RotateCcw,
} from "lucide-react";
import { useN2Store } from "../store/useN2Store";
import {
  LESSONS,
  UNITS,
  formatLessonFull,
  formatLessonShort,
  getLesson,
} from "../engine/curriculum";
import { formatShortDate, todayStr, weekdayShort } from "../engine/dates";
import { exportScheduleIcs } from "../engine/export";
import {
  generateSchedule,
  getBookProgress,
  getLessonDays,
  getLessonWordCount,
  getWordBatch,
} from "../engine/scheduler";
import {
  GlassModal,
  LiquidCard,
  SectionHeader,
  SwissSegmented,
  SwissTag,
} from "../components/SwissUI";
import { VocabDrawer } from "../components/VocabDrawer";

const START_PHASE_OPTIONS: Array<{
  phase: "Day A" | "Day B" | "Day C";
  short: string;
  desc: string;
  minDays: 1 | 2 | 3;
}> = [
  { phase: "Day A", short: "Day A", desc: "第 1 天", minDays: 1 },
  { phase: "Day B", short: "Day B", desc: "第 2 天", minDays: 2 },
  { phase: "Day C", short: "Day C", desc: "第 3 天", minDays: 3 },
];

export function RoadmapPage({ onOpenWeeklyRest }: { onOpenWeeklyRest: () => void }) {
  const state = useN2Store();
  const [view, setView] = useState<"plan" | "map">("plan");
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(null);
  const [startPhase, setStartPhase] = useState<"Day A" | "Day B" | "Day C">("Day A");

  const openLessonModal = (lessonId: number) => {
    setSelectedLessonId(lessonId);
    if (
      lessonId === state.currentLesson &&
      (state.dayPhase === "Day A" || state.dayPhase === "Day B" || state.dayPhase === "Day C")
    ) {
      setStartPhase(state.dayPhase);
    } else {
      setStartPhase("Day A");
    }
  };

  const today = todayStr();
  const plan16 = useMemo(() => generateSchedule(state, today, 16), [state, today]);
  const bookProgress = useMemo(() => getBookProgress(state), [state]);
  const selectedLesson = selectedLessonId ? getLesson(selectedLessonId) : undefined;

  return (
    <div className="space-y-4 px-4 pb-[108px] pt-4">
      <SectionHeader
        index="03"
        title="路线图"
        right={
          <SwissSegmented
            value={view}
            onChange={setView}
            options={[
              { key: "plan", label: "16天排期" },
              { key: "map", label: "80课全景" },
            ]}
          />
        }
      />

      {view === "plan" ? (
        <div className="space-y-3.5">
          {/* Action Pills */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onOpenWeeklyRest}
              className="liquid-pill flex items-center justify-center gap-1.5 rounded-[20px] py-3 text-[12px] font-bold text-swiss-cobalt"
            >
              <Coffee size={14} />
              每周休息日
            </button>
            <button
              type="button"
              onClick={() => {
                exportScheduleIcs(state, 16);
                state.toast("已导出未来 16 天日历 (.ics)", "ok");
              }}
              className="liquid-pill flex items-center justify-center gap-1.5 rounded-[20px] py-3 text-[12px] font-bold text-swiss-ink"
            >
              <Download size={14} />
              导出日历 (.ics)
            </button>
          </div>

          {/* 16-Day Rolling Liquid Glass Timeline */}
          <LiquidCard>
            <div className="divide-y divide-swiss-line">
              {plan16.map((day) => {
                const lesson = getLesson(day.lessonId);
                const isUnit = day.type === "unit-review";
                const isRest = day.type === "rest";
                const isCustom = day.type === "custom";
                return (
                  <div
                    key={day.date}
                    onClick={() => !isRest && openLessonModal(day.lessonId)}
                    className={`swiss-row-interactive flex items-start gap-3.5 px-4 py-3.5 ${
                      day.isToday
                        ? "bg-gradient-to-r from-swiss-redSoft/65 to-transparent"
                        : isUnit
                        ? "bg-gradient-to-r from-swiss-cobaltSoft/65 to-transparent"
                        : isRest
                        ? "bg-white/30"
                        : ""
                    } ${!isRest ? "cursor-pointer" : ""}`}
                  >
                    {/* Date */}
                    <div className="w-11 shrink-0 pt-0.5 font-mono">
                      <p
                        className={`text-[13px] font-bold leading-none tnum ${
                          day.isToday ? "text-swiss-red" : "text-swiss-ink"
                        }`}
                      >
                        {formatShortDate(day.date)}
                      </p>
                      <p className="mt-1 text-[10px] text-swiss-ink3">
                        {day.isToday ? "TODAY" : `周${weekdayShort(day.date)}`}
                      </p>
                    </div>

                    {/* Glowing Dot Indicator */}
                    <div className="mt-1.5 shrink-0">
                      <span
                        className={`block h-2.5 w-2.5 rounded-full ${
                          day.completedToday
                            ? "bg-swiss-emerald shadow-[0_0_8px_rgba(5,150,105,0.45)]"
                            : isUnit
                            ? "bg-swiss-cobalt ring-4 ring-swiss-cobalt/15"
                            : isRest
                            ? "bg-swiss-amber/75"
                            : day.isToday
                            ? "bg-swiss-red ring-4 ring-swiss-red/15"
                            : "bg-swiss-ink/25"
                        }`}
                      />
                    </div>

                    {/* Content */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isUnit ? (
                          <SwissTag tone="cobalt">
                            <Layers size={10} /> {day.phaseLabel}
                          </SwissTag>
                        ) : isRest ? (
                          <SwissTag
                            tone={
                              day.restKind === "weekly"
                                ? "cobalt"
                                : day.restKind === "force-majeure"
                                ? "emerald"
                                : day.restKind === "postpone"
                                ? "red"
                                : "amber"
                            }
                          >
                            {day.restKind === "weekly"
                              ? "自主休息"
                              : day.restKind === "force-majeure"
                              ? "急事调期"
                              : day.restKind === "postpone"
                              ? "顺延 · 断卡"
                              : "护盾休假"}
                          </SwissTag>
                        ) : isCustom ? (
                          <SwissTag tone="amber">专项</SwissTag>
                        ) : (
                          <SwissTag tone={day.isToday ? "red" : "ink"}>{day.phaseLabel}</SwissTag>
                        )}

                        {day.completedToday && <SwissTag tone="emerald">已打卡</SwissTag>}
                      </div>

                      <p className="mt-1.5 text-[13.5px] font-bold tracking-[-0.015em] text-swiss-ink">
                        {isUnit
                          ? `${day.unitLabel}（L${day.unitLessons?.[0]}–L${day.unitLessons?.[day.unitLessons.length - 1]}）`
                          : isRest
                          ? day.restKind === "postpone"
                            ? "主线顺延 · 中断打卡"
                            : "主线顺延 · 护盾保护"
                          : isCustom
                          ? day.customTask?.title
                          : `L${day.lessonId} · ${lesson?.title ?? formatLessonShort(day.lessonId)}`}
                      </p>

                      {day.reviewLessons.length > 0 && (
                        <p className="mt-1 font-mono text-[10px] text-swiss-ink3">
                          SRS{" "}
                          {day.reviewLessons
                            .map((r) => `L${r.lessonId}(${r.stageLabel})`)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </LiquidCard>
        </div>
      ) : (
        <div className="space-y-4">
          {/* 4-Book Rounded Progress Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            {bookProgress.map((b) => (
              <LiquidCard
                key={b.book}
                className={`!rounded-[22px] p-3.5 ${
                  b.active ? "!border-swiss-red/35 ring-1 ring-swiss-red/15" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <SwissTag tone={b.active ? "red" : "ink"}>{b.level}</SwissTag>
                  <span className="font-mono text-[11px] font-bold text-swiss-ink tnum">
                    {b.done}/{b.total}
                  </span>
                </div>
                <p className="mt-2 text-[14px] font-bold text-swiss-ink">{b.book}</p>
                <div className="mt-2.5 h-[5px] overflow-hidden rounded-full bg-swiss-ink/[0.07]">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      b.active ? "liquid-progress-fill" : "bg-swiss-ink"
                    }`}
                    style={{ width: `${b.pct}%` }}
                  />
                </div>
              </LiquidCard>
            ))}
          </div>

          {/* 20 Units × 4 Lessons Liquid Glass Matrix */}
          <div className="space-y-3">
            {UNITS.map((unit) => {
              const [start, end] = unit.lessons;
              const unitLessons = LESSONS.filter((l) => l.id >= start && l.id <= end);
              const unitDone = (state.completedUnitReviews ?? []).includes(end);
              const isCurrentReview =
                state.dayPhase === "Review Day" && state.currentLesson === end;

              return (
                <LiquidCard key={unit.index} className="!rounded-[24px] p-3.5">
                  <div className="mb-2.5 flex items-center justify-between gap-2 px-0.5">
                    <div className="min-w-0">
                      <span className="font-mono text-[9.5px] font-bold tracking-[0.12em] text-swiss-ink3">
                        UNIT {String(unit.index).padStart(2, "0")} · {unit.book}
                      </span>
                      <h3 className="truncate text-[13.5px] font-bold text-swiss-ink">
                        {unit.name}
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        state.triggerUnitReview(end);
                        state.toast(`已切入第 ${unit.index} 单元复盘日（L${start}–L${end}）`, "info");
                      }}
                      className={`swiss-press inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 font-mono text-[10px] font-bold transition-all ${
                        isCurrentReview
                          ? "bg-swiss-cobalt text-white shadow-sm"
                          : unitDone
                          ? "bg-swiss-emeraldSoft text-swiss-emerald"
                          : "bg-swiss-cobaltSoft text-swiss-cobalt hover:bg-swiss-cobalt hover:text-white"
                      }`}
                    >
                      {unitDone ? <Check size={10} /> : <Layers size={10} />}
                      {isCurrentReview ? "复盘中" : unitDone ? "已复盘" : "单元复盘"}
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {unitLessons.map((l) => {
                      const prog = state.lessons[l.id];
                      const isCur = state.currentLesson === l.id && state.dayPhase !== "Review Day";
                      const isDone = prog?.status === "completed";
                      return (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => openLessonModal(l.id)}
                          className={`swiss-press relative flex flex-col justify-between rounded-[16px] border p-2.5 text-left transition-all ${
                            isCur
                              ? "border-swiss-red bg-gradient-to-br from-rose-500 to-swiss-red text-white shadow-glass-red"
                              : isDone
                              ? "border-swiss-emerald/20 bg-swiss-emeraldSoft/70 text-swiss-ink hover:bg-swiss-emeraldSoft"
                              : "border-white/90 bg-white/75 text-swiss-ink2 hover:bg-white"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px] font-bold tnum">L{l.id}</span>
                            {l.milestone ? (
                              <Flag size={9} className={isCur ? "text-white" : "text-swiss-red"} />
                            ) : isDone ? (
                              <Check size={10} className="text-swiss-emerald" />
                            ) : null}
                          </div>
                          <p
                            className={`mt-1.5 line-clamp-2 text-[10px] leading-tight ${
                              isCur ? "text-white/90" : "text-swiss-ink2"
                            }`}
                          >
                            {l.title}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </LiquidCard>
              );
            })}
          </div>
        </div>
      )}

      {/* Lesson Detail Sheet */}
      <GlassModal
        open={!!selectedLesson}
        onClose={() => setSelectedLessonId(null)}
        index={selectedLesson ? `${selectedLesson.level} // L${selectedLesson.id}` : ""}
        title={selectedLesson ? formatLessonFull(selectedLesson.id) : ""}
        subtitle={
          selectedLesson
            ? `${getLessonWordCount(state, selectedLesson.id)} 词 · ${getLessonDays(
                state,
                selectedLesson.id
              )} 天排期`
            : ""
        }
      >
        {selectedLesson && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {selectedLesson.grammar.map((g, i) => (
                <span
                  key={i}
                  className="rounded-full border border-white/95 bg-white/85 px-3 py-1 font-jp text-[12px] font-medium text-swiss-ink shadow-sm"
                >
                  {g}
                </span>
              ))}
            </div>

            {(() => {
              const curLessonDays = getLessonDays(state, selectedLesson.id);
              const selectedOpt =
                START_PHASE_OPTIONS.find((o) => o.phase === startPhase) ?? START_PHASE_OPTIONS[0];
              const effectiveTotalDays = Math.max(curLessonDays, selectedOpt.minDays) as 1 | 2 | 3;
              const phaseIdx = selectedOpt.minDays - 1;
              const batch = getWordBatch(state, selectedLesson.id, phaseIdx, effectiveTotalDays);
              const willExpandDays = effectiveTotalDays > curLessonDays;

              return (
                <div className="space-y-2.5">
                  <div className="rounded-[20px] border border-white/90 bg-white/80 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10.5px] font-bold tracking-[0.1em] text-swiss-ink3">
                        选择起始天（A / B / C）
                      </span>
                      <span className="font-mono text-[10px] font-semibold text-swiss-ink2 tnum">
                        词批 {batch.from}–{batch.to}（{batch.size} 词）
                      </span>
                    </div>
                    <div className="mt-2.5 grid grid-cols-3 gap-2">
                      {START_PHASE_OPTIONS.map((opt) => {
                        const active = startPhase === opt.phase;
                        return (
                          <button
                            key={opt.phase}
                            type="button"
                            onClick={() => setStartPhase(opt.phase)}
                            className={`swiss-press rounded-[15px] border py-2 text-center transition-all ${
                              active
                                ? "border-swiss-red bg-swiss-red text-white shadow-glass-red"
                                : "border-white/95 bg-white/90 text-swiss-ink2 hover:bg-white"
                            }`}
                          >
                            <span className="block font-mono text-[12.5px] font-bold">
                              {opt.short}
                            </span>
                            <span className="mt-0.5 block font-mono text-[9.5px] opacity-75">
                              {opt.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {willExpandDays && (
                      <p className="mt-2 font-mono text-[10.5px] text-swiss-cobalt">
                        当前本课为 {curLessonDays} 天排期，切换至 {startPhase} 将自动扩展为{" "}
                        {effectiveTotalDays} 天。
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        state.jumpToLesson(selectedLesson.id, startPhase);
                        state.toast(
                          willExpandDays
                            ? `已切换至第 ${selectedLesson.id} 课 ${startPhase}（本课排期已同步为 ${effectiveTotalDays} 天）`
                            : `已切换至第 ${selectedLesson.id} 课 ${startPhase}`,
                          "ok"
                        );
                        setSelectedLessonId(null);
                      }}
                      className="swiss-btn-primary flex items-center justify-center gap-1.5 py-2.5 text-[12px] font-bold"
                    >
                      <Play size={12} />
                      从 {startPhase} 开始
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        state.applyAIPatch({ resetReviewForLesson: selectedLesson.id });
                        state.toast(`已重置第 ${selectedLesson.id} 课复习周期`, "info");
                      }}
                      className="swiss-btn-ghost flex items-center justify-center gap-1.5 py-2.5 text-[12px] font-semibold"
                    >
                      <RotateCcw size={12} />
                      重置复习卡
                    </button>
                  </div>
                </div>
              );
            })()}

            {selectedLesson.id % 4 === 0 && (
              <button
                type="button"
                onClick={() => {
                  state.triggerUnitReview(selectedLesson.id);
                  state.toast(`已立即进入第 ${selectedLesson.unit} 单元复盘日`, "ok");
                  setSelectedLessonId(null);
                }}
                className="swiss-press flex w-full items-center justify-center gap-1.5 rounded-[16px] bg-swiss-cobaltSoft py-2.5 text-[12px] font-bold text-swiss-cobalt hover:bg-swiss-cobalt hover:text-white"
              >
                <CalendarPlus size={13} />
                进入第 {selectedLesson.unit} 单元复盘日
              </button>
            )}

            <VocabDrawer
              vocab={selectedLesson.vocab}
              defaultBatchOnly={false}
              maxHeightClass="max-h-[300px]"
            />
          </div>
        )}
      </GlassModal>
    </div>
  );
}
