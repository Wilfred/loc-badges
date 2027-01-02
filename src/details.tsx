import type { ComponentChildren } from "preact";

import { type LanguageCount, totalLines } from "./count.ts";
import { renderPage, Time } from "./page.tsx";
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

const NUMBER_FORMAT = new Intl.NumberFormat("en");
const PERCENT_FORMAT = new Intl.NumberFormat("en", { style: "percent" });

function LinesCell({ lines, total }: { lines: number; total: number }) {
  return (
    <td>
      {NUMBER_FORMAT.format(lines)}{" "}
      <small>{PERCENT_FORMAT.format(lines / total)}</small>
    </td>
  );
}

function LanguageRow({ count }: { count: LanguageCount }) {
  const total = totalLines(count);
  return (
    <tr>
      <th scope="row">{count.language}</th>
      <td>{NUMBER_FORMAT.format(count.files)}</td>
      <LinesCell lines={count.code} total={total} />
      <LinesCell lines={count.comments} total={total} />
      <LinesCell lines={count.blanks} total={total} />
      <td>{NUMBER_FORMAT.format(total)}</td>
    </tr>
  );
}

function LanguageTable({ languages }: { languages: LanguageCount[] }) {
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

  return (
    <>
      <div class="table">
        <table>
          <thead>
            <tr>
              <th scope="col">Language</th>
              <th scope="col">Files</th>
              <th scope="col">Code</th>
              <th scope="col">Comments</th>
              <th scope="col">Blanks</th>
              <th scope="col">Total lines</th>
            </tr>
          </thead>
          <tbody>
            {languages.map((count) => (
              <LanguageRow key={count.language} count={count} />
            ))}
          </tbody>
          <tfoot>
            <LanguageRow count={total} />
          </tfoot>
        </table>
      </div>
      <p>
        <small>
          Percentages are of the total lines in each row. Measured with{" "}
          <a href="https://github.com/XAMPPRocky/tokei">tokei</a>, excluding
          vendored and generated files.
        </small>
      </p>
    </>
  );
}

/** Render a page about the repo `name`. */
function renderRepoPage(name: string, content: ComponentChildren): string {
  return renderPage({
    title: `${name} - LOC Badges`,
    style: STYLE,
    children: (
      <>
        <h1>
          <a href={`https://github.com/${name}`}>{name}</a>
        </h1>
        {content}
        <p>
          <a href="/">LOC Badges home</a>
        </p>
      </>
    ),
  });
}

/** The counts for every language in a repo, and the commit they're from. */
export function detailsPage(repo: RepoDetails): string {
  const { name, commit_hash, commit_date, commit_message, languages } = repo;
  return renderRepoPage(
    name,
    <>
      {languages.length > 0 ? (
        <LanguageTable languages={languages} />
      ) : (
        <p>No lines of code found.</p>
      )}
      <h2>Commit</h2>
      <p>
        <a href={`https://github.com/${name}/commit/${commit_hash}`}>
          <code>{commit_hash}</code>
        </a>
        <br />
        <Time timestamp={commit_date} />
      </p>
      <pre>{commit_message}</pre>
    </>,
  );
}

/** A page for a repo that has no counts to show. */
export function statusPage(name: string, status: string): string {
  return renderRepoPage(name, <p>{status}</p>);
}
