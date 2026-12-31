import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";

import { countBadge, formatCount } from "../src/badge.ts";
import { countLines } from "../src/count.ts";
import { homePage } from "../src/home.ts";
import { Store } from "../src/store.ts";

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
    "data.json": "[\n1,\n2,\n3\n]\n",
  });
  assert.deepEqual(await countLines(dir), { language: "Rust", lines: 5 });
});

test("combines languages that tokei splits up", async (t) => {
  const dir = repoWith(t, {
    "a.c": "int x;\nint y;\n",
    "a.h": "extern int x;\nextern int y;\n",
    "a.py": "x = 1\ny = 2\nz = 3\n",
  });
  assert.deepEqual(await countLines(dir), { language: "C", lines: 4 });
});

test("ignores JSON and TOML", async (t) => {
  const dir = repoWith(t, {
    "a.rs": "fn main() {}\n",
    "data.json": "[\n1,\n2,\n3\n]\n",
    "Cargo.toml": "[package]\nname = 'a'\n",
  });
  assert.deepEqual(await countLines(dir), { language: "Rust", lines: 1 });
});

test("finds no language in a repo without lines", async (t) => {
  const dir = repoWith(t, { LICENSE: "" });
  assert.deepEqual(await countLines(dir), { language: null, lines: 0 });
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
    measure: async () => ({ language: "Rust", lines: 10 }),
  };
  const store = new Store(":memory:", github);
  await store.update("a/b");

  github.measure = async () => ({ language: "Rust", lines: 20 });
  t.mock.timers.tick(48 * 60 * 60 * 1000);
  await store.updateAll();
  assert.equal(store.get("a/b")?.lines, 10);
  assert.equal(store.get("a/b")?.counted_at, 0);

  github.headCommit = async () => "commit2";
  await store.updateAll();
  assert.equal(store.get("a/b")?.lines, 20);
  assert.equal(store.get("a/b")?.commit_hash, "commit2");
  assert.equal(store.get("a/b")?.counted_at, 48 * 60 * 60 * 1000);
});

test("shows when each count was updated on the home page", () => {
  const page = homePage(
    ["a"],
    [
      {
        name: "a/b",
        commit_hash: "commit1",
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
    measure: async () => ({ language: "Rust", lines: 10 }),
  };
  const store = new Store(":memory:", github);
  await store.update("a/b");

  github.headCommit = async () => {
    throw new Error("network down");
  };
  assert.equal(await store.update("a/b"), false);
  assert.equal(store.get("a/b")?.lines, 10);
});
