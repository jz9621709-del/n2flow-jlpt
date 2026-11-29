import { useState } from "react";
import { Eye, EyeOff, Volume2 } from "lucide-react";
import type { VocabItem, WordBatchInfo } from "../types";
import { speakJapanese } from "../engine/tts";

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

  const visibleList =
    batchOnly && batch
      ? vocab.slice(Math.max(0, batch.from - 1), batch.to)
      : vocab;

  const toggleReveal = (idx: number) => {
    if (mask === "none") return;
    setRevealed((r) => ({ ...r, [idx]: !r[idx] }));
  };

  const changeMask = (next: MaskMode) => {
    setMask((cur) => (cur === next ? "none" : next));
    setRevealed({});
  };

  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-swiss-line bg-white/65 backdrop-blur-md">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-swiss-line bg-white/60 px-3 py-2">
        <div className="flex items-center gap-1.5">
          {hasMultipleBatches && batch ? (
            <div className="inline-flex rounded-lg border border-swiss-line bg-swiss-bg/70 p-0.5 text-[10.5px] font-semibold">
              <button
                onClick={() => setBatchOnly(true)}
                className={`rounded-md px-2 py-0.5 transition ${
                  batchOnly ? "bg-swiss-ink text-white shadow-sm" : "text-swiss-ink3"
                }`}
              >
                今日批次 {batch.from}–{batch.to}
              </button>
              <button
                onClick={() => setBatchOnly(false)}
                className={`rounded-md px-2 py-0.5 transition ${
                  !batchOnly ? "bg-swiss-ink text-white shadow-sm" : "text-swiss-ink3"
                }`}
              >
                全课 {vocab.length} 词
              </button>
            </div>
          ) : (
            <span className="font-mono text-[10.5px] font-semibold text-swiss-ink3">
              词表 · {visibleList.length} 词
            </span>
          )}
        </div>

        {/* Fixed Self-Test Mask Buttons */}
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { key: "hide-jp", label: "看中文说日文" },
              { key: "hide-cn", label: "看日文想中文" },
              { key: "hide-kanji", label: "遮汉字默写" },
            ] as Array<{ key: MaskMode; label: string }>
          ).map((btn) => {
            const active = mask === btn.key;
            return (
              <button
                key={btn.key}
                onClick={() => changeMask(btn.key)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                  active
                    ? "bg-swiss-red text-white shadow-sm"
                    : "border border-swiss-line bg-white/80 text-swiss-ink2 hover:border-swiss-ink/30"
                }`}
              >
                {active ? <EyeOff size={11} /> : <Eye size={11} />}
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Hint when masking */}
      {mask !== "none" && (
        <div className="border-b border-swiss-line bg-swiss-redSoft/45 px-3 py-1 text-[10px] font-medium text-swiss-red">
          {mask === "hide-jp"
            ? "自测模式：已遮盖日文，看中文说出日文（轻点任意词条可偷看答案）"
            : mask === "hide-cn"
            ? "自测模式：已遮盖中文，看日文说出中文（轻点任意词条可偷看答案）"
            : "自测模式：已遮盖日文汉字，看假名与中文默写汉字（轻点可核对）"}
        </div>
      )}

      {/* List */}
      <div className={`divide-y divide-swiss-line overflow-y-auto ${maxHeightClass}`}>
        {visibleList.map((w, idx) => {
          const globalNum = batchOnly && batch ? batch.from + idx : idx + 1;
          const isPeeked = !!revealed[idx];
          const hideJp = mask === "hide-jp" && !isPeeked;
          const hideCn = mask === "hide-cn" && !isPeeked;
          const hideKanji = mask === "hide-kanji" && !isPeeked;

          return (
            <div
              key={`${globalNum}-${w.kana}`}
              onClick={() => toggleReveal(idx)}
              className={`group flex items-center gap-2.5 px-3 py-2 transition ${
                mask !== "none" ? "cursor-pointer hover:bg-white/90" : "hover:bg-white/75"
              }`}
            >
              <span className="w-5 shrink-0 font-mono text-[10px] text-swiss-ink3 tnum">
                {String(globalNum).padStart(2, "0")}
              </span>

              {/* Speak button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  speakJapanese(w.kanji || w.kana);
                }}
                title="朗读日语发音"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-swiss-line bg-white/80 text-swiss-ink3 transition hover:border-swiss-red hover:text-swiss-red"
              >
                <Volume2 size={12} />
              </button>

              {/* Japanese */}
              <div className="min-w-0 flex-1 font-jp">
                {hideJp ? (
                  <span className="inline-block select-none rounded bg-swiss-ink/10 px-2 py-0.5 text-[11px] font-medium text-swiss-ink3 blur-[3px] transition group-hover:blur-[2px]">
                    {w.kanji || w.kana}
                  </span>
                ) : (
                  <div className="flex flex-wrap items-baseline gap-x-1.5">
                    {w.kanji ? (
                      <>
                        <span
                          className={`text-[13.5px] font-semibold text-swiss-ink ${
                            hideKanji ? "rounded bg-swiss-ink/10 px-1 blur-[5px]" : ""
                          }`}
                        >
                          {w.kanji}
                        </span>
                        <span className="text-[11px] text-swiss-ink3">{w.kana}</span>
                      </>
                    ) : (
                      <span className="text-[13.5px] font-semibold text-swiss-ink">{w.kana}</span>
                    )}
                    {w.pos && (
                      <span className="rounded bg-swiss-ink/[0.05] px-1 py-0.2 font-sans text-[9.5px] text-swiss-ink3">
                        {w.pos}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Chinese */}
              <div className="max-w-[44%] text-right text-[12px] text-swiss-ink2">
                {hideCn ? (
                  <span className="inline-block select-none rounded bg-swiss-ink/10 px-2 py-0.5 text-[11px] text-swiss-ink3 blur-[4px]">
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
