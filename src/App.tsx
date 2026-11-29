import { useEffect, useState } from "react";
import { useN2Store } from "./store/useN2Store";
import { initCloudSyncLifecycle } from "./store/useCloudStore";
import { decodeSyncCode } from "./engine/export";
import { BottomNav, type NavTab, ToastStack } from "./components/SwissUI";
import { PointsModal } from "./components/PointsModal";
import { WeeklyRestModal } from "./components/WeeklyRestModal";
import { SyncModal } from "./components/SyncModal";
import { TodayPage } from "./pages/TodayPage";
import { CoachPage } from "./pages/CoachPage";
import { RoadmapPage } from "./pages/RoadmapPage";
import { NotebookPage } from "./pages/NotebookPage";

export default function App() {
  const [tab, setTab] = useState<NavTab>("today");
  const [notebookInitSection, setNotebookInitSection] = useState<"mistakes" | "settings">("mistakes");
  const [pointsOpen, setPointsOpen] = useState(false);
  const [weeklyRestOpen, setWeeklyRestOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);

  const unmasteredMistakes = useN2Store((s) => s.mistakes.filter((m) => !m.mastered).length);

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

  const openAISettings = () => {
    setNotebookInitSection("settings");
    setTab("notebook");
  };

  return (
    <div className="swiss-canvas">
      {/* Ambient Animated Swiss Chromatic Gradient Orbs behind Frosted Glass */}
      <div className="swiss-ambient" aria-hidden="true">
        <div className="swiss-orb swiss-orb-red" />
        <div className="swiss-orb swiss-orb-cobalt" />
        <div className="swiss-orb swiss-orb-pearl" />
      </div>

      {/* Main Centered Precision Swiss Shell */}
      <main className="relative z-10 mx-auto min-h-dvh w-full max-w-[560px]">
        {tab === "today" && (
          <TodayPage
            onOpenPoints={() => setPointsOpen(true)}
            onOpenWeeklyRest={() => setWeeklyRestOpen(true)}
            onOpenSync={() => setSyncOpen(true)}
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
      </main>

      {/* Floating Frosted Glass Navigation Dock */}
      <BottomNav
        tab={tab}
        onChange={(next) => {
          if (next === "notebook") setNotebookInitSection("mistakes");
          setTab(next);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        badges={{ notebook: unmasteredMistakes }}
      />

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
