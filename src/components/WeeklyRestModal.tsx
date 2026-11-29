import { Check, Coffee, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import { useN2Store } from "../store/useN2Store";
import {
  formatShortDate,
  getWeekDates,
  getWeekKey,
  todayStr,
  weekdayShort,
} from "../engine/dates";
import { getWeeklyRestDate, isRedeemedRestDate } from "../engine/points";
import { GlassModal, SwissTag } from "./SwissUI";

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
      subtitle="任选本周周一至周日中的一天彻底放松，主线自动顺延且绝对不打断连续打卡"
    >
      {/* Status Banner */}
      <div className="rounded-2xl border border-swiss-cobalt/20 bg-gradient-to-br from-blue-50/90 to-white/75 p-3.5">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-swiss-cobalt text-white shadow-sm">
            <ShieldCheck size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h4 className="text-[13px] font-bold text-swiss-ink">连击护盾已自动绑定</h4>
              <SwissTag tone="cobalt">免费 1 天/周</SwissTag>
            </div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-swiss-ink2">
              {selectedRest
                ? `本周已选定 ${formatShortDate(selectedRest)}（周${weekdayShort(selectedRest)}）为自主休息日。${
                    selectedRest >= today ? "点击其他日期可随时改期，或再次点击取消。" : "本周额度已使用。"
                  }`
                : "本周尚未选择休息日，点击下方任意未打卡日期即可立即生效（今天或未来均可）。"}
            </p>
          </div>
        </div>
      </div>

      {/* 7-Day Mon-Sun Swiss Grid */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="swiss-index text-swiss-ink3">MON — SUN · 点击切换本周休息日</span>
          {selectedRest && selectedRest >= today && (
            <button
              onClick={() => {
                state.clearWeeklyRestDay(selectedRest);
                state.toast("已取消本周休息日，恢复正常学习排期", "info");
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-swiss-red hover:underline"
            >
              <XCircle size={12} /> 取消休息日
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
            const disabled = isChecked || (usedInPast && !isWeeklyRest);

            return (
              <button
                key={d}
                disabled={disabled}
                onClick={() => handlePick(d)}
                className={`relative flex flex-col items-center rounded-2xl border px-1 py-2.5 transition-all ${
                  isWeeklyRest
                    ? "border-swiss-cobalt bg-swiss-cobalt text-white shadow-md"
                    : isRedeemed
                    ? "border-swiss-amber/40 bg-swiss-amberSoft text-swiss-amber"
                    : isChecked
                    ? "border-swiss-emerald/25 bg-swiss-emeraldSoft/60 text-swiss-emerald"
                    : isToday
                    ? "border-swiss-red/50 bg-white text-swiss-ink ring-1 ring-swiss-red/20 hover:border-swiss-cobalt"
                    : disabled
                    ? "cursor-not-allowed border-swiss-line bg-swiss-bg/60 text-swiss-ink3 opacity-60"
                    : "border-swiss-line bg-white/80 text-swiss-ink hover:border-swiss-cobalt hover:bg-white"
                }`}
              >
                <span className={`text-[10px] font-semibold ${isWeeklyRest ? "text-white/80" : "opacity-65"}`}>
                  周{weekdayShort(d)}
                </span>
                <span className="mt-1 font-mono text-[13px] font-bold tnum">
                  {Number(d.slice(8))}
                </span>
                <span className="mt-1.5 flex h-4 items-center justify-center text-[9px] font-semibold">
                  {isWeeklyRest ? (
                    <Coffee size={12} />
                  ) : isChecked ? (
                    <Check size={12} />
                  ) : isRedeemed ? (
                    "护盾"
                  ) : isToday ? (
                    <span className="text-swiss-red">今日</span>
                  ) : isPast ? (
                    "—"
                  ) : (
                    "可选"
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
          onClick={() => handlePick(today)}
          className="swiss-btn-ink mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-[13px] font-bold"
        >
          <Coffee size={15} />
          就选今天（{formatShortDate(today)}）作为本周休息日
        </button>
      )}

      {/* Extra Rest via Points */}
      <div className="mt-4 flex items-center justify-between rounded-2xl border border-swiss-line bg-white/65 px-3.5 py-3">
        <div>
          <p className="text-[12px] font-bold text-swiss-ink">本周还想多休 1 天？</p>
          <p className="text-[10.5px] text-swiss-ink3">
            当前余额 <b className="font-mono text-swiss-ink">{state.points} PTS</b> · 180 PTS 起（紧贴连休自动溢价）
          </p>
        </div>
        <button
          onClick={() => {
            onClose();
            onOpenPoints();
          }}
          className="swiss-btn-ghost inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11.5px] font-semibold"
        >
          <Sparkles size={12} className="text-swiss-red" />
          积分兑换
        </button>
      </div>
    </GlassModal>
  );
}
