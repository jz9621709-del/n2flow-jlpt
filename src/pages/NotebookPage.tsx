import { useEffect, useState } from "react";
import {
  AlertCircle,
  Award,
  Bell,
  Check,
  ChevronDown,
  ChevronsUpDown,
  Coffee,
  Cpu,
  FileText,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  Wifi,
} from "lucide-react";
import type { MistakeItem, MistakeType } from "../types";
import { useN2Store } from "../store/useN2Store";
import { isStubbornCard } from "../engine/ebbinghaus";
import { exportDailyReminderIcs, exportScheduleIcs } from "../engine/export";
import {
  buildDisplaySheetForMistake,
  getCollapsedSummaryForMistake,
  hasJapaneseKana,
  normalizeMistakeType,
} from "../engine/mistakeExtractor";
import { speakJapanese } from "../engine/tts";
import { testAIConnection } from "../engine/tutor";
import {
  GlassModal,
  LiquidCard,
  MarkdownView,
  SectionHeader,
  SmoothCollapse,
  SwissSegmented,
  SwissTag,
} from "../components/SwissUI";

const FILTER_TABS: Array<{ key: "all" | MistakeType; label: string }> = [
  { key: "all", label: "全部" },
  { key: "particle", label: "助词" },
  { key: "conjugation", label: "变形" },
  { key: "meaning", label: "词义" },
  { key: "listening", label: "听力" },
];

const AI_PRESETS = [
  {
    name: "OpenAI",
    provider: "openai" as const,
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
  },
  {
    name: "Gemini",
    provider: "gemini" as const,
    baseUrl: "https://generativelanguage.googleapis.com",
    model: "gemini-2.0-flash",
  },
  {
    name: "DeepSeek",
    provider: "openai" as const,
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
  },
];

function ExpandedMistakeDetails({
  mistake,
  rawOpen,
  onToggleRaw,
  speakingKey,
  onSpeak,
  onToggleMastered,
  onRemove,
}: {
  mistake: MistakeItem;
  rawOpen: boolean;
  onToggleRaw: () => void;
  speakingKey: string | null;
  onSpeak: (key: string, text: string) => void;
  onToggleMastered: () => void;
  onRemove: () => void;
}) {
  const sheet = buildDisplaySheetForMistake(mistake);
  const showExampleNotes = sheet.examples.some((ex) => !!ex.note);

  return (
    <div className="space-y-3 border-t border-swiss-line bg-white/45 px-4 pb-4 pt-3.5">
      {/* Section A: Structured 2-Column Core Archive Table */}
      <div className="overflow-hidden rounded-[18px] border border-swiss-line bg-white/90 shadow-inner">
        <table className="w-full border-collapse text-left text-[12px]">
          <tbody className="divide-y divide-swiss-line">
            {sheet.infoRows.map((row) => {
              const speakId = `${mistake.id}-${row.label}`;
              const toneClass =
                row.highlight === "red"
                  ? "font-medium text-swiss-red"
                  : row.highlight === "emerald"
                  ? "font-medium text-swiss-emerald"
                  : row.highlight === "cobalt"
                  ? "font-medium text-swiss-cobalt"
                  : row.highlight === "amber"
                  ? "font-medium text-swiss-amber"
                  : "text-swiss-ink2";

              return (
                <tr key={row.label} className="align-top">
                  <th className="w-[82px] shrink-0 whitespace-nowrap bg-swiss-bg/75 px-3 py-2 font-mono text-[10.5px] font-semibold text-swiss-ink3">
                    {row.label}
                  </th>
                  <td className={`px-3 py-2 leading-relaxed ${toneClass}`}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="break-words">{row.value}</span>
                      {row.speakText && (
                        <button
                          type="button"
                          onClick={() => onSpeak(speakId, row.speakText!)}
                          aria-label="朗读日语"
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-all active:scale-90 ${
                            speakingKey === speakId
                              ? "border-swiss-red bg-swiss-red text-white shadow-sm"
                              : "border-swiss-line bg-white text-swiss-ink3 hover:text-swiss-ink"
                          }`}
                        >
                          <Volume2 size={11} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Section B: Detailed Comparison / Vocab / Grammar Multi-Column Table */}
      {sheet.table && sheet.table.rows.length > 0 && (
        <div>
          <p className="mb-1.5 flex items-center gap-1.5 px-0.5 font-mono text-[10.5px] font-bold tracking-wider text-swiss-ink3">
            <Sparkles size={11} className="text-swiss-red" />
            {sheet.table.title ?? "专项详细对照表"}
          </p>
          <div
            data-no-swipe="true"
            className="overflow-x-auto rounded-[18px] border border-swiss-line bg-white/95 shadow-inner"
          >
            <table className="w-full min-w-[300px] border-collapse text-left text-[11.5px]">
              <thead>
                <tr className="border-b border-swiss-line bg-swiss-bg/85">
                  {sheet.table.headers.map((header, hi) => (
                    <th
                      key={hi}
                      className="whitespace-nowrap px-3 py-2 font-mono text-[10.5px] font-bold text-swiss-ink"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-swiss-line">
                {sheet.table.rows.map((cells, ri) => (
                  <tr
                    key={ri}
                    className={ri % 2 === 1 ? "bg-swiss-bg/35" : "bg-white/60"}
                  >
                    {cells.map((cell, ci) => {
                      const canSpeak = ci <= 1 && hasJapaneseKana(cell) && cell.length <= 40;
                      const cellSpeakId = `${mistake.id}-tbl-${ri}-${ci}`;
                      return (
                        <td
                          key={ci}
                          className={`px-3 py-2 align-top leading-relaxed ${
                            ci === 0 ? "font-semibold text-swiss-ink" : "text-swiss-ink2"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <span>{cell}</span>
                            {canSpeak && (
                              <button
                                type="button"
                                onClick={() => onSpeak(cellSpeakId, cell)}
                                aria-label="朗读单元内容"
                                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all active:scale-90 ${
                                  speakingKey === cellSpeakId
                                    ? "border-swiss-red bg-swiss-red text-white"
                                    : "border-swiss-line bg-white text-swiss-ink3 hover:text-swiss-ink"
                                }`}
                              >
                                <Volume2 size={10} />
                              </button>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Section C: Example Sentences Table with Japanese TTS */}
      {sheet.examples.length > 0 && (
        <div>
          <p className="mb-1.5 px-0.5 font-mono text-[10.5px] font-bold tracking-wider text-swiss-ink3">
            典型例句 · {sheet.examples.length} 句
          </p>
          <div
            data-no-swipe="true"
            className="overflow-x-auto rounded-[18px] border border-swiss-line bg-white/95 shadow-inner"
          >
            <table className="w-full min-w-[290px] border-collapse text-left text-[11.5px]">
              <thead>
                <tr className="border-b border-swiss-line bg-swiss-bg/85">
                  <th className="px-3 py-2 font-mono text-[10.5px] font-bold text-swiss-ink">
                    日文例句
                  </th>
                  <th className="px-3 py-2 font-mono text-[10.5px] font-bold text-swiss-ink">
                    中文释义
                  </th>
                  {showExampleNotes && (
                    <th className="px-3 py-2 font-mono text-[10.5px] font-bold text-swiss-ink">
                      解析
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-swiss-line">
                {sheet.examples.map((ex, ei) => {
                  const exId = `${mistake.id}-ex-${ei}`;
                  return (
                    <tr key={ei} className={ei % 2 === 1 ? "bg-swiss-bg/35" : "bg-white/60"}>
                      <td className="px-3 py-2 align-top font-semibold text-swiss-ink">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span>{ex.jp}</span>
                            {ex.kana && (
                              <span className="mt-0.5 block font-mono text-[10px] font-normal text-swiss-ink3">
                                {ex.kana}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => onSpeak(exId, ex.jp)}
                            aria-label="朗读例句"
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all active:scale-90 ${
                              speakingKey === exId
                                ? "border-swiss-red bg-swiss-red text-white"
                                : "border-swiss-line bg-white text-swiss-ink3 hover:text-swiss-ink"
                            }`}
                          >
                            <Volume2 size={10} />
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-2 align-top text-swiss-ink2">{ex.cn}</td>
                      {showExampleNotes && (
                        <td className="px-3 py-2 align-top text-[11px] text-swiss-ink3">
                          {ex.note || "—"}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Section D: Collapsible Original Full AI Explanation */}
      {sheet.markdownDetail && (
        <div>
          <button
            type="button"
            onClick={onToggleRaw}
            className="inline-flex items-center gap-1.5 rounded-full border border-swiss-line bg-white/80 px-3 py-1 text-[11px] font-semibold text-swiss-ink2 transition hover:bg-white hover:text-swiss-ink"
          >
            <FileText size={11} className="text-swiss-cobalt" />
            {rawOpen ? "收起完整 AI 原文解析" : "查看完整 AI 原文解析"}
          </button>
          <SmoothCollapse open={rawOpen}>
            <div className="mt-2 rounded-[18px] border border-swiss-line bg-white/85 p-3.5 shadow-inner">
              <MarkdownView text={sheet.markdownDetail} />
            </div>
          </SmoothCollapse>
        </div>
      )}

      {/* Section E: Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMastered}
            className={`swiss-press inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[11.5px] font-bold transition-all ${
              mistake.mastered
                ? "border-swiss-emerald bg-swiss-emerald text-white shadow-sm"
                : "border-swiss-line bg-white text-swiss-ink hover:border-swiss-emerald hover:text-swiss-emerald"
            }`}
          >
            <Check size={12} />
            {mistake.mastered ? "已掌握（点击撤销）" : "标记已掌握"}
          </button>
          {sheet.infoRows[0]?.speakText && (
            <button
              type="button"
              onClick={() => onSpeak(`${mistake.id}-head`, sheet.infoRows[0].speakText!)}
              className="liquid-pill swiss-press inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold text-swiss-ink2"
            >
              <Volume2 size={11} />
              朗读
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onRemove}
          className="inline-flex items-center gap-1 rounded-full border border-swiss-line bg-white/85 px-3 py-1.5 text-[11px] font-semibold text-swiss-ink3 transition hover:border-swiss-red/40 hover:bg-swiss-redSoft hover:text-swiss-red"
        >
          <Trash2 size={11} />
          删除词条
        </button>
      </div>
    </div>
  );
}

export function NotebookPage({
  initialSection = "mistakes",
  highlightMistakeId = null,
  onClearHighlight,
  onOpenPoints,
  onOpenWeeklyRest,
  onOpenSync,
}: {
  initialSection?: "mistakes" | "settings";
  highlightMistakeId?: string | null;
  onClearHighlight?: () => void;
  onOpenPoints: () => void;
  onOpenWeeklyRest: () => void;
  onOpenSync: () => void;
}) {
  const state = useN2Store();
  const [section, setSection] = useState<"mistakes" | "settings">(initialSection);
  const [filter, setFilter] = useState<"all" | MistakeType>("all");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [rawMdOpenIds, setRawMdOpenIds] = useState<Record<string, boolean>>({});
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [testingAI, setTestingAI] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!highlightMistakeId) return;
    setSection("mistakes");
    setFilter("all");
    setExpandedIds((prev) => ({ ...prev, [highlightMistakeId]: true }));
    onClearHighlight?.();
  }, [highlightMistakeId, onClearHighlight]);

  const stubbornCards = state.reviewCards.filter(isStubbornCard);
  const filteredMistakes = state.mistakes
    .filter((m) => filter === "all" || normalizeMistakeType(m.type) === filter)
    .slice()
    .reverse();

  const allExpanded =
    filteredMistakes.length > 0 && filteredMistakes.every((m) => !!expandedIds[m.id]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleAllExpand = () => {
    if (allExpanded) {
      setExpandedIds({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const m of filteredMistakes) next[m.id] = true;
    setExpandedIds(next);
  };

  const handleSpeak = (key: string, text: string) => {
    speakJapanese(text);
    setSpeakingKey(key);
    window.setTimeout(() => {
      setSpeakingKey((cur) => (cur === key ? null : cur));
    }, 950);
  };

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

  const unmasteredCount = state.mistakes.filter((m) => !m.mastered).length;
  const isSmartPace = Object.keys(state.lessonDays).length <= 10;

  return (
    <div className="space-y-4 px-4 pb-[108px] pt-4">
      <SectionHeader
        index="04"
        title="错题 · 设置"
        right={
          <SwissSegmented
            value={section}
            onChange={setSection}
            options={[
              { key: "mistakes", label: `错题 (${unmasteredCount})` },
              { key: "settings", label: "系统设置" },
            ]}
          />
        }
      />

      {section === "mistakes" ? (
        <div className="space-y-3.5">
          {stubbornCards.length > 0 && (
            <LiquidCard className="!rounded-[22px] p-4">
              <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-swiss-amber">
                <AlertCircle size={13} /> 顽固课追踪
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {stubbornCards.map((c) => (
                  <SwissTag key={c.id} tone="amber">
                    L{c.lessonId} · {c.stuckCount}次
                  </SwissTag>
                ))}
              </div>
            </LiquidCard>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <SwissSegmented value={filter} onChange={setFilter} options={FILTER_TABS} />
            {filteredMistakes.length > 0 && (
              <button
                type="button"
                onClick={toggleAllExpand}
                className="liquid-pill swiss-press inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold text-swiss-ink2"
              >
                <ChevronsUpDown size={11} />
                {allExpanded ? "全部收起" : "全部展开"}
              </button>
            )}
          </div>

          {filteredMistakes.length === 0 ? (
            <LiquidCard className="p-8 text-center">
              <p className="font-mono text-[10.5px] font-bold tracking-[0.14em] text-swiss-ink3">
                EMPTY LOG
              </p>
              <p className="mt-1.5 text-[14px] font-bold text-swiss-ink">暂无错题记录</p>
            </LiquidCard>
          ) : (
            <LiquidCard>
              <div className="divide-y divide-swiss-line">
                {filteredMistakes.map((m) => {
                  const isExpanded = !!expandedIds[m.id];
                  const normalizedType = normalizeMistakeType(m.type);
                  const summary = getCollapsedSummaryForMistake(m);
                  return (
                    <div key={m.id} className={m.mastered ? "opacity-65" : ""}>
                      {/* Clickable Collapsed Header */}
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={() => toggleExpand(m.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            toggleExpand(m.id);
                          }
                        }}
                        className="swiss-row-interactive flex cursor-pointer items-start justify-between gap-3 p-4 text-left"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <SwissTag tone={m.mastered ? "emerald" : "red"}>
                              {FILTER_TABS.find((t) => t.key === normalizedType)?.label}
                            </SwissTag>
                            {m.source === "ai" && <SwissTag tone="cobalt">AI 私教</SwissTag>}
                            {m.source === "review" && <SwissTag tone="amber">复习</SwissTag>}
                            <span className="font-mono text-[10px] text-swiss-ink3">
                              L{m.lessonId} · {m.date}
                            </span>
                          </div>
                          <p
                            className={`mt-2 text-[14px] font-semibold leading-snug text-swiss-ink ${
                              !isExpanded ? "line-clamp-2" : ""
                            } ${m.mastered ? "line-through" : ""}`}
                          >
                            {summary.headline}
                          </p>
                          {!isExpanded && summary.subline && (
                            <p className="mt-1 line-clamp-1 text-[12px] text-swiss-ink2">
                              {summary.subline}
                            </p>
                          )}
                        </div>

                        <div
                          className="flex shrink-0 items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => state.toggleMastered(m.id)}
                            className={`swiss-press flex h-8 w-8 items-center justify-center rounded-full border transition-all ${
                              m.mastered
                                ? "border-swiss-emerald bg-swiss-emerald text-white shadow-sm"
                                : "border-swiss-line bg-white text-swiss-ink3 hover:text-swiss-emerald"
                            }`}
                            title="标记已掌握"
                          >
                            <Check size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleExpand(m.id)}
                            aria-label={isExpanded ? "收起详情" : "展开详情"}
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-swiss-line bg-white text-swiss-ink3 transition hover:text-swiss-ink"
                          >
                            <ChevronDown
                              size={14}
                              className={`transition-transform duration-300 ${
                                isExpanded ? "rotate-180 text-swiss-red" : ""
                              }`}
                            />
                          </button>
                        </div>
                      </div>

                      {/* Expandable Detailed Structured Tables */}
                      <SmoothCollapse open={isExpanded}>
                        {isExpanded && (
                          <ExpandedMistakeDetails
                            mistake={m}
                            rawOpen={!!rawMdOpenIds[m.id]}
                            onToggleRaw={() =>
                              setRawMdOpenIds((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                            }
                            speakingKey={speakingKey}
                            onSpeak={handleSpeak}
                            onToggleMastered={() => state.toggleMastered(m.id)}
                            onRemove={() => state.removeMistake(m.id)}
                          />
                        )}
                      </SmoothCollapse>
                    </div>
                  );
                })}
              </div>
            </LiquidCard>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* 3-Column Rounded Glass Shortcut Cards */}
          <div className="grid grid-cols-3 gap-2.5">
            <LiquidCard className="!rounded-[22px]">
              <button
                type="button"
                onClick={onOpenPoints}
                className="swiss-press flex w-full flex-col items-start gap-1.5 p-3.5 text-left"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-[12px] bg-swiss-redSoft text-swiss-red">
                  <Award size={15} />
                </div>
                <span className="mt-1 text-[12.5px] font-bold text-swiss-ink">积分商店</span>
                <span className="font-mono text-[10px] text-swiss-ink3 tnum">{state.points} PTS</span>
              </button>
            </LiquidCard>

            <LiquidCard className="!rounded-[22px]">
              <button
                type="button"
                onClick={onOpenWeeklyRest}
                className="swiss-press flex w-full flex-col items-start gap-1.5 p-3.5 text-left"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-[12px] bg-swiss-cobaltSoft text-swiss-cobalt">
                  <Coffee size={15} />
                </div>
                <span className="mt-1 text-[12.5px] font-bold text-swiss-ink">每周休息</span>
                <span className="font-mono text-[10px] text-swiss-ink3">1 DAY / WK</span>
              </button>
            </LiquidCard>

            <LiquidCard className="!rounded-[22px]">
              <button
                type="button"
                onClick={onOpenSync}
                className="swiss-press flex w-full flex-col items-start gap-1.5 p-3.5 text-left"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-[12px] bg-swiss-emeraldSoft text-swiss-emerald">
                  <RefreshCw size={15} />
                </div>
                <span className="mt-1 text-[12.5px] font-bold text-swiss-ink">云端同步</span>
                <span className="font-mono text-[10px] text-swiss-ink3">
                  L{state.currentLesson} {state.dayPhase}
                </span>
              </button>
            </LiquidCard>
          </div>

          {/* 01 // Schedule & Unit Review */}
          <LiquidCard className="p-5">
            <div className="space-y-4">
              <p className="swiss-index text-swiss-red">01 // SCHEDULE</p>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[14px] font-bold text-swiss-ink">每 4 课自动单元复盘</p>
                  <p className="mt-0.5 font-mono text-[10.5px] text-swiss-ink3">
                    L4 / L8 / L12… 课后触发 (+15 PTS)
                  </p>
                </div>
                {/* Apple / Material Expressive Pill Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    state.toggleUnitReview();
                    state.toast(
                      state.unitReviewEnabled ? "已暂停自动单元复盘" : "已开启每 4 课自动单元复盘",
                      "info"
                    );
                  }}
                  aria-label="切换每4课自动单元复盘"
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-300 ${
                    state.unitReviewEnabled
                      ? "bg-gradient-to-r from-rose-500 to-swiss-red shadow-inner"
                      : "bg-swiss-ink/15"
                  }`}
                >
                  <span
                    className="absolute left-[3px] top-[3px] h-[22px] w-[22px] rounded-full bg-white shadow-md transition-transform duration-300"
                    style={{
                      transform: state.unitReviewEnabled
                        ? "translate3d(20px, 0, 0)"
                        : "translate3d(0, 0, 0)",
                      transitionTimingFunction: "cubic-bezier(0.34, 1.48, 0.64, 1)",
                    }}
                  />
                </button>
              </div>

              <div className="border-t border-swiss-line pt-4">
                <p className="text-[12.5px] font-bold text-swiss-ink">全局每课天数</p>
                <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      state.applyDaysToAll(null);
                      state.toast("已恢复按词量智能分配", "ok");
                    }}
                    className={`swiss-press rounded-[14px] border py-2 text-[11px] font-bold transition-all ${
                      isSmartPace
                        ? "border-swiss-ink bg-swiss-ink text-white shadow-glass-ink"
                        : "border-white/90 bg-white/80 text-swiss-ink2 hover:bg-white"
                    }`}
                  >
                    智能按词量
                  </button>
                  {([1, 2, 3] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        state.setPace(d);
                        state.toast(`全部 80 课已设为 ${d} 天/课`, "ok");
                      }}
                      className={`swiss-press rounded-[14px] border py-2 text-[11px] font-bold transition-all ${
                        state.paceDaysPerLesson === d && !isSmartPace
                          ? "border-swiss-ink bg-swiss-ink text-white shadow-glass-ink"
                          : "border-white/90 bg-white/80 text-swiss-ink2 hover:bg-white"
                      }`}
                    >
                      统一 {d} 天
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </LiquidCard>

          {/* 02 // BYOK AI API */}
          <LiquidCard className="p-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Cpu size={13} className="text-swiss-red" />
                  <p className="swiss-index text-swiss-ink">02 // AI API (BYOK)</p>
                </div>
                <div className="flex gap-1">
                  {AI_PRESETS.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() =>
                        state.updateAISettings({
                          provider: p.provider,
                          baseUrl: p.baseUrl,
                          model: p.model,
                        })
                      }
                      className="liquid-pill rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold text-swiss-ink2"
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
                  className="swiss-input w-full px-3.5 py-2.5 font-mono text-[11.5px]"
                />
                <input
                  type="password"
                  value={state.settings.ai.apiKey}
                  onChange={(e) => state.updateAISettings({ apiKey: e.target.value })}
                  placeholder="API Key（仅存本机，不上传云端）"
                  className="swiss-input w-full px-3.5 py-2.5 font-mono text-[11.5px]"
                />
                <div className="flex gap-2">
                  <input
                    value={state.settings.ai.model}
                    onChange={(e) => state.updateAISettings({ model: e.target.value })}
                    placeholder="模型名称"
                    className="swiss-input flex-1 px-3.5 py-2.5 font-mono text-[11.5px]"
                  />
                  <button
                    type="button"
                    onClick={handleTestAI}
                    disabled={testingAI}
                    className="swiss-btn-ink inline-flex shrink-0 items-center gap-1.5 px-4 py-2.5 text-[11.5px] font-semibold"
                  >
                    <Wifi size={12} />
                    {testingAI ? "测试中" : "测连通"}
                  </button>
                </div>
              </div>
            </div>
          </LiquidCard>

          {/* 03 // Calendar Export */}
          <LiquidCard className="p-5">
            <div className="space-y-3">
              <div className="flex items-center gap-1.5">
                <Bell size={13} className="text-swiss-cobalt" />
                <p className="swiss-index text-swiss-ink">03 // CALENDAR (.ICS)</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={state.settings.reminderTime}
                  onChange={(e) => state.updateSettings({ reminderTime: e.target.value })}
                  className="swiss-input px-3 py-2 font-mono text-[12px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    exportDailyReminderIcs(state.settings.reminderTime, state.settings.examDate);
                    state.toast("已导出每日提醒 (.ics)", "ok");
                  }}
                  className="swiss-btn-ghost flex-1 py-2.5 text-[11.5px] font-semibold"
                >
                  每日提醒
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exportScheduleIcs(state, 30);
                    state.toast("已导出 30 天排期 (.ics)", "ok");
                  }}
                  className="swiss-btn-ghost flex-1 py-2.5 text-[11.5px] font-semibold"
                >
                  30天排期
                </button>
              </div>
            </div>
          </LiquidCard>

          {/* 04 // Reset */}
          <LiquidCard className="!rounded-[24px] p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[13.5px] font-bold text-swiss-ink">恢复初始状态</p>
                <p className="mt-0.5 font-mono text-[10.5px] text-swiss-ink3">L13 Day B · 60 PTS</p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="swiss-press inline-flex items-center gap-1 rounded-full bg-swiss-redSoft px-4 py-2 text-[11.5px] font-bold text-swiss-red hover:bg-swiss-red hover:text-white"
              >
                <RotateCcw size={12} /> 重置
              </button>
            </div>
          </LiquidCard>
        </div>
      )}

      <GlassModal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        index="CONFIRM // RESET"
        title="确认重置所有本地数据？"
        subtitle="将恢复至第 13 课 Day B 初始状态，建议先备份"
      >
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setConfirmReset(false);
              onOpenSync();
            }}
            className="swiss-btn-ghost flex-1 py-2.5 text-[12.5px] font-semibold"
          >
            先去备份
          </button>
          <button
            type="button"
            onClick={() => {
              state.resetAll();
              setConfirmReset(false);
              state.toast("已重置至第 13 课 Day B 初始进度", "info");
            }}
            className="swiss-btn-primary flex-1 py-2.5 text-[12.5px] font-bold"
          >
            确认重置
          </button>
        </div>
      </GlassModal>
    </div>
  );
}
