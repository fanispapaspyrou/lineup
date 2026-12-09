import { parseArgs } from "node:util";
import { formatScorecard, sourceScorecard } from "../stats/source-scorecard.js";
import { SupabaseStore } from "../store/supabase.js";

// npm run sources [-- --days N]: per-source scorecard from the live Supabase project (.env).
const { values } = parseArgs({ options: { days: { type: "string", default: "28" } } });
const days = Number(values.days);
if (!(Number.isInteger(days) && days > 0 && days <= 365)) {
  console.error("--days needs a whole number from 1 to 365");
  process.exit(2);
}

const store = SupabaseStore.fromEnv(process.env);
const data = await store.scorecardSince(new Date(Date.now() - days * 86_400_000));
console.log(formatScorecard(sourceScorecard(data), data.health, days));
