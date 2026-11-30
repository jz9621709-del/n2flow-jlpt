import { Check, Coffee, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import { useN2Store } from "../store/useN2Store";
import {
  formatShortDate,
  getWeekDates,
  getWeekKey,
  todayStr,
  weekdayShort,
} from "../engine/dates";
import { REDEEM_CATALOG, getWeeklyRestDate, isRedeemedRestDate } from "../engine/points";
import { GlassModal, SwissTag } from "./SwissUI";

const EXTRA_REST_BASE_COST =
  REDEEM_CATALOG.find((item) => item.id === "extra_rest_day")?.cost ?? 210;

export function WeeklyRestModal({
  open,
  onClose,
  onOpenPoints,
}: {
  open: boolean;
  onClose: () => void;
  onOpenPoints: () => void;
}) {
  const state = useN2Store();
  const today = todayStr();
  const weekKey = getWeekKey(today);
  const weekDates = getWeekDates(today);
  const selectedRest = getWeeklyRestDate(state, today);
  const usedInPast = !!selectedRest && selectedRest < today;

  const handlePick = (d: string) => {
    if (selectedRest === d) {
      if (d < today) {
        state.toast("已过去的休息日无法取消", "info");
        return;
      }
      state.clearWeeklyRestDay(d);
      state.toast(`已取消 ${formatShortDate(d)} 的休息日安排`, "info");
      return;
    }
    const res = state.setWeeklyRestDay(d);
    state.toast(res.message, res.ok ? "ok" : "warn");
  };

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      index={`WEEKLY REST // ${weekKey}`}
      title="每周自主休息日（1 天 / 周）"
      subtitle="任选周一至周日 1 天免费休息 · 连击护盾自动保护"
    >
      {/* Status Banner */}
      <div className="rounded-[22px] border border-swiss-cobalt/20 bg-swiss-cobaltSoft/80 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-swiss-cobalt text-white shadow-sm">
              <ShieldCheck size={15} />
            </div>
            <h4 className="text-[13.5px] font-bold text-swiss-ink">连击护盾已绑定</h4>
          </div>
          <SwissTag tone="glass">FREE 1D/WK</SwissTag>
        </div>
        <p className="mt-2 text-[12px] leading-relaxed text-swiss-ink2">
          {selectedRest
            ? `已选定 ${formatShortDate(selectedRest)}（周${weekdayShort(selectedRest)}）。${
                selectedRest >= today ? "点击其他日期可随时改期，再次点击取消。" : "本周额度已使用。"
              }`
            : "点击下方任意未打卡日期即可立即生效。"}
        </p>
      </div>

      {/* 7-Day Mon-Sun Rounded Pills */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between px-0.5">
          <span className="swiss-index text-swiss-ink3">MON — SUN</span>
          {selectedRest && selectedRest >= today && (
            <button
              type="button"
              onClick={() => {
                state.clearWeeklyRestDay(selectedRest);
                state.toast("已取消本周休息日，恢复正常学习排期", "info");
              }}
              className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-swiss-red hover:underline"
            >
              <XCircle size={12} /> 取消
            </button>
          )}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {weekDates.map((d) => {
            const isToday = d === today;
            const isPast = d < today;
            const isChecked = !!state.checkins[d]?.completedAt;
            const isWeeklyRest = selectedRest === d;
            const isRedeemed = isRedeemedRestDate(state, d);
            const isPostponed = !isWeeklyRest && !isRedeemed && state.restDates.includes(d);
            const disabled = isChecked || (usedInPast && !isWeeklyRest);

            return (
              <button
                key={d}
                type="button"
                disabled={disabled}
                onClick={() => handlePick(d)}
                className={`swiss-press relative flex flex-col items-center rounded-[18px] border px-1 py-2.5 transition-all ${
                  isWeeklyRest
                    ? "border-swiss-cobalt bg-gradient-to-b from-blue-500 to-swiss-cobalt text-white shadow-md"
                    : isRedeemed
                    ? "border-swiss-amber/30 bg-swiss-amberSoft text-swiss-amber"
                    : isPostponed
                    ? "border-swiss-red/30 bg-swiss-redSoft text-swiss-red"
                    : isChecked
                    ? "border-swiss-emerald/25 bg-swiss-emeraldSoft text-swiss-emerald"
                    : isToday
                    ? "border-swiss-red/40 bg-white text-swiss-ink ring-2 ring-swiss-red/15"
                    : disabled
                    ? "cursor-not-allowed border-swiss-line bg-swiss-subtle/60 text-swiss-ink3 opacity-55"
                    : "border-white/90 bg-white/80 text-swiss-ink hover:bg-white"
                }`}
              >
                <span className={`font-mono text-[9.5px] font-semibold ${isWeeklyRest ? "text-white/80" : "text-swiss-ink3"}`}>
                  {weekdayShort(d)}
                </span>
                <span className="mt-1 font-mono text-[14px] font-bold tnum">
                  {Number(d.slice(8))}
                </span>
                <span className="mt-1.5 flex h-4 items-center justify-center font-mono text-[9.5px] font-bold">
                  {isWeeklyRest ? (
                    <Coffee size={12} />
                  ) : isChecked ? (
                    <Check size={12} />
                  ) : isRedeemed ? (
                    "护盾"
                  ) : isPostponed ? (
                    "顺延"
                  ) : isToday ? (
                    <span className="text-swiss-red">今</span>
                  ) : isPast ? (
                    "—"
                  ) : (
                    "·"
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quick Action: Rest Today */}
      {!state.checkins[today]?.completedAt && selectedRest !== today && !usedInPast && (
        <button
          type="button"
          onClick={() => handlePick(today)}
          className="swiss-btn-ink mt-4 flex w-full items-center justify-center gap-2 py-3 text-[13px] font-bold"
        >
          <Coffee size={14} />
          选今天（{formatShortDate(today)}）为本周休息日
        </button>
      )}

      {/* Extra Rest via Points */}
      <div className="mt-4 flex items-center justify-between rounded-[20px] border border-white/90 bg-white/80 p-3.5">
        <div>
          <p className="text-[12.5px] font-bold text-swiss-ink">需要额外休息日？</p>
          <p className="mt-0.5 font-mono text-[10.5px] text-swiss-ink3">
            余额 {state.points} PTS · {EXTRA_REST_BASE_COST} PTS 起
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenPoints();
          }}
          className="liquid-pill inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[11.5px] font-semibold text-swiss-ink"
        >
          <Sparkles size={12} className="text-swiss-red" />
          积分兑换
        </button>
      </div>
    </GlassModal>
  );
}
