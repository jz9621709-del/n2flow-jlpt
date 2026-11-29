import React, { useEffect } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Compass,
  Info,
  MessageSquare,
  Sparkles,
  Target,
  X,
  type LucideIcon,
} from "lucide-react";
import { useN2Store } from "../store/useN2Store";

export type NavTab = "today" | "coach" | "roadmap" | "notebook";

export function SectionHeader({
  index,
  title,
  sub,
  right,
}: {
  index: string;
  title: string;
  sub?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-2.5 flex items-end justify-between gap-2 px-0.5">
      <div>
        <div className="flex items-center gap-2">
          <span className="swiss-index text-swiss-red">{index}</span>
          <span className="h-[1px] w-4 bg-swiss-ink/20" />
          <h2 className="text-[14px] font-bold tracking-[-0.02em] text-swiss-ink">{title}</h2>
        </div>
        {sub && <p className="mt-0.5 text-[11px] text-swiss-ink3">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function SwissTag({
  children,
  tone = "ink",
  className = "",
}: {
  children: React.ReactNode;
  tone?: "ink" | "red" | "cobalt" | "emerald" | "amber" | "glass";
  className?: string;
}) {
  const styles: Record<string, string> = {
    ink: "bg-swiss-ink/[0.06] text-swiss-ink2 border border-swiss-ink/[0.06]",
    red: "bg-swiss-redSoft text-swiss-red border border-swiss-red/20",
    cobalt: "bg-swiss-cobaltSoft text-swiss-cobalt border border-swiss-cobalt/20",
    emerald: "bg-swiss-emeraldSoft text-swiss-emerald border border-swiss-emerald/20",
    amber: "bg-swiss-amberSoft text-swiss-amber border border-swiss-amber/20",
    glass: "bg-white/75 text-swiss-ink2 border border-white/90 shadow-sm",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold tracking-tight ${styles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function ProgressRing({
  value,
  size = 46,
  stroke = 3.5,
  color = "#E10600",
  track = "rgba(11,12,14,0.09)",
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  const offset = c - (pct / 100) * c;

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 0.6s cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

export function GlassModal({
  open,
  onClose,
  index,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  index?: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-swiss-ink/35 backdrop-blur-md transition-opacity"
      />
      <div className="anim-sheet relative z-10 flex max-h-[88dvh] w-full max-w-[540px] flex-col overflow-hidden rounded-t-[26px] border border-white/85 bg-white/85 shadow-glass-lg backdrop-blur-2xl sm:rounded-[26px]">
        <div className="flex items-start justify-between gap-3 border-b border-swiss-line px-5 pb-3.5 pt-4">
          <div>
            {index && <p className="swiss-index text-swiss-red">{index}</p>}
            <h3 className="mt-0.5 text-[16px] font-bold tracking-[-0.02em] text-swiss-ink">
              {title}
            </h3>
            {subtitle && <p className="mt-0.5 text-[11.5px] text-swiss-ink3">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="关闭"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-swiss-line bg-white/80 text-swiss-ink2 transition hover:bg-swiss-ink hover:text-white"
          >
            <X size={15} />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-6 pt-4">{children}</div>
      </div>
    </div>
  );
}

const NAV_ITEMS: Array<{ key: NavTab; label: string; en: string; icon: LucideIcon }> = [
  { key: "today", label: "今日", en: "TODAY", icon: Target },
  { key: "coach", label: "私教", en: "COACH", icon: MessageSquare },
  { key: "roadmap", label: "路线图", en: "GRID", icon: Compass },
  { key: "notebook", label: "错题·设置", en: "LOG", icon: BookOpen },
];

export function BottomNav({
  tab,
  onChange,
  badges,
}: {
  tab: NavTab;
  onChange: (t: NavTab) => void;
  badges?: Partial<Record<NavTab, number>>;
}) {
  return (
    <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[560px] px-3 pb-3 safe-b">
      <div className="glass-dock pointer-events-auto grid grid-cols-4 gap-1 rounded-[22px] p-1.5">
        {NAV_ITEMS.map((item) => {
          const active = tab === item.key;
          const Icon = item.icon;
          const badge = badges?.[item.key] ?? 0;
          return (
            <button
              key={item.key}
              onClick={() => onChange(item.key)}
              className={`relative flex flex-col items-center justify-center gap-0.5 rounded-[16px] py-2 transition-all duration-300 ${
                active
                  ? "bg-swiss-ink text-white shadow-glass-dark"
                  : "text-swiss-ink3 hover:bg-white/60 hover:text-swiss-ink"
              }`}
            >
              <span className="relative">
                <Icon size={18} strokeWidth={active ? 2.2 : 1.75} />
                {badge > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-swiss-red px-1 font-mono text-[9px] font-bold text-white shadow-sm">
                    {badge > 99 ? "99+" : badge}
                  </span>
                )}
              </span>
              <span className="text-[10.5px] font-semibold tracking-tight">{item.label}</span>
              {active && (
                <span className="absolute right-2 top-1.5 h-1.5 w-1.5 rounded-full bg-swiss-red" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function ToastStack() {
  const toasts = useN2Store((s) => s.toasts);
  const lastPointsGain = useN2Store((s) => s.lastPointsGain);
  const showBurst = lastPointsGain && Date.now() - lastPointsGain.stamp < 2100;

  return (
    <>
      {showBurst && (
        <div
          key={lastPointsGain.stamp}
          className="anim-pts-burst pointer-events-none fixed left-1/2 top-20 z-[70] flex items-center gap-1.5 rounded-full bg-gradient-to-r from-swiss-red to-rose-600 px-4 py-1.5 font-mono text-[13px] font-bold text-white shadow-glass-dark"
        >
          <Sparkles size={14} />
          +{lastPointsGain.amount} PTS
        </div>
      )}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-[65] mx-auto flex w-full max-w-[540px] flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="anim-toast glass-panel-dark flex items-center gap-2 rounded-full px-4 py-2 text-[12px] font-medium text-white"
          >
            {t.tone === "ok" && <CheckCircle2 size={14} className="shrink-0 text-emerald-400" />}
            {t.tone === "info" && <Info size={14} className="shrink-0 text-sky-400" />}
            {t.tone === "warn" && <AlertTriangle size={14} className="shrink-0 text-amber-400" />}
            <span className="leading-snug">{t.text}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-swiss-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded bg-swiss-ink/[0.07] px-1 py-0.5 font-mono text-[11px] text-swiss-red"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function MarkdownView({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i += 1;
      continue;
    }

    // Table
    if (line.startsWith("|") && i + 1 < lines.length && lines[i + 1].trim().startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const raw = lines[i]
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
        rows.push(raw);
        i += 1;
      }
      const header = rows[0] ?? [];
      const body = rows.slice(2);
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-2 overflow-x-auto rounded-xl border border-swiss-line bg-white/75"
        >
          <table className="w-full border-collapse text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-swiss-line bg-swiss-ink/[0.04]">
                {header.map((h, ci) => (
                  <th key={ci} className="px-2.5 py-1.5 font-semibold text-swiss-ink">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-swiss-line">
              {body.map((r, ri) => (
                <tr key={ri}>
                  {r.map((cell, ci) => (
                    <td key={ci} className="px-2.5 py-1.5 text-swiss-ink2">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (line.startsWith("### ")) {
      blocks.push(
        <h4 key={`h-${i}`} className="mt-2.5 text-[13px] font-bold text-swiss-ink first:mt-0">
          {renderInline(line.slice(4))}
        </h4>
      );
      i += 1;
      continue;
    }

    if (line.startsWith("> ")) {
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="my-1.5 border-l-2 border-swiss-red bg-swiss-redSoft/60 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-swiss-ink2"
        >
          {renderInline(line.slice(2))}
        </blockquote>
      );
      i += 1;
      continue;
    }

    if (line.startsWith("- ") || line.startsWith("· ") || /^\d+\.\s/.test(line)) {
      const items: string[] = [];
      while (
        i < lines.length &&
        (lines[i].trim().startsWith("- ") ||
          lines[i].trim().startsWith("· ") ||
          /^\d+\.\s/.test(lines[i].trim()))
      ) {
        items.push(lines[i].trim().replace(/^(- |· |\d+\.\s)/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-1.5 space-y-1 pl-1 text-[12px] leading-relaxed text-swiss-ink2">
          {items.map((it, idx) => (
            <li key={idx} className="flex gap-2">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-swiss-red" />
              <span>{renderInline(it)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="my-1 text-[12.5px] leading-relaxed text-swiss-ink2">
        {renderInline(line)}
      </p>
    );
    i += 1;
  }

  return <div className="space-y-1">{blocks}</div>;
}
