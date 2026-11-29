import { useState } from "react";
import { Eye, EyeOff, Volume2 } from "lucide-react";
import type { VocabItem, WordBatchInfo } from "../types";
import { speakJapanese } from "../engine/tts";
import { SwissSegmented } from "./SwissUI";

type MaskMode = "none" | "hide-jp" | "hide-cn" | "hide-kanji";

export function VocabDrawer({
  vocab,
  batch,
  defaultBatchOnly = true,
  maxHeightClass = "max-h-[300px]",
}: {
  vocab: VocabItem[];
  batch?: WordBatchInfo;
  defaultBatchOnly?: boolean;
  maxHeightClass?: string;
}) {
  const hasMultipleBatches = !!batch && batch.batches > 1;
  const [batchOnly, setBatchOnly] = useState(defaultBatchOnly && hasMultipleBatches);
  const [mask, setMask] = useState<MaskMode>("none");
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);

  const visibleList =
    batchOnly && batch ? vocab.slice(Math.max(0, batch.from - 1), batch.to) : vocab;

  const toggleReveal = (idx: number) => {
    if (mask === "none") return;
    setRevealed((r) => ({ ...r, [idx]: !r[idx] }));
  };

  const changeMask = (next: MaskMode) => {
    setMask((cur) => (cur === next ? "none" : next));
    setRevealed({});
  };

  const handleSpeak = (idx: number, text: string) => {
    speakJapanese(text);
    setSpeakingIdx(idx);
    window.setTimeout(() => {
      setSpeakingIdx((cur) => (cur === idx ? null : cur));
    }, 950);
  };

  return (
    <div className="mt-2 overflow-hidden rounded-[22px] border border-white/90 bg-white/75 shadow-inner">
      {/* Rounded Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-swiss-line bg-white/60 px-3 py-2">
        <div className="flex items-center gap-1.5">
          {hasMultipleBatches && batch ? (
            <SwissSegmented
              size="sm"
              value={batchOnly ? "batch" : "all"}
              onChange={(v) => setBatchOnly(v === "batch")}
              options={[
                { key: "batch", label: `本批 ${batch.from}–${batch.to}` },
                { key: "all", label: `全课 ${vocab.length}` },
              ]}
            />
          ) : (
            <span className="font-mono text-[10.5px] font-semibold tracking-wider text-swiss-ink3">
              VOCAB · {visibleList.length}
            </span>
          )}
        </div>

        {/* Rounded Self-Test Mask Pills */}
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { key: "hide-jp", label: "遮日文" },
              { key: "hide-cn", label: "遮中文" },
              { key: "hide-kanji", label: "遮汉字" },
            ] as Array<{ key: MaskMode; label: string }>
          ).map((btn) => {
            const active = mask === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onClick={() => changeMask(btn.key)}
                className={`swiss-press inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-all ${
                  active
                    ? "bg-swiss-red text-white shadow-glass-red"
                    : "border border-swiss-line bg-white/85 text-swiss-ink2 hover:bg-white"
                }`}
              >
                {active ? <EyeOff size={10} /> : <Eye size={10} />}
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Concise Mask Hint Pill */}
      {mask !== "none" && (
        <div className="flex items-center justify-between border-b border-swiss-line bg-swiss-redSoft px-3.5 py-1.5 font-mono text-[10px] font-semibold text-swiss-red">
          <span>
            {mask === "hide-jp"
              ? "轻点词条揭开日文"
              : mask === "hide-cn"
              ? "轻点词条揭开释义"
              : "轻点词条核对汉字"}
          </span>
          <button
            type="button"
            onClick={() => changeMask("none")}
            className="rounded-full bg-white/75 px-2 py-0.5 text-[10px] hover:bg-white"
          >
            退出
          </button>
        </div>
      )}

      {/* Vocabulary Rows */}
      <div className={`divide-y divide-swiss-line overflow-y-auto ${maxHeightClass}`}>
        {visibleList.map((w, idx) => {
          const globalNum = batchOnly && batch ? batch.from + idx : idx + 1;
          const isPeeked = !!revealed[idx];
          const hideJp = mask === "hide-jp" && !isPeeked;
          const hideCn = mask === "hide-cn" && !isPeeked;
          const hideKanji = mask === "hide-kanji" && !isPeeked;
          const isSpeaking = speakingIdx === idx;

          return (
            <div
              key={`${globalNum}-${w.kana}`}
              onClick={() => toggleReveal(idx)}
              className={`swiss-row-interactive group flex items-center gap-2.5 px-3.5 py-2.5 ${
                mask !== "none" ? "cursor-pointer" : ""
              }`}
            >
              <span className="w-5 shrink-0 font-mono text-[10px] text-swiss-ink3 tnum">
                {String(globalNum).padStart(2, "0")}
              </span>

              {/* Audio Button with Glowing Equalizer Pulse */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleSpeak(idx, w.kanji || w.kana);
                }}
                title="朗读日语发音"
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-all duration-200 active:scale-90 ${
                  isSpeaking
                    ? "border-swiss-red bg-swiss-red text-white shadow-glass-red"
                    : "border-swiss-line bg-white text-swiss-ink3 hover:border-swiss-red/40 hover:text-swiss-red"
                }`}
              >
                {isSpeaking ? (
                  <span className="flex h-3 items-end gap-[2px]">
                    <span className="swiss-tts-bar h-full w-[2px] rounded-full bg-white" />
                    <span
                      className="swiss-tts-bar h-full w-[2px] rounded-full bg-white"
                      style={{ animationDelay: "0.18s" }}
                    />
                    <span
                      className="swiss-tts-bar h-full w-[2px] rounded-full bg-white"
                      style={{ animationDelay: "0.34s" }}
                    />
                  </span>
                ) : (
                  <Volume2 size={12} />
                )}
              </button>

              {/* Japanese */}
              <div className="min-w-0 flex-1 font-jp">
                {hideJp ? (
                  <span className="inline-block select-none rounded-lg bg-swiss-ink/10 px-2.5 py-0.5 text-[11px] font-medium text-swiss-ink3 blur-[4px] transition-all duration-300 group-hover:blur-[2px]">
                    {w.kanji || w.kana}
                  </span>
                ) : (
                  <div className="flex flex-wrap items-baseline gap-x-1.5">
                    {w.kanji ? (
                      <>
                        <span
                          className={`text-[14px] font-semibold transition-all duration-300 ${
                            hideKanji
                              ? "select-none rounded-md bg-swiss-ink/10 px-1.5 text-swiss-ink3 blur-[5px]"
                              : "text-swiss-ink"
                          }`}
                        >
                          {w.kanji}
                        </span>
                        <span className="text-[11px] text-swiss-ink3">{w.kana}</span>
                      </>
                    ) : (
                      <span className="text-[14px] font-semibold text-swiss-ink">{w.kana}</span>
                    )}
                    {w.pos && (
                      <span className="rounded-full bg-swiss-ink/[0.05] px-1.5 py-0.2 font-sans text-[9.5px] text-swiss-ink3">
                        {w.pos}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Chinese */}
              <div className="max-w-[42%] text-right text-[12px] text-swiss-ink2">
                {hideCn ? (
                  <span className="inline-block select-none rounded-lg bg-swiss-ink/10 px-2.5 py-0.5 text-[11px] text-swiss-ink3 blur-[4px] transition-all duration-300 group-hover:blur-[2px]">
                    {w.cn}
                  </span>
                ) : (
                  <span className="leading-snug">{w.cn}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
