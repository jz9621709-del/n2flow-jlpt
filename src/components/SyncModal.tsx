import React, { useRef, useState } from "react";
import { Check, Copy, Download, Link2, RefreshCw, Smartphone, Upload } from "lucide-react";
import type { DayPhase } from "../types";
import { useN2Store } from "../store/useN2Store";
import {
  decodeSyncCode,
  encodeSyncCode,
  exportBackupJson,
  readBackupJsonFile,
} from "../engine/export";
import { TOTAL_LESSONS, formatLessonFull } from "../engine/curriculum";
import { GlassModal, SwissTag } from "./SwissUI";

export function SyncModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const state = useN2Store();
  const [tab, setTab] = useState<"calibrate" | "code" | "file">("calibrate");

  // Calibration controls
  const [calLesson, setCalLesson] = useState(state.currentLesson);
  const [calPhase, setCalPhase] = useState<DayPhase>(state.dayPhase);

  // Sync code controls
  const [pasteCode, setPasteCode] = useState("");
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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
      state.toast("已通过同步码恢复全部学习进度！", "ok");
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
      state.toast("备份文件导入成功（已自动兼容旧版格式）", "ok");
      onClose();
    } catch (err) {
      state.toast(err instanceof Error ? err.message : "导入失败", "warn");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      index="SYNC // 多端进度同步"
      title="进度同步与快速校准"
      subtitle="默认已对齐手机端进度（第13课已打卡一天 · 今日 Day B），支持手机↔电脑零服务器秒传"
    >
      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-swiss-line bg-swiss-bg/80 p-1 text-[11.5px] font-semibold">
        {[
          { k: "calibrate" as const, label: "快速校准" },
          { k: "code" as const, label: "同步码 / 链接" },
          { k: "file" as const, label: "JSON 备份" },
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

      {tab === "calibrate" && (
        <div className="mt-4 space-y-3.5">
          <div className="rounded-2xl border border-swiss-emerald/25 bg-swiss-emeraldSoft/45 p-3">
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
              应用进度校准
            </button>
          </div>
        </div>
      )}

      {tab === "code" && (
        <div className="mt-4 space-y-3.5">
          <div className="rounded-2xl border border-swiss-line bg-white/75 p-3.5">
            <p className="text-[12px] font-bold text-swiss-ink">① 从本设备导出到手机/电脑</p>
            <p className="mt-0.5 text-[11px] text-swiss-ink3">
              包含全部课表、积分、休息日、艾宾浩斯卡片与错题（不含 API Key，安全无泄漏）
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
            <p className="text-[12px] font-bold text-swiss-ink">② 粘贴来自另一设备的同步码 / 链接</p>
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
              立即同步并覆盖当前进度
            </button>
          </div>
        </div>
      )}

      {tab === "file" && (
        <div className="mt-4 space-y-3">
          <div className="rounded-2xl border border-swiss-line bg-white/75 p-3.5">
            <p className="text-[12px] font-bold text-swiss-ink">兼容旧版 N2-Flow v1 备份</p>
            <p className="mt-1 text-[11px] leading-relaxed text-swiss-ink3">
              可直接从旧网址「错题本与设置 → 导出 JSON」下载文件，然后在这里一键导入，原有进度、错题与复习卡将无损迁移并自动开启新版单元复盘与积分护盾。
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
