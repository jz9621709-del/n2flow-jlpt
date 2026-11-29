import { getStore } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";

interface StoredSyncPayload {
  rev: number;
  updatedAt: number;
  deviceId: string;
  state: Record<string, unknown>;
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Sync-Key",
  "Cache-Control": "no-store, no-cache, must-revalidate",
  "Content-Type": "application/json; charset=utf-8",
};

function sanitizeRoomKey(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(cleaned)) return null;
  return cleaned;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: CORS_HEADERS,
  });
}

export default async function handler(req: Request, _ctx: Context): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(req.url);
  const roomKey = sanitizeRoomKey(
    url.searchParams.get("room") ?? req.headers.get("X-Sync-Key")
  );
  if (!roomKey) {
    return jsonResponse({ error: "Invalid or missing sync room key" }, 400);
  }

  const store = getStore({ name: "n2flow-sync", consistency: "strong" });
  const blobKey = `room:${roomKey}`;

  if (req.method === "GET") {
    const existing = (await store.get(blobKey, {
      type: "json",
      consistency: "strong",
    })) as StoredSyncPayload | null;
    if (!existing) {
      return jsonResponse({ exists: false, rev: 0, updatedAt: 0, state: null }, 200);
    }
    return jsonResponse(
      {
        exists: true,
        rev: existing.rev ?? 1,
        updatedAt: existing.updatedAt ?? 0,
        deviceId: existing.deviceId ?? "",
        state: existing.state ?? null,
      },
      200
    );
  }

  if (req.method === "PUT" || req.method === "POST") {
    let body: {
      rev?: number;
      baseRev?: number;
      deviceId?: string;
      force?: boolean;
      state?: Record<string, unknown>;
    };
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON payload" }, 400);
    }

    if (!body?.state || typeof body.state !== "object") {
      return jsonResponse({ error: "Missing state object" }, 400);
    }

    // Sanity limit: 1.5 MB max per sync snapshot
    const serialized = JSON.stringify(body.state);
    if (serialized.length > 1_500_000) {
      return jsonResponse({ error: "Payload too large" }, 413);
    }

    // Never store private API key in cloud even if accidentally sent
    const safeState = { ...body.state } as Record<string, any>;
    if (safeState.settings?.ai?.apiKey) {
      safeState.settings = {
        ...safeState.settings,
        ai: { ...safeState.settings.ai, apiKey: "" },
      };
    }

    const existing = (await store.get(blobKey, {
      type: "json",
      consistency: "strong",
    })) as StoredSyncPayload | null;
    const serverRev = existing?.rev ?? 0;
    const clientBaseRev = typeof body.baseRev === "number" ? body.baseRev : (body.rev ?? 0);

    // Optimistic concurrency guard: reject stale writers unless force=true
    if (existing && !body.force && clientBaseRev < serverRev) {
      return jsonResponse(
        {
          status: "stale",
          rev: serverRev,
          updatedAt: existing.updatedAt,
          deviceId: existing.deviceId,
          state: existing.state,
        },
        409
      );
    }

    const nextRev = Math.max(serverRev + 1, typeof body.rev === "number" ? body.rev : serverRev + 1);
    const updatedAt = Date.now();
    const record: StoredSyncPayload = {
      rev: nextRev,
      updatedAt,
      deviceId: typeof body.deviceId === "string" ? body.deviceId.slice(0, 48) : "unknown",
      state: safeState,
    };

    await store.setJSON(blobKey, record);
    return jsonResponse({ status: "saved", rev: nextRev, updatedAt }, 200);
  }

  return jsonResponse({ error: "Method not allowed" }, 405);
}

export const config: Config = {
  path: "/api/sync",
};
