import React, { useEffect, useMemo, useRef } from "react";
import { Flame, ShieldCheck } from "lucide-react";
import { useN2Store } from "../store/useN2Store";
import { useCloudStore } from "../store/useCloudStore";
import { formatLessonShort, getLesson } from "../engine/curriculum";
import { formatShortDate, parseDate, todayStr, weekdayCn } from "../engine/dates";
import { calcStreak } from "../engine/points";
import {
  calcExamCountdown,
  getOverallProgress,
  getTodayPlan,
} from "../engine/scheduler";

const RESET_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

export function LiquidCover({ onEnter }: { onEnter: () => void }) {
  const state = useN2Store();
  const cloudStatus = useCloudStore((s) => s.status);

  const today = todayStr();
  const todayDate = parseDate(today);
  const exam = useMemo(() => calcExamCountdown(state), [state]);
  const overall = useMemo(() => getOverallProgress(state), [state]);
  const streak = useMemo(() => calcStreak(state, today), [state, today]);
  const todayPlan = useMemo(() => getTodayPlan(state), [state]);
  const lesson = getLesson(todayPlan.lessonId);
  const todayDone = !!state.checkins[today]?.completedAt;

  // Refs for zero-re-render 120fps GPU-driven 3D liquid glass flip
  const coverRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const glareRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const exitingRef = useRef(false);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    lastX: number;
    active: boolean;
  } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ") {
        triggerFlipExit(1);
      } else if (e.key === "ArrowLeft") {
        triggerFlipExit(-1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const applyFrame = (dx: number) => {
    const card = cardRef.current;
    const glare = glareRef.current;
    const cover = coverRef.current;
    if (!card || !cover) return;

    const span = Math.min(320, Math.max(220, window.innerWidth * 0.78));
    const p = Math.max(-1.15, Math.min(1.15, dx / span));
    const absP = Math.abs(p);

    const tx = dx * 0.44;
    const tz = -absP * 60;
    const rotY = p * 56;
    const rotZ = p * 2.2;
    const scale = 1 - absP * 0.045;

    card.style.transition = "none";
    card.style.transform = `perspective(1180px) translate3d(${tx}px, 0, ${tz}px) rotateY(${rotY}deg) rotateZ(${rotZ}deg) scale(${scale})`;
    card.style.opacity = String(Math.max(0.28, 1 - absP * 0.42));

    if (glare) {
      glare.style.transition = "none";
      glare.style.transform = `translate3d(${-28 + p * 66}%, 0, 0)`;
    }

    cover.style.transition = "none";
    cover.style.opacity = String(Math.max(0.2, 1 - absP * 0.58));
  };

  const resetFrame = () => {
    const card = cardRef.current;
    const glare = glareRef.current;
    const cover = coverRef.current;
    if (card) {
      card.style.transition = `transform 0.42s ${RESET_EASE}, opacity 0.34s ease`;
      card.style.transform = "perspective(1180px) translate3d(0, 0, 0) rotateY(0deg) rotateZ(0deg) scale(1)";
      card.style.opacity = "1";
    }
    if (glare) {
      glare.style.transition = `transform 0.42s ${RESET_EASE}`;
      glare.style.transform = "translate3d(-28%, 0, 0)";
    }
    if (cover) {
      cover.style.transition = "opacity 0.34s ease";
      cover.style.opacity = "1";
    }
  };

  const triggerFlipExit = (dir: 1 | -1) => {
    if (exitingRef.current) return;
    exitingRef.current = true;

    const card = cardRef.current;
    const glare = glareRef.current;
    const cover = coverRef.current;

    if (card) {
      card.style.transition = `transform 0.42s ${RESET_EASE}, opacity 0.34s ease`;
      card.style.transform = `perspective(1180px) translate3d(${dir * 46}%, 0, -110px) rotateY(${dir * 94}deg) rotateZ(${dir * 4}deg) scale(0.88)`;
      card.style.opacity = "0";
    }
    if (glare) {
      glare.style.transition = `transform 0.38s ${RESET_EASE}`;
      glare.style.transform = `translate3d(${dir * 72}%, 0, 0)`;
    }
    if (cover) {
      cover.style.transition = `opacity 0.38s ${RESET_EASE}`;
      cover.style.opacity = "0";
    }

    window.setTimeout(() => onEnter(), 390);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exitingRef.current) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      lastX: e.clientX,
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
    drag.lastX = e.clientX;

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

    // Both left swipe (dx < 0) and right swipe (dx > 0) enter cleanly with 3D glass flip
    if (Math.abs(dx) > 64 || (Math.abs(dx) > 28 && velocity > 0.28)) {
      triggerFlipExit(dx >= 0 ? 1 : -1);
    } else {
      resetFrame();
    }
  };

  const nextUnitEnd = Math.ceil(state.currentLesson / 4) * 4;
  const lessonsUntilUnitReview =
    state.dayPhase === "Review Day" ? 0 : Math.max(0, nextUnitEnd - state.currentLesson);

  const focusTag = todayDone
    ? "今日已打卡"
    : todayPlan.type === "rest"
    ? todayPlan.restKind === "weekly"
      ? "每周自主休息日"
      : todayPlan.restKind === "force-majeure"
      ? "不可抗力调期"
      : "护盾休假"
    : todayPlan.type === "unit-review"
    ? "单元综合复盘"
    : todayPlan.phaseLabel;

  const focusHeadline = todayDone
    ? "今日主线任务已完成"
    : todayPlan.type === "rest"
    ? "今日安心充电，主线自动顺延"
    : todayPlan.type === "unit-review"
    ? `第 ${todayPlan.unitIndex} 单元复盘日`
    : `${formatLessonShort(todayPlan.lessonId)} · ${todayPlan.phaseLabel}`;

  const focusSub =
    todayPlan.type === "rest"
      ? `明日衔接：${formatLessonShort(todayPlan.lessonId)}《${lesson?.title ?? ""}》`
      : todayPlan.type === "unit-review"
      ? `覆盖第 ${todayPlan.unitLessons?.[0]}–${todayPlan.unitLessons?.[todayPlan.unitLessons.length - 1]} 课核心词汇与语法`
      : `${lesson?.title ?? ""} · 距第 ${Math.ceil(state.currentLesson / 4)} 单元复盘还差 ${lessonsUntilUnitReview} 课`;

  return (
    <div
      ref={coverRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finishDrag(e, false)}
      onPointerCancel={(e) => finishDrag(e, true)}
      style={{ touchAction: "none" }}
      className="liquid-cover-bg fixed inset-0 z-50 flex flex-col items-center overflow-hidden px-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] select-none"
    >
      {/* 120fps GPU-Composited Flowing Fluid Gradient Currents */}
      <div className="liquid-flow-layer" aria-hidden="true">
        <div className="liquid-conic-veil" />
        <div className="liquid-current liquid-current-1" />
        <div className="liquid-current liquid-current-2" />
        <div className="liquid-current liquid-current-3" />
        <div className="liquid-current liquid-current-4" />
      </div>

      {/* Top Minimal Swiss Mast Strip */}
      <div className="relative z-10 flex w-full max-w-[480px] shrink-0 items-center justify-between px-1.5 pb-3 pt-1">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-[2px] bg-swiss-red shadow-sm" />
          <span className="swiss-index text-swiss-ink">N2-FLOW</span>
          <span className="font-mono text-[10px] font-medium text-swiss-ink3">JLPT N2</span>
        </div>

        <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-swiss-ink2">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              cloudStatus === "synced"
                ? "bg-swiss-emerald"
                : cloudStatus === "pushing" || cloudStatus === "pulling"
                ? "animate-pulse bg-swiss-cobalt"
                : "bg-swiss-ink3/50"
            }`}
          />
          <span>
            {String(todayDate.getMonth() + 1).padStart(2, "0")}.
            {String(todayDate.getDate()).padStart(2, "0")} {weekdayCn(today)}
          </span>
        </div>
      </div>

      {/* Expanded 3D Liquid Glass Monolith (~84% Viewport Area, Swipe Left or Right to Flip) */}
      <div className="liquid-stage relative z-10 flex w-full max-w-[480px] flex-1 items-stretch pb-1">
        <div
          ref={cardRef}
          className="liquid-glass-monolith flex w-full flex-col justify-between rounded-[34px] p-6 sm:p-7"
        >
          {/* Reactive Specular Crystal Glare Layer */}
          <div ref={glareRef} className="liquid-glare" aria-hidden="true" />

          {/* Section 1: Monumental Countdown */}
          <div className="relative z-10">
            <div className="flex items-center justify-between gap-2">
              <p className="swiss-index text-swiss-ink3">TARGET // {exam.label}</p>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10.5px] font-bold ${
                  exam.slack >= 30
                    ? "bg-swiss-emerald/15 text-swiss-emerald"
                    : exam.slack >= 0
                    ? "bg-swiss-cobalt/15 text-swiss-cobalt"
                    : "bg-swiss-red/15 text-swiss-red"
                }`}
              >
                {exam.slack >= 0 ? `余 ${exam.slack}d 缓冲` : `紧缺 ${-exam.slack}d`}
              </span>
            </div>

            <div className="mt-3 flex items-baseline gap-3">
              <span className="font-mono text-[84px] font-extrabold leading-[0.88] tracking-[-0.06em] text-swiss-ink sm:text-[96px] tnum">
                {exam.days}
              </span>
              <div className="flex flex-col gap-1">
                <span className="font-mono text-[13px] font-extrabold tracking-[0.16em] text-swiss-red">
                  DAYS LEFT
                </span>
                <span className="text-[12px] font-medium text-swiss-ink2">
                  预计 <strong className="font-mono font-bold text-swiss-ink">{formatShortDate(exam.finishDate)}</strong> 完课
                </span>
              </div>
            </div>
          </div>

          <div className="relative z-10 my-4 h-px w-full bg-swiss-ink/[0.08]" />

          {/* Section 2: Today's Focus Focal Band */}
          <div className="relative z-10 flex flex-1 flex-col justify-center py-2">
            <div className="flex items-center gap-2">
              <span className="swiss-index text-swiss-cobalt">TODAY&apos;S FOCUS</span>
              <span className="rounded-md bg-white/70 px-2 py-0.5 text-[10.5px] font-bold text-swiss-ink2">
                {focusTag}
              </span>
            </div>

            <h1 className="mt-2.5 text-[26px] font-extrabold leading-[1.22] tracking-[-0.03em] text-swiss-ink sm:text-[29px]">
              {focusHeadline}
            </h1>

            <p className="mt-2.5 text-[13.5px] font-medium leading-relaxed text-swiss-ink2">
              {focusSub}
            </p>
          </div>

          {/* Section 3: Large 3-Column Metric Grid + Progress Strip */}
          <div className="relative z-10 mt-4 space-y-4">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="liquid-cell rounded-[20px] p-3.5">
                <span className="block text-[10.5px] font-semibold text-swiss-ink3">总进度</span>
                <div className="mt-1.5 font-mono text-[22px] font-extrabold leading-none text-swiss-ink tnum">
                  {overall.done}
                  <span className="text-[12px] font-semibold text-swiss-ink3">/{overall.total}</span>
                </div>
                <span className="mt-1.5 block font-mono text-[10px] font-semibold text-swiss-ink3">
                  {overall.pct}% 完成
                </span>
              </div>

              <div className="liquid-cell rounded-[20px] p-3.5">
                <span className="block text-[10.5px] font-semibold text-swiss-ink3">当前积分</span>
                <div className="mt-1.5 font-mono text-[22px] font-extrabold leading-none text-swiss-ink tnum">
                  {state.points}
                  <span className="ml-0.5 text-[11px] font-bold text-swiss-red">P</span>
                </div>
                <span className="mt-1.5 block text-[10px] font-semibold text-swiss-ink3">
                  商店可用
                </span>
              </div>

              <div className="liquid-cell rounded-[20px] p-3.5">
                <span className="block text-[10.5px] font-semibold text-swiss-ink3">连续打卡</span>
                <div className="mt-1.5 flex items-center gap-1 font-mono text-[22px] font-extrabold leading-none text-swiss-ink tnum">
                  {streak.todayProtectedRest ? (
                    <ShieldCheck size={16} className="shrink-0 text-swiss-cobalt" />
                  ) : (
                    <Flame size={16} className="shrink-0 text-swiss-red" />
                  )}
                  <span>{streak.current}</span>
                </div>
                <span className="mt-1.5 block text-[10px] font-semibold text-swiss-ink3">
                  {streak.todayProtectedRest ? "护盾保护" : "连续天数"}
                </span>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between font-mono text-[10.5px] font-semibold text-swiss-ink2">
                <span>CURRICULUM // 80 LESSONS</span>
                <span className="font-bold text-swiss-ink">{overall.pct}%</span>
              </div>
              <div className="h-[7px] overflow-hidden rounded-full bg-swiss-ink/[0.08]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-swiss-red via-violet-500 to-swiss-cobalt transition-all duration-700"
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
