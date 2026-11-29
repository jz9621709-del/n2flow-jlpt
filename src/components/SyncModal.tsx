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
import { GlassModal, SwissTag } from "./SwissUI";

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

  // Cloud config form
  const [roomInput, setRoomInput] = useState(cloud.config.roomKey);
  const [endpointInput, setEndpointInput] = useState(cloud.config.endpoint);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Calibration controls
  const [calLesson, setCalLesson] = useState(state.currentLesson);
  const [calPhase, setCalPhase] = useState<DayPhase>(state.dayPhase);

  // Sync code controls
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
      state.toast("已复制云端配对链接！新设备点开自动接入同一云端空间", "ok");
      setTimeout(() => setCopied(null), 2000);
    } catch {
      state.toast("复制失败", "warn");
    }
  };

  const handleCalibrate = () => {
    state.calibrateProgress(calLesson, calPhase, calPhase !== "Day A");
    state.toast(`进度已校准至 第 ${calLesson} 课 · ${calPhase}，正在自动保存至云端`, "ok");
    onClose();
  };

  const handleCopyCode = async () => {
    const code = encodeSyncCode(state);
    try {
      await navigator.clipboard.writeText(code);
      setCopied("code");
      state.toast("同步码已复制！发到另一台设备粘贴即可秒同步", "ok");
      setTimeout(() => setCopied(null), 2000);
    } catch {
      state.toast("复制失败，请手动选中复制", "warn");
    }
  };

  const handleCopyLink = async () => {
    const code = encodeSyncCode(state);
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = `${base}#sync=${encodeURIComponent(code)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied("link");
      state.toast("一键同步链接已复制！手机点开即可自动同步进度", "ok");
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
      state.toast("已通过同步码恢复全部学习进度，并自动同步至云端！", "ok");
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
      state.toast("备份文件导入成功，并已自动保存至云端", "ok");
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
      index="CLOUD SYNC // 实时跨端同步"
      title="云端自动同步 · 手机 / PC 进度统一"
      subtitle="任何改动 0.6 秒内自动存云端，手机、电脑与全部线上链接实时共享同一份进度"
    >
      {/* Tabs */}
      <div className="grid grid-cols-4 gap-1 rounded-xl border border-swiss-line bg-swiss-bg/80 p-1 text-[11px] font-semibold">
        {[
          { k: "cloud" as const, label: "云端同步" },
          { k: "calibrate" as const, label: "快速校准" },
          { k: "code" as const, label: "同步码" },
          { k: "file" as const, label: "JSON备份" },
        ].map((t) => (
          <button
            key={t.k}
            onClick={() => setTab(t.k)}
            className={`rounded-lg py-1.5 transition ${
              tab === t.k ? "bg-swiss-ink text-white shadow-sm" : "text-swiss-ink3 hover:text-swiss-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "cloud" && (
        <div className="mt-4 space-y-3.5">
          {/* Live Cloud Status Card */}
          <div className="rounded-2xl border border-swiss-line bg-white/80 p-3.5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ${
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
                    <span className="text-[13px] font-bold text-swiss-ink">云端自动同步</span>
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
                        ? "已实时同步 ✓"
                        : cloud.status === "pushing"
                        ? "自动保存中…"
                        : cloud.status === "pulling"
                        ? "拉取最新中…"
                        : cloud.status === "offline"
                        ? "离线暂存"
                        : cloud.status === "error"
                        ? "等待连接"
                        : "就绪"}
                    </SwissTag>
                  </div>
                  <p className="mt-0.5 font-mono text-[10.5px] text-swiss-ink3">
                    版本 rev.{cloud.rev} · 最近同步：{formatSyncTime(cloud.lastSyncedAt)}
                  </p>
                </div>
              </div>

              <button
                onClick={() => cloud.setConfig({ enabled: !cloud.config.enabled })}
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                  cloud.config.enabled ? "bg-swiss-emerald" : "bg-swiss-ink/20"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                    cloud.config.enabled ? "left-[22px]" : "left-0.5"
                  }`}
                />
              </button>
            </div>

            {cloud.error && (
              <p className="mt-2 rounded-lg border border-swiss-amber/30 bg-swiss-amberSoft px-2.5 py-1.5 text-[11px] text-swiss-amber">
                提示：{cloud.error}（本地修改已安全保存，网络恢复或点击下方按钮会自动续传）
              </p>
            )}

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                disabled={busy || !cloud.config.enabled}
                onClick={() => void cloud.pullNow({ initial: false, silent: false, forceAdopt: true })}
                className="swiss-btn-ghost flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-semibold disabled:opacity-45"
              >
                <CloudDownload size={14} />
                立即拉取云端最新
              </button>
              <button
                disabled={busy || !cloud.config.enabled}
                onClick={() => void cloud.pushNow({ force: true, silent: false })}
                className="swiss-btn-ink flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-semibold disabled:opacity-45"
              >
                <CloudUpload size={14} />
                以本机覆盖存云端
              </button>
            </div>
          </div>

          {/* Room Key & Pairing */}
          <div className="rounded-2xl border border-swiss-line bg-white/75 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-bold text-swiss-ink">我的专属同步密钥（Room Key）</span>
              <button
                onClick={handleCopyCloudPairLink}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-swiss-cobalt hover:underline"
              >
                {copied === "cloud" ? <Check size={12} /> : <Link2 size={12} />}
                {copied === "cloud" ? "已复制" : "复制配对链接"}
              </button>
            </div>
            <p className="mt-0.5 text-[10.5px] text-swiss-ink3">
              手机、电脑和所有镜像链接默认已绑定同一密钥，改动会自动实时同步（私人 AI API Key 不会上传云端）。
            </p>
            <div className="mt-2 flex gap-2">
              <input
                value={roomInput}
                onChange={(e) => setRoomInput(e.target.value)}
                className="swiss-input flex-1 rounded-xl px-3 py-2 font-mono text-[11.5px]"
                placeholder="8-80位专属同步密钥"
              />
              <button
                onClick={handleSaveCloudConfig}
                className="swiss-btn-ghost shrink-0 rounded-xl px-3 py-2 text-[11.5px] font-bold"
              >
                应用
              </button>
            </div>

            <button
              onClick={() => setShowAdvanced((v) => !v)}
              className="mt-2 text-[10.5px] font-medium text-swiss-ink3 hover:text-swiss-ink"
            >
              {showAdvanced ? "收起云端接口地址 ▲" : "高级：查看/自定义云端同步接口 ▼"}
            </button>
            {showAdvanced && (
              <input
                value={endpointInput}
                onChange={(e) => setEndpointInput(e.target.value)}
                className="swiss-input mt-1.5 w-full rounded-xl px-3 py-2 font-mono text-[10.5px]"
                placeholder="https://.../api/sync"
              />
            )}
          </div>
        </div>
      )}

      {tab === "calibrate" && (
        <div className="mt-4 space-y-3.5">
          <div className="rounded-2xl border border-swiss-emerald/25 bg-swiss-emeraldSoft p-3">
            <div className="flex items-center gap-2">
              <Smartphone size={15} className="text-swiss-emerald" />
              <span className="text-[12px] font-bold text-swiss-ink">当前所在位置</span>
              <SwissTag tone="emerald">已对齐</SwissTag>
            </div>
            <p className="mt-1 text-[11.5px] text-swiss-ink2">
              {formatLessonFull(state.currentLesson)} · <b>{state.dayPhase}</b>
            </p>
          </div>

          <div className="space-y-2.5 rounded-2xl border border-swiss-line bg-white/75 p-3.5">
            <div>
              <label className="block text-[11px] font-semibold text-swiss-ink3">
                对齐到第几课（1–80 课，之前的课自动标为已完成）
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={TOTAL_LESSONS}
                  value={calLesson}
                  onChange={(e) =>
                    setCalLesson(Math.max(1, Math.min(TOTAL_LESSONS, Number(e.target.value) || 1)))
                  }
                  className="swiss-input w-24 rounded-xl px-3 py-2 font-mono text-[14px] font-bold tnum"
                />
                <span className="truncate text-[12px] text-swiss-ink2">
                  {formatLessonFull(calLesson)}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-swiss-ink3">
                今天处于该课的哪一阶段
              </label>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                {(["Day A", "Day B", "Day C", "Review Day"] as DayPhase[]).map((p) => (
                  <button
                    key={p}
                    onClick={() => setCalPhase(p)}
                    className={`rounded-xl border py-2 text-[11px] font-semibold transition ${
                      calPhase === p
                        ? "border-swiss-ink bg-swiss-ink text-white"
                        : "border-swiss-line bg-white text-swiss-ink2 hover:border-swiss-ink/30"
                    }`}
                  >
                    {p === "Review Day" ? "单元复盘" : p}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={handleCalibrate}
              className="swiss-btn-primary mt-1 flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12.5px] font-bold"
            >
              <RefreshCw size={14} />
              应用进度校准并同步云端
            </button>
          </div>
        </div>
      )}

      {tab === "code" && (
        <div className="mt-4 space-y-3.5">
          <div className="rounded-2xl border border-swiss-line bg-white/75 p-3.5">
            <p className="text-[12px] font-bold text-swiss-ink">① 离线手动导出同步码</p>
            <p className="mt-0.5 text-[11px] text-swiss-ink3">
              即使离线也能把全部进度压缩成同步码或直达链接发给另一台设备
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                onClick={handleCopyLink}
                className="swiss-btn-ink flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-semibold"
              >
                {copied === "link" ? <Check size={14} /> : <Link2 size={14} />}
                {copied === "link" ? "已复制链接" : "复制一键同步链接"}
              </button>
              <button
                onClick={handleCopyCode}
                className="swiss-btn-ghost flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-semibold"
              >
                {copied === "code" ? <Check size={14} /> : <Copy size={14} />}
                {copied === "code" ? "已复制同步码" : "复制同步码"}
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-swiss-line bg-white/75 p-3.5">
            <p className="text-[12px] font-bold text-swiss-ink">② 粘贴同步码 / 链接</p>
            <textarea
              rows={3}
              value={pasteCode}
              onChange={(e) => setPasteCode(e.target.value)}
              placeholder="粘贴 N2F2:... 同步码、同步链接，或旧版备份 JSON 文本"
              className="swiss-input mt-2 w-full rounded-xl p-2.5 font-mono text-[11px]"
            />
            <button
              onClick={handleImportCode}
              disabled={!pasteCode.trim()}
              className="swiss-btn-primary mt-2 w-full rounded-xl py-2.5 text-[12.5px] font-bold disabled:opacity-45"
            >
              立即导入并覆盖当前进度
            </button>
          </div>
        </div>
      )}

      {tab === "file" && (
        <div className="mt-4 space-y-3">
          <div className="rounded-2xl border border-swiss-line bg-white/75 p-3.5">
            <p className="text-[12px] font-bold text-swiss-ink">兼容旧版 N2-Flow v1/v2 JSON 备份</p>
            <p className="mt-1 text-[11px] leading-relaxed text-swiss-ink3">
              可随时导出本地备份文件，或导入旧网址导出的 JSON 备份，导入后将自动同步至云端。
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  exportBackupJson(state);
                  state.toast("已导出完整 JSON 备份文件", "ok");
                }}
                className="swiss-btn-ghost flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-semibold"
              >
                <Download size={14} />
                导出 JSON 备份
              </button>
              <button
                onClick={() => fileRef.current?.click()}
                className="swiss-btn-ink flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[12px] font-semibold"
              >
                <Upload size={14} />
                导入 JSON 备份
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
