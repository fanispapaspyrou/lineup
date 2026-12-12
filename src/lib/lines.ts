/**
 * The four lines of the night metro map: opportunity families. A line's colour names a family,
 * never a score (score is size and the amber "your line" signal).
 */
export type LineId = "build" | "learn" | "fund" | "go";

export interface Line {
  id: LineId;
  label: string;
  /** Tailwind classes, spelled out so the compiler keeps them. */
  dot: string;
  text: string;
  /** For SVG strokes and fills. */
  color: string;
}

export const LINES: Record<LineId, Line> = {
  build: {
    id: "build",
    label: "Build",
    dot: "bg-line-build",
    text: "text-line-build",
    color: "var(--color-line-build)",
  },
  learn: {
    id: "learn",
    label: "Learn",
    dot: "bg-line-learn",
    text: "text-line-learn",
    color: "var(--color-line-learn)",
  },
  fund: {
    id: "fund",
    label: "Funding",
    dot: "bg-line-fund",
    text: "text-line-fund",
    color: "var(--color-line-fund)",
  },
  go: {
    id: "go",
    label: "Work & study",
    dot: "bg-line-go",
    text: "text-line-go",
    color: "var(--color-line-go)",
  },
};

export const LINE_ORDER: readonly LineId[] = ["build", "learn", "fund", "go"];

const LINE_OF_TYPE: Record<string, LineId> = {
  hackathon: "build",
  competition: "build",
  conference: "learn",
  meetup: "learn",
  workshop: "learn",
  summer_school: "learn",
  fellowship: "fund",
  scholarship: "fund",
  internship: "go",
  erasmus: "go",
};

/** The line an opportunity type runs on; anything unknown rides the Learn line. */
export function lineOf(type: string): Line {
  return LINES[LINE_OF_TYPE[type] ?? "learn"];
}
