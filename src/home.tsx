import { renderPage, Time } from "./page.tsx";
import type { Repo } from "./store.ts";

const STYLE = `h2 { margin-top: 2.5rem; font-size: 1.25rem; }
label { display: block; margin-bottom: 0.25rem; }
form div { display: flex; gap: 0.5rem; }
input, button { padding: 0.4rem 0.6rem; font: inherit; }
input { flex: 1; min-width: 0; }
img { vertical-align: middle; }
ul { padding: 0; list-style: none; }
li { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0 1rem; padding: 0.4rem 0; border-bottom: 1px solid #8884; }`;

const SCRIPT = `const byId = (id) => document.getElementById(id);
const preview = byId("preview");
document.querySelector("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const repo = byId("repo").value;
  const details = location.origin + "/" + repo;
  const badge = details + ".svg";
  // The query string bypasses the browser's cache of a "counting…" badge.
  preview.src = badge + "?" + Date.now();
  byId("details").href = details;
  byId("markdown").textContent = "[![Lines of code](" + badge + ")](" + details + ")";
});
preview.addEventListener("load", () => {
  byId("result").hidden = false;
  byId("error").hidden = true;
});
preview.addEventListener("error", () => {
  byId("result").hidden = true;
  byId("error").hidden = false;
});`;

function RepoItem({ repo: { name, counted_at } }: { repo: Repo }) {
  return (
    <li>
      <div>
        <a href={`https://github.com/${name}`}>{name}</a>
        <br />
        <small>
          Updated <Time timestamp={counted_at} />
        </small>
      </div>{" "}
      <a href={`/${name}`}>
        <img
          src={`/${name}.svg`}
          alt={`Lines of code in ${name}`}
          height="20"
        />
      </a>
    </li>
  );
}

/** `repos` are the repos already counted. */
export function homePage(owners: string[], repos: Repo[]): string {
  const example = repos[0]?.name ?? `${owners[0] ?? "OWNER"}/REPO`;
  return renderPage({
    title: "LOC Badges",
    style: STYLE,
    children: (
      <>
        <h1>LOC Badges</h1>
        <p>
          Badges showing how many lines of code a GitHub repository has in its
          most common language.
        </p>
        <form>
          <label for="repo">Repository</label>
          <div>
            <input
              id="repo"
              required
              pattern="[A-Za-z0-9\-]+/[A-Za-z0-9._\-]+"
              title="OWNER/REPO"
              placeholder={example}
              autocapitalize="none"
              autocomplete="off"
              spellcheck={false}
            />
            <button>Create badge</button>
          </div>
        </form>
        <div id="result" hidden>
          <p>
            <a id="details">
              <img id="preview" alt="Badge preview" height="20" />
            </a>
          </p>
          <pre>
            <code id="markdown" />
          </pre>
        </div>
        <p id="error" role="alert" hidden>
          Only repositories owned by {owners.join(" or ")} are available.
        </p>
        {repos.length > 0 && (
          <>
            <h2>Repositories</h2>
            <ul>
              {repos.map((repo) => (
                <RepoItem key={repo.name} repo={repo} />
              ))}
            </ul>
          </>
        )}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
      </>
    ),
  });
}
