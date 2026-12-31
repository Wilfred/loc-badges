import { setTimeout as sleep } from "node:timers/promises";

import express from "express";

import { countBadge, statusBadge } from "./badge.ts";
import { homePage } from "./home.ts";
import { Store } from "./store.ts";

const PORT = Number(process.env.PORT ?? 3000);
const OWNERS = (process.env.OWNERS ?? "Wilfred").split(",");

const UPDATE_INTERVAL_MS = 60 * 60 * 1000;
// GitHub's image proxy gives up on slow images, so answer before it does.
const MAX_WAIT_MS = 3000;

const store = new Store(process.env.DATABASE ?? "loc-badges.db");

async function badgeFor(
  repo: string,
): Promise<{ svg: string; cacheControl: string }> {
  let result = store.get(repo);
  let succeeded = true;
  if (!result) {
    succeeded = await Promise.race([
      store.update(repo),
      sleep(MAX_WAIT_MS, true, { ref: false }),
    ]);
    result = store.get(repo);
  }

  if (result) {
    const svg = result.language
      ? countBadge(result.language, result.lines)
      : statusBadge("none");
    return { svg, cacheControl: "public, max-age=3600" };
  }
  const svg = statusBadge(succeeded ? "counting…" : "unavailable");
  return { svg, cacheControl: "no-cache" };
}

const app = express();
app.disable("x-powered-by");

app.get("/", (_request, response) => {
  response.send(homePage(OWNERS, store.names()));
});

app.get("/:owner/:name.svg", async (request, response, next) => {
  const owner = request.params.owner.toLowerCase();
  const name = request.params.name.toLowerCase();
  if (
    !OWNERS.some((allowed) => allowed.toLowerCase() === owner) ||
    !/^(?!\.{1,2}$)[a-z0-9._-]+$/.test(name)
  ) {
    next();
    return;
  }

  const { svg, cacheControl } = await badgeFor(`${owner}/${name}`);
  response.type("svg").set("Cache-Control", cacheControl).send(svg);
});

app.use((_request, response) => {
  response
    .status(404)
    .type("text")
    .send("Not found. Badges are at /OWNER/REPO.svg\n");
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
