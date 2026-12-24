import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { offlineRead, setOfflineAccount } from "./offline.ts";

const stores = new Map<string, Map<string, Response>>();
const offline = () => Promise.reject(new TypeError("offline"));

beforeEach(() => {
  vi.stubGlobal("window", {
    caches: {
      keys: () => Promise.resolve([...stores.keys()]),
      delete: (name: string) => Promise.resolve(stores.delete(name)),
      open: (name: string) => {
        const entries = stores.get(name) ?? new Map<string, Response>();
        stores.set(name, entries);
        return Promise.resolve({
          put: (key: string, value: Response) => Promise.resolve(entries.set(key, value)),
          match: (key: string) => Promise.resolve(entries.get(key)?.clone()),
          keys: () => Promise.resolve([...entries.keys()]),
          delete: (key: string) => Promise.resolve(entries.delete(key)),
        });
      },
    },
  });
});

afterEach(() => {
  setOfflineAccount(null);
  stores.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("uses a credential-free offline key, respects expiry and propagates denial", async () => {
  setOfflineAccount("first");
  const read = () => offlineRead("first", "/me", offline);
  await offlineRead("first", "/me", () => Promise.resolve(Response.json({ name: "First" })));
  expect(await (await read()).json()).toEqual({ name: "First" });
  expect([...(stores.get("lineup-private-first")?.keys() ?? [])]).toEqual(["/api/me"]);
  const denied = await offlineRead("first", "/me", () =>
    Promise.resolve(new Response(null, { status: 401 })),
  );
  expect(denied.status).toBe(401);
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 86_400_000);
  await expect(read()).rejects.toThrow("offline");
});

it("discards previous accounts, legacy data and writes finishing after sign-out", async () => {
  stores.set("lineup-api", new Map());
  setOfflineAccount("first");
  await offlineRead("first", "/me", () => Promise.resolve(Response.json({ name: "First" })));
  const late = offlineRead("first", "/feed", () =>
    Promise.resolve(Response.json({ name: "First" })),
  );
  setOfflineAccount(null);
  setOfflineAccount("second");
  await late;
  for (const path of ["/me", "/feed"]) {
    await expect(offlineRead("second", path, offline)).rejects.toThrow("offline");
  }
  expect([...stores.keys()]).toEqual(["lineup-private-second"]);
});
