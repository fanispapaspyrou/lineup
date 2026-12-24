/**
 * A reason that was cut to fit ends in "…", often mid-word ("closes in 18 d…"). Show it up to its
 * last finished sentence or clause instead; failing that, up to its last whole word.
 */
export function finishReason(reason: string): string {
  const text = reason.trimEnd();
  if (!text.endsWith("…")) return text;
  const cut = text.slice(0, -1);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "), cut.lastIndexOf("! "));
  // A clause this short would lose the point of the reason.
  if (stop >= 40) return `${cut.slice(0, stop)}.`;
  const space = cut.lastIndexOf(" ");
  return space === -1 ? text : `${cut.slice(0, space).replace(/[\s,;:–—-]+$/u, "")}…`;
}

/** Fits a reason into `max` characters without ending mid-word. */
export function fitReason(reason: string, max: number): string {
  return reason.length <= max ? reason : finishReason(`${reason.slice(0, max - 1)}…`);
}
