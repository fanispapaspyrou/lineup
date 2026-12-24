const PREFIX = "lineup-private-";
const MAX_AGE = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 30;

interface Account {
  id: string;
  cache: Promise<Cache | undefined>;
}

let active: Account | undefined;

/** Drop previous accounts and the old service worker cache, which used URL-only keys. */
export function setOfflineAccount(id: string | null): void {
  if (active && active.id === id) return;
  active = undefined;
  let storage: CacheStorage;
  try {
    if (typeof window.caches === "undefined") return;
    storage = window.caches;
  } catch {
    // Browsers can deny storage access in a restricted context.
    return;
  }
  const name = id === null ? null : PREFIX + id;
  active =
    id === null
      ? undefined
      : {
          id,
          cache: storage.open(PREFIX + id).catch(() => undefined),
        };
  void storage
    .keys()
    .then(async (names) => {
      for (const key of names) {
        if ((active?.id ?? null) !== id) return;
        if (key === "lineup-api" || (key.startsWith(PREFIX) && key !== name))
          await storage.delete(key);
      }
    })
    .catch(() => undefined);
}

async function remember(account: Account, key: string, response: Response): Promise<void> {
  const cache = await account.cache;
  if (!cache || account !== active) return;
  const headers = new Headers({ "content-type": "application/json" });
  headers.set("x-lineup-cached-at", String(Date.now()));
  // Cache a plain URL. Passing the network Request here would persist its bearer header.
  await cache.put(key, new Response(response.body, { headers }));
  const keys = await cache.keys();
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) await cache.delete(old);
}

/** Only a network failure can use an offline copy. A server rejection always wins. */
export async function offlineRead(
  id: string,
  path: string,
  request: () => Promise<Response>,
): Promise<Response> {
  const account = active;
  if (account?.id !== id || !/^\/(feed|me)(?:\?|$)/.test(path)) return request();
  const key = "/api" + path;
  let response: Response;
  try {
    response = await request();
  } catch (error) {
    const cache = await account.cache;
    const saved = await cache?.match(key).catch(() => undefined);
    const age = Date.now() - Number(saved?.headers.get("x-lineup-cached-at"));
    if (account === active && saved && age >= 0 && age < MAX_AGE) return saved;
    throw error;
  }
  if (response.status === 200 && active === account) {
    void remember(account, key, response.clone()).catch(() => undefined);
  }
  return response;
}
