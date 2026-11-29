type BurstTone = "prism" | "emerald" | "cobalt" | "red";

const PALETTES: Record<BurstTone, string[]> = {
  prism: ["#F43F5E", "#8B5CF6", "#2563EB", "#06B6D4", "#10B981", "#F59E0B"],
  emerald: ["#059669", "#10B981", "#34D399", "#06B6D4"],
  cobalt: ["#2563EB", "#3B82F6", "#38BDF8", "#8B5CF6"],
  red: ["#E11D48", "#F43F5E", "#FB7185", "#F97316"],
};

/**
 * Zero-React-re-render GPU micro-confetti / spark burst from exact pointer or element coordinates.
 */
export function fireSparkBurst(
  originX: number,
  originY: number,
  options: { tone?: BurstTone; count?: number; spread?: number } = {}
) {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;

  const { tone = "prism", count = 12, spread = 68 } = options;
  const colors = PALETTES[tone];
  const frag = document.createDocumentFragment();
  const nodes: HTMLSpanElement[] = [];

  for (let i = 0; i < count; i++) {
    const el = document.createElement("span");
    el.className = "spark-dot";

    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.48;
    const dist = spread * (0.55 + Math.random() * 0.65);
    const sx = Math.cos(angle) * dist;
    const sy = Math.sin(angle) * dist - 10;
    const size = 4 + Math.random() * 4.5;
    const isPill = i % 3 === 0;
    const rot = Math.round((Math.random() - 0.5) * 260);
    const color = colors[i % colors.length];

    el.style.left = `${originX - size / 2}px`;
    el.style.top = `${originY - size / 2}px`;
    el.style.width = `${isPill ? size * 1.65 : size}px`;
    el.style.height = `${isPill ? size * 0.65 : size}px`;
    el.style.borderRadius = "9999px";
    el.style.backgroundColor = color;
    el.style.boxShadow = `0 0 8px ${color}66`;
    el.style.setProperty("--sx", `${sx.toFixed(1)}px`);
    el.style.setProperty("--sy", `${sy.toFixed(1)}px`);
    el.style.setProperty("--sr", `${rot}deg`);
    el.style.animationDelay = `${(Math.random() * 0.05).toFixed(3)}s`;

    frag.appendChild(el);
    nodes.push(el);
  }

  document.body.appendChild(frag);
  window.setTimeout(() => {
    for (const n of nodes) n.remove();
  }, 760);
}

/** Convenience helper to fire sparks right from a React click event or element center */
export function burstFromEvent(
  e: { clientX?: number; clientY?: number; currentTarget?: HTMLElement | null },
  options?: { tone?: BurstTone; count?: number; spread?: number }
) {
  let x = e.clientX ?? 0;
  let y = e.clientY ?? 0;
  if ((!x && !y) && e.currentTarget) {
    const r = e.currentTarget.getBoundingClientRect();
    x = r.left + r.width / 2;
    y = r.top + r.height / 2;
  }
  if (!x && !y && typeof window !== "undefined") {
    x = window.innerWidth / 2;
    y = window.innerHeight * 0.6;
  }
  fireSparkBurst(x, y, options);
}
