/**
 * Shared status colors so KPI cards, pills, badges, and stepper use the same palette.
 * No logic — styling only.
 */

/** Semantic tokens for status UI (badge, stepper chip, connector, dot). */
export const STATUS = {
  processing: {
    fg: "text-black dark:text-black",
    bg: "bg-yellow-400 dark:bg-yellow-500",
    border: "border-yellow-500 dark:border-yellow-600",
    glow: "shadow-sm",
    dot: "bg-yellow-500",
  },
  done: {
    fg: "text-emerald-700 dark:text-emerald-400",
    bg: "bg-emerald-50/70 dark:bg-emerald-500/10",
    border: "border-emerald-400/50 dark:border-emerald-500/30",
    dot: "bg-emerald-500",
  },
  queued: {
    fg: "text-muted-foreground",
    bg: "bg-muted/50",
    border: "border-border/70",
  },
} as const;

export const STATUS_STYLES = {
  processing: {
    card: "bg-yellow-400 border-yellow-500 dark:bg-yellow-500 dark:border-yellow-600 shadow-sm",
    cardValue: "text-black dark:text-black",
    pill: "bg-yellow-400 text-black border border-yellow-500 shadow-sm dark:bg-yellow-500 dark:text-black dark:border-yellow-600",
    icon: "text-black dark:text-black",
  },
  done: {
    card: "border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-500/10",
    cardValue: STATUS.done.fg,
  },
  failed: {
    card: "border-red-500/30 bg-red-500/5 dark:bg-red-500/10",
    cardValue: "text-red-700 dark:text-red-400",
  },
} as const;
