/**
 * Whether a stored travel-support phrase actually offers funding. Extraction sometimes records the
 * page saying there is none ("None: participants cover their own travel", "No travel
 * reimbursement", "Not offered this year", "Travel not included"); those must not count as funded
 * in logistics or the abroad cap.
 *
 * The phrase is read clause by clause: it is funded when some clause names a kind of travel or stay
 * funding and doesn't negate it ("Flights covered; hotel not included" is funded, "No travel
 * reimbursement; sleeping areas at the venue" is not).
 */
const FUNDING =
  /\b(?:travel\w*|flights?|airfare|trip|transport\w*|bus|train|stipends?|reimburs\w*|allowances?|accommodation\w*|housing|hotels?|lodging|stay|relocation|visa|support|assistance|grants?|covered|funded|paid)\b/i;
const NEGATED =
  /\b(?:none|n\/a|not|cannot|can't|unable|unfortunately|self[- ]funded|responsible for (?:their|your) own|(?:pay|cover)s? (?:their|your) own|at (?:their|your) own)\b|\bno\b(?![- ]cost)/i;

export function hasTravelFunding(travelSupport: string | null | undefined): boolean {
  if (travelSupport === null || travelSupport === undefined) return false;
  return travelSupport
    .split(/[;,.()]|\band\b(?= (?:no|not)\b)/i)
    .some((clause) => FUNDING.test(clause) && !NEGATED.test(clause));
}
