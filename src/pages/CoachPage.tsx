import { useRef, useState } from "react";
import { Bot, Send, Settings2, Sparkles, Trash2 } from "lucide-react";
import { useN2Store } from "../store/useN2Store";
import { callRemoteTutor, runLocalTutor } from "../engine/tutor";
import { MarkdownView, SectionHeader, SwissTag } from "../components/SwissUI";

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
    <div className="flex min-h-[calc(100dvh-96px)] flex-col px-4 pb-[104px] pt-5">
      <SectionHeader
        index="COACH // AI 私教"
        title="日语私教与动态排期"
        sub={
          hasApiKey
            ? `已接入在线大模型（${state.settings.ai.model}）· 离线规则兜底`
            : "内置本地规则引擎 · 支持查 5,805 词库 / 语法辨析 / 自然语言改排期"
        }
        right={
          <div className="flex items-center gap-1.5">
            {state.chats.length > 0 && (
              <button
                onClick={() => {
                  state.clearChat();
                  state.toast("对话已清空", "info");
                }}
                className="swiss-btn-ghost flex h-8 w-8 items-center justify-center rounded-lg text-swiss-ink3 hover:text-swiss-red"
                title="清空记录"
              >
                <Trash2 size={13} />
              </button>
            )}
            <button
              onClick={onGoSettings}
              className="swiss-btn-ghost inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
            >
              <Settings2 size={12} />
              AI 接口
            </button>
          </div>
        }
      />

      {/* Quick prompt chips */}
      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            onClick={() => sendMessage(q)}
            className="glass-pill shrink-0 rounded-full px-3 py-1.5 text-[11px] font-medium text-swiss-ink2 hover:text-swiss-ink"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div className="flex-1 space-y-3 overflow-y-auto pb-4">
        {state.chats.length === 0 ? (
          <div className="glass-panel rounded-[24px] p-5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-swiss-ink text-white">
                <Bot size={18} />
              </div>
              <div>
                <h3 className="text-[14px] font-bold text-swiss-ink">N2-FLOW 专属规划私教</h3>
                <p className="text-[11px] text-swiss-ink3">
                  当前读取：第 {state.currentLesson} 课 · 余额 {state.points} PTS
                </p>
              </div>
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-swiss-ink2">
              你可以问语法、查 5,805 词库或调整节奏。向我申请<b>普通顺延 / 休息 / 补签</b>会自动按积分商店实时价格扣分；若遇到<b>突发急事或不可抗力</b>（生病、出差、考试周等）需要整段大幅延后，直接说明原因即可<b>免扣积分直接调期</b>。
            </p>
          </div>
        ) : (
          state.chats.map((msg) => (
            <div
              key={msg.id}
              className={`anim-enter flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              {msg.role === "user" ? (
                <div className="glass-panel-dark max-w-[85%] rounded-[20px] rounded-br-md px-3.5 py-2.5 text-[12.5px] leading-relaxed text-white">
                  {msg.content}
                </div>
              ) : (
                <div className="glass-panel max-w-[92%] rounded-[20px] rounded-bl-md p-3.5">
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <Sparkles size={12} className="text-swiss-red" />
                    <span className="swiss-index text-swiss-ink3">
                      {msg.mode === "ai" ? "REMOTE LLM" : "LOCAL RULE ENGINE"}
                    </span>
                  </div>
                  <MarkdownView text={msg.content} />
                  {msg.applied && msg.applied.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1 border-t border-swiss-line pt-2">
                      {msg.applied.map((a, idx) => (
                        <SwissTag key={idx} tone="emerald">
                          已执行：{a}
                        </SwissTag>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}

        {loading && (
          <div className="glass-panel inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 text-[12px] text-swiss-ink3">
            <span className="h-2 w-2 animate-pulse rounded-full bg-swiss-red" />
            正在生成回复...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input Bar */}
      <div className="glass-panel mt-2 flex items-center gap-2 rounded-[20px] p-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendMessage()}
          placeholder="问日语语法、查词，或直接说怎么改排期..."
          className="flex-1 bg-transparent px-2.5 py-1.5 text-[12.5px] text-swiss-ink placeholder:text-swiss-ink3 focus:outline-none"
        />
        <button
          onClick={() => sendMessage()}
          disabled={!input.trim() || loading}
          className="swiss-btn-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-xl disabled:opacity-40"
        >
          <Send size={15} />
        </button>
      </div>
    </div>
  );
}
