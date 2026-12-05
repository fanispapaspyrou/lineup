import { loadSeedEvents, seedEvents } from "../store/seed.js";
import { SupabaseStore } from "../store/supabase.js";

// npm run seed:fixtures: demo fallback (SPEC "Risks"). Inserts the six fixture events into the
// live database without any LLM call; events already there are left alone.
try {
  const store = SupabaseStore.fromEnv(process.env);
  const ids = await seedEvents(store, await loadSeedEvents(), new Date());
  console.log(JSON.stringify({ inserted: Object.fromEntries(ids) }));
} catch (error) {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.error(`seed failed: ${text}`);
  process.exitCode = 1;
}
