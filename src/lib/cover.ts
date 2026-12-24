/**
 * Every event gets a cover, drawn from its type and id: one shape repeated along a path, each copy
 * lit by the same gradient, so the copies read as a single folded form. No images, no requests, and
 * the same event always looks the same.
 */

/** Drawn on this canvas and cropped to fit, so the form stays in the middle. */
export const COVER_WIDTH = 400;
export const COVER_HEIGHT = 300;

interface Palette {
  /** The backdrop, from the top left to the bottom right. */
  back: readonly [string, string];
  /** The light across each copy: highlight, body, turn, shade. */
  light: readonly [string, string, string, string];
}

export interface CoverShape {
  kind: "circle" | "box" | "ellipse";
  x: number;
  y: number;
  /** Half the width and half the height. */
  w: number;
  h: number;
  turn: number;
}

export interface Cover extends Palette {
  shapes: CoverShape[];
  /** The gradient's direction, in degrees. */
  angle: number;
}

const P = {
  coral: { back: ["#ffb199", "#ff5d73"], light: ["#fff0dc", "#ff8a5c", "#f0326e", "#7a1257"] },
  violet: { back: ["#c9b8ff", "#6d4df2"], light: ["#ffe3f6", "#b18cff", "#5a35e8", "#1f1280"] },
  lagoon: { back: ["#a6f0e4", "#1fa7a8"], light: ["#f4ffe0", "#58dcc0", "#0b8c9c", "#063d5c"] },
  sun: { back: ["#ffe08a", "#ff9a3d"], light: ["#fffbe0", "#ffc83d", "#ff7a2f", "#a82a3c"] },
  rose: { back: ["#ffd0e4", "#f774b3"], light: ["#fff5ec", "#ff9fc6", "#e8388c", "#6a1467"] },
  night: { back: ["#4a4f8f", "#15183f"], light: ["#ffd9c2", "#ff7e8a", "#6a48d8", "#121543"] },
  lime: { back: ["#e6f7a1", "#7fc95a"], light: ["#fdffe3", "#c9ee5c", "#3faa5c", "#0c4a4a"] },
  sky: { back: ["#c5e4ff", "#5b9bff"], light: ["#ffffff", "#8fd0ff", "#2f6bff", "#1a1f8f"] },
} as const satisfies Record<string, Palette>;

const range = (count: number) => Array.from({ length: count }, (_, i) => i / (count - 1));
const TAU = Math.PI * 2;
const round = (value: number) => Math.round(value * 10) / 10;

type Draw = (flip: 1 | -1, phase: number) => CoverShape[];

const circle = (x: number, y: number, r: number): CoverShape => ({
  kind: "circle",
  x,
  y,
  w: r,
  h: r,
  turn: 0,
});

/** One form per type of event. */
const FORMS: Record<string, { palettes: readonly (keyof typeof P)[]; draw: Draw }> = {
  // A block turning as it recedes.
  hackathon: {
    palettes: ["violet", "coral", "sky"],
    draw: (flip, phase) =>
      range(22).map((t) => ({
        kind: "box",
        x: 200 + flip * (1 - t) * 34,
        y: 150 + (1 - t) * 20,
        w: 168 - t * 146,
        h: 168 - t * 146,
        turn: flip * (phase * 30 + t * 96),
      })),
  },
  // Rings narrowing to a point: a bowl, a target.
  competition: {
    palettes: ["sun", "coral", "night"],
    draw: (flip) => range(16).map((t) => circle(200 + flip * t * 46, 172 - t * 56, 158 - t * 138)),
  },
  // Two chains of circles meeting.
  meetup: {
    palettes: ["rose", "lagoon", "violet"],
    draw: (flip, phase) =>
      range(26).map((t) => {
        const a = t * TAU + phase;
        return circle(200 + Math.cos(a) * 104, 150 + flip * Math.sin(a * 2) * 58, 54);
      }),
  },
  // A wave rolling across the room.
  conference: {
    palettes: ["night", "sky", "violet"],
    draw: (flip, phase) =>
      range(30).map((t) => ({
        kind: "ellipse",
        x: -10 + t * 420,
        y: 160 + flip * Math.sin(t * TAU * 0.9 + phase) * 44,
        w: 46,
        h: 104,
        turn: flip * 14,
      })),
  },
  // A sheet folding over itself.
  workshop: {
    palettes: ["lime", "sun", "rose"],
    draw: (flip) =>
      range(20).map((t) => ({
        kind: "box",
        x: 200 + flip * (t - 0.5) * 150,
        y: 150 + (t - 0.5) * 60,
        w: 112 - Math.sin(t * Math.PI) * 34,
        h: 78,
        turn: flip * (t * 110 - 30),
      })),
  },
  // Steps climbing.
  fellowship: {
    palettes: ["lagoon", "violet", "sun"],
    draw: (flip) =>
      range(13).map((t) => circle(200 + flip * (t - 0.5) * 250, 232 - t * 150, 92 - t * 34)),
  },
  internship: {
    palettes: ["sky", "lime", "coral"],
    draw: (flip) =>
      range(12).map((t) => ({
        kind: "box",
        x: 200 + flip * (t - 0.5) * 230,
        y: 214 - t * 124,
        w: 82,
        h: 82,
        turn: flip * 45,
      })),
  },
  // Petals around a centre.
  scholarship: {
    palettes: ["rose", "sun", "sky"],
    draw: (_, phase) => [
      ...range(17)
        .slice(0, -1)
        .map((t) => {
          const a = t * TAU + phase;
          return {
            kind: "ellipse" as const,
            x: 200 + Math.cos(a) * 78,
            y: 150 + Math.sin(a) * 78,
            w: 82,
            h: 36,
            turn: (a * 180) / Math.PI,
          };
        }),
      circle(200, 150, 46),
    ],
  },
  // A sun coming up, ring inside ring.
  summer_school: {
    palettes: ["sun", "rose", "lagoon"],
    draw: () => range(9).map((t) => circle(200, 232 - t * 14, 196 - t * 150)),
  },
  // Orbits.
  erasmus: {
    palettes: ["lagoon", "night", "rose"],
    draw: (flip) =>
      range(18).map((t) => ({
        kind: "ellipse",
        x: 200,
        y: 150,
        w: 150 - t * 40,
        h: 62 - t * 26,
        turn: flip * t * 170,
      })),
  },
};
const OTHER = FORMS.meetup;

/** A small, well-mixed number from an id, so neighbours don't look alike. */
function mix(id: number): number {
  let h = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function eventCover(type: string, id: number): Cover {
  const form = FORMS[type] ?? OTHER;
  const seed = mix(id);
  const palettes = form?.palettes ?? [];
  const palette = P[palettes[seed % palettes.length] ?? "violet"];
  const flip = (seed >>> 4) % 2 === 0 ? 1 : -1;
  const phase = (((seed >>> 6) % 100) / 100) * 1.6;
  return {
    ...palette,
    // Rounded, so the prerendered page and every browser agree to the digit.
    shapes: (form?.draw(flip, phase) ?? []).map((shape) => ({
      ...shape,
      x: round(shape.x),
      y: round(shape.y),
      w: round(shape.w),
      h: round(shape.h),
      turn: round(shape.turn),
    })),
    angle: 40 + ((seed >>> 13) % 60),
  };
}

/** The hackathon cover that is also Lineup's logo (scripts and icons use the same one). */
export const BRAND_COVER = 62;
