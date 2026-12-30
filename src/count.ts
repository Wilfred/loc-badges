import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// Ignore the host's git config, so its credentials can't expose private repos.
const GIT_ENV = {
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_TERMINAL_PROMPT: "0",
};

// Languages that GitHub treats as one but tokei splits up.
const TOKEI_NAMES: Record<string, string[]> = {
  C: ["C", "C Header"],
  "C++": ["C++", "C++ Header", "C++ Module"],
  JavaScript: ["JavaScript", "JSX"],
  Shell: ["Shell", "BASH", "Zsh"],
  TypeScript: ["TypeScript", "TSX"],
};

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
  /** The primary language, or null if GitHub detects none. */
  language: string | null;
  lines: number;
}

async function run(
  command: string,
  args: string[],
  {
    input = "",
    ...options
  }: { input?: string; cwd?: string; timeout?: number } = {},
): Promise<string> {
  const promise = execFileAsync(command, args, {
    env: GIT_ENV,
    maxBuffer: 256 * 1024 * 1024,
    timeout: 120_000,
    ...options,
  });
  // A process that exits early closes its stdin; its exit code reports why.
  promise.child.stdin?.on("error", () => {});
  promise.child.stdin?.end(input);
  return (await promise).stdout;
}

function repoUrl(repo: string): string {
  return `https://github.com/${repo}.git`;
}

export async function headCommit(repo: string): Promise<string> {
  const output = await run("git", ["ls-remote", repoUrl(repo), "HEAD"], {
    timeout: 20_000,
  });
  const [commit] = output.split("\t");
  if (!commit) {
    throw new Error("No commits");
  }
  return commit;
}

async function primaryLanguage(repo: string): Promise<string | null> {
  const headers: Record<string, string> = { "User-Agent": "loc-badges" };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const response = await fetch(`https://api.github.com/repos/${repo}`, {
    headers,
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new Error(`GitHub API returned ${response.status} for ${repo}`);
  }
  const { language } = (await response.json()) as { language: string | null };
  return language;
}

/** Files that .gitattributes excludes from GitHub's language statistics. */
async function excludedFiles(dir: string): Promise<Set<string>> {
  const files = await run("git", ["ls-files", "-z"], { cwd: dir });
  const output = await run(
    "git",
    ["check-attr", "--stdin", "-z", "linguist-vendored", "linguist-generated"],
    { cwd: dir, input: files },
  );

  const excluded = new Set<string>();
  const fields = output.split("\0");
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

/** Lines in `language` files, including comments and blank lines. */
export async function countLines(
  dir: string,
  language: string,
): Promise<number> {
  const excluded = await excludedFiles(dir);
  const output = await run("tokei", ["--files", "--output", "json", "."], {
    cwd: dir,
  });

  const names = (TOKEI_NAMES[language] ?? [language]).map((name) =>
    name.toLowerCase(),
  );
  const reports = Object.entries(JSON.parse(output) as TokeiOutput)
    .filter(([name]) => names.includes(name.toLowerCase()))
    .flatMap(([, stats]) => stats.reports);
  if (reports.length === 0) {
    throw new Error(`tokei found no ${language} files`);
  }

  return reports
    .filter((report) => !excluded.has(path.normalize(report.name)))
    .reduce((total, report) => total + totalLines(report.stats), 0);
}

/** Clone `repo` and measure it. */
export async function measure(repo: string): Promise<Count> {
  const language = await primaryLanguage(repo);
  if (!language) {
    return { language: null, lines: 0 };
  }

  const dir = await mkdtemp(path.join(tmpdir(), "loc-badges-"));
  try {
    await run("git", ["clone", "--quiet", "--depth=1", repoUrl(repo), dir]);
    return { language, lines: await countLines(dir, language) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
