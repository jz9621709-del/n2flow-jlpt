import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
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

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * Apple Watch / iOS style Per-Digit Mechanical Odometer Reel
 * 100% GPU CSS transform, elastic spring overshoot, zero layout jitter.
 */
export function AnimatedNumber({
  value,
  className = "",
}: {
  value: number;
  duration?: number;
  className?: string;
}) {
  const chars = String(Math.round(value)).split("");

  return (
    <span className={`inline-flex items-baseline tnum ${className}`} aria-label={String(value)}>
      {chars.map((ch, idx) => {
        const num = Number(ch);
        if (Number.isNaN(num)) {
          return (
            <span key={`sym-${idx}`} className="inline-block">
              {ch}
            </span>
          );
        }
        return (
          <span key={`col-${chars.length - idx}`} className="odometer-col">
            <span
              className="odometer-strip"
              style={{
                transform: `translate3d(0, -${num * 10}%, 0)`,
                transitionDelay: `${idx * 38}ms`,
              }}
            >
              {DIGITS.map((d) => (
                <span key={d} className="odometer-digit">
                  {d}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/**
 * VisionOS / iOS 26 Refractive Liquid Glass Card with rAF pointer-tracking specular spotlight
 * (Zero React re-renders on hover; mobile touch scrolling stays untouched at 120fps)
 */
export function LiquidCard({
  children,
  className = "",
  interactive = true,
}: {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || e.pointerType === "touch") return;
    const el = ref.current;
    if (!el) return;
    const cx = e.clientX;
    const cy = e.clientY;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const rect = el.getBoundingClientRect();
      el.style.setProperty("--spot-x", `${cx - rect.left}px`);
      el.style.setProperty("--spot-y", `${cy - rect.top}px`);
      el.style.setProperty("--spot-o", "1");
    });
  };

  const onPointerLeave = () => {
    if (!ref.current) return;
    ref.current.style.setProperty("--spot-o", "0");
  };

  return (
    <div
      ref={ref}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className={`liquid-card ${className}`}
    >
      <div className="relative z-10">{children}</div>
    </div>
  );
}

/**
 * Juicy Apple/Google Rounded Squircle Checkbox with spring pop + SVG stroke draw
 */
export function SwissCheckbox({
  checked,
  tone = "red",
  size = "md",
}: {
  checked: boolean;
  tone?: "red" | "emerald" | "cobalt" | "ink";
  size?: "sm" | "md";
}) {
  const activeColor: Record<string, string> = {
    red: "border-swiss-red bg-gradient-to-br from-rose-500 to-swiss-red text-white shadow-[0_4px_12px_-3px_rgba(225,29,72,0.5)]",
    emerald:
      "border-swiss-emerald bg-gradient-to-br from-emerald-500 to-swiss-emerald text-white shadow-[0_4px_12px_-3px_rgba(5,150,105,0.45)]",
    cobalt:
      "border-swiss-cobalt bg-gradient-to-br from-blue-500 to-swiss-cobalt text-white shadow-[0_4px_12px_-3px_rgba(37,99,235,0.45)]",
    ink: "border-swiss-ink bg-swiss-ink text-white shadow-sm",
  };
  const dim = size === "sm" ? "h-[20px] w-[20px] rounded-[7px]" : "h-[22px] w-[22px] rounded-[8px]";

  return (
    <span
      className={`inline-flex ${dim} shrink-0 items-center justify-center border transition-all duration-200 ${
        checked
          ? `swiss-check-box-checked ${activeColor[tone]}`
          : "border-swiss-ink/20 bg-white/90 shadow-inner group-hover:border-swiss-ink/40"
      }`}
    >
      {checked && (
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none">
          <path
            d="M3.2 8.4L6.4 11.6L12.8 4.8"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="swiss-check-path"
          />
        </svg>
      )}
    </span>
  );
}

/**
 * Apple / Material 3 Expressive Pill Segmented Switcher with spring-gliding capsule indicator
 */
export function SwissSegmented<T extends string>({
  options,
  value,
  onChange,
  size = "sm",
  className = "",
}: {
  options: Array<{ key: T; label: React.ReactNode }>;
  value: T;
  onChange: (next: T) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.key === value)
  );
  const count = Math.max(1, options.length);

  return (
    <div
      className={`relative grid rounded-full border border-white/85 bg-swiss-ink/[0.055] p-[3px] shadow-inner ${className}`}
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
    >
      {/* Spring-gliding white crystal capsule indicator */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[3px] left-[3px] top-[3px] rounded-full bg-white shadow-[0_4px_14px_-4px_rgba(15,23,42,0.22),inset_0_1px_0_rgba(255,255,255,1)] transition-transform duration-300"
        style={{
          width: `calc((100% - 6px) / ${count})`,
          transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
          transitionTimingFunction: "cubic-bezier(0.34, 1.32, 0.64, 1)",
        }}
      />
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <button
            key={opt.key}
            type="button"
            onClick={() => onChange(opt.key)}
            className={`relative z-10 whitespace-nowrap rounded-full font-semibold transition-colors duration-200 focus:outline-none ${
              size === "sm" ? "px-3 py-1.5 text-[11px]" : "px-3.5 py-2 text-[12px]"
            } ${active ? "text-swiss-ink" : "text-swiss-ink3 hover:text-swiss-ink2"}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * 60fps CSS-Grid Smooth Accordion Reveal
 */
export function SmoothCollapse({
  open,
  children,
}: {
  open: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="swiss-collapse" data-open={open ? "true" : "false"}>
      <div>{children}</div>
    </div>
  );
}

/**
 * Clean Minimal Apple-style Section Header (zero bloated copy)
 */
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
  ruled?: boolean;
}) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3 px-1">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10.5px] font-bold tracking-[0.12em] text-swiss-red">
            {index}
          </span>
          <h2 className="truncate text-[16px] font-bold tracking-[-0.025em] text-swiss-ink">
            {title}
          </h2>
        </div>
        {sub && <p className="mt-0.5 text-[11.5px] text-swiss-ink3">{sub}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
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
    ink: "bg-swiss-ink/[0.06] text-swiss-ink2",
    red: "bg-swiss-redSoft text-swiss-red",
    cobalt: "bg-swiss-cobaltSoft text-swiss-cobalt",
    emerald: "bg-swiss-emeraldSoft text-swiss-emerald",
    amber: "bg-swiss-amberSoft text-swiss-amber",
    glass: "bg-white/80 text-swiss-ink2 border border-white/90 shadow-sm",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold tracking-tight ${styles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function ProgressRing({
  value,
  size = 46,
  stroke = 3.5,
  color = "#E11D48",
  track = "rgba(17,19,24,0.08)",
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
          style={{ transition: "stroke-dashoffset 0.65s cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

/**
 * iOS Liquid Glass Sheet Modal with mobile grabber pill & elastic spring animation
 */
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

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div
        onClick={onClose}
        className="anim-backdrop fixed inset-0 bg-slate-950/32 backdrop-blur-md"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="anim-sheet liquid-sheet relative z-10 flex max-h-[88dvh] w-full max-w-[540px] flex-col overflow-hidden rounded-t-[34px] sm:rounded-[32px]"
      >
        {/* Mobile grabber bar */}
        <div className="flex justify-center pt-2.5 sm:hidden">
          <span className="h-1 w-10 rounded-full bg-swiss-ink/15" />
        </div>

        <div className="flex items-start justify-between gap-3 border-b border-swiss-line px-5 pb-3.5 pt-3.5 sm:pt-4">
          <div className="min-w-0">
            {index && <p className="swiss-index text-swiss-red">{index}</p>}
            <h3 className="mt-0.5 text-[17px] font-bold tracking-[-0.025em] text-swiss-ink">
              {title}
            </h3>
            {subtitle && (
              <p className="mt-0.5 text-[11.5px] leading-snug text-swiss-ink3">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="group flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/90 bg-white/80 text-swiss-ink2 shadow-sm transition-all duration-200 hover:bg-swiss-ink hover:text-white active:scale-90"
          >
            <X size={14} className="transition-transform duration-300 group-hover:rotate-90" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 pb-6 pt-4">{children}</div>
      </div>
    </div>,
    document.body
  );
}

const NAV_ITEMS: Array<{ key: NavTab; label: string; icon: LucideIcon }> = [
  { key: "today", label: "今日", icon: Target },
  { key: "coach", label: "私教", icon: MessageSquare },
  { key: "roadmap", label: "路线图", icon: Compass },
  { key: "notebook", label: "错题·设置", icon: BookOpen },
];

/**
 * Apple iOS 26 Liquid Glass Floating Capsule Dock with elastic spring-gliding pill indicator
 */
export function BottomNav({
  tab,
  onChange,
  badges,
}: {
  tab: NavTab;
  onChange: (t: NavTab) => void;
  badges?: Partial<Record<NavTab, number>>;
}) {
  const activeIdx = Math.max(
    0,
    NAV_ITEMS.findIndex((i) => i.key === tab)
  );

  return (
    <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[560px] px-3 pb-[max(0.55rem,env(safe-area-inset-bottom))]">
      <div className="liquid-dock pointer-events-auto relative grid grid-cols-4 rounded-[28px] p-1.5">
        {/* Elastic Spring-Gliding Liquid Ink Capsule */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 left-1.5 top-1.5 rounded-[22px] bg-gradient-to-b from-[#202430] to-[#111318] shadow-glass-ink transition-transform duration-400"
          style={{
            width: "calc((100% - 12px) / 4)",
            transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
            transitionDuration: "380ms",
            transitionTimingFunction: "cubic-bezier(0.34, 1.32, 0.64, 1)",
          }}
        >
          <span className="absolute right-2.5 top-2 h-1.5 w-1.5 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.85)]" />
        </div>

        {NAV_ITEMS.map((item) => {
          const active = tab === item.key;
          const Icon = item.icon;
          const badge = badges?.[item.key] ?? 0;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onChange(item.key)}
              className={`relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-[22px] py-2 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-swiss-cobalt/50 active:scale-90 ${
                active ? "text-white" : "text-swiss-ink3 hover:text-swiss-ink"
              }`}
            >
              <span
                className={`relative transition-transform duration-300 ${
                  active ? "-translate-y-[1px] scale-105" : ""
                }`}
              >
                <Icon size={17} strokeWidth={active ? 2.2 : 1.75} />
                {badge > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-swiss-red px-1 font-mono text-[9px] font-bold text-white shadow-sm">
                    {badge > 99 ? "99+" : badge}
                  </span>
                )}
              </span>
              <span className="text-[10.5px] font-semibold tracking-tight">{item.label}</span>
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
          className="anim-pts-burst pointer-events-none fixed left-1/2 top-16 z-[70] flex items-center gap-1.5 rounded-full bg-gradient-to-r from-rose-500 via-swiss-red to-violet-600 px-4 py-1.5 font-mono text-[13px] font-bold text-white shadow-glass-red"
        >
          <Sparkles size={13} />
          +{lastPointsGain.amount} PTS
        </div>
      )}
      <div className="pointer-events-none fixed inset-x-0 top-3.5 z-[65] mx-auto flex w-full max-w-[540px] flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="anim-toast flex items-center gap-2 rounded-full border border-white/15 bg-[#111318]/90 px-4 py-2 text-[12px] font-medium text-white shadow-glass-ink backdrop-blur-xl"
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
          className="rounded-md bg-swiss-ink/[0.06] px-1.5 py-0.5 font-mono text-[11px] text-swiss-red"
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
          className="my-2 overflow-x-auto rounded-2xl border border-swiss-line bg-white/80"
        >
          <table className="w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-swiss-line bg-swiss-bg/70">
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
        <h4 key={`h-${i}`} className="mt-2.5 text-[13.5px] font-bold text-swiss-ink first:mt-0">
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
          className="my-1.5 rounded-r-xl border-l-2 border-swiss-red bg-swiss-redSoft px-3 py-1.5 text-[12px] leading-relaxed text-swiss-ink2"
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
        <ul key={`ul-${i}`} className="my-1.5 space-y-1 pl-0.5 text-[12.5px] leading-relaxed text-swiss-ink2">
          {items.map((it, idx) => (
            <li key={idx} className="flex gap-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-swiss-red" />
              <span>{renderInline(it)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    blocks.push(
      <p key={`p-${i}`} className="my-1 text-[13px] leading-relaxed text-swiss-ink2">
        {renderInline(line)}
      </p>
    );
    i += 1;
  }

  return <div className="space-y-1">{blocks}</div>;
}
