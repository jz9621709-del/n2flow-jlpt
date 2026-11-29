import { create } from "zustand";
import {
  type CloudConfig,
  type CloudSyncStatus,
  computeSnapshotDigest,
  decodeCloudConfigHash,
  fetchCloudState,
  loadCloudConfig,
  loadCloudMeta,
  pushCloudState,
  saveCloudConfig,
  saveCloudMeta,
} from "../engine/cloudSync";
import { useN2Store } from "./useN2Store";

interface CloudStoreState {
  config: CloudConfig;
  status: CloudSyncStatus;
  error: string | null;
  rev: number;
  lastSyncedAt: number | null;
  hydrated: boolean;

  setConfig: (patch: Partial<CloudConfig>) => void;
  pullNow: (options?: { initial?: boolean; silent?: boolean; forceAdopt?: boolean }) => Promise<boolean>;
  pushNow: (options?: { force?: boolean; keepalive?: boolean; silent?: boolean }) => Promise<boolean>;
  syncNow: () => Promise<void>;
}

let isApplyingRemote = false;
let lastSyncedDigest = "";
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let started = false;
let inFlightPull: Promise<boolean> | null = null;
let inFlightPush: Promise<boolean> | null = null;

export const useCloudStore = create<CloudStoreState>((set, get) => ({
  config: loadCloudConfig(),
  status: "idle",
  error: null,
  rev: loadCloudMeta().rev,
  lastSyncedAt: loadCloudMeta().updatedAt || null,
  hydrated: false,

  setConfig: (patch) => {
    const next: CloudConfig = { ...get().config, ...patch };
    saveCloudConfig(next);
    set({ config: next, error: null });
    if (next.enabled) {
      // Reset local rev watermark when switching room/endpoint so we pull cleanly
      if (patch.roomKey || patch.endpoint) {
        saveCloudMeta({ rev: 0, updatedAt: 0, hasLocalMutations: false });
        set({ rev: 0, hydrated: false });
      }
      void get().pullNow({ initial: true, silent: false });
    } else {
      set({ status: "idle" });
    }
  },

  pullNow: async (options = {}) => {
    const { initial = false, silent = true, forceAdopt = false } = options;
    const cfg = get().config;
    if (!cfg.enabled) {
      set({ hydrated: true, status: "idle" });
      return false;
    }
    if (inFlightPull) return inFlightPull;

    inFlightPull = (async () => {
      if (!silent || initial) set({ status: "pulling", error: null });
      const res = await fetchCloudState(cfg);

      if (!res.ok) {
        set({
          status: navigator.onLine ? "error" : "offline",
          error: res.error ?? "云端连接失败",
          hydrated: true,
        });
        return false;
      }

      const meta = loadCloudMeta();
      const currentState = useN2Store.getState();

      if (res.exists && res.state) {
        const shouldAdopt =
          forceAdopt ||
          res.rev > meta.rev ||
          (!meta.hasLocalMutations && res.rev >= 1) ||
          (res.rev === meta.rev && res.updatedAt > meta.updatedAt);

        if (shouldAdopt) {
          isApplyingRemote = true;
          try {
            useN2Store.getState().applyCloudSnapshot(res.state);
            const updatedState = useN2Store.getState();
            lastSyncedDigest = computeSnapshotDigest(updatedState);
            saveCloudMeta({
              rev: res.rev,
              updatedAt: res.updatedAt || Date.now(),
              hasLocalMutations: false,
            });
            set({
              rev: res.rev,
              lastSyncedAt: res.updatedAt || Date.now(),
              status: "synced",
              error: null,
              hydrated: true,
            });
            if (!silent) {
              useN2Store.getState().toast("已从云端拉取最新学习进度", "ok");
            }
          } finally {
            isApplyingRemote = false;
          }
          return true;
        }

        // Local has unpushed edits ahead of server -> push them now!
        if (meta.hasLocalMutations) {
          set({ hydrated: true });
          await get().pushNow({ force: false, silent: true });
          return true;
        }

        lastSyncedDigest = computeSnapshotDigest(currentState);
        set({
          rev: Math.max(meta.rev, res.rev),
          lastSyncedAt: res.updatedAt || meta.updatedAt || Date.now(),
          status: "synced",
          error: null,
          hydrated: true,
        });
        return true;
      }

      // Cloud room is empty -> seed cloud with current local state!
      set({ hydrated: true });
      await get().pushNow({ force: true, silent: true });
      return true;
    })().finally(() => {
      inFlightPull = null;
    });

    return inFlightPull;
  },

  pushNow: async (options = {}) => {
    const { force = false, keepalive = false, silent = true } = options;
    const cfg = get().config;
    if (!cfg.enabled) return false;
    if (!keepalive && inFlightPush) return inFlightPush;

    const task = (async () => {
      if (!keepalive) set({ status: "pushing", error: null });
      const meta = loadCloudMeta();
      const state = useN2Store.getState();
      const digest = computeSnapshotDigest(state);
      const nextRev = meta.rev + 1;

      const res = await pushCloudState(cfg, state, {
        baseRev: meta.rev,
        nextRev,
        force,
        keepalive,
      });

      if (res.ok) {
        lastSyncedDigest = digest;
        saveCloudMeta({
          rev: res.rev,
          updatedAt: res.updatedAt,
          hasLocalMutations: false,
        });
        set({
          rev: res.rev,
          lastSyncedAt: res.updatedAt,
          status: "synced",
          error: null,
        });
        if (!silent) {
          useN2Store.getState().toast("当前进度已强制保存到云端", "ok");
        }
        return true;
      }

      // Server had a newer revision from another device -> adopt latest automatically!
      if (res.stale && res.serverState) {
        isApplyingRemote = true;
        try {
          useN2Store.getState().applyCloudSnapshot(res.serverState);
          lastSyncedDigest = computeSnapshotDigest(useN2Store.getState());
          saveCloudMeta({
            rev: res.rev,
            updatedAt: res.updatedAt || Date.now(),
            hasLocalMutations: false,
          });
          set({
            rev: res.rev,
            lastSyncedAt: res.updatedAt || Date.now(),
            status: "synced",
            error: null,
          });
          useN2Store.getState().toast("检测到另一台设备更新了进度，已自动同步最新数据", "info");
        } finally {
          isApplyingRemote = false;
        }
        return true;
      }

      set({
        status: navigator.onLine ? "error" : "offline",
        error: res.error ?? "云端保存失败",
      });
      return false;
    })();

    if (!keepalive) {
      inFlightPush = task.finally(() => {
        inFlightPush = null;
      });
      return inFlightPush;
    }
    return task;
  },

  syncNow: async () => {
    const meta = loadCloudMeta();
    if (meta.hasLocalMutations) {
      await get().pushNow({ force: false, silent: false });
    } else {
      await get().pullNow({ initial: false, silent: false });
    }
  },
}));

/** Starts background pull-on-load, auto-save on every edit, and cross-device live refresh */
export function initCloudSyncLifecycle(): () => void {
  if (typeof window === "undefined" || started) return () => {};
  started = true;

  // Check if opened via #cloud=... pairing link
  if (window.location.hash.startsWith("#cloud=")) {
    const parsed = decodeCloudConfigHash(window.location.hash);
    if (parsed) {
      useCloudStore.getState().setConfig(parsed);
      useN2Store.getState().toast("已连接云端同步空间！", "ok");
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }

  lastSyncedDigest = computeSnapshotDigest(useN2Store.getState());

  // 1. Initial pull BEFORE enabling auto-push
  void useCloudStore.getState().pullNow({ initial: true, silent: true });

  // 2. Auto-save on ANY persisted state mutation (debounced 600ms)
  const unsubStore = useN2Store.subscribe((nextState) => {
    if (isApplyingRemote) return;
    const cloud = useCloudStore.getState();
    if (!cloud.config.enabled || !cloud.hydrated) return;

    const digest = computeSnapshotDigest(nextState);
    if (digest === lastSyncedDigest) return;

    const meta = loadCloudMeta();
    saveCloudMeta({ ...meta, hasLocalMutations: true });

    if (pushTimer) clearTimeout(pushTimer);
    useCloudStore.setState({ status: "pushing" });
    pushTimer = setTimeout(() => {
      pushTimer = null;
      void useCloudStore.getState().pushNow({ force: false, silent: true });
    }, 600);
  });

  // 3. Re-pull when returning to tab / focusing window / network reconnect
  const onFocusOrVisible = () => {
    if (document.visibilityState === "hidden") return;
    const meta = loadCloudMeta();
    if (meta.hasLocalMutations) {
      void useCloudStore.getState().pushNow({ force: false, silent: true });
    } else {
      void useCloudStore.getState().pullNow({ initial: false, silent: true });
    }
  };

  const onPageHide = () => {
    if (pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
      void useCloudStore.getState().pushNow({ force: false, keepalive: true, silent: true });
    }
  };

  window.addEventListener("focus", onFocusOrVisible);
  window.addEventListener("online", onFocusOrVisible);
  document.addEventListener("visibilitychange", onFocusOrVisible);
  window.addEventListener("pagehide", onPageHide);

  // 4. Periodic 15s heartbeat while visible so phone <-> PC stay live automatically
  const intervalId = setInterval(() => {
    if (document.visibilityState !== "visible") return;
    if (pushTimer || isApplyingRemote) return;
    const meta = loadCloudMeta();
    if (!meta.hasLocalMutations) {
      void useCloudStore.getState().pullNow({ initial: false, silent: true });
    }
  }, 15_000);

  return () => {
    unsubStore();
    window.removeEventListener("focus", onFocusOrVisible);
    window.removeEventListener("online", onFocusOrVisible);
    document.removeEventListener("visibilitychange", onFocusOrVisible);
    window.removeEventListener("pagehide", onPageHide);
    clearInterval(intervalId);
    if (pushTimer) clearTimeout(pushTimer);
    started = false;
  };
}
