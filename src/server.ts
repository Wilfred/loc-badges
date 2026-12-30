import http from "node:http";
import { setTimeout as sleep } from "node:timers/promises";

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

const server = http.createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  if (pathname === "/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(homePage(OWNERS, store.names()));
    return;
  }

  const match = pathname
    .toLowerCase()
    .match(/^\/([a-z0-9-]+)\/(?!\.{1,2}\.svg$)([a-z0-9._-]+)\.svg$/);
  const [, owner, name] = match ?? [];
  if (!OWNERS.some((allowed) => allowed.toLowerCase() === owner)) {
    response.writeHead(404, { "Content-Type": "text/plain" });
    response.end("Not found. Badges are at /OWNER/REPO.svg\n");
    return;
  }

  const { svg, cacheControl } = await badgeFor(`${owner}/${name}`);
  response.writeHead(200, {
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Cache-Control": cacheControl,
  });
  response.end(svg);
});

async function updatePeriodically(): Promise<void> {
  for (;;) {
    await store.updateAll();
    await sleep(UPDATE_INTERVAL_MS);
  }
}

server.listen(PORT, () => console.log(`http://localhost:${PORT}`));
void updatePeriodically();
