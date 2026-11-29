import React, { useEffect, useRef, useState } from "react";
import { useN2Store } from "./store/useN2Store";
import { initCloudSyncLifecycle } from "./store/useCloudStore";
import { decodeSyncCode } from "./engine/export";
import { BottomNav, type NavTab, ToastStack } from "./components/SwissUI";
import { LiquidCover } from "./components/LiquidCover";
import { PointsModal } from "./components/PointsModal";
import { WeeklyRestModal } from "./components/WeeklyRestModal";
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
    // Skip horizontal scroll containers so swiping inside tables / chip strips works naturally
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
  const [tabAnimDir, setTabAnimDir] = useState<"left" | "right" | null>(null);
  const [notebookInitSection, setNotebookInitSection] = useState<"mistakes" | "settings">("mistakes");
  const [pointsOpen, setPointsOpen] = useState(false);
  const [weeklyRestOpen, setWeeklyRestOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);

  // Mobile horizontal swipe tab-switching state (ref-driven for zero re-renders during drag)
  const mainRef = useRef<HTMLElement>(null);
  const swipeRafRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const swipeRef = useRef<{
    x: number;
    y: number;
    t: number;
    locked: "h" | "v" | null;
    blocked: boolean;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (swipeRafRef.current !== null) cancelAnimationFrame(swipeRafRef.current);
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    };
  }, []);

  const clearMainTransform = (animate: boolean) => {
    const el = mainRef.current;
    if (!el) return;
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (!animate) {
      el.style.transition = "";
      el.style.transform = "";
      return;
    }
    el.style.transition = "transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)";
    el.style.transform = "translate3d(0, 0, 0)";
    resetTimerRef.current = window.setTimeout(() => {
      if (mainRef.current) {
        mainRef.current.style.transition = "";
        mainRef.current.style.transform = "";
      }
      resetTimerRef.current = null;
    }, 250);
  };

  const unmasteredMistakes = useN2Store((s) => s.mistakes.filter((m) => !m.mastered).length);
  const anyModalOpen = pointsOpen || weeklyRestOpen || syncOpen;

  // Start real-time cloud auto-sync (pull on launch, auto-save on every change, live 15s refresh)
  useEffect(() => {
    return initCloudSyncLifecycle();
  }, []);

  // Automatic missed-day check-in penalty settlement on launch & day rollover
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

  // Automatic URL Hash Sync (#sync=N2F2:...) for seamless phone <-> PC handoff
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

  const switchTab = (next: NavTab, dir: "left" | "right" | null = null) => {
    if (next === tab) return;
    if (next === "notebook") setNotebookInitSection("mistakes");
    setTabAnimDir(dir);
    setTab(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const openAISettings = () => {
    setNotebookInitSection("settings");
    setTabAnimDir("right");
    setTab("notebook");
  };

  // --- Mobile Horizontal Swipe Handlers ---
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
      const damp = atLeftEdge || atRightEdge ? 0.14 : 0.32;
      const nextDx = dx * damp;
      if (swipeRafRef.current !== null) cancelAnimationFrame(swipeRafRef.current);
      swipeRafRef.current = requestAnimationFrame(() => {
        swipeRafRef.current = null;
        if (mainRef.current) {
          mainRef.current.style.transition = "none";
          mainRef.current.style.transform = `translate3d(${nextDx}px, 0, 0)`;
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

    const passedThreshold = Math.abs(rawDx) > 60 || (Math.abs(rawDx) > 34 && velocity > 0.32);
    if (!passedThreshold) {
      clearMainTransform(true);
      return;
    }

    // Swipe Left (finger moves right -> left) => Next tab on the right
    if (rawDx < 0 && idx < TAB_ORDER.length - 1) {
      clearMainTransform(false);
      switchTab(TAB_ORDER[idx + 1], "right");
    }
    // Swipe Right (finger moves left -> right) => Previous tab on the left
    else if (rawDx > 0 && idx > 0) {
      clearMainTransform(false);
      switchTab(TAB_ORDER[idx - 1], "left");
    } else {
      clearMainTransform(true);
    }
  };

  const tabAnimClass =
    tabAnimDir === "right"
      ? "anim-tab-right"
      : tabAnimDir === "left"
      ? "anim-tab-left"
      : "";

  return (
    <div className="swiss-canvas">
      {/* Liquid Glass Morphing Gradient Cover Screen (Swipe left or right to flip & enter) */}
      {showCover && <LiquidCover onEnter={() => setShowCover(false)} />}

      {/* Ambient Animated Swiss Chromatic Gradient Orbs (paused while cover is active to save mobile GPU) */}
      {!showCover && (
        <div className="swiss-ambient" aria-hidden="true">
          <div className="swiss-orb swiss-orb-red" />
          <div className="swiss-orb swiss-orb-cobalt" />
          <div className="swiss-orb swiss-orb-pearl" />
        </div>
      )}

      {/* Main Centered Precision Swiss Shell with Mobile Horizontal Swipe Navigation */}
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
              onOpenSync={() => setSyncOpen(true)}
              onOpenCover={() => setShowCover(true)}
            />
          )}
          {tab === "coach" && <CoachPage onGoSettings={openAISettings} />}
          {tab === "roadmap" && <RoadmapPage onOpenWeeklyRest={() => setWeeklyRestOpen(true)} />}
          {tab === "notebook" && (
            <NotebookPage
              key={notebookInitSection}
              initialSection={notebookInitSection}
              onOpenPoints={() => setPointsOpen(true)}
              onOpenWeeklyRest={() => setWeeklyRestOpen(true)}
              onOpenSync={() => setSyncOpen(true)}
            />
          )}
        </div>
      </main>

      {/* Floating Frosted Glass Navigation Dock */}
      {!showCover && (
        <BottomNav
          tab={tab}
          onChange={(next) => {
            const fromIdx = TAB_ORDER.indexOf(tab);
            const toIdx = TAB_ORDER.indexOf(next);
            switchTab(next, toIdx > fromIdx ? "right" : toIdx < fromIdx ? "left" : null);
          }}
          badges={{ notebook: unmasteredMistakes }}
        />
      )}

      {/* Global Interactive Glass Sheets */}
      <PointsModal open={pointsOpen} onClose={() => setPointsOpen(false)} />
      <WeeklyRestModal
        open={weeklyRestOpen}
        onClose={() => setWeeklyRestOpen(false)}
        onOpenPoints={() => setPointsOpen(true)}
      />
      <SyncModal open={syncOpen} onClose={() => setSyncOpen(false)} />
      <ToastStack />
    </div>
  );
}
