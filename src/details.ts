import escapeHtml from "escape-html";

import { type LanguageCount, totalLines } from "./count.ts";
import { formatTime, page } from "./page.ts";
import type { RepoDetails } from "./store.ts";

const STYLE = `.table { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
th, td { padding: 0.4rem 0.5rem; text-align: right; white-space: nowrap; border-bottom: 1px solid #8884; }
th:first-child { padding-left: 0; text-align: left; }
tbody th { font-weight: normal; }
tfoot { font-weight: bold; }
td small { display: inline-block; min-width: 2.5rem; font-weight: normal; opacity: 0.75; }
h2 { margin-top: 2.5rem; font-size: 1.25rem; }
code { overflow-wrap: anywhere; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; }`;

const HOME_LINK = `<p><a href="/">LOC Badges home</a></p>`;

const NUMBER_FORMAT = new Intl.NumberFormat("en");
const PERCENT_FORMAT = new Intl.NumberFormat("en", { style: "percent" });

function tableRow(count: LanguageCount): string {
  const total = totalLines(count);
  const cells = [count.code, count.comments, count.blanks].map(
    (lines) =>
      `<td>${NUMBER_FORMAT.format(lines)} <small>${PERCENT_FORMAT.format(lines / total)}</small></td>`,
  );
  return `<tr><th scope="row">${escapeHtml(count.language)}</th><td>${NUMBER_FORMAT.format(count.files)}</td>${cells.join("")}<td>${NUMBER_FORMAT.format(total)}</td></tr>`;
}

function languageTable(languages: LanguageCount[]): string {
  const total: LanguageCount = {
    language: "Total",
    files: 0,
    code: 0,
    comments: 0,
    blanks: 0,
  };
  for (const count of languages) {
    total.files += count.files;
    total.code += count.code;
    total.comments += count.comments;
    total.blanks += count.blanks;
  }

  return `<div class="table">
<table>
<thead><tr><th scope="col">Language</th><th scope="col">Files</th><th scope="col">Code</th><th scope="col">Comments</th><th scope="col">Blanks</th><th scope="col">Total lines</th></tr></thead>
<tbody>
${languages.map(tableRow).join("\n")}
</tbody>
<tfoot>
${tableRow(total)}
</tfoot>
</table>
</div>
<p><small>Percentages are of the total lines in each row. Measured with <a href="https://github.com/XAMPPRocky/tokei">tokei</a>, excluding vendored and generated files.</small></p>`;
}

function heading(name: string): string {
  return `<h1><a href="https://github.com/${name}">${name}</a></h1>`;
}

/** The counts for every language in a repo, and the commit they're from. */
export function detailsPage(repo: RepoDetails): string {
  const { name, commit_hash, commit_date, commit_message, languages } = repo;
  const body = `${heading(name)}
${languages.length > 0 ? languageTable(languages) : "<p>No lines of code found.</p>"}
<h2>Commit</h2>
<p><a href="https://github.com/${name}/commit/${commit_hash}"><code>${commit_hash}</code></a><br>${formatTime(commit_date)}</p>
<pre>${escapeHtml(commit_message)}</pre>
${HOME_LINK}`;
  return page(`${name} - LOC Badges`, STYLE, body);
}

/** A page for a repo that has no counts to show. */
export function statusPage(name: string, status: string): string {
  const body = `${heading(name)}
<p>${status}</p>
${HOME_LINK}`;
  return page(`${name} - LOC Badges`, STYLE, body);
}
