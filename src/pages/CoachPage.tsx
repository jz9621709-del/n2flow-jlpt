import React, { useRef, useState } from "react";
import {
  ArrowUpRight,
  BookmarkCheck,
  BookmarkPlus,
  Bot,
  FileBarChart2,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Undo2,
} from "lucide-react";
import type { ChatMessage, MistakeType } from "../types";
import { useN2Store } from "../store/useN2Store";
import { addDays, getWeekKey, todayStr } from "../engine/dates";
import { callRemoteTutor, runLocalTutor } from "../engine/tutor";
import {
  formatWeeklyReportMarkdown,
  generateWeeklyReport,
  getWeekDatesForKey,
  isWeekEligibleForReward,
} from "../engine/weeklyReport";
import {
  buildMistakeDraftFromExchange,
  isQuestionLikeText,
  normalizeMistakeType,
  sanitizeAIMistakeDraft,
} from "../engine/mistakeExtractor";
import { burstFromEvent } from "../components/SparkBurst";
import { LiquidCard, MarkdownView, SectionHeader, SwissTag } from "../components/SwissUI";

const QUICK_PROMPTS = [
  "生成本周 AI 周报",
  "に 和 で 表示场所时怎么区分？",
  "查一下「荷物」是什么意思",
  "把刚才的知识点加入错题本",
  "帮我顺延 1 天（按商店价扣分）",
  "家里有急事，整段延后 5 天",
  "动词て形变形规则速记",
  "分析我最近的错题薄弱项",
];

const MISTAKE_TYPE_TAG: Record<MistakeType, string> = {
  particle: "助词 / 语法",
  conjugation: "动词变形",
  meaning: "词汇 / 词义",
  listening: "听力盲区",
};

function resolveDraftForMessage(
  msg: ChatMessage,
  prevUser: string | undefined,
  state: ReturnType<typeof useN2Store.getState>
) {
  const rebuilt = buildMistakeDraftFromExchange({
    question: prevUser,
    reply: msg.content,
    state,
  });
  if (!msg.suggestedMistake) return rebuilt;
  const sanitized = sanitizeAIMistakeDraft(msg.suggestedMistake);
  if (isQuestionLikeText(sanitized.front) && rebuilt && !isQuestionLikeText(rebuilt.front)) {
    return rebuilt;
  }
  return sanitized;
}

export function CoachPage({
  onGoSettings,
  onGoNotebook,
  onOpenWeeklyReport,
}: {
  onGoSettings: () => void;
  onGoNotebook: (mistakeId?: string) => void;
  onOpenWeeklyReport: (weekKey?: string) => void;
}) {
  const state = useN2Store();
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const hasApiKey = !!state.settings.ai.apiKey.trim();
  const unreadWeeklyReport = (state.weeklyReports ?? []).find((r) => !r.read) ?? null;

  const sendMessage = async (text?: string) => {
    const query = (text ?? input).trim();
    if (!query || loading) return;
    setInput("");

    const userMsgId = `u-${Date.now().toString(36)}`;
    state.pushChat({
      id: userMsgId,
      role: "user",
      content: query,
      createdAt: Date.now(),
    });

    setLoading(true);
    try {
      const latestState = useN2Store.getState();

      // Dedicated Weekly Report generation flow (supports both Online LLM & Smart Local Engine + idempotent rewards)
      if (/周报|本周总结|上周总结|一周总结|复盘这周|这周表现|本周表现/.test(query)) {
        const now = todayStr();
        const wantsPrev = /上周/.test(query);
        const wk = getWeekKey(wantsPrev ? addDays(now, -7) : now);
        const dates = getWeekDatesForKey(wk, now);
        const asOfDate = dates[6] < now ? dates[6] : now;
        const generated = await generateWeeklyReport(latestState, wk, {
          trigger: "manual",
          asOfDate,
        });
        const saved = useN2Store.getState().saveWeeklyReport(
          { ...generated, read: true },
          { grantReward: isWeekEligibleForReward(wk, now) }
        );
        const applied: string[] = [];
        if (saved.pointsGranted > 0) {
          applied.push(`AI 周报奖励 +${saved.pointsGranted} PTS`);
          state.toast(`周报已生成 · 获赠奖励 +${saved.pointsGranted} PTS`, "ok");
        }
        state.pushChat({
          id: `a-${Date.now().toString(36)}`,
          role: "assistant",
          content: formatWeeklyReportMarkdown(saved.report),
          createdAt: Date.now(),
          applied,
          mode: saved.report.mode,
        });
        return;
      }

      const res = hasApiKey
        ? await callRemoteTutor(latestState, latestState.chats, query).catch(() =>
            runLocalTutor(latestState, query, latestState.chats)
          )
        : runLocalTutor(latestState, query, latestState.chats);

      let applied: string[] = [];
      let savedMistakeId: string | undefined;
      let replyText = res.reply;
      if (res.updated_state) {
        const patchResult = useN2Store.getState().applyAIPatch(res.updated_state);
        applied = patchResult.applied;
        savedMistakeId = patchResult.addedMistakeIds?.[0];
        if (patchResult.rejected) {
          replyText = `${replyText}\n\n> ⚠️ **未能执行扣分调期**：${patchResult.rejected}`;
          state.toast(patchResult.rejected, "warn");
        } else if (applied.length) {
          state.toast(`私教已执行：${applied.join(" · ")}`, "ok");
        }
      }

      state.pushChat({
        id: `a-${Date.now().toString(36)}`,
        role: "assistant",
        content: replyText,
        createdAt: Date.now(),
        applied,
        mode: res.mode,
        ...(savedMistakeId
          ? { savedMistakeId }
          : res.suggestedMistake
          ? { suggestedMistake: res.suggestedMistake }
          : {}),
      });
    } finally {
      setLoading(false);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
    }
  };

  const handleQuickAddMistake = (
    msg: ChatMessage,
    msgIdx: number,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    const prevUser =
      msgIdx > 0 && state.chats[msgIdx - 1]?.role === "user"
        ? state.chats[msgIdx - 1].content
        : undefined;
    const draft = resolveDraftForMessage(msg, prevUser, state);

    if (!draft) {
      state.toast("该条回复暂无可收录的错题知识点", "info");
      return;
    }

    const created = state.addMistake({
      type: normalizeMistakeType(draft.type),
      front: draft.front,
      note: draft.note,
      lessonId: draft.lessonId,
      source: "ai",
      detail: draft.detail,
    });
    state.patchChatMessage(msg.id, { savedMistakeId: created.id });
    burstFromEvent(e, { tone: "emerald", count: 14, spread: 64 });
    const shortLabel =
      created.front.length > 24 ? `${created.front.slice(0, 23)}…` : created.front;
    state.toast(`已加入错题本「${shortLabel}」`, "ok");
  };

  const handleRecallMessage = (msg: ChatMessage) => {
    if (loading) return;
    state.removeChatMessage(msg.id);
    if (msg.role === "user" && !input.trim()) {
      setInput(msg.content);
    }
    state.toast(
      msg.role === "user" ? "已撤回提问（已回填输入框）" : "已撤回该条私教回复",
      "info"
    );
  };

  return (
    <div className="flex min-h-[calc(100dvh-88px)] flex-col px-4 pb-[102px] pt-4">
      <SectionHeader
        index="02"
        title="AI 私教"
        right={
          <div className="flex items-center gap-1.5">
            {state.chats.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  state.clearChat();
                  state.toast("对话已清空", "info");
                }}
                className="liquid-pill flex h-8 w-8 items-center justify-center rounded-full text-swiss-ink3 hover:text-swiss-red"
                title="清空记录"
              >
                <Trash2 size={13} />
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenWeeklyReport(unreadWeeklyReport?.weekKey)}
              className="liquid-pill relative inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold text-swiss-ink2 hover:text-swiss-ink"
            >
              <FileBarChart2 size={11} className="text-swiss-red" />
              周报
              {unreadWeeklyReport && (
                <span className="h-1.5 w-1.5 rounded-full bg-swiss-red shadow-[0_0_6px_rgba(225,29,72,0.75)]" />
              )}
            </button>
            <button
              type="button"
              onClick={onGoSettings}
              className="liquid-pill inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold text-swiss-ink2"
            >
              <Settings2 size={11} />
              {hasApiKey ? state.settings.ai.model : "AI 接口"}
            </button>
          </div>
        }
      />

      {/* Quick Prompt Glass Pills */}
      <div className="no-scrollbar mb-3.5 flex gap-2 overflow-x-auto pb-1">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => sendMessage(q)}
            className="liquid-pill shrink-0 rounded-full px-3.5 py-1.5 text-[11.5px] font-medium text-swiss-ink2 hover:text-swiss-ink"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div className="flex-1 space-y-3 overflow-y-auto pb-4">
        {state.chats.length === 0 ? (
          <LiquidCard className="p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-[16px] bg-gradient-to-br from-[#202430] to-[#111318] text-white shadow-glass-ink">
                  <Bot size={18} />
                </div>
                <div>
                  <h3 className="text-[15.5px] font-bold tracking-[-0.02em] text-swiss-ink">
                    N2-FLOW 规划私教
                  </h3>
                  <p className="font-mono text-[10.5px] text-swiss-ink3">
                    L{state.currentLesson} · {state.points} PTS ·{" "}
                    {hasApiKey ? "ONLINE LLM" : "LOCAL ENGINE"}
                  </p>
                </div>
              </div>
              <span className="h-2 w-2 rounded-full bg-swiss-emerald shadow-[0_0_8px_rgba(5,150,105,0.5)]" />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-swiss-line pt-4 text-[11.5px] leading-relaxed">
              <div className="rounded-[18px] bg-white/70 p-3">
                <span className="block font-mono text-[10px] font-bold text-swiss-ink">
                  01 · 语法 · 错题建档
                </span>
                <p className="mt-1 text-swiss-ink3">
                  5,805 词库与语法辨析；问完可一键收入错题本或撤回单条消息。
                </p>
              </div>
              <div className="rounded-[18px] bg-swiss-emeraldSoft/70 p-3">
                <span className="block font-mono text-[10px] font-bold text-swiss-emerald">
                  02 · 不可抗力通道
                </span>
                <p className="mt-1 text-swiss-ink2">
                  生病、出差、考试周等急事说明原因即可免费整段调期并豁免断卡。
                </p>
              </div>
            </div>
          </LiquidCard>
        ) : (
          state.chats.map((msg, msgIdx) => {
            if (msg.role === "user") {
              return (
                <div key={msg.id} className="anim-enter flex flex-col items-end gap-1">
                  <div className="liquid-card-ink max-w-[85%] !rounded-[22px] !rounded-br-[6px] px-4 py-2.5 text-[13px] leading-relaxed text-white">
                    {msg.content}
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleRecallMessage(msg)}
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium text-swiss-ink3 transition hover:bg-white/75 hover:text-swiss-ink disabled:opacity-40"
                    title="撤回此条提问并回填输入框"
                  >
                    <Undo2 size={10} />
                    撤回
                  </button>
                </div>
              );
            }

            const prevUser =
              msgIdx > 0 && state.chats[msgIdx - 1]?.role === "user"
                ? state.chats[msgIdx - 1].content
                : undefined;
            const draft = resolveDraftForMessage(msg, prevUser, state);
            const matchedMistake = msg.savedMistakeId
              ? state.mistakes.find((m) => m.id === msg.savedMistakeId)
              : draft
              ? state.mistakes.find(
                  (m) =>
                    (m.front === draft.front ||
                      (!!draft.detail?.sourceQuestion &&
                        m.detail?.sourceQuestion === draft.detail.sourceQuestion)) &&
                    m.lessonId === (draft.lessonId ?? state.currentLesson)
                )
              : undefined;
            const resolvedSavedId = matchedMistake?.id;
            const isSaved = !!resolvedSavedId;

            return (
              <div key={msg.id} className="anim-enter flex justify-start">
                <LiquidCard className="max-w-[94%] !rounded-[24px] !rounded-bl-[6px] p-4">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Sparkles size={12} className="text-swiss-red" />
                      <span className="swiss-index text-swiss-ink3">
                        {msg.mode === "ai" ? "REMOTE LLM" : "LOCAL ENGINE"}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleRecallMessage(msg)}
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium text-swiss-ink3 transition hover:bg-swiss-ink/[0.06] hover:text-swiss-ink disabled:opacity-40"
                      title="撤回此条回复"
                    >
                      <Undo2 size={10.5} />
                      撤回
                    </button>
                  </div>

                  <MarkdownView text={msg.content} />

                  {msg.applied && msg.applied.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-swiss-line pt-2.5">
                      {msg.applied.map((a, idx) => (
                        <SwissTag key={idx} tone="emerald">
                          已执行 · {a}
                        </SwissTag>
                      ))}
                    </div>
                  )}

                  {msg.content.includes("### 本周 AI 学习周报") && (
                    <div className="mt-3 flex items-center justify-end border-t border-swiss-line pt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          const wkMatch = msg.content.match(/(\d{4}-W\d{2})/);
                          onOpenWeeklyReport(wkMatch?.[1]);
                        }}
                        className="liquid-pill swiss-press inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold text-swiss-cobalt"
                      >
                        <FileBarChart2 size={12} />
                        展开可视化周报卡片
                        <ArrowUpRight size={11} />
                      </button>
                    </div>
                  )}

                  {(isSaved || draft) && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-swiss-line pt-2.5">
                      {isSaved ? (
                        <>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-swiss-emeraldSoft px-2.5 py-1 text-[11px] font-semibold text-swiss-emerald">
                            <BookmarkCheck size={12} />
                            已收录至错题本
                          </span>
                          <button
                            type="button"
                            onClick={() => onGoNotebook(resolvedSavedId)}
                            className="liquid-pill swiss-press inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold text-swiss-cobalt"
                          >
                            展开详情表
                            <ArrowUpRight size={11} />
                          </button>
                        </>
                      ) : (
                        draft && (
                          <>
                            <span className="font-mono text-[10px] font-semibold text-swiss-ink3">
                              {MISTAKE_TYPE_TAG[normalizeMistakeType(draft.type)]} · L{draft.lessonId ?? state.currentLesson}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => handleQuickAddMistake(msg, msgIdx, e)}
                              className="liquid-pill swiss-press inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold text-swiss-ink hover:text-swiss-red"
                            >
                              <BookmarkPlus size={12} className="text-swiss-red" />
                              一键加入错题本
                            </button>
                          </>
                        )
                      )}
                    </div>
                  )}
                </LiquidCard>
              </div>
            );
          })
        )}

        {loading && (
          <div className="liquid-pill inline-flex items-center gap-2 rounded-full px-4 py-2 font-mono text-[11px] text-swiss-ink3">
            <span className="h-2 w-2 animate-pulse rounded-full bg-swiss-red" />
            思考中...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Rounded Floating Optical Glass Input Bar (zero backdrop-filter inside 3D flip container) */}
      <LiquidCard interactive={false} className="mt-2 !rounded-[24px] p-2">
        <div className="flex items-center gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendMessage()}
            placeholder="问语法、查词、加入错题本或调整排期..."
            className="flex-1 bg-transparent px-3 py-1.5 text-[13px] text-swiss-ink placeholder:text-swiss-ink3 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => sendMessage()}
            disabled={!input.trim() || loading}
            className="swiss-btn-primary flex h-9 w-9 shrink-0 items-center justify-center !rounded-full disabled:opacity-35"
          >
            <Send size={14} />
          </button>
        </div>
      </LiquidCard>
    </div>
  );
}
