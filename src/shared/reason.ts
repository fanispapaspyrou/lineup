/** Words that end in a full stop without ending the sentence ("incl. Athens"). */
const ABBREVIATIONS = new Set(["approx", "dept", "etc", "incl", "max", "min", "prof", "univ"]);

/** Where the last finished sentence or clause ends, or -1. */
function lastStop(text: string): number {
  for (let at = text.length - 2; at > 0; at--) {
    const mark = text.charAt(at);
    if (text.charAt(at + 1) !== " " || !".;!?".includes(mark)) continue;
    if (mark !== ".") return at;
    const word = text.slice(text.lastIndexOf(" ", at) + 1, at);
    // "e.g.", "St." and "incl." carry on; a sentence ends on a whole word or a figure.
    const short = word.includes(".") || (word.length < 3 && !/\d/.test(word));
    if (!short && !ABBREVIATIONS.has(word.toLowerCase())) return at;
  }
  return -1;
}

/**
 * A reason that was cut to fit ends in "…", often mid-word ("closes in 18 d…"). Show it up to its
 * last finished sentence or clause instead; failing that, up to its last whole word.
 */
export function finishReason(reason: string): string {
  const text = reason.trimEnd();
  if (!text.endsWith("…")) return text;
  const cut = text.slice(0, -1);
  const stop = lastStop(cut);
  // A clause this short would lose the point of the reason.
  if (stop >= 40)
    return `${cut.slice(0, stop)}${cut.charAt(stop) === ";" ? "." : cut.charAt(stop)}`;
  const space = cut.lastIndexOf(" ");
  return space === -1 ? text : `${cut.slice(0, space).replace(/[\s,;:–—-]+$/u, "")}…`;
}

/** Fits a reason into `max` characters without ending mid-word. */
export function fitReason(reason: string, max: number): string {
  return reason.length <= max ? reason : finishReason(`${reason.slice(0, max - 1)}…`);
}
