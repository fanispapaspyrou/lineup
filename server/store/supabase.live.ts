import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { afterAll } from "vitest";
import type { Database } from "../db/database.types.js";
import { storeContract, type ContractUser } from "./store-contract.js";
import { SupabaseStore } from "./supabase.js";

// npm run smoke:live: the Store contract against the real Supabase project (needs .env).
// Everything it writes is tagged and dated 2099, and deleted afterwards.
const tag = `contract-${String(Date.now())}`;
const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? "";
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY ?? "";
const noSession = { persistSession: false, autoRefreshToken: false };
const admin = createClient<Database>(url, key, { auth: noSession });
const userIds: string[] = [];

/** A real confirmed auth user signed in with a password, so user reads run under RLS. */
async function newUser(): Promise<ContractUser> {
  const email = `${tag}-${String(userIds.length)}@example.com`;
  const password = randomBytes(18).toString("base64url");
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error !== null) throw new Error(`create user: ${created.error.message}`);
  userIds.push(created.data.user.id);
  const client = createClient<Database>(url, anonKey, { auth: noSession });
  const session = await client.auth.signInWithPassword({ email, password });
  if (session.error !== null) throw new Error(`sign in: ${session.error.message}`);
  return { userId: created.data.user.id, accessToken: session.data.session.access_token, email };
}

storeContract(
  "SupabaseStore (live)",
  () => Promise.resolve(SupabaseStore.fromEnv(process.env)),
  tag,
  newUser,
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
  // Profiles and scores cascade with the user.
  for (const id of userIds) {
    const deleted = await admin.auth.admin.deleteUser(id);
    if (deleted.error !== null) throw new Error(`cleanup user: ${deleted.error.message}`);
  }
});
