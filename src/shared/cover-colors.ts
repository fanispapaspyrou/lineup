/**
 * Every kind of opportunity has one colour, dark enough to carry white text, and a lighter step of
 * it for the top of its cover. The drawings live in components/EventCover.tsx.
 */
const COLORS = {
  hackathon: ["#7657ff", "#4a2be0"],
  competition: ["#ff6a3d", "#cf3a10"],
  meetup: ["#17a673", "#0a7550"],
  conference: ["#3f86ff", "#1a57d6"],
  workshop: ["#a553e6", "#7a2bb8"],
  fellowship: ["#f0438a", "#bf1a5e"],
  internship: ["#1c9db3", "#0b6c80"],
  scholarship: ["#5668d8", "#33429e"],
  summer_school: ["#f58a1f", "#b85504"],
  erasmus: ["#2b8fd0", "#12629a"],
  other: ["#7ba31c", "#4d6f0a"],
} as const satisfies Record<string, readonly [string, string]>;

export type CoverType = keyof typeof COLORS;

/** The type itself, or "other" for one this version has never seen. */
export function coverType(type: string): CoverType {
  return Object.hasOwn(COLORS, type) ? (type as CoverType) : "other";
}

export function coverColors(type: string): { light: string; deep: string } {
  const [light, deep] = COLORS[coverType(type)];
  return { light, deep };
}
