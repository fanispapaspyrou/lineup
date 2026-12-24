/** Forty lengths that fall off the way a morning's scores do; fixed, so the prerender matches. */
const LENGTHS = Array.from({ length: 40 }, (_, index) =>
  Math.round(6 + 94 * Math.exp(-index / 13)),
);
/** The lines the figure marks as worth opening. */
const PICKED = [
  "bg-part-fit!",
  "bg-part-fit!",
  "bg-part-payoff!",
  "bg-part-payoff!",
  "bg-part-there!",
];

/** Many events as lines, the best on top: decoration, so it is hidden from screen readers. */
export function ManyLines({ count = 40, className = "" }: { count?: number; className?: string }) {
  return (
    <div aria-hidden="true" data-many-lines className={`many-lines ${className}`}>
      {LENGTHS.slice(0, count).map((length, index) => (
        <span key={index} className={PICKED[index] ?? ""} style={{ width: `${String(length)}%` }} />
      ))}
    </div>
  );
}
