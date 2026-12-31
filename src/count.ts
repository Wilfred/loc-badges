import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { execa } from "execa";

const run = execa({
  timeout: 120_000,
  // Ignore the host's git config, so its credentials can't expose private repos.
  extendEnv: false,
  env: {
    PATH: process.env.PATH,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
  },
});

// Languages that tokei reports separately, but we count as part of another.
const PARENT_LANGUAGES: Record<string, string> = {
  "C Header": "C",
  "C++ Header": "C++",
  "C++ Module": "C++",
  JSX: "JavaScript",
  BASH: "Shell",
  Zsh: "Shell",
  TSX: "TypeScript",
};

// Usually data or config, and often generated, such as package-lock.json.
const IGNORED_LANGUAGES = ["JSON", "TOML"];

/** The parts of tokei's JSON output for a file that we use. */
interface TokeiStats {
  code: number;
  comments: number;
  blanks: number;
  blobs: Record<string, TokeiStats>;
}

type TokeiOutput = Record<
  string,
  { reports: { name: string; stats: TokeiStats }[] }
>;

export interface Count {
  /** The language with the most lines, or null if there are no lines. */
  language: string | null;
  lines: number;
}

function repoUrl(repo: string): string {
  return `https://github.com/${repo}.git`;
}

export async function headCommit(repo: string): Promise<string> {
  const { stdout } = await run("git", ["ls-remote", repoUrl(repo), "HEAD"], {
    timeout: 20_000,
  });
  const [commit] = stdout.split("\t");
  if (!commit) {
    throw new Error("No commits");
  }
  return commit;
}

/** Files that .gitattributes marks as vendored or generated. */
async function excludedFiles(dir: string): Promise<Set<string>> {
  const { stdout: files } = await run("git", ["ls-files", "-z"], { cwd: dir });
  const { stdout } = await run(
    "git",
    ["check-attr", "--stdin", "-z", "linguist-vendored", "linguist-generated"],
    { cwd: dir, input: files },
  );

  const excluded = new Set<string>();
  const fields = stdout.split("\0");
  for (let i = 0; i + 2 < fields.length; i += 3) {
    const [file, , value] = fields.slice(i, i + 3);
    if (file && (value === "set" || value === "true")) {
      excluded.add(file);
    }
  }
  return excluded;
}

/**
 * All the lines in a file, including comments and blank lines. Tokei reports
 * embedded languages separately, such as Markdown in Rust doc comments.
 */
function totalLines({ code, comments, blanks, blobs }: TokeiStats): number {
  return Object.values(blobs)
    .map(totalLines)
    .reduce((total, lines) => total + lines, code + comments + blanks);
}

/**
 * The language with the most lines, including comments and blank lines, and
 * how many it has. Skips IGNORED_LANGUAGES.
 */
export async function countLines(dir: string): Promise<Count> {
  const excluded = await excludedFiles(dir);
  const { stdout } = await run("tokei", ["--files", "--output", "json", "."], {
    cwd: dir,
  });

  const totals = new Map<string, number>();
  for (const [name, { reports }] of Object.entries(
    JSON.parse(stdout) as TokeiOutput,
  )) {
    if (IGNORED_LANGUAGES.includes(name)) {
      continue;
    }
    const language = PARENT_LANGUAGES[name] ?? name;
    const lines = reports
      .filter((report) => !excluded.has(path.normalize(report.name)))
      .reduce((total, report) => total + totalLines(report.stats), 0);
    totals.set(language, (totals.get(language) ?? 0) + lines);
  }

  let largest: Count = { language: null, lines: 0 };
  for (const [language, lines] of totals) {
    if (lines > largest.lines) {
      largest = { language, lines };
    }
  }
  return largest;
}

/** Clone `repo` and measure it. */
export async function measure(repo: string): Promise<Count> {
  const dir = await mkdtemp(path.join(tmpdir(), "loc-badges-"));
  try {
    await run("git", ["clone", "--quiet", "--depth=1", repoUrl(repo), dir]);
    return await countLines(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
