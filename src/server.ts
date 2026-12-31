import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

import { createApp } from "./app.ts";
import { githubAuth } from "./auth.ts";
import { Store } from "./store.ts";

const PORT = Number(process.env.PORT ?? 3000);
const { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, SESSION_SECRET } = process.env;

const UPDATE_INTERVAL_MS = 60 * 60 * 1000;

const store = new Store(process.env.DATABASE ?? "loc-badges.db");

const app = createApp({
  store,
  admin: process.env.ADMIN ?? "Wilfred",
  auth:
    GITHUB_CLIENT_ID && GITHUB_CLIENT_SECRET
      ? githubAuth(GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET)
      : undefined,
  sessionSecret: SESSION_SECRET || randomBytes(32).toString("hex"),
});

async function updatePeriodically(): Promise<void> {
  for (;;) {
    await store.updateAll();
    await sleep(UPDATE_INTERVAL_MS);
  }
}

app.listen(PORT, (error) => {
  if (error) {
    throw error;
  }
  console.log(`http://localhost:${PORT}`);
});
void updatePeriodically();
