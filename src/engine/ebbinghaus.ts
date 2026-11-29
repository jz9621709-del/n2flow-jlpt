import type { ReviewCard, ReviewRating } from "../types";
import { addDays, diffDays } from "./dates";

export const EBBINGHAUS_DAYS = [1, 2, 4, 7, 15] as const;
export const STAGE_LABELS = ["D1", "D2", "D4", "D7", "D15"] as const;
export const TOTAL_STAGES = EBBINGHAUS_DAYS.length;

export interface DueReviewItem {
  card: ReviewCard;
  stageLabel: string;
  isBonus: boolean;
  overdueDays: number;
  effectiveDue: string;
}

export function createReviewCard(lessonId: number, learnedOn: string, words?: number): ReviewCard {
  return {
    id: `L${lessonId}-${learnedOn}`,
    lessonId,
    learnedOn,
    stage: 0,
    dueDate: addDays(learnedOn, EBBINGHAUS_DAYS[0]),
    bonusDates: [],
    totalReviews: 0,
    stuckCount: 0,
    cycle: 0,
    archived: false,
    words,
  };
}

function nextDueDate(learnedOn: string, stage: number, today: string): string {
  const candidate = addDays(learnedOn, EBBINGHAUS_DAYS[Math.min(stage, TOTAL_STAGES - 1)]);
  return candidate <= today ? addDays(today, 1) : candidate;
}

export function getDueCardsUpTo(cards: ReviewCard[], dateStr: string): DueReviewItem[] {
  const list: DueReviewItem[] = [];
  for (const card of cards) {
    if (card.archived) continue;
    const isBonus = card.bonusDates.includes(dateStr);
    if (!(card.dueDate <= dateStr || isBonus)) continue;
    const overdueDays = isBonus ? 0 : Math.max(0, diffDays(card.dueDate, dateStr));
    list.push({
      card,
      stageLabel: isBonus ? "加塞" : STAGE_LABELS[Math.min(card.stage, TOTAL_STAGES - 1)],
      isBonus,
      overdueDays,
      effectiveDue: isBonus ? dateStr : card.dueDate,
    });
  }
  return list.sort((a, b) => b.overdueDays - a.overdueDays || a.card.lessonId - b.card.lessonId);
}

export function getScheduledCardsForDate(cards: ReviewCard[], dateStr: string): DueReviewItem[] {
  const list: DueReviewItem[] = [];
  for (const card of cards) {
    if (card.archived) continue;
    const isBonus = card.bonusDates.includes(dateStr);
    if (card.dueDate !== dateStr && !isBonus) continue;
    list.push({
      card,
      stageLabel: isBonus ? "加塞" : STAGE_LABELS[Math.min(card.stage, TOTAL_STAGES - 1)],
      isBonus,
      overdueDays: 0,
      effectiveDue: dateStr,
    });
  }
  return list.sort((a, b) => a.card.lessonId - b.card.lessonId);
}

export function applyReviewFeedback(
  card: ReviewCard,
  rating: ReviewRating,
  today: string
): ReviewCard {
  const base: ReviewCard = {
    ...card,
    totalReviews: card.totalReviews + 1,
    lastResult: rating,
    lastReviewedAt: today,
  };

  if (rating === "easy") {
    const nextStage = card.stage + 1;
    if (nextStage >= TOTAL_STAGES) {
      return { ...base, stage: TOTAL_STAGES, archived: true, bonusDates: [] };
    }
    return {
      ...base,
      stage: nextStage,
      dueDate: nextDueDate(card.learnedOn, nextStage, today),
      bonusDates: [],
    };
  }

  if (rating === "hard") {
    const bonusDates = Array.from(
      new Set([...card.bonusDates, addDays(today, 1), addDays(today, 2)])
    );
    const dueDate = card.dueDate > today ? card.dueDate : addDays(today, 2);
    return { ...base, bonusDates, dueDate };
  }

  // "forgot": reset cycle back to D1
  return {
    ...base,
    learnedOn: today,
    stage: 0,
    dueDate: addDays(today, 1),
    bonusDates: [],
    stuckCount: card.stuckCount + 1,
    cycle: card.cycle + 1,
  };
}

export function isStubbornCard(card: ReviewCard): boolean {
  return !card.archived && (card.stuckCount >= 2 || (card.totalReviews >= 3 && card.stage <= 1));
}

export function stageDescription(stageLabel: string): string {
  switch (stageLabel) {
    case "D1":
      return "初学后第 1 天 · 记忆峰值刚过，务必当天回顾";
    case "D2":
      return "初学后第 2 天 · 遗忘曲线最陡处";
    case "D4":
      return "初学后第 4 天 · 强化巩固";
    case "D7":
      return "初学后第 7 天 · 中期检索";
    case "D15":
      return "初学后第 15 天 · 长期固化";
    case "加塞":
      return "昨日「有点卡壳」，今日加塞再测一次";
    default:
      return "";
  }
}
