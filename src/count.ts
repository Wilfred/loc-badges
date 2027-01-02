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

// Never a repo's main language. Usually data or config, and often generated,
// such as package-lock.json.
const DATA_LANGUAGES = ["JSON", "TOML"];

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

export interface LanguageCount {
  language: string;
  files: number;
  code: number;
  comments: number;
  blanks: number;
}

export interface Commit {
  hash: string;
  /** Milliseconds since the epoch. */
  date: number;
  message: string;
}

export interface Measurement {
  commit: Commit;
  /** Sorted by total lines, largest first. */
  languages: LanguageCount[];
}

type LineCounts = Pick<LanguageCount, "code" | "comments" | "blanks">;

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

/** All the lines, including comments and blank lines. */
export function totalLines({ code, comments, blanks }: LineCounts): number {
  return code + comments + blanks;
}

/**
 * Add the lines in a file to `count`. Tokei reports embedded languages
 * separately, such as Markdown in Rust doc comments.
 */
function addLines(count: LineCounts, stats: TokeiStats): void {
  count.code += stats.code;
  count.comments += stats.comments;
  count.blanks += stats.blanks;
  for (const blob of Object.values(stats.blobs)) {
    addLines(count, blob);
  }
}

/** Count each language that has any lines, largest first. */
export async function countLines(dir: string): Promise<LanguageCount[]> {
  const excluded = await excludedFiles(dir);
  const { stdout } = await run("tokei", ["--files", "--output", "json", "."], {
    cwd: dir,
  });

  const counts = new Map<string, LanguageCount>();
  for (const [name, { reports }] of Object.entries(
    JSON.parse(stdout) as TokeiOutput,
  )) {
    const language = PARENT_LANGUAGES[name] ?? name;
    const count = counts.get(language) ?? {
      language,
      files: 0,
      code: 0,
      comments: 0,
      blanks: 0,
    };
    counts.set(language, count);
    for (const report of reports) {
      if (!excluded.has(path.normalize(report.name))) {
        count.files += 1;
        addLines(count, report.stats);
      }
    }
  }

  return [...counts.values()]
    .filter((count) => totalLines(count) > 0)
    .sort((a, b) => totalLines(b) - totalLines(a));
}

/**
 * The language to show on the badge: the one with the most lines, skipping
 * DATA_LANGUAGES. `languages` must be sorted, largest first.
 */
export function mainLanguage(
  languages: LanguageCount[],
): LanguageCount | undefined {
  return languages.find(({ language }) => !DATA_LANGUAGES.includes(language));
}

/** The commit that is checked out in `dir`. */
export async function checkedOutCommit(dir: string): Promise<Commit> {
  const { stdout } = await run(
    "git",
    ["log", "-1", "--format=%H%x00%ct%x00%B"],
    { cwd: dir },
  );
  const [hash = "", seconds, message = ""] = stdout.split("\0");
  return { hash, date: Number(seconds) * 1000, message: message.trim() };
}

/** Clone `repo` and measure it. */
export async function measure(repo: string): Promise<Measurement> {
  const dir = await mkdtemp(path.join(tmpdir(), "loc-badges-"));
  try {
    await run("git", ["clone", "--quiet", "--depth=1", repoUrl(repo), dir]);
    return {
      commit: await checkedOutCommit(dir),
      languages: await countLines(dir),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
