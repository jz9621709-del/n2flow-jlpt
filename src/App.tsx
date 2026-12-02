import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useN2Store } from "./store/useN2Store";
import { initCloudSyncLifecycle } from "./store/useCloudStore";
import { decodeSyncCode } from "./engine/export";
import { todayStr } from "./engine/dates";
import { generateWeeklyReport, getAutoPushTargetWeekKey } from "./engine/weeklyReport";
import { BottomNav, type NavTab, ToastStack } from "./components/SwissUI";
import { FluidBackdrop } from "./components/FluidBackdrop";
import { LiquidCover } from "./components/LiquidCover";
import { PointsModal } from "./components/PointsModal";
import { WeeklyRestModal } from "./components/WeeklyRestModal";
import { WeeklyReportModal } from "./components/WeeklyReportModal";
import { SyncModal } from "./components/SyncModal";
import { TodayPage } from "./pages/TodayPage";
import { CoachPage } from "./pages/CoachPage";
import { RoadmapPage } from "./pages/RoadmapPage";
import { NotebookPage } from "./pages/NotebookPage";

const TAB_ORDER: NavTab[] = ["today", "coach", "roadmap", "notebook"];

function isSwipeBlockedTarget(target: EventTarget | null): boolean {
  let el = target as HTMLElement | null;
  while (el && el !== document.body) {
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    if (el.dataset?.noSwipe === "true") return true;
    const style = window.getComputedStyle(el);
    if (
      (style.overflowX === "auto" || style.overflowX === "scroll") &&
      el.scrollWidth > el.clientWidth + 6
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

export default function App() {
  const [showCover, setShowCover] = useState(true);
  const [tab, setTab] = useState<NavTab>("today");
  const [navTab, setNavTab] = useState<NavTab>("today");
  const [tabAnimDir, setTabAnimDir] = useState<"left" | "right" | null>(null);
  const [notebookInitSection, setNotebookInitSection] = useState<"mistakes" | "settings">("mistakes");
  const [highlightMistakeId, setHighlightMistakeId] = useState<string | null>(null);
  const [pointsOpen, setPointsOpen] = useState(false);
  const [weeklyRestOpen, setWeeklyRestOpen] = useState(false);
  const [weeklyReportOpen, setWeeklyReportOpen] = useState(false);
  const [activeReportWeekKey, setActiveReportWeekKey] = useState<string | null>(null);
  const [syncOpen, setSyncOpen] = useState(false);
  const autoPushRunningRef = useRef(false);

  const mainRef = useRef<HTMLElement>(null);
  const scrollBarRef = useRef<HTMLDivElement>(null);
  const coverDragRef = useRef(0);
  const swipeRafRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const flipSwapTimerRef = useRef<number | null>(null);
  const hasMainTransformRef = useRef(false);
  const swipeRef = useRef<{
    x: number;
    y: number;
    t: number;
    locked: "h" | "v" | null;
    blocked: boolean;
  } | null>(null);

  // Sync mobile status-bar theme-color + prevent background scroll leak behind cover
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) {
      meta.content = showCover ? "#F1F4FE" : "#F2F4F8";
    }
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    if (showCover) {
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";
    }
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [showCover]);

  // Ref-driven flowing prism scroll progress bar at top edge (zero React re-renders)
  useEffect(() => {
    if (showCover) return;
    let rafId: number | null = null;
    const updateBar = () => {
      rafId = null;
      const el = scrollBarRef.current;
      if (!el) return;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.max(0, Math.min(1, window.scrollY / max));
      el.style.transform = `scaleX(${ratio})`;
    };
    const onScroll = () => {
      if (rafId === null) rafId = requestAnimationFrame(updateBar);
    };
    updateBar();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [showCover, tab]);

  useEffect(() => {
    return () => {
      if (swipeRafRef.current !== null) cancelAnimationFrame(swipeRafRef.current);
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
      if (flipSwapTimerRef.current !== null) window.clearTimeout(flipSwapTimerRef.current);
    };
  }, []);

  // Reset mainRef flip-out styles SYNCHRONOUSLY AFTER React swaps in the new tab DOM
  // and BEFORE browser paint -> guarantees zero 1-frame flash of the previous tab!
  useLayoutEffect(() => {
    hasMainTransformRef.current = false;
    coverDragRef.current = 0;
    const el = mainRef.current;
    if (el) {
      el.style.transition = "";
      el.style.transform = "";
      el.style.opacity = "";
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [tab]);

  const clearMainTransform = (animate: boolean) => {
    const el = mainRef.current;
    coverDragRef.current = 0;
    if (!el) return;
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    // Never touch mainRef styles if no horizontal drag transform was ever applied!
    if (!hasMainTransformRef.current) return;

    if (!animate) {
      hasMainTransformRef.current = false;
      el.style.transition = "";
      el.style.transform = "";
      el.style.opacity = "";
      return;
    }
    el.style.transition =
      "transform 0.34s cubic-bezier(0.34, 1.32, 0.64, 1), opacity 0.24s ease";
    el.style.transform = "perspective(1320px) translate3d(0, 0, 0) rotateY(0deg) scale(1)";
    el.style.opacity = "1";
    resetTimerRef.current = window.setTimeout(() => {
      hasMainTransformRef.current = false;
      if (mainRef.current) {
        mainRef.current.style.transition = "";
        mainRef.current.style.transform = "";
        mainRef.current.style.opacity = "";
      }
      resetTimerRef.current = null;
    }, 350);
  };

  const unmasteredMistakes = useN2Store((s) => s.mistakes.filter((m) => !m.mastered).length);
  const anyModalOpen = pointsOpen || weeklyRestOpen || weeklyReportOpen || syncOpen;

  useEffect(() => {
    return initCloudSyncLifecycle();
  }, []);

  useEffect(() => {
    const runSettle = () => {
      const res = useN2Store.getState().settleMissedDays();
      if (res.missedDates.length > 0) {
        useN2Store
          .getState()
          .toast(
            `过去 ${res.missedDates.length} 天未上线打卡（${res.missedDates.join("、")}），已自动扣除 ${
              res.totalDeducted
            } PTS`,
            "warn"
          );
      }
    };
    runSettle();
    const onVisible = () => {
      if (document.visibilityState === "visible") runSettle();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // Weekend automatic AI Weekly Report push & bonus points settlement
  useEffect(() => {
    const checkWeeklyPush = async () => {
      if (autoPushRunningRef.current) return;
      const latest = useN2Store.getState();
      const today = todayStr();
      const targetWk = getAutoPushTargetWeekKey(latest, today);
      if (!targetWk) return;

      autoPushRunningRef.current = true;
      try {
        const report = await generateWeeklyReport(latest, targetWk, {
          trigger: "auto",
          asOfDate: today,
        });
        const saved = useN2Store
          .getState()
          .saveWeeklyReport({ ...report, read: false }, { grantReward: true });
        useN2Store
          .getState()
          .toast(
            saved.pointsGranted > 0
              ? `周末 AI 周报已送达！获赠奖励 +${saved.pointsGranted} PTS`
              : `周末 AI 周报（${targetWk}）已送达，点击查看复盘`,
            "ok"
          );
        if (
          typeof Notification !== "undefined" &&
          latest.settings.notificationsEnabled &&
          Notification.permission === "granted"
        ) {
          try {
            new Notification("N2-FLOW 周末 AI 周报已送达", {
              body: `${saved.report.headline}${
                saved.pointsGranted > 0 ? `（奖励 +${saved.pointsGranted} PTS）` : ""
              }`,
            });
          } catch {
            // Ignore notification permission / runtime errors
          }
        }
      } finally {
        autoPushRunningRef.current = false;
      }
    };

    const timer = window.setTimeout(() => {
      void checkWeeklyPush();
    }, 800);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void checkWeeklyPush();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    const hash = window.location.hash;
    if (!hash || !hash.startsWith("#sync=")) return;
    try {
      const data = decodeSyncCode(hash);
      useN2Store.getState().importData(data);
      useN2Store.getState().toast("已通过同步链接自动导入全部学习进度！", "ok");
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } catch {
      useN2Store.getState().toast("同步链接无效，请重新生成", "warn");
    }
  }, []);

  /**
   * 3D Optical Glass Flip Exit -> Staggered Element Cascade Entrance
   * Zero backdrop-filter toggle, zero sheen flash, synchronous useLayoutEffect reset ->
   * 100% flicker-free 120fps on mobile Safari / Chrome / WeChat WebView.
   */
  const switchTab = (
    next: NavTab,
    dir: "left" | "right" | null = null,
    options?: { targetNotebookSection?: "mistakes" | "settings" }
  ) => {
    if (next === tab && next === navTab) return;
    setNavTab(next);

    if (flipSwapTimerRef.current !== null) {
      window.clearTimeout(flipSwapTimerRef.current);
      flipSwapTimerRef.current = null;
    }

    const fromIdx = TAB_ORDER.indexOf(tab);
    const toIdx = TAB_ORDER.indexOf(next);
    const resolvedDir: "left" | "right" = dir ?? (toIdx >= fromIdx ? "right" : "left");

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    const el = mainRef.current;

    const commitSwap = () => {
      if (next === "notebook") {
        setNotebookInitSection(options?.targetNotebookSection ?? "mistakes");
      }
      setTabAnimDir(resolvedDir);
      setTab(next);
    };

    if (reduced || !el) {
      commitSwap();
      return;
    }

    // Phase 1: Crisp 3D optical glass flip-out (flush current drag transform if transitioning from touchmove)
    if (el.style.transition === "none") {
      void el.offsetWidth;
    }
    hasMainTransformRef.current = true;
    const sign = resolvedDir === "right" ? -1 : 1;
    coverDragRef.current = sign * 0.42;

    el.style.transition =
      "transform 0.155s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.14s ease";
    el.style.transform = `perspective(1320px) translate3d(${sign * 42}px, 0, -68px) rotateY(${sign * 34}deg) scale(0.94)`;
    el.style.opacity = "0";

    flipSwapTimerRef.current = window.setTimeout(() => {
      flipSwapTimerRef.current = null;
      commitSwap();
    }, 165);
  };

  const openWeeklyReport = (weekKey?: string) => {
    setActiveReportWeekKey(weekKey ?? null);
    setWeeklyReportOpen(true);
  };

  const openAISettings = () => {
    setHighlightMistakeId(null);
    switchTab("notebook", "right", { targetNotebookSection: "settings" });
  };

  const openNotebookMistake = (mistakeId?: string) => {
    setHighlightMistakeId(mistakeId ?? null);
    switchTab("notebook", "right", { targetNotebookSection: "mistakes" });
  };

  const onTouchStart = (e: React.TouchEvent) => {
    if (showCover || anyModalOpen || e.touches.length !== 1) return;
    const t = e.touches[0];
    swipeRef.current = {
      x: t.clientX,
      y: t.clientY,
      t: Date.now(),
      locked: null,
      blocked: isSwipeBlockedTarget(e.target),
    };
  };

  const onTouchMove = (e: React.TouchEvent) => {
    const s = swipeRef.current;
    if (!s || s.blocked || showCover || anyModalOpen || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;

    if (!s.locked) {
      if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.45) {
        s.locked = "h";
      } else if (Math.abs(dy) > 12) {
        s.locked = "v";
        return;
      } else {
        return;
      }
    }

    if (s.locked === "h") {
      const idx = TAB_ORDER.indexOf(tab);
      const atLeftEdge = idx === 0 && dx > 0;
      const atRightEdge = idx === TAB_ORDER.length - 1 && dx < 0;
      const damp = atLeftEdge || atRightEdge ? 0.14 : 0.36;
      const tx = dx * damp;
      const p = Math.max(-1, Math.min(1, (dx / 240) * (atLeftEdge || atRightEdge ? 0.35 : 1)));
      const absP = Math.abs(p);

      if (swipeRafRef.current !== null) cancelAnimationFrame(swipeRafRef.current);
      swipeRafRef.current = requestAnimationFrame(() => {
        swipeRafRef.current = null;
        if (mainRef.current) {
          hasMainTransformRef.current = true;
          coverDragRef.current = p * 0.45;
          mainRef.current.style.transition = "none";
          mainRef.current.style.transform = `perspective(1320px) translate3d(${tx}px, 0, ${-absP * 48}px) rotateY(${p * 24}deg) scale(${1 - absP * 0.038})`;
          mainRef.current.style.opacity = String(Math.max(0.55, 1 - absP * 0.32));
        }
      });
    }
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const s = swipeRef.current;
    swipeRef.current = null;
    if (swipeRafRef.current !== null) {
      cancelAnimationFrame(swipeRafRef.current);
      swipeRafRef.current = null;
    }

    if (!s || s.blocked || s.locked === "v") {
      clearMainTransform(true);
      return;
    }

    const changed = e.changedTouches[0];
    if (!changed) {
      clearMainTransform(true);
      return;
    }
    const rawDx = changed.clientX - s.x;
    const rawDy = changed.clientY - s.y;
    const isHorizontal =
      s.locked === "h" || (Math.abs(rawDx) > 52 && Math.abs(rawDx) > Math.abs(rawDy) * 1.5);
    if (!isHorizontal) {
      clearMainTransform(true);
      return;
    }

    const elapsed = Math.max(1, Date.now() - s.t);
    const velocity = Math.abs(rawDx) / elapsed;
    const idx = TAB_ORDER.indexOf(tab);

    const passedThreshold = Math.abs(rawDx) > 58 || (Math.abs(rawDx) > 32 && velocity > 0.3);
    if (!passedThreshold) {
      clearMainTransform(true);
      return;
    }

    if (rawDx < 0 && idx < TAB_ORDER.length - 1) {
      switchTab(TAB_ORDER[idx + 1], "right");
    } else if (rawDx > 0 && idx > 0) {
      switchTab(TAB_ORDER[idx - 1], "left");
    } else {
      clearMainTransform(true);
    }
  };

  const tabAnimClass =
    tabAnimDir === "right"
      ? "tab-glass-right"
      : tabAnimDir === "left"
      ? "tab-glass-left"
      : "";

  return (
    <div className="swiss-canvas">
      {/* Persistent 120fps Interactive WebGL Fluid Background (Cover <-> Main Ambient + Gentle Local Drift) */}
      <FluidBackdrop
        mode={showCover ? "cover" : "ambient"}
        dragOffsetRef={coverDragRef}
      />

      {/* Iridescent Liquid Glass Cover (shares persistent WebGL fluid underneath with zero flash) */}
      {showCover ? (
        <LiquidCover dragOffsetRef={coverDragRef} onEnter={() => setShowCover(false)} />
      ) : (
        <>
          {/* Luminous Prism Top Reading Progress Hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2.5px] bg-transparent"
          >
            <div
              ref={scrollBarRef}
              className="h-full w-full origin-left bg-gradient-to-r from-rose-500 via-violet-500 to-cyan-500"
              style={{ transform: "scaleX(0)" }}
            />
          </div>

          {/* Main Centered Liquid Glass Shell with 3D Optical Glass Flip Tab Switching */}
          <main
            ref={mainRef}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            onTouchCancel={() => {
              swipeRef.current = null;
              if (swipeRafRef.current !== null) {
                cancelAnimationFrame(swipeRafRef.current);
                swipeRafRef.current = null;
              }
              clearMainTransform(true);
            }}
            style={{ touchAction: "pan-y" }}
            className="relative z-10 mx-auto min-h-dvh w-full max-w-[560px]"
          >
            <div key={tab} className={tabAnimClass}>
              {tab === "today" && (
                <TodayPage
                  onOpenPoints={() => setPointsOpen(true)}
                  onOpenWeeklyRest={() => setWeeklyRestOpen(true)}
                  onOpenWeeklyReport={openWeeklyReport}
                  onOpenSync={() => setSyncOpen(true)}
                  onOpenCover={() => setShowCover(true)}
                />
              )}
              {tab === "coach" && (
                <CoachPage
                  onGoSettings={openAISettings}
                  onGoNotebook={openNotebookMistake}
                  onOpenWeeklyReport={openWeeklyReport}
                />
              )}
              {tab === "roadmap" && (
                <RoadmapPage onOpenWeeklyRest={() => setWeeklyRestOpen(true)} />
              )}
              {tab === "notebook" && (
                <NotebookPage
                  key={notebookInitSection}
                  initialSection={notebookInitSection}
                  highlightMistakeId={highlightMistakeId}
                  onClearHighlight={() => setHighlightMistakeId(null)}
                  onOpenPoints={() => setPointsOpen(true)}
                  onOpenWeeklyRest={() => setWeeklyRestOpen(true)}
                  onOpenSync={() => setSyncOpen(true)}
                />
              )}
            </div>
          </main>

          {/* Apple iOS 26 Floating Capsule Navigation Dock */}
          <BottomNav
            tab={navTab}
            onChange={(next) => {
              const fromIdx = TAB_ORDER.indexOf(navTab);
              const toIdx = TAB_ORDER.indexOf(next);
              switchTab(next, toIdx > fromIdx ? "right" : toIdx < fromIdx ? "left" : null);
            }}
            badges={{ notebook: unmasteredMistakes }}
          />
        </>
      )}

      {/* Global Interactive Liquid Glass Sheets */}
      <PointsModal open={pointsOpen} onClose={() => setPointsOpen(false)} />
      <WeeklyRestModal
        open={weeklyRestOpen}
        onClose={() => setWeeklyRestOpen(false)}
        onOpenPoints={() => setPointsOpen(true)}
      />
      <WeeklyReportModal
        open={weeklyReportOpen}
        initialWeekKey={activeReportWeekKey}
        onClose={() => setWeeklyReportOpen(false)}
        onGoCoach={() => switchTab("coach", "right")}
      />
      <SyncModal open={syncOpen} onClose={() => setSyncOpen(false)} />
      <ToastStack />
    </div>
  );
}
