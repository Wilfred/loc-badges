import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import Database from "better-sqlite3";

import { countBadge, formatCount } from "../src/badge.ts";
import {
  checkedOutCommit,
  countLines,
  mainLanguage,
  type Measurement,
} from "../src/count.ts";
import { detailsPage } from "../src/details.ts";
import { homePage } from "../src/home.ts";
import { Store } from "../src/store.ts";

/** A measurement with `code` lines of Rust. */
function rustMeasurement(hash: string, code: number): Measurement {
  return {
    commit: { hash, date: 0, message: "Message" },
    languages: [{ language: "Rust", files: 1, code, comments: 0, blanks: 0 }],
  };
}

function repoWith(t: TestContext, files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "loc-badges-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  execFileSync("git", ["init", "--quiet"], { cwd: dir });
  execFileSync("git", ["add", "."], { cwd: dir });
  return dir;
}

test("counts lines outside vendored and generated files", async (t) => {
  const dir = repoWith(t, {
    ".gitattributes":
      "vendor/** linguist-vendored\ngen.rs linguist-generated=true\n",
    "src/main.rs": "/// Doc comment\n\n// Comment\nfn main() {\n}\n",
    "vendor/lib.rs": "fn vendored() {}\n",
    "gen.rs": "fn generated() {}\n",
  });
  assert.deepEqual(await countLines(dir), [
    { language: "Rust", files: 1, code: 2, comments: 2, blanks: 1 },
  ]);
});

test("combines languages that tokei splits up", async (t) => {
  const dir = repoWith(t, {
    "a.c": "int x;\nint y;\n",
    "a.h": "extern int x;\nextern int y;\n",
    "a.py": "x = 1\ny = 2\nz = 3\n",
  });
  assert.deepEqual(await countLines(dir), [
    { language: "C", files: 2, code: 4, comments: 0, blanks: 0 },
    { language: "Python", files: 1, code: 3, comments: 0, blanks: 0 },
  ]);
});

test("counts JSON and TOML, but not as the main language", async (t) => {
  const dir = repoWith(t, {
    "a.rs": "fn main() {}\n",
    "data.json": "[\n1,\n2,\n3\n]\n",
    "Cargo.toml": "[package]\nname = 'a'\n",
  });
  const languages = await countLines(dir);
  assert.deepEqual(languages, [
    { language: "JSON", files: 1, code: 5, comments: 0, blanks: 0 },
    { language: "TOML", files: 1, code: 2, comments: 0, blanks: 0 },
    { language: "Rust", files: 1, code: 1, comments: 0, blanks: 0 },
  ]);
  assert.equal(mainLanguage(languages)?.language, "Rust");
});

test("finds no language in a repo without lines", async (t) => {
  const dir = repoWith(t, { LICENSE: "" });
  assert.deepEqual(await countLines(dir), []);
});

test("formats counts", () => {
  assert.equal(formatCount(540), "540 LOC");
  assert.equal(formatCount(18595), "19 KLOC");
  assert.equal(formatCount(999600), "1 MLOC");
  assert.equal(formatCount(1035078), "1 MLOC");
});

test("shows the count before the language", () => {
  assert.match(countBadge("Rust", 18595), /<title>19 KLOC: Rust<\/title>/);
});

test("only recounts repos with new commits", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const github = {
    headCommit: async () => "commit1",
    measure: async () => rustMeasurement("commit1", 10),
  };
  const store = new Store(":memory:", github);
  await store.update("a/b");

  github.measure = async () => rustMeasurement("commit2", 20);
  t.mock.timers.tick(48 * 60 * 60 * 1000);
  await store.updateAll();
  assert.equal(store.get("a/b")?.lines, 10);
  assert.equal(store.get("a/b")?.counted_at, 0);

  github.headCommit = async () => "commit2";
  await store.updateAll();
  assert.equal(store.get("a/b")?.lines, 20);
  assert.equal(store.get("a/b")?.commit_hash, "commit2");
  assert.equal(store.details("a/b")?.languages[0]?.code, 20);
  assert.equal(store.get("a/b")?.counted_at, 48 * 60 * 60 * 1000);
});

test("shows when each count was updated on the home page", () => {
  const page = homePage(
    ["a"],
    [
      {
        name: "a/b",
        commit_hash: "commit1",
        commit_date: 0,
        commit_message: "Message",
        language: "Rust",
        lines: 10,
        counted_at: Date.UTC(2026, 0, 2, 15, 4),
      },
    ],
  );
  assert.match(
    page,
    /Updated <time datetime="2026-01-02T15:04:00.000Z">2 Jan 2026, 15:04 UTC<\/time>/,
  );
});

test("keeps the previous count when an update fails", async (t) => {
  t.mock.method(console, "error", () => {});
  const github = {
    headCommit: async () => "commit1",
    measure: async () => rustMeasurement("commit1", 10),
  };
  const store = new Store(":memory:", github);
  await store.update("a/b");

  github.headCommit = async () => {
    throw new Error("network down");
  };
  assert.equal(await store.update("a/b"), false);
  assert.equal(store.get("a/b")?.lines, 10);
});

test("reads the commit that was counted", async (t) => {
  const dir = repoWith(t, { "a.rs": "fn main() {}\n" });
  execFileSync(
    "git",
    [
      ...["-c", "user.name=A", "-c", "user.email=a@example.com"],
      ...["-c", "commit.gpgsign=false"],
      ...["commit", "--quiet", "--message", "Subject\n\nBody"],
    ],
    {
      cwd: dir,
      env: { ...process.env, GIT_COMMITTER_DATE: "2026-01-02T15:04:00Z" },
    },
  );
  const { hash, date, message } = await checkedOutCommit(dir);
  assert.match(hash, /^[0-9a-f]{40}$/);
  assert.equal(date, Date.UTC(2026, 0, 2, 15, 4));
  assert.equal(message, "Subject\n\nBody");
});

test("shows every language and the commit on the details page", () => {
  const page = detailsPage({
    name: "a/b",
    commit_hash: "commit1",
    commit_date: Date.UTC(2026, 0, 2, 15, 4),
    commit_message: "Add <script> & more",
    language: "Rust",
    lines: 2000,
    counted_at: 0,
    languages: [
      { language: "Rust", files: 3, code: 1500, comments: 400, blanks: 100 },
      { language: "Python", files: 1, code: 500, comments: 0, blanks: 0 },
    ],
  });
  assert.match(
    page,
    /Rust<\/th><td>3<\/td><td>1,500 <small>75%<\/small><\/td><td>400 <small>20%<\/small><\/td><td>100 <small>5%<\/small><\/td><td>2,000<\/td>/,
  );
  assert.match(
    page,
    /Total<\/th><td>4<\/td><td>2,000 <small>80%<\/small><\/td><td>400 <small>16%<\/small><\/td><td>100 <small>4%<\/small><\/td><td>2,500<\/td>/,
  );
  assert.match(page, /https:\/\/github.com\/a\/b\/commit\/commit1/);
  assert.match(page, /2 Jan 2026, 15:04 UTC/);
  assert.match(page, /Add &lt;script&gt; &amp; more/);
  assert.match(page, /<a href="\/">/);
});

test("recounts repos stored by older versions", async (t) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "loc-badges-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const filename = path.join(dir, "test.db");
  const db = new Database(filename);
  db.exec(`
    CREATE TABLE repos (
      name TEXT PRIMARY KEY,
      commit_hash TEXT NOT NULL,
      language TEXT,
      lines INTEGER NOT NULL,
      counted_at INTEGER NOT NULL
    ) STRICT;
    INSERT INTO repos VALUES ('a/b', 'commit1', 'Rust', 5, 0);
  `);
  db.close();

  const github = {
    headCommit: async () => "commit1",
    measure: async () => rustMeasurement("commit1", 10),
  };
  const store = new Store(filename, github);
  assert.equal(store.get("a/b")?.lines, 5);
  assert.equal(store.details("a/b"), undefined);

  await store.updateAll();
  assert.equal(store.details("a/b")?.languages[0]?.code, 10);
  assert.equal(
    new Store(filename, github).details("a/b")?.commit_hash,
    "commit1",
  );
});
