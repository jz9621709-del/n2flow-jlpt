import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Flame, ShieldCheck } from "lucide-react";
import { useN2Store } from "../store/useN2Store";
import { useCloudStore } from "../store/useCloudStore";
import { formatLessonShort, getLesson } from "../engine/curriculum";
import { formatShortDate, parseDate, todayStr, weekdayCn } from "../engine/dates";
import { calcStreak } from "../engine/points";
import {
  calcExamCountdown,
  getDailyGrammarFocus,
  getOverallProgress,
  getTodayPlan,
} from "../engine/scheduler";

const FLIP_EASE = "cubic-bezier(0.16, 1, 0.3, 1)";

interface WheelTrack {
  id: string;
  label: string;
  accent?: boolean;
}

export function LiquidCover({
  onEnter,
  dragOffsetRef,
}: {
  onEnter: () => void;
  dragOffsetRef: React.MutableRefObject<number>;
}) {
  const state = useN2Store();
  const cloudStatus = useCloudStore((s) => s.status);

  const today = todayStr();
  const todayDate = parseDate(today);
  const exam = useMemo(() => calcExamCountdown(state), [state]);
  const overall = useMemo(() => getOverallProgress(state), [state]);
  const streak = useMemo(() => calcStreak(state, today), [state, today]);
  const todayPlan = useMemo(() => getTodayPlan(state), [state]);
  const grammarFocus = useMemo(() => getDailyGrammarFocus(state, today), [state, today]);
  const lesson = getLesson(todayPlan.lessonId);
  const checkinRec = state.checkins[today];
  const todayDone = !!checkinRec?.completedAt;
  const mojiCount = (checkinRec?.mojitestReviewDone ? 1 : 0) + (checkinRec?.mojitestNewDone ? 1 : 0);
  const duolingoDone = !!checkinRec?.duolingoDone;
  const hasUnreadReport = (state.weeklyReports ?? []).some((r) => !r.read);

  // Motionface / sandydesignstudio inspired Kinetic Typography Arc Wheel tracks
  const wheelTracks = useMemo<WheelTrack[]>(() => {
    const mainTitle = todayDone
      ? "今日主线已完成"
      : todayPlan.type === "rest"
      ? todayPlan.restKind === "weekly"
        ? "每周自主休息日"
        : todayPlan.restKind === "force-majeure"
        ? "不可抗力调期"
        : "护盾休假中"
      : todayPlan.type === "unit-review"
      ? `第 ${todayPlan.unitIndex} 单元复盘`
      : `L${todayPlan.lessonId} · ${todayPlan.phaseLabel}`;

    const lessonCaption =
      todayPlan.type === "unit-review"
        ? `L${todayPlan.unitLessons?.[0]}–L${todayPlan.unitLessons?.[todayPlan.unitLessons.length - 1]} 综合`
        : lesson?.title
        ? lesson.title
        : formatLessonShort(todayPlan.lessonId);

    const nextUnit = Math.ceil(state.currentLesson / 4);
    const unitEnd = nextUnit * 4;
    const toReview = state.dayPhase === "Review Day" ? 0 : Math.max(0, unitEnd - state.currentLesson);

    return [
      { id: "main", label: mainTitle, accent: true },
      ...(hasUnreadReport
        ? [{ id: "weekly-report", label: "周末 AI 周报已送达", accent: true }]
        : []),
      { id: "lesson", label: lessonCaption },
      { id: "moji", label: `MOJiTest ${mojiCount}/2` },
      {
        id: "duolingo",
        label: duolingoDone ? "多邻国 · 已打卡" : "多邻国 · 待打卡 +2P",
      },
      { id: "grammar", label: `L${grammarFocus.lessonId} 语法 · ${grammarFocus.stageLabel}` },
      {
        id: "unit",
        label: toReview === 0 ? `第 ${nextUnit} 单元复盘日` : `距单元复盘 ${toReview} 课`,
      },
    ];
  }, [
    todayDone,
    todayPlan,
    lesson,
    state.currentLesson,
    state.dayPhase,
    mojiCount,
    duolingoDone,
    hasUnreadReport,
    grammarFocus.lessonId,
    grammarFocus.stageLabel,
  ]);

  const [wheelStep, setWheelStep] = useState(0);

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    if (reduced) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        setWheelStep((s) => s + 1);
      }
    }, 2600);
    return () => window.clearInterval(timer);
  }, []);

  // Refs for zero-re-render 120fps GPU-driven 3D optical glass flip + WebGL chromatic coupling
  const coverRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const glareRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const exitingRef = useRef(false);

  useEffect(() => {
    dragOffsetRef.current = 0;
    return () => {
      dragOffsetRef.current = 0;
    };
  }, [dragOffsetRef]);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    active: boolean;
  } | null>(null);

  const triggerFlipExit = useCallback(
    (dir: 1 | -1) => {
      if (exitingRef.current) return;
      exitingRef.current = true;
      dragOffsetRef.current = dir * 1.15;

      const card = cardRef.current;
      const glare = glareRef.current;
      const cover = coverRef.current;

      if (card) {
        card.style.transition = `transform 0.44s ${FLIP_EASE}, opacity 0.34s ease`;
        card.style.transform = `perspective(1200px) translate3d(${dir * 48}%, 0, -130px) rotateY(${dir * 92}deg) rotateZ(${dir * 3.5}deg) scale(0.86)`;
        card.style.opacity = "0";
      }
      if (glare) {
        glare.style.transition = `transform 0.4s ${FLIP_EASE}`;
        glare.style.transform = `translate3d(${dir * 75}%, 0, 0)`;
      }
      if (cover) {
        cover.style.transition = `opacity 0.38s ${FLIP_EASE} 0.06s`;
        cover.style.opacity = "0";
      }

      window.setTimeout(() => {
        dragOffsetRef.current = 0;
        onEnter();
      }, 400);
    },
    [onEnter, dragOffsetRef]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        triggerFlipExit(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        triggerFlipExit(-1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [triggerFlipExit]);

  // Never touch coverRef.style.opacity during drag -> keeps WebGL plane flicker-free on WebKit
  const applyFrame = (dx: number) => {
    const card = cardRef.current;
    const glare = glareRef.current;
    if (!card) return;

    const span = Math.min(340, Math.max(220, window.innerWidth * 0.78));
    const p = Math.max(-1.15, Math.min(1.15, dx / span));
    const absP = Math.abs(p);

    dragOffsetRef.current = p;

    const tx = dx * 0.42;
    const tz = -absP * 68;
    const rotY = p * 54;
    const rotZ = p * 2.0;
    const scale = 1 - absP * 0.045;

    card.style.transition = "none";
    card.style.transform = `perspective(1200px) translate3d(${tx}px, 0, ${tz}px) rotateY(${rotY}deg) rotateZ(${rotZ}deg) scale(${scale})`;
    card.style.opacity = String(Math.max(0.32, 1 - absP * 0.42));

    if (glare) {
      glare.style.transition = "none";
      glare.style.transform = `translate3d(${-30 + p * 68}%, 0, 0)`;
    }
  };

  const resetFrame = () => {
    dragOffsetRef.current = 0;
    const card = cardRef.current;
    const glare = glareRef.current;
    if (card) {
      card.style.transition = `transform 0.48s cubic-bezier(0.34, 1.32, 0.64, 1), opacity 0.34s ease`;
      card.style.transform =
        "perspective(1200px) translate3d(0, 0, 0) rotateY(0deg) rotateZ(0deg) scale(1)";
      card.style.opacity = "1";
    }
    if (glare) {
      glare.style.transition = `transform 0.46s ${FLIP_EASE}`;
      glare.style.transform = "translate3d(-30%, 0, 0)";
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exitingRef.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-cover-action='true']")) return;

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      active: false,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || exitingRef.current) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (!drag.active) {
      if (Math.abs(dx) > 6 && Math.abs(dx) >= Math.abs(dy) * 0.8) {
        drag.active = true;
      } else {
        return;
      }
    }

    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      applyFrame(dx);
    });
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (exitingRef.current) return;

    if (cancelled) {
      resetFrame();
      return;
    }

    const dx = e.clientX - drag.startX;
    const elapsed = Math.max(1, performance.now() - drag.startTime);
    const velocity = Math.abs(dx) / elapsed;

    if (Math.abs(dx) > 62 || (Math.abs(dx) > 26 && velocity > 0.28)) {
      triggerFlipExit(dx >= 0 ? 1 : -1);
    } else {
      resetFrame();
    }
  };

  const visibleSlots = [-3, -2, -1, 0, 1, 2, 3];
  const nTracks = wheelTracks.length;

  return (
    <div
      ref={coverRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finishDrag(e, false)}
      onPointerCancel={(e) => finishDrag(e, true)}
      style={{ touchAction: "none" }}
      className="fixed inset-0 z-50 flex flex-col items-center overflow-hidden px-3.5 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-[max(0.85rem,env(safe-area-inset-top))] select-none"
    >
      {/* Top Minimal Mast Strip */}
      <div className="relative z-10 flex w-full max-w-[496px] shrink-0 items-center justify-between px-1.5 pb-2.5 pt-0.5 text-swiss-ink">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-swiss-red shadow-sm" />
          <span className="swiss-index text-swiss-ink">N2-FLOW</span>
          <span className="font-mono text-[10px] font-medium tracking-[0.12em] text-swiss-ink/50">
            JLPT N2
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-tight text-swiss-ink/75">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                cloudStatus === "synced"
                  ? "bg-swiss-emerald"
                  : cloudStatus === "pushing" || cloudStatus === "pulling"
                  ? "animate-pulse bg-swiss-cobalt"
                  : "bg-swiss-ink/35"
              }`}
            />
            <span className="tnum">
              {String(todayDate.getMonth() + 1).padStart(2, "0")}.
              {String(todayDate.getDate()).padStart(2, "0")} {weekdayCn(today)}
            </span>
          </div>

          <button
            type="button"
            data-cover-action="true"
            onClick={() => triggerFlipExit(1)}
            aria-label="进入主界面"
            className="flex h-7 w-7 items-center justify-center rounded-full border border-white/85 bg-white/60 text-swiss-ink shadow-sm transition-transform duration-200 hover:scale-105 hover:bg-white/90 active:scale-90"
          >
            <ArrowRight size={13} strokeWidth={2.2} />
          </button>
        </div>
      </div>

      {/* Expanded 3D Optical Liquid-Glass Monolith (~90% Viewport, Zero backdrop-filter -> Zero WebKit Flicker) */}
      <div className="liquid-stage relative z-10 flex w-full max-w-[496px] flex-1 items-stretch">
        <div
          ref={cardRef}
          className="cover-liquid-monolith flex w-full flex-col justify-between rounded-[36px] p-6 sm:p-8"
        >
          {/* Reactive Specular Crystal Glare Layer */}
          <div ref={glareRef} className="cover-specular-glare" aria-hidden="true" />

          {/* Subtle Studio Viewfinder Corner Brackets */}
          <span className="cover-bracket cover-bracket-tl" aria-hidden="true" />
          <span className="cover-bracket cover-bracket-tr" aria-hidden="true" />
          <span className="cover-bracket cover-bracket-bl" aria-hidden="true" />
          <span className="cover-bracket cover-bracket-br" aria-hidden="true" />

          {/* Zone 1: Monumental Exam Countdown */}
          <div className="cover-reveal-1 relative z-10">
            <div className="flex items-center justify-between gap-2">
              <span className="swiss-index text-swiss-ink/55">TARGET // {exam.label}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-bold tnum ${
                  exam.slack >= 30
                    ? "bg-white/65 text-swiss-emerald"
                    : exam.slack >= 0
                    ? "bg-white/65 text-swiss-cobalt"
                    : "bg-white/65 text-swiss-red"
                }`}
              >
                {exam.slack >= 0 ? `余 ${exam.slack}d` : `缺 ${-exam.slack}d`}
              </span>
            </div>

            <div className="mt-3 flex items-baseline gap-3.5">
              <span className="font-mono text-[84px] font-extrabold leading-[0.84] tracking-[-0.06em] text-swiss-ink sm:text-[98px] tnum">
                {exam.days}
              </span>
              <div className="flex flex-col gap-1">
                <span className="inline-flex items-center gap-1.5 font-mono text-[12px] font-extrabold tracking-[0.2em] text-swiss-red">
                  DAYS
                </span>
                <span className="font-mono text-[11px] font-medium text-swiss-ink/60 tnum">
                  完课 {formatShortDate(exam.finishDate)}
                </span>
              </div>
            </div>
          </div>

          <div className="relative z-10 my-4 h-px w-full bg-swiss-ink/[0.08]" />

          {/* Zone 2: Kinetic Typography Arc Wheel (Motionface choreography on bright crystal glass) */}
          <div className="cover-reveal-2 relative z-10 flex flex-1 items-center py-2">
            <div className="grid w-full grid-cols-[62px_1fr] items-center gap-2 sm:grid-cols-[72px_1fr]">
              {/* Left Static Anchor */}
              <div className="flex flex-col justify-center">
                <span className="text-[14px] font-bold tracking-[-0.02em] text-swiss-ink sm:text-[15px]">
                  today
                </span>
                <span className="mt-0.5 font-mono text-[9px] font-semibold tracking-[0.16em] text-swiss-ink/40">
                  N2·FLOW
                </span>
              </div>

              {/* Right Curved Perspective Wheel */}
              <div
                className="relative h-[168px] w-full overflow-hidden sm:h-[184px]"
                style={{
                  maskImage:
                    "linear-gradient(to bottom, transparent 0%, black 22%, black 78%, transparent 100%)",
                  WebkitMaskImage:
                    "linear-gradient(to bottom, transparent 0%, black 22%, black 78%, transparent 100%)",
                }}
              >
                {visibleSlots.map((rel) => {
                  const virtualIdx = wheelStep + rel;
                  const trackIdx = ((virtualIdx % nTracks) + nTracks) % nTracks;
                  const track = wheelTracks[trackIdx];
                  const absRel = Math.abs(rel);
                  const isCenter = rel === 0;

                  const yPx = rel * 35;
                  const xPx = absRel * absRel * 4.5;
                  const rotDeg = rel * 4.2;
                  const scale = isCenter ? 1 : Math.max(0.84, 1 - absRel * 0.055);
                  const opacity =
                    rel === 0 ? 1 : absRel === 1 ? 0.42 : absRel === 2 ? 0.16 : 0;

                  return (
                    <div
                      key={virtualIdx}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!isCenter) setWheelStep(virtualIdx);
                      }}
                      className="cover-wheel-item absolute left-0 right-0 top-1/2 flex items-center gap-2.5"
                      style={{
                        transform: `translate3d(${xPx}px, calc(-50% + ${yPx}px), 0) rotate(${rotDeg}deg) scale(${scale})`,
                        opacity,
                        transformOrigin: "left center",
                      }}
                    >
                      <span
                        className={`h-[7px] w-[7px] shrink-0 rounded-full transition-transform duration-500 ${
                          isCenter
                            ? track.accent
                              ? "scale-100 bg-swiss-red shadow-[0_0_10px_rgba(225,6,0,0.45)]"
                              : "scale-100 bg-swiss-cobalt shadow-[0_0_10px_rgba(37,99,235,0.45)]"
                            : "scale-0 bg-swiss-ink/30"
                        }`}
                      />
                      <span
                        className={`truncate tracking-[-0.025em] transition-colors duration-500 ${
                          isCenter
                            ? "text-[21px] font-bold text-swiss-ink sm:text-[24px]"
                            : "text-[18px] font-medium text-swiss-ink/75 sm:text-[20px]"
                        }`}
                      >
                        {track.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Zone 3: Rounded Crystal Metric Cells + Flowing Prism Progress Bar */}
          <div className="cover-reveal-3 relative z-10 mt-3 space-y-4">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="cover-crystal-cell rounded-[22px] p-3.5">
                <span className="block font-mono text-[9.5px] font-semibold tracking-[0.14em] text-swiss-ink/50">
                  PROGRESS
                </span>
                <div className="mt-1.5 font-mono text-[22px] font-extrabold leading-none text-swiss-ink tnum">
                  {overall.done}
                  <span className="text-[12px] font-semibold text-swiss-ink/45">
                    /{overall.total}
                  </span>
                </div>
              </div>

              <div className="cover-crystal-cell rounded-[22px] p-3.5">
                <span className="block font-mono text-[9.5px] font-semibold tracking-[0.14em] text-swiss-ink/50">
                  POINTS
                </span>
                <div className="mt-1.5 font-mono text-[22px] font-extrabold leading-none text-swiss-ink tnum">
                  {state.points}
                  <span className="ml-0.5 text-[11px] font-bold text-swiss-red">P</span>
                </div>
              </div>

              <div className="cover-crystal-cell rounded-[22px] p-3.5">
                <span className="block font-mono text-[9.5px] font-semibold tracking-[0.14em] text-swiss-ink/50">
                  STREAK
                </span>
                <div className="mt-1.5 flex items-center gap-1 font-mono text-[22px] font-extrabold leading-none text-swiss-ink tnum">
                  {streak.todayProtectedRest ? (
                    <ShieldCheck size={15} className="shrink-0 text-swiss-cobalt" />
                  ) : (
                    <Flame size={15} className="shrink-0 text-swiss-red" />
                  )}
                  <span>{streak.current}</span>
                </div>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between font-mono text-[10px] font-semibold tracking-[0.14em] text-swiss-ink/55">
                <span>CURRICULUM // 80 LESSONS</span>
                <span className="font-bold text-swiss-ink tnum">{overall.pct}%</span>
              </div>
              <div className="relative h-[6px] w-full overflow-hidden rounded-full bg-swiss-ink/[0.08]">
                <div
                  className="liquid-progress-fill h-full rounded-full transition-all duration-700"
                  style={{ width: `${Math.max(5, overall.pct)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
