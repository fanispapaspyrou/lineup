import { randomUUID } from "node:crypto";
import { MemoryStore } from "./memory.js";
import { storeContract } from "./store-contract.js";

storeContract(
  "MemoryStore",
  () => Promise.resolve(new MemoryStore()),
  "mem",
  () => Promise.resolve({ userId: randomUUID(), accessToken: "memory", email: null }),
);
