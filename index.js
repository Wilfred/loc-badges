const http = require("node:http");
const { setTimeout: sleep } = require("node:timers/promises");

const { formatCount, renderBadge } = require("./badge");
const { Store } = require("./store");

const PORT = Number(process.env.PORT ?? 3000);
const OWNERS = (process.env.OWNERS ?? "Wilfred").toLowerCase().split(",");

const UPDATE_INTERVAL_MS = 60 * 60 * 1000;
// GitHub's image proxy gives up on slow images, so answer before it does.
const MAX_WAIT_MS = 3000;

const store = new Store(process.env.DATABASE ?? "loc-badges.db");

async function badgeFor(repo) {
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
      ? renderBadge(result.language, `${formatCount(result.lines)} lines`)
      : renderBadge("lines of code", "none", "#666");
    return { svg, cacheControl: "public, max-age=3600" };
  }
  const svg = succeeded
    ? renderBadge("lines of code", "counting…", "#666")
    : renderBadge("lines of code", "unavailable", "#666");
  return { svg, cacheControl: "no-cache" };
}

const server = http.createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  const match = pathname
    .toLowerCase()
    .match(/^\/([a-z0-9-]+)\/(?!\.{1,2}\.svg$)([a-z0-9._-]+)\.svg$/);
  if (!match || !OWNERS.includes(match[1])) {
    response.writeHead(404, { "Content-Type": "text/plain" });
    response.end("Not found. Badges are at /OWNER/REPO.svg\n");
    return;
  }

  const { svg, cacheControl } = await badgeFor(`${match[1]}/${match[2]}`);
  response.writeHead(200, {
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Cache-Control": cacheControl,
  });
  response.end(svg);
});

async function updatePeriodically() {
  for (;;) {
    await store.updateAll();
    await sleep(UPDATE_INTERVAL_MS);
  }
}

server.listen(PORT, () => console.log(`http://localhost:${PORT}`));
updatePeriodically();
