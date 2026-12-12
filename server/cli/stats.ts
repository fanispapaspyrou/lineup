import { parseArgs } from "node:util";
import {
  activeUserStats,
  formatStats,
  lookbackStart,
  scoreQualityStats,
} from "../stats/active-users.js";
import { SupabaseStore } from "../store/supabase.js";

// npm run stats [-- --weeks N]: active users from user_activity in the live Supabase project (.env).
const { values } = parseArgs({ options: { weeks: { type: "string", default: "8" } } });
const weeks = Number(values.weeks);
if (!(Number.isInteger(weeks) && weeks > 0 && weeks <= 104)) {
  console.error("--weeks needs a whole number from 1 to 104");
  process.exit(2);
}

const store = SupabaseStore.fromEnv(process.env);
const now = new Date();
const rows = await store.activitySince(lookbackStart(now, weeks));
const qualitySince = new Date(`${lookbackStart(now, weeks)}T00:00:00.000Z`);
const qualityRows = await store.scoreQualitySince(qualitySince);
console.log(
  formatStats(activeUserStats(rows, now, weeks), scoreQualityStats(qualityRows, now, weeks)),
);

const { seen, opened, saved, going } = await store.recommendationStats(qualitySince);
const rate = (n: number) => (seen ? ((100 * n) / seen).toFixed(1) + "%" : "—");
console.log("\nFirst viewed recommendations in this window (unique user/event pairs)");
console.log(
  String(seen) +
    " seen, " +
    String(opened) +
    " details opened (" +
    rate(opened) +
    "), " +
    String(saved) +
    " currently saved (" +
    rate(saved) +
    "), " +
    String(going) +
    " going (" +
    rate(going) +
    ")",
);
