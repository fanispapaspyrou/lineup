import { createClient } from "@supabase/supabase-js";
import { afterAll } from "vitest";
import type { Database } from "../db/database.types.js";
import { storeContract } from "./store-contract.js";
import { SupabaseStore } from "./supabase.js";

// npm run smoke:live: the Store contract against the real Supabase project (needs .env).
// Everything it writes is tagged and dated 2099, and deleted afterwards.
const tag = `contract-${String(Date.now())}`;
const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const admin = createClient<Database>(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

storeContract(
  "SupabaseStore (live)",
  () => Promise.resolve(SupabaseStore.fromEnv(process.env)),
  tag,
);

afterAll(async () => {
  const since = "2099-01-01T00:00:00Z";
  const results = await Promise.all([
    admin.from("events").delete().like("source", `${tag}%`),
    admin.from("extractions").delete().like("url", `%/${tag}/%`),
    admin.from("llm_calls").delete().gte("at", since),
    admin.from("runs").delete().gte("started_at", since),
    admin.from("source_health").delete().like("name", `${tag}%`),
    admin.from("settings").delete().like("key", `${tag}%`),
  ]);
  for (const result of results) {
    if (result.error !== null) throw new Error(`cleanup: ${result.error.message}`);
  }
});
