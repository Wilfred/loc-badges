import type { Repo } from "./store.ts";

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function updatedTime(timestamp: number): string {
  const date = new Date(timestamp);
  return `<time datetime="${date.toISOString()}">${DATE_FORMAT.format(date)} UTC</time>`;
}

/** `repos` are the repos already counted. */
export function homePage(owners: string[], repos: Repo[]): string {
  const example = repos[0]?.name ?? `${owners[0] ?? "OWNER"}/REPO`;
  const items = repos.map(
    ({ name, counted_at }) =>
      `<li><div><a href="https://github.com/${name}">${name}</a><br><small>Updated ${updatedTime(counted_at)}</small></div> <img src="/${name}.svg" alt="" height="20"></li>`,
  );
  const list = `<h2>Repositories</h2>\n<ul>\n${items.join("\n")}\n</ul>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>LOC Badges</title>
<style>
:root { color-scheme: light dark; }
body { max-width: 40rem; margin: 3rem auto; padding: 0 1rem; font: 1rem/1.5 system-ui, sans-serif; }
h2 { margin-top: 2.5rem; font-size: 1.25rem; }
label { display: block; margin-bottom: 0.25rem; }
form div { display: flex; gap: 0.5rem; }
input, button { padding: 0.4rem 0.6rem; font: inherit; }
input { flex: 1; min-width: 0; }
pre { padding: 0.75rem; overflow-x: auto; border: 1px solid #8888; border-radius: 4px; }
img { vertical-align: middle; }
ul { padding: 0; list-style: none; }
li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0 1rem; padding: 0.4rem 0; border-bottom: 1px solid #8884; }
</style>
</head>
<body>
<h1>LOC Badges</h1>
<p>Badges showing how many lines of code a GitHub repository has in its most common language.</p>
<form>
<label for="repo">Repository</label>
<div>
<input id="repo" required pattern="[A-Za-z0-9\\-]+/[A-Za-z0-9._\\-]+" title="OWNER/REPO" placeholder="${example}" autocapitalize="none" autocomplete="off" spellcheck="false">
<button>Create badge</button>
</div>
</form>
<div id="result" hidden>
<p><img id="preview" alt="Badge preview" height="20"></p>
<pre><code id="markdown"></code></pre>
</div>
<p id="error" role="alert" hidden>Only repositories owned by ${owners.join(" or ")} are available.</p>
${repos.length > 0 ? list : ""}
<script>
const byId = (id) => document.getElementById(id);
const preview = byId("preview");
document.querySelector("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const repo = byId("repo").value;
  const badge = location.origin + "/" + repo + ".svg";
  // The query string bypasses the browser's cache of a "counting…" badge.
  preview.src = badge + "?" + Date.now();
  byId("markdown").textContent = "![Lines of code](" + badge + ")";
});
preview.addEventListener("load", () => {
  byId("result").hidden = false;
  byId("error").hidden = true;
});
preview.addEventListener("error", () => {
  byId("result").hidden = true;
  byId("error").hidden = false;
});
</script>
</body>
</html>
`;
}
