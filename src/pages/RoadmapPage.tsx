import { useMemo, useState } from "react";
import {
  CalendarPlus,
  CheckCircle2,
  Coffee,
  Download,
  Flag,
  Layers,
  Play,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { useN2Store } from "../store/useN2Store";
import {
  LESSONS,
  UNITS,
  formatLessonFull,
  formatLessonShort,
  getLesson,
} from "../engine/curriculum";
import { formatShortDate, todayStr, weekdayCn } from "../engine/dates";
import { exportScheduleIcs } from "../engine/export";
import {
  generateSchedule,
  getBookProgress,
  getLessonDays,
  getLessonWordCount,
} from "../engine/scheduler";
import { GlassModal, SectionHeader, SwissTag } from "../components/SwissUI";
import { VocabDrawer } from "../components/VocabDrawer";

export function RoadmapPage({ onOpenWeeklyRest }: { onOpenWeeklyRest: () => void }) {
  const state = useN2Store();
  const [view, setView] = useState<"plan" | "map">("plan");
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(null);

  const today = todayStr();
  const plan14 = useMemo(() => generateSchedule(state, today, 16), [state, today]);
  const bookProgress = useMemo(() => getBookProgress(state), [state]);
  const selectedLesson = selectedLessonId ? getLesson(selectedLessonId) : undefined;

  return (
    <div className="space-y-4 px-4 pb-[112px] pt-5">
      <SectionHeader
        index="GRID // 路线图"
        title="备考排期与 80 课全景"
        sub="每 4 课（4、8、12、16…）自动插入 1 天单元复盘日"
        right={
          <div className="inline-flex rounded-xl border border-swiss-line bg-white/75 p-0.5 text-[11px] font-semibold">
            <button
              onClick={() => setView("plan")}
              className={`rounded-lg px-2.5 py-1 transition ${
                view === "plan" ? "bg-swiss-ink text-white shadow-sm" : "text-swiss-ink3"
              }`}
            >
              16天排期
            </button>
            <button
              onClick={() => setView("map")}
              className={`rounded-lg px-2.5 py-1 transition ${
                view === "map" ? "bg-swiss-ink text-white shadow-sm" : "text-swiss-ink3"
              }`}
            >
              80课全景
            </button>
          </div>
        }
      />

      {view === "plan" ? (
        <div className="space-y-3">
          {/* Action Strip: ICS export + Weekly rest quick trigger */}
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onOpenWeeklyRest}
              className="glass-panel flex items-center justify-center gap-1.5 rounded-2xl py-2.5 text-[12px] font-bold text-swiss-cobalt hover:bg-white"
            >
              <Coffee size={14} />
              设置本周休息日
            </button>
            <button
              onClick={() => {
                exportScheduleIcs(state, 16);
                state.toast("已导出未来 16 天日历 (.ics)", "ok");
              }}
              className="glass-panel flex items-center justify-center gap-1.5 rounded-2xl py-2.5 text-[12px] font-bold text-swiss-ink hover:bg-white"
            >
              <Download size={14} />
              导出日历 (.ics)
            </button>
          </div>

          {/* 16-Day Rolling Timeline */}
          <div className="glass-panel divide-y divide-swiss-line overflow-hidden rounded-[24px]">
            {plan14.map((day) => {
              const lesson = getLesson(day.lessonId);
              const isUnit = day.type === "unit-review";
              const isRest = day.type === "rest";
              const isCustom = day.type === "custom";
              return (
                <div
                  key={day.date}
                  onClick={() => !isRest && setSelectedLessonId(day.lessonId)}
                  className={`flex items-start gap-3 px-4 py-3 transition ${
                    day.isToday
                      ? "bg-gradient-to-r from-swiss-redSoft/55 to-transparent"
                      : isUnit
                      ? "bg-gradient-to-r from-swiss-cobaltSoft/65 to-transparent"
                      : isRest
                      ? "bg-white/40"
                      : "hover:bg-white/75"
                  } ${!isRest ? "cursor-pointer" : ""}`}
                >
                  {/* Date Column */}
                  <div className="w-12 shrink-0 pt-0.5">
                    <p className="font-mono text-[13px] font-bold text-swiss-ink tnum">
                      {formatShortDate(day.date)}
                    </p>
                    <p className="text-[10px] font-medium text-swiss-ink3">
                      {day.isToday ? (
                        <span className="font-bold text-swiss-red">今天</span>
                      ) : (
                        weekdayCn(day.date)
                      )}
                    </p>
                  </div>

                  {/* Dot Indicator */}
                  <div className="mt-1.5 flex flex-col items-center">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        day.completedToday
                          ? "bg-swiss-emerald"
                          : isUnit
                          ? "bg-swiss-cobalt ring-4 ring-swiss-cobalt/15"
                          : isRest
                          ? "bg-amber-500"
                          : day.isToday
                          ? "bg-swiss-red ring-4 ring-swiss-red/15"
                          : "bg-swiss-ink/30"
                      }`}
                    />
                  </div>

                  {/* Content Column */}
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
                              : "amber"
                          }
                        >
                          <ShieldCheck size={10} /> {day.phaseLabel}
                        </SwissTag>
                      ) : isCustom ? (
                        <SwissTag tone="amber">专项加塞</SwissTag>
                      ) : (
                        <SwissTag tone={day.isToday ? "red" : "ink"}>{day.phaseLabel}</SwissTag>
                      )}

                      {day.completedToday && <SwissTag tone="emerald">已打卡 ✓</SwissTag>}
                    </div>

                    <p className="mt-1 text-[13px] font-bold text-swiss-ink">
                      {isUnit
                        ? `${day.unitLabel}（第 ${day.unitLessons?.[0]}–${day.unitLessons?.[day.unitLessons.length - 1]} 课）`
                        : isRest
                        ? "主线顺延休息 · 连续打卡受护盾保护"
                        : isCustom
                        ? day.customTask?.title
                        : `${formatLessonShort(day.lessonId)}《${lesson?.title ?? ""}》`}
                    </p>

                    {day.reviewLessons.length > 0 && (
                      <p className="mt-1 text-[10.5px] text-swiss-ink3">
                        艾宾浩斯复习：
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
        </div>
      ) : (
        <div className="space-y-4">
          {/* 4-Book Progress Overview */}
          <div className="grid grid-cols-2 gap-2">
            {bookProgress.map((b) => (
              <div
                key={b.book}
                className={`glass-panel rounded-2xl p-3 ${
                  b.active ? "ring-1 ring-swiss-red/40" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <SwissTag tone={b.active ? "red" : "ink"}>{b.level}</SwissTag>
                  <span className="font-mono text-[11px] font-bold text-swiss-ink tnum">
                    {b.done}/{b.total}
                  </span>
                </div>
                <p className="mt-1.5 text-[12.5px] font-bold text-swiss-ink">{b.book}</p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-swiss-ink/[0.08]">
                  <div
                    className="h-full rounded-full bg-swiss-ink"
                    style={{ width: `${b.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* 20 Units × 4 Lessons Swiss Matrix */}
          <div className="space-y-3">
            {UNITS.map((unit) => {
              const [start, end] = unit.lessons;
              const unitLessons = LESSONS.filter((l) => l.id >= start && l.id <= end);
              const unitDone = (state.completedUnitReviews ?? []).includes(end);
              const isCurrentReview =
                state.dayPhase === "Review Day" && state.currentLesson === end;

              return (
                <div key={unit.index} className="glass-panel rounded-[22px] p-3.5">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="swiss-index text-swiss-ink3">
                        UNIT {String(unit.index).padStart(2, "0")} · {unit.book}
                      </span>
                      <h3 className="text-[13px] font-bold text-swiss-ink">「{unit.name}」</h3>
                    </div>

                    {/* Unit Review Checkpoint Pill */}
                    <button
                      onClick={() => {
                        state.triggerUnitReview(end);
                        state.toast(`已切入第 ${unit.index} 单元复盘日（第 ${start}–${end} 课）`, "info");
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-bold transition ${
                        isCurrentReview
                          ? "bg-swiss-cobalt text-white shadow-sm"
                          : unitDone
                          ? "bg-swiss-emeraldSoft text-swiss-emerald"
                          : "border border-swiss-cobalt/25 bg-swiss-cobaltSoft/60 text-swiss-cobalt hover:bg-swiss-cobalt hover:text-white"
                      }`}
                    >
                      {unitDone ? <CheckCircle2 size={11} /> : <Layers size={11} />}
                      {isCurrentReview
                        ? "复盘中"
                        : unitDone
                        ? `L${end} 单元已复盘`
                        : `L${end} 后单元复盘`}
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
                          onClick={() => setSelectedLessonId(l.id)}
                          className={`relative rounded-xl border p-2 text-left transition ${
                            isCur
                              ? "border-swiss-red bg-swiss-red text-white shadow-md"
                              : isDone
                              ? "border-swiss-emerald/25 bg-swiss-emeraldSoft/55 text-swiss-ink"
                              : "border-swiss-line bg-white/75 text-swiss-ink2 hover:border-swiss-ink/30"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px] font-bold tnum">L{l.id}</span>
                            {l.milestone && (
                              <Flag
                                size={10}
                                className={isCur ? "text-white" : "text-swiss-red"}
                              />
                            )}
                          </div>
                          <p
                            className={`mt-1 line-clamp-2 text-[10px] leading-tight ${
                              isCur ? "text-white/90" : "text-swiss-ink2"
                            }`}
                          >
                            {l.title}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Lesson Detail Sheet */}
      <GlassModal
        open={!!selectedLesson}
        onClose={() => setSelectedLessonId(null)}
        index={selectedLesson ? `${selectedLesson.level} · LESSON ${selectedLesson.id}` : ""}
        title={selectedLesson ? formatLessonFull(selectedLesson.id) : ""}
        subtitle={
          selectedLesson
            ? `词量 ${getLessonWordCount(state, selectedLesson.id)} 词 · 当前排期 ${getLessonDays(
                state,
                selectedLesson.id
              )} 天`
            : ""
        }
      >
        {selectedLesson && (
          <div className="space-y-3.5">
            <div className="flex flex-wrap gap-1.5">
              {selectedLesson.grammar.map((g, i) => (
                <span
                  key={i}
                  className="rounded-lg border border-swiss-line bg-white/80 px-2.5 py-1 font-jp text-[11.5px] font-medium text-swiss-ink"
                >
                  {g}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  state.jumpToLesson(selectedLesson.id, "Day A");
                  state.toast(`已将学习主线切换至第 ${selectedLesson.id} 课 Day A`, "ok");
                  setSelectedLessonId(null);
                }}
                className="swiss-btn-primary flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-bold"
              >
                <Play size={13} />
                从这课开始学
              </button>
              <button
                onClick={() => {
                  state.applyAIPatch({ resetReviewForLesson: selectedLesson.id });
                  state.toast(`已重置第 ${selectedLesson.id} 课的艾宾浩斯复习周期`, "info");
                }}
                className="swiss-btn-ghost flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-semibold"
              >
                <RotateCcw size={13} />
                重置复习卡
              </button>
            </div>

            {selectedLesson.id % 4 === 0 && (
              <button
                onClick={() => {
                  state.triggerUnitReview(selectedLesson.id);
                  state.toast(`已立即进入第 ${selectedLesson.unit} 单元复盘日`, "ok");
                  setSelectedLessonId(null);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-swiss-cobalt/30 bg-swiss-cobaltSoft py-2.5 text-[12px] font-bold text-swiss-cobalt"
              >
                <CalendarPlus size={14} />
                立即开始本单元（第 {selectedLesson.unit} 单元）复盘日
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
