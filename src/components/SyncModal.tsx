import React, { useRef, useState } from "react";
import {
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  Link2,
  RefreshCw,
  Smartphone,
  Upload,
} from "lucide-react";
import type { DayPhase } from "../types";
import { useN2Store } from "../store/useN2Store";
import { useCloudStore } from "../store/useCloudStore";
import { encodeCloudConfigHash } from "../engine/cloudSync";
import {
  decodeSyncCode,
  encodeSyncCode,
  exportBackupJson,
  readBackupJsonFile,
} from "../engine/export";
import { TOTAL_LESSONS, formatLessonFull } from "../engine/curriculum";
import { GlassModal, SwissSegmented, SwissTag } from "./SwissUI";

function formatSyncTime(ts: number | null): string {
  if (!ts) return "尚未同步";
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}:${ss}`;
}

export function SyncModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const state = useN2Store();
  const cloud = useCloudStore();
  const [tab, setTab] = useState<"cloud" | "calibrate" | "code" | "file">("cloud");

  const [roomInput, setRoomInput] = useState(cloud.config.roomKey);
  const [endpointInput, setEndpointInput] = useState(cloud.config.endpoint);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [calLesson, setCalLesson] = useState(state.currentLesson);
  const [calPhase, setCalPhase] = useState<DayPhase>(state.dayPhase);

  const [pasteCode, setPasteCode] = useState("");
  const [copied, setCopied] = useState<"code" | "link" | "cloud" | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSaveCloudConfig = () => {
    const cleanRoom = roomInput.trim();
    const cleanEndpoint = endpointInput.trim();
    if (!/^[a-zA-Z0-9_-]{8,80}$/.test(cleanRoom)) {
      state.toast("同步空间密钥需为 8–80 位字母/数字/下划线/连字符", "warn");
      return;
    }
    cloud.setConfig({
      enabled: true,
      roomKey: cleanRoom,
      endpoint: cleanEndpoint || cloud.config.endpoint,
    });
    state.toast("云同步空间已更新，正在拉取最新进度", "ok");
  };

  const handleCopyCloudPairLink = async () => {
    const hash = encodeCloudConfigHash(cloud.config);
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied("cloud");
      state.toast("已复制云端配对链接", "ok");
      setTimeout(() => setCopied(null), 2000);
    } catch {
      state.toast("复制失败", "warn");
    }
  };

  const handleCalibrate = () => {
    state.calibrateProgress(calLesson, calPhase, calPhase !== "Day A");
    state.toast(`进度已校准至 第 ${calLesson} 课 · ${calPhase}`, "ok");
    onClose();
  };

  const handleCopyCode = async () => {
    const code = encodeSyncCode(state);
    try {
      await navigator.clipboard.writeText(code);
      setCopied("code");
      state.toast("同步码已复制", "ok");
      setTimeout(() => setCopied(null), 2000);
    } catch {
      state.toast("复制失败", "warn");
    }
  };

  const handleCopyLink = async () => {
    const code = encodeSyncCode(state);
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = `${base}#sync=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied("link");
      state.toast("一键同步链接已复制", "ok");
      setTimeout(() => setCopied(null), 2000);
    } catch {
      state.toast("复制链接失败", "warn");
    }
  };

  const handleImportCode = () => {
    if (!pasteCode.trim()) return;
    try {
      const data = decodeSyncCode(pasteCode);
      state.importData(data);
      setPasteCode("");
      state.toast("已通过同步码恢复全部学习进度", "ok");
      onClose();
    } catch (err) {
      state.toast(err instanceof Error ? err.message : "同步码无效", "warn");
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = await readBackupJsonFile(file);
      state.importData(data);
      state.toast("备份文件导入成功", "ok");
      onClose();
    } catch (err) {
      state.toast(err instanceof Error ? err.message : "导入失败", "warn");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const busy = cloud.status === "pulling" || cloud.status === "pushing";

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      index="CLOUD SYNC"
      title="跨端同步与进度校准"
      subtitle="强一致云端存储 · 0.6s 自动同步 · 不上传私人 API Key"
    >
      <SwissSegmented
        value={tab}
        onChange={setTab}
        options={[
          { key: "cloud", label: "云端" },
          { key: "calibrate", label: "校准" },
          { key: "code", label: "同步码" },
          { key: "file", label: "备份" },
        ]}
      />

      {tab === "cloud" && (
        <div className="mt-4 space-y-3.5">
          <div className="rounded-[22px] border border-white/90 bg-white/80 p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-[14px] ${
                    cloud.status === "synced"
                      ? "bg-swiss-emeraldSoft text-swiss-emerald"
                      : cloud.status === "error" || cloud.status === "offline"
                      ? "bg-swiss-amberSoft text-swiss-amber"
                      : "bg-swiss-cobaltSoft text-swiss-cobalt"
                  }`}
                >
                  <Cloud size={18} />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13.5px] font-bold text-swiss-ink">实时云同步</span>
                    <SwissTag
                      tone={
                        cloud.status === "synced"
                          ? "emerald"
                          : cloud.status === "error" || cloud.status === "offline"
                          ? "amber"
                          : "cobalt"
                      }
                    >
                      {cloud.status === "synced"
                        ? "已同步"
                        : cloud.status === "pushing"
                        ? "保存中"
                        : cloud.status === "pulling"
                        ? "拉取中"
                        : cloud.status === "offline"
                        ? "离线"
                        : cloud.status === "error"
                        ? "重试"
                        : "就绪"}
                    </SwissTag>
                  </div>
                  <p className="mt-0.5 font-mono text-[10.5px] text-swiss-ink3">
                    rev.{cloud.rev} · {formatSyncTime(cloud.lastSyncedAt)}
                  </p>
                </div>
              </div>

              {/* Expressive Pill Toggle */}
              <button
                type="button"
                onClick={() => cloud.setConfig({ enabled: !cloud.config.enabled })}
                aria-label="切换云端同步开关"
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-300 ${
                  cloud.config.enabled ? "bg-swiss-emerald" : "bg-swiss-ink/15"
                }`}
              >
                <span
                  className="absolute left-[3px] top-[3px] h-[22px] w-[22px] rounded-full bg-white shadow-md transition-transform duration-300"
                  style={{
                    transform: cloud.config.enabled
                      ? "translate3d(20px, 0, 0)"
                      : "translate3d(0, 0, 0)",
                    transitionTimingFunction: "cubic-bezier(0.34, 1.48, 0.64, 1)",
                  }}
                />
              </button>
            </div>

            {cloud.error && (
              <p className="mt-2.5 rounded-[14px] bg-swiss-amberSoft px-3 py-1.5 text-[11px] text-swiss-amber">
                {cloud.error}（本地修改已安全保留）
              </p>
            )}

            <div className="mt-3.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busy || !cloud.config.enabled}
                onClick={() => void cloud.pullNow({ initial: false, silent: false, forceAdopt: true })}
                className="swiss-btn-ghost flex items-center justify-center gap-1.5 py-2.5 text-[12px] font-semibold disabled:opacity-45"
              >
                <CloudDownload size={13} />
                拉取最新
              </button>
              <button
                type="button"
                disabled={busy || !cloud.config.enabled}
                onClick={() => void cloud.pushNow({ force: true, silent: false })}
                className="swiss-btn-ink flex items-center justify-center gap-1.5 py-2.5 text-[12px] font-semibold disabled:opacity-45"
              >
                <CloudUpload size={13} />
                覆盖存云端
              </button>
            </div>
          </div>

          <div className="rounded-[22px] border border-white/90 bg-white/80 p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-bold tracking-[0.06em] text-swiss-ink">
                ROOM KEY
              </span>
              <button
                type="button"
                onClick={handleCopyCloudPairLink}
                className="inline-flex items-center gap-1 rounded-full bg-swiss-cobaltSoft px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-swiss-cobalt"
              >
                {copied === "cloud" ? <Check size={11} /> : <Link2 size={11} />}
                {copied === "cloud" ? "已复制" : "配对链接"}
              </button>
            </div>
            <div className="mt-2.5 flex gap-2">
              <input
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value)}
                className="swiss-input flex-1 px-3.5 py-2 font-mono text-[11.5px]"
                placeholder="8-80位同步密钥"
              />
              <button
                type="button"
                onClick={handleSaveCloudConfig}
                className="swiss-btn-ghost shrink-0 px-3.5 py-2 text-[11.5px] font-bold"
              >
                应用
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="mt-2.5 font-mono text-[10.5px] text-swiss-ink3 hover:text-swiss-ink"
            >
              {showAdvanced ? "收起接口地址 ▲" : "自定义同步接口 ▼"}
            </button>
            {showAdvanced && (
              <input
                value={endpointInput}
                onChange={(e) => setEndpointInput(e.target.value)}
                className="swiss-input mt-2 w-full px-3.5 py-2 font-mono text-[10.5px]"
                placeholder="https://.../api/sync"
              />
            )}
          </div>
        </div>
      )}

      {tab === "calibrate" && (
        <div className="mt-4 space-y-3.5">
          <div className="rounded-[20px] bg-swiss-emeraldSoft/80 p-3.5">
            <div className="flex items-center gap-2">
              <Smartphone size={14} className="text-swiss-emerald" />
              <span className="font-mono text-[10.5px] font-bold text-swiss-emerald">CURRENT</span>
            </div>
            <p className="mt-1 text-[13px] font-bold text-swiss-ink">
              {formatLessonFull(state.currentLesson)} · {state.dayPhase}
            </p>
          </div>

          <div className="space-y-3.5 rounded-[22px] border border-white/90 bg-white/80 p-4">
            <div>
              <label className="block font-mono text-[10.5px] font-bold text-swiss-ink3">
                LESSON (1–80)
              </label>
              <div className="mt-1.5 flex items-center gap-2.5">
                <input
                  type="number"
                  min={1}
                  max={TOTAL_LESSONS}
                  value={calLesson}
                  onChange={(e) =>
                    setCalLesson(Math.max(1, Math.min(TOTAL_LESSONS, Number(e.target.value) || 1)))
                  }
                  className="swiss-input w-24 px-3.5 py-2 font-mono text-[15px] font-bold tnum"
                />
                <span className="truncate text-[12.5px] text-swiss-ink2">
                  {formatLessonFull(calLesson)}
                </span>
              </div>
            </div>

            <div>
              <label className="block font-mono text-[10.5px] font-bold text-swiss-ink3">
                PHASE
              </label>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                {(["Day A", "Day B", "Day C", "Review Day"] as DayPhase[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setCalPhase(p)}
                    className={`swiss-press rounded-[14px] border py-2 text-[11px] font-semibold transition-all ${
                      calPhase === p
                        ? "border-swiss-ink bg-swiss-ink text-white shadow-glass-ink"
                        : "border-white/90 bg-white/85 text-swiss-ink2 hover:bg-white"
                    }`}
                  >
                    {p === "Review Day" ? "单元复盘" : p}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleCalibrate}
              className="swiss-btn-primary flex w-full items-center justify-center gap-1.5 py-2.5 text-[12.5px] font-bold"
            >
              <RefreshCw size={13} />
              应用校准
            </button>
          </div>
        </div>
      )}

      {tab === "code" && (
        <div className="mt-4 space-y-3.5">
          <div className="rounded-[22px] border border-white/90 bg-white/80 p-4">
            <p className="font-mono text-[11px] font-bold text-swiss-ink">01 // 导出同步码</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="swiss-btn-ink flex items-center justify-center gap-1.5 py-2.5 text-[12px] font-semibold"
              >
                {copied === "link" ? <Check size={13} /> : <Link2 size={13} />}
                {copied === "link" ? "已复制" : "同步链接"}
              </button>
              <button
                type="button"
                onClick={handleCopyCode}
                className="swiss-btn-ghost flex items-center justify-center gap-1.5 py-2.5 text-[12px] font-semibold"
              >
                {copied === "code" ? <Check size={13} /> : <Copy size={13} />}
                {copied === "code" ? "已复制" : "同步码"}
              </button>
            </div>
          </div>

          <div className="rounded-[22px] border border-white/90 bg-white/80 p-4">
            <p className="font-mono text-[11px] font-bold text-swiss-ink">02 // 导入同步码</p>
            <textarea
              rows={3}
              value={pasteCode}
              onChange={(e) => setPasteCode(e.target.value)}
              placeholder="粘贴 N2F2:... 同步码、链接或 JSON"
              className="swiss-input mt-2.5 w-full p-3 font-mono text-[11px]"
            />
            <button
              type="button"
              onClick={handleImportCode}
              disabled={!pasteCode.trim()}
              className="swiss-btn-primary mt-2.5 w-full py-2.5 text-[12.5px] font-bold disabled:opacity-35"
            >
              导入并覆盖当前进度
            </button>
          </div>
        </div>
      )}

      {tab === "file" && (
        <div className="mt-4">
          <div className="rounded-[22px] border border-white/90 bg-white/80 p-4">
            <p className="font-mono text-[11px] font-bold text-swiss-ink">JSON BACKUP (v1/v2)</p>
            <p className="mt-1 text-[11.5px] text-swiss-ink3">
              导出本地文件备份，或导入旧版 JSON（自动同步至云端）。
            </p>
            <div className="mt-3.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  exportBackupJson(state);
                  state.toast("已导出 JSON 备份", "ok");
                }}
                className="swiss-btn-ghost flex items-center justify-center gap-1.5 py-2.5 text-[12px] font-semibold"
              >
                <Download size={13} />
                导出 JSON
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="swiss-btn-ink flex items-center justify-center gap-1.5 py-2.5 text-[12px] font-semibold"
              >
                <Upload size={13} />
                导入 JSON
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleImportFile}
              />
            </div>
          </div>
        </div>
      )}
    </GlassModal>
  );
}
