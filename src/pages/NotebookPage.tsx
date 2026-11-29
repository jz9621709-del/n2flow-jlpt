import { useState } from "react";
import {
  AlertCircle,
  Award,
  Bell,
  Check,
  Coffee,
  Cpu,
  RefreshCw,
  RotateCcw,
  Trash2,
  Wifi,
} from "lucide-react";
import type { MistakeType } from "../types";
import { useN2Store } from "../store/useN2Store";
import { isStubbornCard } from "../engine/ebbinghaus";
import { exportDailyReminderIcs, exportScheduleIcs } from "../engine/export";
import { testAIConnection } from "../engine/tutor";
import { GlassModal, SectionHeader, SwissTag } from "../components/SwissUI";

const FILTER_TABS: Array<{ key: "all" | MistakeType; label: string }> = [
  { key: "all", label: "全部" },
  { key: "particle", label: "助词误用" },
  { key: "conjugation", label: "动词变形" },
  { key: "reading", label: "单词读音" },
  { key: "listening", label: "听力盲区" },
];

const AI_PRESETS = [
  { name: "OpenAI", provider: "openai" as const, baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  { name: "Gemini", provider: "gemini" as const, baseUrl: "https://generativelanguage.googleapis.com", model: "gemini-2.0-flash" },
  { name: "DeepSeek", provider: "openai" as const, baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
];

export function NotebookPage({
  initialSection = "mistakes",
  onOpenPoints,
  onOpenWeeklyRest,
  onOpenSync,
}: {
  initialSection?: "mistakes" | "settings";
  onOpenPoints: () => void;
  onOpenWeeklyRest: () => void;
  onOpenSync: () => void;
}) {
  const state = useN2Store();
  const [section, setSection] = useState<"mistakes" | "settings">(initialSection);
  const [filter, setFilter] = useState<"all" | MistakeType>("all");
  const [testingAI, setTestingAI] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const stubbornCards = state.reviewCards.filter(isStubbornCard);
  const filteredMistakes = state.mistakes
    .filter((m) => filter === "all" || m.type === filter)
    .slice()
    .reverse();

  const handleTestAI = async () => {
    setTestingAI(true);
    try {
      const res = await testAIConnection(state.settings.ai);
      state.toast(
        res.ok ? `${res.message}（${res.latencyMs}ms）` : `连接失败：${res.message}`,
        res.ok ? "ok" : "warn"
      );
    } finally {
      setTestingAI(false);
    }
  };

  return (
    <div className="space-y-4 px-4 pb-[112px] pt-5">
      <SectionHeader
        index="LOG // 错题与系统"
        title="错题本 · 偏好设置"
        sub="管理错题复盘、AI 接口、单元复盘规则与多端数据同步"
        right={
          <div className="inline-flex rounded-xl border border-swiss-line bg-white/75 p-0.5 text-[11px] font-semibold">
            <button
              onClick={() => setSection("mistakes")}
              className={`rounded-lg px-2.5 py-1 transition ${
                section === "mistakes" ? "bg-swiss-ink text-white shadow-sm" : "text-swiss-ink3"
              }`}
            >
              错题本 ({state.mistakes.filter((m) => !m.mastered).length})
            </button>
            <button
              onClick={() => setSection("settings")}
              className={`rounded-lg px-2.5 py-1 transition ${
                section === "settings" ? "bg-swiss-ink text-white shadow-sm" : "text-swiss-ink3"
              }`}
            >
              系统设置
            </button>
          </div>
        }
      />

      {section === "mistakes" ? (
        <div className="space-y-4">
          {/* Stubborn Lessons Alert */}
          {stubbornCards.length > 0 && (
            <div className="glass-panel rounded-2xl border-swiss-amber/30 p-3.5">
              <div className="flex items-center gap-1.5 text-[12px] font-bold text-swiss-amber">
                <AlertCircle size={14} /> 顽固课追踪（多次遗忘，建议专项回炉）
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {stubbornCards.map((c) => (
                  <SwissTag key={c.id} tone="amber">
                    第 {c.lessonId} 课 · 卡壳 {c.stuckCount} 次
                  </SwissTag>
                ))}
              </div>
            </div>
          )}

          {/* Filter Pills */}
          <div className="flex flex-wrap gap-1.5">
            {FILTER_TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setFilter(t.key)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  filter === t.key
                    ? "bg-swiss-ink text-white"
                    : "glass-pill text-swiss-ink2"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Mistake List */}
          {filteredMistakes.length === 0 ? (
            <div className="glass-panel rounded-[22px] p-6 text-center">
              <p className="text-[13px] font-bold text-swiss-ink">还没有错题记录</p>
              <p className="mt-1 text-[11.5px] text-swiss-ink3">
                在「今日看板 → 快速记录错题」存入助词/变形错题后，AI 私教会为你分析薄弱点。
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredMistakes.map((m) => (
                <div
                  key={m.id}
                  className={`glass-panel rounded-2xl p-3.5 ${m.mastered ? "opacity-60" : ""}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <SwissTag tone={m.mastered ? "emerald" : "red"}>
                          {FILTER_TABS.find((t) => t.key === m.type)?.label}
                        </SwissTag>
                        <span className="font-mono text-[10px] text-swiss-ink3">
                          L{m.lessonId} · {m.date}
                        </span>
                      </div>
                      <p
                        className={`mt-1.5 text-[13px] font-bold text-swiss-ink ${
                          m.mastered ? "line-through" : ""
                        }`}
                      >
                        {m.front}
                      </p>
                      {m.note && (
                        <p className="mt-1 text-[11.5px] text-swiss-ink2">{m.note}</p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        onClick={() => state.toggleMastered(m.id)}
                        className={`flex h-7 w-7 items-center justify-center rounded-lg border transition ${
                          m.mastered
                            ? "border-swiss-emerald bg-swiss-emerald text-white"
                            : "border-swiss-line bg-white text-swiss-ink3 hover:text-swiss-emerald"
                        }`}
                        title="标记已掌握"
                      >
                        <Check size={13} />
                      </button>
                      <button
                        onClick={() => state.removeMistake(m.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-swiss-line bg-white text-swiss-ink3 hover:text-swiss-red"
                        title="删除"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Quick Shortcuts for Points, Rest Day, and Multi-device Sync */}
          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={onOpenPoints}
              className="glass-panel flex flex-col items-center gap-1 rounded-2xl p-3 text-center hover:bg-white"
            >
              <Award size={18} className="text-swiss-red" />
              <span className="text-[11.5px] font-bold text-swiss-ink">积分中心</span>
              <span className="font-mono text-[10px] text-swiss-ink3">{state.points} PTS</span>
            </button>
            <button
              onClick={onOpenWeeklyRest}
              className="glass-panel flex flex-col items-center gap-1 rounded-2xl p-3 text-center hover:bg-white"
            >
              <Coffee size={18} className="text-swiss-cobalt" />
              <span className="text-[11.5px] font-bold text-swiss-ink">每周休息日</span>
              <span className="text-[10px] text-swiss-ink3">1天/周 不断卡</span>
            </button>
            <button
              onClick={onOpenSync}
              className="glass-panel flex flex-col items-center gap-1 rounded-2xl p-3 text-center hover:bg-white"
            >
              <RefreshCw size={18} className="text-swiss-emerald" />
              <span className="text-[11.5px] font-bold text-swiss-ink">进度同步</span>
              <span className="text-[10px] text-swiss-ink3">L{state.currentLesson} {state.dayPhase}</span>
            </button>
          </div>

          {/* Schedule & Unit Review Rules */}
          <div className="glass-panel space-y-3 rounded-[22px] p-4">
            <p className="swiss-index text-swiss-red">01 // 排期与单元复盘规则</p>

            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[13px] font-bold text-swiss-ink">每 4 课自动插入单元复盘日</p>
                <p className="text-[11px] text-swiss-ink3">
                  学完第 4、8、12、16… 课打卡后自动进入 1 天单元复盘（+15 PTS）
                </p>
              </div>
              <button
                onClick={() => {
                  state.toggleUnitReview();
                  state.toast(
                    state.unitReviewEnabled ? "已暂停自动单元复盘" : "已开启每 4 课自动单元复盘",
                    "info"
                  );
                }}
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                  state.unitReviewEnabled ? "bg-swiss-red" : "bg-swiss-ink/20"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                    state.unitReviewEnabled ? "left-[22px]" : "left-0.5"
                  }`}
                />
              </button>
            </div>

            <div className="border-t border-swiss-line pt-3">
              <p className="text-[12px] font-bold text-swiss-ink">全局每课天数规则</p>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                <button
                  onClick={() => {
                    state.applyDaysToAll(null);
                    state.toast("已恢复按词量智能分配（≤25词1天 / ≤60词2天 / >60词3天）", "ok");
                  }}
                  className="swiss-btn-ghost rounded-xl py-2 text-[11px] font-semibold"
                >
                  智能按词量
                </button>
                {([1, 2, 3] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => {
                      state.setPace(d);
                      state.toast(`全部 80 课已设为 ${d} 天/课`, "ok");
                    }}
                    className={`rounded-xl border py-2 text-[11px] font-bold transition ${
                      state.paceDaysPerLesson === d && Object.keys(state.lessonDays).length > 10
                        ? "border-swiss-ink bg-swiss-ink text-white"
                        : "border-swiss-line bg-white/80 text-swiss-ink2"
                    }`}
                  >
                    统一 {d} 天
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* BYOK AI API Settings */}
          <div className="glass-panel space-y-3 rounded-[22px] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Cpu size={14} className="text-swiss-red" />
                <p className="swiss-index text-swiss-ink">02 // AI 私教接口 (BYOK)</p>
              </div>
              <div className="flex gap-1">
                {AI_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    onClick={() =>
                      state.updateAISettings({
                        provider: p.provider,
                        baseUrl: p.baseUrl,
                        model: p.model,
                      })
                    }
                    className="rounded-md border border-swiss-line bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-swiss-ink2 hover:border-swiss-ink"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <input
                value={state.settings.ai.baseUrl}
                onChange={(e) => state.updateAISettings({ baseUrl: e.target.value })}
                placeholder="Base URL（如 https://api.openai.com/v1）"
                className="swiss-input w-full rounded-xl px-3 py-2 font-mono text-[11.5px]"
              />
              <input
                type="password"
                value={state.settings.ai.apiKey}
                onChange={(e) => state.updateAISettings({ apiKey: e.target.value })}
                placeholder="API Key（仅存在本机浏览器，不填也可离线使用本地规则引擎）"
                className="swiss-input w-full rounded-xl px-3 py-2 font-mono text-[11.5px]"
              />
              <div className="flex gap-2">
                <input
                  value={state.settings.ai.model}
                  onChange={(e) => state.updateAISettings({ model: e.target.value })}
                  placeholder="模型名称"
                  className="swiss-input flex-1 rounded-xl px-3 py-2 font-mono text-[11.5px]"
                />
                <button
                  onClick={handleTestAI}
                  disabled={testingAI}
                  className="swiss-btn-ink inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-[11.5px] font-semibold"
                >
                  <Wifi size={13} />
                  {testingAI ? "测试中..." : "测连通"}
                </button>
              </div>
            </div>
          </div>

          {/* Calendar & Reminders */}
          <div className="glass-panel space-y-3 rounded-[22px] p-4">
            <div className="flex items-center gap-1.5">
              <Bell size={14} className="text-swiss-cobalt" />
              <p className="swiss-index text-swiss-ink">03 // 日历提醒 (.ics)</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="time"
                value={state.settings.reminderTime}
                onChange={(e) => state.updateSettings({ reminderTime: e.target.value })}
                className="swiss-input rounded-xl px-3 py-2 font-mono text-[12px]"
              />
              <button
                onClick={() => {
                  exportDailyReminderIcs(state.settings.reminderTime, state.settings.examDate);
                  state.toast("已导出每日定时提醒 (.ics)", "ok");
                }}
                className="swiss-btn-ghost flex-1 rounded-xl py-2 text-[11.5px] font-semibold"
              >
                导出每日提醒
              </button>
              <button
                onClick={() => {
                  exportScheduleIcs(state, 30);
                  state.toast("已导出未来 30 天完整排期 (.ics)", "ok");
                }}
                className="swiss-btn-ghost flex-1 rounded-xl py-2 text-[11.5px] font-semibold"
              >
                导出30天排期
              </button>
            </div>
          </div>

          {/* Reset */}
          <div className="glass-panel flex items-center justify-between rounded-[22px] p-4">
            <div>
              <p className="text-[12.5px] font-bold text-swiss-ink">恢复初始同步状态</p>
              <p className="text-[10.5px] text-swiss-ink3">
                重置为手机端初始对齐点（第 13 课 Day B · 60 PTS）
              </p>
            </div>
            <button
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-swiss-red/30 bg-swiss-redSoft px-3 py-2 text-[11.5px] font-bold text-swiss-red"
            >
              <RotateCcw size={13} /> 重置
            </button>
          </div>
        </div>
      )}

      <GlassModal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        index="CONFIRM // RESET"
        title="确认重置所有本地数据？"
        subtitle="重置后将恢复到第 13 课 Day B 初始状态，建议先去「进度同步」导出备份。"
      >
        <div className="flex gap-2">
          <button
            onClick={() => {
              setConfirmReset(false);
              onOpenSync();
            }}
            className="swiss-btn-ghost flex-1 rounded-xl py-2.5 text-[12.5px] font-semibold"
          >
            先去备份
          </button>
          <button
            onClick={() => {
              state.resetAll();
              setConfirmReset(false);
              state.toast("已重置至第 13 课 Day B 初始进度", "info");
            }}
            className="swiss-btn-primary flex-1 rounded-xl py-2.5 text-[12.5px] font-bold"
          >
            确认重置
          </button>
        </div>
      </GlassModal>
    </div>
  );
}
