import React, { useMemo, useRef, useState } from "react";
import { ArrowRight, ChevronRight, Flame, ShieldCheck } from "lucide-react";
import { useN2Store } from "../store/useN2Store";
import { useCloudStore } from "../store/useCloudStore";
import { formatLessonShort, getLesson } from "../engine/curriculum";
import { parseDate, todayStr, weekdayCn } from "../engine/dates";
import { calcStreak } from "../engine/points";
import {
  calcExamCountdown,
  getOverallProgress,
  getTodayPlan,
} from "../engine/scheduler";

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

  // Full-cover horizontal right-swipe gesture state
  const [coverDragX, setCoverDragX] = useState(0);
  const [exiting, setExiting] = useState(false);
  const coverStart = useRef<{ x: number; y: number; t: number; locked: "h" | "v" | null } | null>(
    null
  );

  // Bottom slider thumb drag state
  const trackRef = useRef<HTMLDivElement>(null);
  const [thumbX, setThumbX] = useState(0);
  const [thumbDragging, setThumbDragging] = useState(false);
  const thumbStart = useRef<{ x: number; maxX: number } | null>(null);

  const triggerEnter = () => {
    if (exiting) return;
    setExiting(true);
    setTimeout(() => onEnter(), 300);
  };

  // --- Full-screen touch / pointer right swipe ---
  const onCoverTouchStart = (e: React.TouchEvent) => {
    if (thumbDragging) return;
    const t = e.touches[0];
    coverStart.current = { x: t.clientX, y: t.clientY, t: Date.now(), locked: null };
  };

  const onCoverTouchMove = (e: React.TouchEvent) => {
    const start = coverStart.current;
    if (!start || thumbDragging) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (!start.locked) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        start.locked = "h";
      } else if (Math.abs(dy) > 12) {
        start.locked = "v";
        return;
      }
    }
    if (start.locked === "h" && dx > 0) {
      setCoverDragX(dx);
    }
  };

  const onCoverTouchEnd = (e: React.TouchEvent) => {
    const start = coverStart.current;
    coverStart.current = null;
    if (!start || start.locked === "v") {
      setCoverDragX(0);
      return;
    }
    const changed = e.changedTouches[0];
    const rawDx = changed ? changed.clientX - start.x : coverDragX;
    const rawDy = changed ? changed.clientY - start.y : 0;
    const isHorizontalFlick =
      start.locked === "h" || (rawDx > 52 && rawDx > Math.abs(rawDy) * 1.45);
    const elapsed = Math.max(1, Date.now() - start.t);
    const velocity = rawDx / elapsed;
    if (isHorizontalFlick && (rawDx > 82 || (rawDx > 40 && velocity > 0.32))) {
      triggerEnter();
    } else {
      setCoverDragX(0);
    }
  };

  // --- Bottom Liquid Slider Pointer Drag (works on BOTH Touch & Mouse!) ---
  const onThumbPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    const track = trackRef.current;
    if (!track) return;
    const maxX = Math.max(80, track.clientWidth - 62);
    thumbStart.current = { x: e.clientX, maxX };
    setThumbDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onThumbPointerMove = (e: React.PointerEvent) => {
    const start = thumbStart.current;
    if (!start) return;
    const dx = Math.max(0, Math.min(start.maxX, e.clientX - start.x));
    setThumbX(dx);
    if (dx >= start.maxX * 0.78) {
      thumbStart.current = null;
      setThumbDragging(false);
      setThumbX(start.maxX);
      triggerEnter();
    }
  };

  const onThumbPointerUp = (e: React.PointerEvent) => {
    const start = thumbStart.current;
    thumbStart.current = null;
    setThumbDragging(false);
    if (!start) return;
    const finalDx = Math.max(0, Math.min(start.maxX, e.clientX - start.x));
    if (finalDx >= start.maxX * 0.62) {
      setThumbX(start.maxX);
      triggerEnter();
    } else {
      setThumbX(0);
    }
  };

  const statusHeadline = todayDone
    ? "今日已打卡完成"
    : todayPlan.type === "rest"
    ? todayPlan.restKind === "weekly"
      ? "今日 · 每周自主休息日"
      : todayPlan.restKind === "force-majeure"
      ? "不可抗力调期中"
      : "今日 · 护盾休息日"
    : todayPlan.type === "unit-review"
    ? `今日 · 第${todayPlan.unitIndex}单元复盘`
    : `${formatLessonShort(todayPlan.lessonId)} · ${todayPlan.phaseLabel}`;

  const statusSub =
    todayPlan.type === "rest"
      ? "连续打卡受护盾保护"
      : todayPlan.type === "unit-review"
      ? `第 ${todayPlan.unitLessons?.[0]}–${todayPlan.unitLessons?.[todayPlan.unitLessons.length - 1]} 课综合复盘`
      : lesson?.title ?? "";

  const progressRatio = Math.min(1, coverDragX / 280);

  return (
    <div
      onTouchStart={onCoverTouchStart}
      onTouchMove={onCoverTouchMove}
      onTouchEnd={onCoverTouchEnd}
      style={{
        touchAction: "pan-y",
        transform: exiting
          ? "translate3d(104%, 0, 0) scale(0.97)"
          : `translate3d(${coverDragX}px, 0, 0) scale(${1 - progressRatio * 0.03})`,
        opacity: exiting ? 0 : 1 - progressRatio * 0.45,
        transition:
          coverDragX > 0 && !exiting
            ? "none"
            : "transform 0.36s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.32s ease",
      }}
      className="liquid-cover-bg fixed inset-0 z-50 flex flex-col items-center justify-between overflow-hidden px-5 pb-[max(2rem,calc(env(safe-area-inset-bottom)+1.25rem))] pt-6"
    >
      {/* Animated Fluid Gradient Blobs */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="liquid-blob liquid-blob-1" />
        <div className="liquid-blob liquid-blob-2" />
        <div className="liquid-blob liquid-blob-3" />
      </div>

      {/* Subtle Swiss Architectural Micro-Grid Overlay */}
      <div
        className="pointer-events-none absolute inset-0 opacity-50"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(11,12,14,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(11,12,14,0.035) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      />

      {/* Top Minimal Brand & Sync Telemetry */}
      <div className="relative z-10 flex w-full max-w-[460px] items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-[2px] bg-swiss-red shadow-sm" />
          <span className="swiss-index text-swiss-ink">N2-FLOW</span>
          <span className="font-mono text-[10px] text-swiss-ink3">JLPT N2</span>
        </div>

        <div className="flex items-center gap-2 font-mono text-[10.5px] font-medium text-swiss-ink2">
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

      {/* Center Liquid Glass Hero Card — Key Info ONLY */}
      <div className="relative z-10 my-auto w-full max-w-[440px]">
        <div className="liquid-glass-card rounded-[34px] p-6 sm:p-7">
          {/* Countdown Monument */}
          <div className="relative">
            <p className="swiss-index text-swiss-ink3">COUNTDOWN // {exam.label}</p>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className="font-mono text-[68px] font-extrabold leading-none tracking-[-0.06em] text-swiss-ink tnum">
                {exam.days}
              </span>
              <div className="flex flex-col">
                <span className="font-mono text-[12px] font-bold tracking-[0.14em] text-swiss-red">
                  DAYS
                </span>
                <span className="text-[11px] font-medium text-swiss-ink3">
                  {exam.slack >= 0 ? `余 ${exam.slack}d 缓冲` : `紧缺 ${-exam.slack}d`}
                </span>
              </div>
            </div>
          </div>

          {/* Hairline Divider */}
          <div className="my-5 h-[1px] w-full bg-swiss-ink/[0.08]" />

          {/* Today Status Focal Line */}
          <div className="relative">
            <p className="swiss-index text-swiss-cobalt">TODAY&apos;S FOCUS</p>
            <h2 className="mt-1.5 text-[20px] font-bold leading-snug tracking-[-0.025em] text-swiss-ink">
              {statusHeadline}
            </h2>
            {statusSub && (
              <p className="mt-1 truncate text-[12.5px] font-medium text-swiss-ink2">
                {statusSub}
              </p>
            )}
          </div>

          {/* 3-Metric Key Readout */}
          <div className="mt-6 grid grid-cols-3 gap-2 rounded-2xl border border-white/75 bg-white/45 p-3 backdrop-blur-md">
            <div>
              <span className="block text-[10px] font-medium text-swiss-ink3">总进度</span>
              <span className="mt-0.5 block font-mono text-[15px] font-extrabold text-swiss-ink tnum">
                {overall.done}
                <span className="text-[11px] font-semibold text-swiss-ink3">/{overall.total}</span>
              </span>
            </div>
            <div className="border-x border-swiss-ink/[0.07] px-2.5">
              <span className="block text-[10px] font-medium text-swiss-ink3">当前积分</span>
              <span className="mt-0.5 block font-mono text-[15px] font-extrabold text-swiss-ink tnum">
                {state.points}
                <span className="ml-0.5 text-[10px] font-bold text-swiss-red">P</span>
              </span>
            </div>
            <div className="pl-1">
              <span className="block text-[10px] font-medium text-swiss-ink3">连续打卡</span>
              <span className="mt-0.5 inline-flex items-center gap-1 font-mono text-[15px] font-extrabold text-swiss-ink tnum">
                {streak.todayProtectedRest ? (
                  <ShieldCheck size={13} className="text-swiss-cobalt" />
                ) : (
                  <Flame size={13} className="text-swiss-red" />
                )}
                {streak.current}d
              </span>
            </div>
          </div>

          {/* Subtle Progress Hairline */}
          <div className="mt-4 h-[4px] overflow-hidden rounded-full bg-swiss-ink/[0.08]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-swiss-red via-rose-500 to-swiss-cobalt transition-all duration-700"
              style={{ width: `${Math.max(4, overall.pct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Bottom Liquid Glass Slide-to-Enter Track */}
      <div className="relative z-10 w-full max-w-[360px]">
        <div
          ref={trackRef}
          className="liquid-track relative flex h-[58px] items-center rounded-full p-1.5 select-none"
        >
          {/* Draggable / Clickable Liquid Thumb */}
          <button
            type="button"
            onPointerDown={onThumbPointerDown}
            onPointerMove={onThumbPointerMove}
            onPointerUp={onThumbPointerUp}
            onPointerCancel={onThumbPointerUp}
            onClick={() => {
              // Quick tap also enters smoothly for desktop mouse users
              if (thumbX < 8) triggerEnter();
            }}
            style={{
              transform: `translate3d(${thumbX}px, 0, 0)`,
              transition: thumbDragging ? "none" : "transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)",
              touchAction: "none",
            }}
            aria-label="右滑进入主界面"
            className="liquid-thumb relative z-10 flex h-[46px] w-[54px] cursor-grab items-center justify-center rounded-full text-white active:cursor-grabbing"
          >
            <ArrowRight size={18} strokeWidth={2.2} />
          </button>

          {/* Animated Right-Swipe Cue */}
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center pl-8"
            style={{ opacity: Math.max(0, 1 - thumbX / 120) }}
          >
            <span className="text-[12.5px] font-semibold tracking-[0.06em] text-swiss-ink2">
              右滑进入主界面
            </span>
            <span className="ml-1.5 inline-flex items-center text-swiss-ink3">
              <ChevronRight size={13} className="anim-chevron-1 -mr-1.5" />
              <ChevronRight size={13} className="anim-chevron-2 -mr-1.5" />
              <ChevronRight size={13} className="anim-chevron-3" />
            </span>
          </div>
        </div>
        <p className="mt-2.5 text-center font-mono text-[10px] tracking-[0.14em] text-swiss-ink3">
          SWIPE RIGHT ANYWHERE TO ENTER
        </p>
      </div>
    </div>
  );
}
