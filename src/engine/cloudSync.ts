import type { PersistedN2State } from "../types";

export type CloudSyncStatus = "idle" | "pulling" | "pushing" | "synced" | "offline" | "error";

export interface CloudConfig {
  enabled: boolean;
  endpoint: string;
  roomKey: string;
}

const CONFIG_STORAGE_KEY = "n2flow-cloud-config-v1";
const DEVICE_STORAGE_KEY = "n2flow-device-id-v1";
const META_STORAGE_KEY = "n2flow-cloud-meta-v1";

/**
 * Unified personal cloud sync backend (Netlify Functions + Netlify Blobs, China-direct without proxy).
 * All deployment links (GitHub Pages, Netlify, Cloudflare Workers) connect to this single source of truth.
 */
export const DEFAULT_CLOUD_ENDPOINT = "https://n2flow-jlpt.netlify.app/api/sync";
export const DEFAULT_CLOUD_ROOM = "n2f-jz96-8c4a7e2b91d5f036";

export interface CloudMeta {
  rev: number;
  updatedAt: number;
  hasLocalMutations: boolean;
  localUpdatedAt?: number;
}

export function getDeviceId(): string {
  if (typeof window === "undefined") return "ssr";
  let id = localStorage.getItem(DEVICE_STORAGE_KEY);
  if (!id) {
    id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(DEVICE_STORAGE_KEY, id);
  }
  return id;
}

export function loadCloudConfig(): CloudConfig {
  const defaults: CloudConfig = {
    enabled: true,
    endpoint: DEFAULT_CLOUD_ENDPOINT,
    roomKey: DEFAULT_CLOUD_ROOM,
  };
  if (typeof window === "undefined") return defaults;
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<CloudConfig>;
    let ep = parsed.endpoint?.trim() || defaults.endpoint;
    if (ep.includes("n2flow-jlpt-sync.netlify.app")) {
      ep = defaults.endpoint;
    }
    return {
      enabled: parsed.enabled !== false,
      endpoint: ep,
      roomKey: parsed.roomKey?.trim() || defaults.roomKey,
    };
  } catch {
    return defaults;
  }
}

export function saveCloudConfig(cfg: CloudConfig) {
  if (typeof window === "undefined") return;
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(cfg));
}

export function loadCloudMeta(): CloudMeta {
  const defaults: CloudMeta = {
    rev: 0,
    updatedAt: 0,
    hasLocalMutations: false,
    localUpdatedAt: 0,
  };
  if (typeof window === "undefined") return defaults;
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<CloudMeta>;
    return {
      rev: typeof parsed.rev === "number" ? parsed.rev : 0,
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
      hasLocalMutations: !!parsed.hasLocalMutations,
      localUpdatedAt: typeof parsed.localUpdatedAt === "number" ? parsed.localUpdatedAt : 0,
    };
  } catch {
    return defaults;
  }
}

export function saveCloudMeta(meta: CloudMeta) {
  if (typeof window === "undefined") return;
  localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
}

/** Strips sensitive local-only fields (like BYOK API key) before syncing to cloud */
export function buildSyncableSnapshot(state: PersistedN2State): PersistedN2State {
  return {
    version: state.version,
    startDate: state.startDate,
    currentLesson: state.currentLesson,
    dayPhase: state.dayPhase,
    paceDaysPerLesson: state.paceDaysPerLesson,
    lessonDays: state.lessonDays,
    lessonWordCounts: state.lessonWordCounts,
    postpones: state.postpones,
    unitReviewEnabled: state.unitReviewEnabled,
    completedUnitReviews: state.completedUnitReviews,
    lessons: state.lessons,
    reviewCards: state.reviewCards,
    restDates: state.restDates,
    weeklyRestByWeek: state.weeklyRestByWeek,
    redeemedRestDates: state.redeemedRestDates,
    forceMajeureDates: state.forceMajeureDates,
    penalizedDates: state.penalizedDates,
    lastPenaltySettledDate: state.lastPenaltySettledDate,
    points: state.points,
    pointsLedger: state.pointsLedger.slice(0, 60),
    reviewPointsByDate: state.reviewPointsByDate,
    customTasks: state.customTasks,
    checkins: state.checkins,
    mistakes: state.mistakes,
    chats: state.chats.slice(-20),
    weeklyReports: (state.weeklyReports ?? []).slice(0, 16),
    coachContext: state.coachContext,
    settings: {
      ...state.settings,
      ai: {
        ...state.settings.ai,
        apiKey: "", // Never upload private LLM API key to cloud
      },
    },
    installedHintDismissed: state.installedHintDismissed,
  };
}

export function computeSnapshotDigest(state: PersistedN2State): string {
  return JSON.stringify(buildSyncableSnapshot(state));
}

export function encodeCloudConfigHash(cfg: CloudConfig): string {
  const json = JSON.stringify({ e: cfg.endpoint, r: cfg.roomKey });
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return "#cloud=" + encodeURIComponent(btoa(bin));
}

export function decodeCloudConfigHash(hash: string): Partial<CloudConfig> | null {
  if (!hash.startsWith("#cloud=")) return null;
  try {
    const b64 = decodeURIComponent(hash.slice(7));
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const obj = JSON.parse(new TextDecoder().decode(bytes)) as { e?: string; r?: string };
    if (!obj.e && !obj.r) return null;
    return {
      enabled: true,
      endpoint: obj.e || DEFAULT_CLOUD_ENDPOINT,
      roomKey: obj.r || DEFAULT_CLOUD_ROOM,
    };
  } catch {
    return null;
  }
}

export interface PullResult {
  ok: boolean;
  exists: boolean;
  rev: number;
  updatedAt: number;
  deviceId?: string;
  state: Partial<PersistedN2State> | null;
  error?: string;
}

export async function fetchCloudState(cfg: CloudConfig): Promise<PullResult> {
  if (!cfg.enabled || !cfg.endpoint || !cfg.roomKey) {
    return { ok: false, exists: false, rev: 0, updatedAt: 0, state: null, error: "云同步未启用" };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const url = `${cfg.endpoint}?room=${encodeURIComponent(cfg.roomKey)}&_t=${Date.now()}`;
    const res = await fetch(url, {
      method: "GET",
      headers: { "X-Sync-Key": cfg.roomKey },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        exists: false,
        rev: 0,
        updatedAt: 0,
        state: null,
        error: `HTTP ${res.status}`,
      };
    }
    const data = await res.json();
    return {
      ok: true,
      exists: !!data.exists,
      rev: typeof data.rev === "number" ? data.rev : 0,
      updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : 0,
      deviceId: data.deviceId,
      state: data.state ?? null,
    };
  } catch (err) {
    return {
      ok: false,
      exists: false,
      rev: 0,
      updatedAt: 0,
      state: null,
      error: err instanceof Error ? err.message : "网络不可达",
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface PushResult {
  ok: boolean;
  stale?: boolean;
  rev: number;
  updatedAt: number;
  deviceId?: string;
  serverState?: Partial<PersistedN2State> | null;
  error?: string;
}

export async function pushCloudState(
  cfg: CloudConfig,
  state: PersistedN2State,
  options: { baseRev: number; nextRev: number; force?: boolean; keepalive?: boolean }
): Promise<PushResult> {
  if (!cfg.enabled || !cfg.endpoint || !cfg.roomKey) {
    return { ok: false, rev: options.baseRev, updatedAt: 0, error: "云同步未启用" };
  }
  const url = `${cfg.endpoint}?room=${encodeURIComponent(cfg.roomKey)}`;
  const body = JSON.stringify({
    rev: options.nextRev,
    baseRev: options.baseRev,
    force: !!options.force,
    deviceId: getDeviceId(),
    state: buildSyncableSnapshot(state),
  });

  const controller = new AbortController();
  const timer = options.keepalive ? null : setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-Sync-Key": cfg.roomKey,
      },
      body,
      keepalive: !!options.keepalive,
      signal: options.keepalive ? undefined : controller.signal,
    });

    if (res.status === 409) {
      const conflict = await res.json().catch(() => ({}));
      return {
        ok: false,
        stale: true,
        rev: typeof conflict.rev === "number" ? conflict.rev : options.baseRev,
        updatedAt: typeof conflict.updatedAt === "number" ? conflict.updatedAt : 0,
        deviceId: typeof conflict.deviceId === "string" ? conflict.deviceId : undefined,
        serverState: conflict.state ?? null,
      };
    }

    if (!res.ok) {
      return { ok: false, rev: options.baseRev, updatedAt: 0, error: `HTTP ${res.status}` };
    }

    const saved = await res.json();
    return {
      ok: true,
      rev: typeof saved.rev === "number" ? saved.rev : options.nextRev,
      updatedAt: typeof saved.updatedAt === "number" ? saved.updatedAt : Date.now(),
    };
  } catch (err) {
    return {
      ok: false,
      rev: options.baseRev,
      updatedAt: 0,
      error: err instanceof Error ? err.message : "上传失败",
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
