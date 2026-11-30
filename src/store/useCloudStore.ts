import { create } from "zustand";
import {
  type CloudConfig,
  type CloudSyncStatus,
  computeSnapshotDigest,
  decodeCloudConfigHash,
  fetchCloudState,
  getDeviceId,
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

// Monotonic local mutation tracking to guarantee cloud NEVER overwrites active local edits
let localMutationSeq = 0;
let lastLocalMutationMs = 0;
let pendingPush = false;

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
        localMutationSeq = 0;
        lastLocalMutationMs = 0;
        pendingPush = false;
        saveCloudMeta({ rev: 0, updatedAt: 0, hasLocalMutations: false, localUpdatedAt: 0 });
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

    if (forceAdopt && pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
      pendingPush = false;
    }

    const capturedSeq = localMutationSeq;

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
      const localHasUnpushed =
        localMutationSeq !== capturedSeq ||
        meta.hasLocalMutations ||
        pushTimer !== null ||
        inFlightPush !== null ||
        pendingPush;

      if (res.exists && res.state) {
        // Active local progress ALWAYS takes priority unless user explicitly clicked "拉取最新" (forceAdopt)
        if (!forceAdopt && localHasUnpushed) {
          set({ hydrated: true });
          await get().pushNow({ force: false, silent: true });
          return true;
        }

        const myDeviceId = getDeviceId();
        const isFromOtherDevice = !res.deviceId || res.deviceId !== myDeviceId;
        const isFreshDevice = meta.rev === 0 && !meta.localUpdatedAt && res.rev >= 1;
        const isStrictlyNewerFromOtherDevice = res.rev > meta.rev && isFromOtherDevice;
        const shouldAdopt = forceAdopt || isFreshDevice || isStrictlyNewerFromOtherDevice;

        if (shouldAdopt) {
          isApplyingRemote = true;
          try {
            useN2Store.getState().applyCloudSnapshot(res.state);
            const updatedState = useN2Store.getState();
            lastSyncedDigest = computeSnapshotDigest(updatedState);
            pendingPush = false;
            saveCloudMeta({
              rev: res.rev,
              updatedAt: res.updatedAt || Date.now(),
              hasLocalMutations: false,
              localUpdatedAt: meta.localUpdatedAt ?? 0,
            });
            set({
              rev: res.rev,
              lastSyncedAt: res.updatedAt || Date.now(),
              status: "synced",
              error: null,
              hydrated: true,
            });
            if (!silent || (!initial && isStrictlyNewerFromOtherDevice)) {
              useN2Store.getState().toast("已从云端拉取最新学习进度", "ok");
            }
          } finally {
            isApplyingRemote = false;
          }
          return true;
        }

        // Own earlier push (e.g. keepalive) bumped server rev on same device: align rev watermark silently
        if (res.rev > meta.rev && !isFromOtherDevice) {
          saveCloudMeta({
            ...meta,
            rev: res.rev,
            updatedAt: res.updatedAt || meta.updatedAt || Date.now(),
          });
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
    if (!keepalive && inFlightPush) {
      pendingPush = true;
      return inFlightPush;
    }

    let shouldChain = false;

    const task = (async () => {
      if (!keepalive) set({ status: "pushing", error: null });
      const meta = loadCloudMeta();
      const capturedSeq = localMutationSeq;
      const state = useN2Store.getState();
      const digest = computeSnapshotDigest(state);

      let finalRes = await pushCloudState(cfg, state, {
        baseRev: meta.rev,
        nextRev: meta.rev + 1,
        force,
        keepalive,
      });
      let finalSeq = capturedSeq;
      let finalDigest = digest;

      // Local-first conflict resolution:
      // If server rev moved ahead (409 stale), NEVER roll back active local progress!
      // Rebase onto latest server rev and push the freshest local state once with force=true.
      if (finalRes.stale) {
        const latestSeq = localMutationSeq;
        const latestState = useN2Store.getState();
        const latestDigest = computeSnapshotDigest(latestState);
        const serverRev = Math.max(meta.rev, finalRes.rev);
        finalRes = await pushCloudState(cfg, latestState, {
          baseRev: serverRev,
          nextRev: serverRev + 1,
          force: true,
          keepalive,
        });
        finalSeq = latestSeq;
        finalDigest = latestDigest;
      }

      if (finalRes.ok) {
        lastSyncedDigest = finalDigest;
        const stillDirty = localMutationSeq !== finalSeq || pendingPush;
        pendingPush = false;
        shouldChain = stillDirty && !keepalive;
        saveCloudMeta({
          rev: finalRes.rev,
          updatedAt: finalRes.updatedAt,
          hasLocalMutations: stillDirty,
          localUpdatedAt: loadCloudMeta().localUpdatedAt ?? meta.localUpdatedAt ?? 0,
        });
        set({
          rev: finalRes.rev,
          lastSyncedAt: finalRes.updatedAt,
          status: stillDirty ? "pushing" : "synced",
          error: null,
        });
        if (!silent && !stillDirty) {
          useN2Store.getState().toast("当前进度已保存到云端", "ok");
        }
        return true;
      }

      const latestMeta = loadCloudMeta();
      saveCloudMeta({
        ...latestMeta,
        hasLocalMutations: true,
      });
      set({
        status: navigator.onLine ? "error" : "offline",
        error: finalRes.error ?? "云端保存失败",
      });
      return false;
    })();

    if (!keepalive) {
      const tracked = task.finally(() => {
        if (inFlightPush === tracked) {
          inFlightPush = null;
        }
        if (shouldChain) {
          void get().pushNow({ force: false, silent: true });
        }
      });
      inFlightPush = tracked;
      return tracked;
    }
    return task;
  },

  syncNow: async () => {
    const meta = loadCloudMeta();
    if (meta.hasLocalMutations || pendingPush || pushTimer !== null) {
      await get().pushNow({ force: false, silent: false });
    } else {
      await get().pullNow({ initial: false, silent: false });
    }
  },
}));

/** Starts background pull-on-load, local-first auto-save on every edit, and safe focus sync */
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

  // 1. Initial pull on startup (local edits made while pulling automatically win!)
  void useCloudStore.getState().pullNow({ initial: true, silent: true });

  // 2. Auto-save on ANY persisted state mutation (always mark dirty immediately, even pre-hydration)
  const unsubStore = useN2Store.subscribe((nextState) => {
    if (isApplyingRemote) return;
    const digest = computeSnapshotDigest(nextState);
    if (digest === lastSyncedDigest) return;

    localMutationSeq += 1;
    lastLocalMutationMs = Date.now();
    const meta = loadCloudMeta();
    saveCloudMeta({
      ...meta,
      hasLocalMutations: true,
      localUpdatedAt: lastLocalMutationMs,
    });

    const cloud = useCloudStore.getState();
    if (!cloud.config.enabled) return;

    if (!cloud.hydrated) {
      pendingPush = true;
      useCloudStore.setState({ status: "pushing" });
      return;
    }

    if (pushTimer) clearTimeout(pushTimer);
    useCloudStore.setState({ status: "pushing" });
    pushTimer = setTimeout(() => {
      pushTimer = null;
      void useCloudStore.getState().pushNow({ force: false, silent: true });
    }, 600);
  });

  // 3. Flush local edits first; only pull from another device when genuinely idle
  const onFocusOrVisible = () => {
    if (document.visibilityState === "hidden") return;
    const meta = loadCloudMeta();
    if (meta.hasLocalMutations || pushTimer !== null || inFlightPush !== null || pendingPush) {
      void useCloudStore.getState().pushNow({ force: false, silent: true });
    } else if (Date.now() - lastLocalMutationMs > 5000) {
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

  // 4. Periodic 15s check ONLY retries unpushed local mutations (never auto-overwrites active session!)
  const intervalId = setInterval(() => {
    if (document.visibilityState !== "visible") return;
    if (pushTimer || isApplyingRemote || inFlightPush) return;
    const meta = loadCloudMeta();
    if (meta.hasLocalMutations || pendingPush) {
      pendingPush = false;
      void useCloudStore.getState().pushNow({ force: false, silent: true });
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
