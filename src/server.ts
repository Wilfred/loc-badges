import { setTimeout as sleep } from "node:timers/promises";

import express from "express";

import { countBadge, statusBadge } from "./badge.ts";
import { detailsPage, statusPage } from "./details.tsx";
import { homePage } from "./home.tsx";
import { Store } from "./store.ts";

const PORT = Number(process.env.PORT ?? 3000);
const OWNERS = (process.env.OWNERS ?? "Wilfred").split(",");

const UPDATE_INTERVAL_MS = 60 * 60 * 1000;
// GitHub's image proxy gives up on slow images, so answer before it does.
const MAX_WAIT_MS = 3000;

const store = new Store(process.env.DATABASE ?? "loc-badges.db");

/**
 * Look up `repo` with `get`, counting it first if there's no result. Returns
 * a status if there's still no result after that.
 */
async function getOrCount<T>(
  repo: string,
  get: (repo: string) => T | undefined,
): Promise<T | "counting" | "unavailable"> {
  const existing = get(repo);
  if (existing) {
    return existing;
  }
  const succeeded = await Promise.race([
    store.update(repo),
    sleep(MAX_WAIT_MS, true, { ref: false }),
  ]);
  return get(repo) ?? (succeeded ? "counting" : "unavailable");
}

/** The normalised name of a repo, or undefined if we don't serve it. */
function repoName(params: { owner: string; name: string }): string | undefined {
  const owner = params.owner.toLowerCase();
  const name = params.name.toLowerCase();
  if (
    !OWNERS.some((allowed) => allowed.toLowerCase() === owner) ||
    !/^(?!\.{1,2}$)[a-z0-9._-]+$/.test(name)
  ) {
    return undefined;
  }
  return `${owner}/${name}`;
}

const app = express();
app.disable("x-powered-by");

app.get("/", (_request, response) => {
  response.send(homePage(OWNERS, store.all()));
});

app.get("/:owner/:name.svg", async (request, response, next) => {
  const repo = repoName(request.params);
  if (!repo) {
    next();
    return;
  }

  const result = await getOrCount(repo, (name) => store.get(name));
  response.type("svg");
  if (result === "counting" || result === "unavailable") {
    const status = result === "counting" ? "counting…" : result;
    response.set("Cache-Control", "no-cache").send(statusBadge(status));
    return;
  }
  response
    .set("Cache-Control", "public, max-age=3600")
    .send(
      result.language
        ? countBadge(result.language, result.lines)
        : statusBadge("none"),
    );
});

app.get("/:owner/:name", async (request, response, next) => {
  const repo = repoName(request.params);
  if (!repo) {
    next();
    return;
  }

  const result = await getOrCount(repo, (name) => store.details(name));
  response.set("Cache-Control", "no-cache");
  if (result === "counting") {
    response
      .set("Refresh", "5")
      .send(statusPage(repo, "Counting lines of code…"));
  } else if (result === "unavailable") {
    response
      .status(404)
      .send(statusPage(repo, "This repository is unavailable."));
  } else {
    response.send(detailsPage(result));
  }
});

app.use((_request, response) => {
  response
    .status(404)
    .type("text")
    .send(
      "Not found. Badges are at /OWNER/REPO.svg and line counts at /OWNER/REPO\n",
    );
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
