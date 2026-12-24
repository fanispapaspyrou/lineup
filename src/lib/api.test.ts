import { afterEach, expect, it, vi } from "vitest";
import { api } from "./api.ts";
import { auth } from "./auth.ts";

vi.mock("./auth.ts", () => ({
  auth: { current: vi.fn(), refresh: vi.fn(), signOut: vi.fn() },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("never retries a write or signs out the next account after a switch", async () => {
  const first = { accessToken: "first", user: { id: "one", email: null, name: null } };
  const second = { accessToken: "second", user: { ...first.user, id: "two" } };
  vi.spyOn(auth, "current").mockResolvedValue(first);
  vi.spyOn(auth, "refresh").mockResolvedValue(second);
  const signOut = vi.spyOn(auth, "signOut");
  const send = vi.fn().mockResolvedValue(Response.json({ error: "unauthorized" }, { status: 401 }));
  vi.stubGlobal("fetch", send);
  await expect(api("/me", { method: "PUT", body: "{}" })).rejects.toMatchObject({ status: 401 });
  expect(send).toHaveBeenCalledTimes(1);
  expect(signOut).not.toHaveBeenCalled();
});
