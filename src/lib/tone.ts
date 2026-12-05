import type { CSSProperties } from "react";

/** The colour names from the shared palette in styles/palette.css. */
export type Tone =
  | "indigo"
  | "violet"
  | "emerald"
  | "sky"
  | "cyan"
  | "orange"
  | "rose"
  | "pink"
  | "teal"
  | "amber"
  | "slate";

/** Inline style that sets --tone (and --tone-soft) for one colourful element. */
export const toneStyle = (tone: Tone) =>
  ({ "--tone": `var(--c-${tone})`, "--tone-soft": `var(--c-${tone}-soft)` }) as CSSProperties;

/** Inline style that sets the colour of a whole page: banner, tabs, cards and tables. */
export const pageToneStyle = (tone: Tone) =>
  ({
    "--page-tone": `var(--c-${tone})`,
    "--page-tone-soft": `var(--c-${tone}-soft)`,
  }) as CSSProperties;
