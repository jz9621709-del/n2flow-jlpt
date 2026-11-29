import { useRef, useState } from "react";
import { Bot, Send, Settings2, Sparkles, Trash2 } from "lucide-react";
import { useN2Store } from "../store/useN2Store";
import { callRemoteTutor, runLocalTutor } from "../engine/tutor";
import { LiquidCard, MarkdownView, SectionHeader, SwissTag } from "../components/SwissUI";

const QUICK_PROMPTS = [
  "に 和 で 表示场所时怎么区分？",
  "帮我顺延 1 天（按商店价扣分）",
  "家里有急事，整段延后 5 天",
  "动词て形变形规则速记",
  "分析我最近的错题薄弱项",
  "查一下「荷物」是什么意思",
];

export function CoachPage({ onGoSettings }: { onGoSettings: () => void }) {
  const state = useN2Store();
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const hasApiKey = !!state.settings.ai.apiKey.trim();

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
      const res = hasApiKey
        ? await callRemoteTutor(latestState, latestState.chats, query).catch(() =>
            runLocalTutor(latestState, query)
          )
        : runLocalTutor(latestState, query);

      let applied: string[] = [];
      let replyText = res.reply;
      if (res.schedule_updated && res.updated_state) {
        const patchResult = useN2Store.getState().applyAIPatch(res.updated_state);
        applied = patchResult.applied;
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
      });
    } finally {
      setLoading(false);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
    }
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
                  01 · 语法 / 常规调期
                </span>
                <p className="mt-1 text-swiss-ink3">
                  5,805 词库与语法辨析；常规顺延或休假按商店实时价格扣分。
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
          state.chats.map((msg) => (
            <div
              key={msg.id}
              className={`anim-enter flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              {msg.role === "user" ? (
                <div className="liquid-card-ink max-w-[85%] !rounded-[22px] !rounded-br-[6px] px-4 py-2.5 text-[13px] leading-relaxed text-white">
                  {msg.content}
                </div>
              ) : (
                <LiquidCard className="max-w-[94%] !rounded-[24px] !rounded-bl-[6px] p-4">
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <Sparkles size={12} className="text-swiss-red" />
                    <span className="swiss-index text-swiss-ink3">
                      {msg.mode === "ai" ? "REMOTE LLM" : "LOCAL ENGINE"}
                    </span>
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
                </LiquidCard>
              )}
            </div>
          ))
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
            placeholder="问语法、查词，或自然语言调整排期..."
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
