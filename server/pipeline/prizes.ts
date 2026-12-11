/**
 * Whether a stated prizes phrase is negligible: certificates, swag or non-cash prizes only, or
 * every amount under NEGLIGIBLE_PRIZE_USD. A hackathon or competition with only these to win rates
 * payoff 0 (SPEC "Per-user scoring", issue #45).
 *
 * Unknown is never negligible: prizes still to be announced, amounts in a currency or scale it
 * can't read ("40,000 SATS", "SGD 500", "₹2 lakh", "$1M"), any other number of 100 or more,
 * Devpost's bare "1 non-cash prize" (often a placeholder for sponsor prizes), cash named with no
 * amount ("cash awards") and items worth something without an amount (credits, licences,
 * interviews, hardware, subscriptions) leave the event as rated.
 */
export const NEGLIGIBLE_PRIZE_USD = 100;

/** Indian rupees to US dollars, roughly: enough to tell ₹1,000 (about $12) from ₹5,00,000. */
const INR_PER_USD = 85;

/** "2.500" and "1,200" are thousands (Greek/European and English); "7.5" is a decimal. */
const AMOUNT = String.raw`(\d{1,3}(?:[.,]\d{2,3})+(?:[.,]\d{2})?(?!\d)|\d+(?:\.\d+)?)(\s?k\b)?`;
/** $, €, £, USD, EUR, GBP before or after an amount (read at par). */
const MONEY = new RegExp(
  String.raw`(?:[$€£]|\b(?:usd|eur|gbp)\b)\s?${AMOUNT}|${AMOUNT}\s?(?:[€£]|\b(?:usd|eur|euros?|gbp|ευρώ|ευρω)(?![\p{L}]))`,
  "giu",
);
/** Rupees: ₹, INR, Rs before or after an amount. */
const RUPEES = new RegExp(
  String.raw`(?:₹|\b(?:inr|rs\.?))\s?${AMOUNT}|${AMOUNT}\s?(?:₹|\b(?:inr|rupees)\b)`,
  "giu",
);
/** Scales it doesn't read: the number in front of them is never the amount. */
const OTHER_SCALE = /\d\s*(?:m|mn|bn|million|billion|lakhs?|lacs?|crores?)\b/i;
/** Prizes still to come. "Winners to be announced" is about the winners, not the prizes. */
const UNKNOWN =
  /\b(?:tba|tbd|to be (?:announced|determined|confirmed)|announced (?:soon|later)|will be announced)\b/i;
const WINNERS_ANNOUNCED =
  /\b(?:winners?|results?)\b[^;,.]*?\b(?:tba|to be announced|will be announced|announced (?:soon|later|on))\b[^;,.]*/gi;
/** Wording of prizes that have no cash value to speak of. */
const NON_CASH =
  /\b(?:certificates?|swag|merch(?:andise)?|stickers?|badges?|recognition|shout-?outs?|trophy|trophies|medals?|goodies|t-?shirts?|shirts?)\b/i;
/** Prizes worth something even without an amount: never negligible. */
const VALUABLE =
  /\b(?:credits?|licen[cs]es?|coupons?|vouchers?|scholarships?|interviews?|internships?|jobs?|publications?|laptops?|tablets?|phones?|headphones|cameras?|tvs?|arduino|raspberry|gpus?|ipads?|macs?|macbooks?|airpods|consoles?|subscriptions?|pro|plans?|months?|tickets?|travel|trips?|mentorship)\b/i;
/** Devpost's bare count ("3 non-cash prizes"), often a placeholder for real sponsor prizes. */
const NON_CASH_COUNT = /\b\d*\s*non-cash prizes?\b|\bnon-cash\b/gi;

function amountOf(digits: string, thousands: string | undefined): number {
  // Cents after a thousands group ("3.000,00") are dropped, then the group separators.
  const raw = digits.replace(/([.,]\d{3})[.,]\d{2}$/, "$1");
  const plain = /[.,]\d{3}$/.test(raw) ? raw.replace(/[.,]/g, "") : raw.replace(/,/g, "");
  const value = Number(plain);
  return thousands !== undefined && thousands.trim() !== "" ? value * 1000 : value;
}

/** The phrase without "winners to be announced" clauses, which say nothing about the prizes. */
function aboutPrizes(prizes: string): string {
  return prizes.replace(WINNERS_ANNOUNCED, " ");
}

/** Prizes the page says are still to be announced: there will be some, so the payoff isn't 0. */
export function prizesPending(prizes: string | null | undefined): boolean {
  return prizes !== null && prizes !== undefined && UNKNOWN.test(aboutPrizes(prizes));
}

export function negligiblePrizes(prizes: string | null | undefined): boolean {
  if (prizes === null || prizes === undefined || prizes.trim() === "") return false;
  const text = aboutPrizes(prizes);
  if (UNKNOWN.test(text) || OTHER_SCALE.test(text)) return false;
  // "Arduino + $50 gift card", "Lovable Pro (€75)": the item is worth more than the cash.
  if (VALUABLE.test(text)) return false;
  // A bare Devpost count with nothing saying what the prizes are ("$0 in cash, 3 non-cash prizes"):
  // a placeholder for sponsor prizes, so unknown.
  const wording = text.replace(NON_CASH_COUNT, " ");
  if (wording !== text && !NON_CASH.test(wording)) return false;
  const amounts: number[] = [];
  let rest = text;
  for (const [pattern, perUsd] of [
    [MONEY, 1],
    [RUPEES, INR_PER_USD],
  ] as const) {
    for (const match of text.matchAll(pattern)) {
      const digits = match[1] ?? match[3] ?? "";
      const thousands = match[2] ?? match[4];
      amounts.push(amountOf(digits, thousands) / perUsd);
      rest = rest.replace(match[0], " ");
    }
  }
  // Any other number of 100 or more is an amount we can't read (another currency, points).
  const unread = [...rest.matchAll(/\d[\d,.]*/g)].some(
    (match) => amountOf(match[0].replace(/[.,]$/, ""), undefined) >= NEGLIGIBLE_PRIZE_USD,
  );
  if (unread) return false;
  if (amounts.length > 0) return Math.max(...amounts) < NEGLIGIBLE_PRIZE_USD;
  // Certificates or swag only. Any other prize it mentions ("tiered prizes per track ... plus
  // swag") or cash with no amount ("trophies and cash awards") is unknown, not negligible.
  return NON_CASH.test(wording) && !/\b(?:prizes?|cash|money)\b/i.test(wording);
}
