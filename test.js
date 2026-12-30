const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { formatCount, renderBadge } = require("./badge");
const { countLines } = require("./count");
const { Store } = require("./store");

function repoWith(t, files) {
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
  assert.equal(await countLines(dir, "Rust"), 5);
});

test("combines languages that tokei splits up", async (t) => {
  const dir = repoWith(t, { "a.c": "int x;\n", "a.h": "extern int x;\n" });
  assert.equal(await countLines(dir, "C"), 2);
});

test("rejects a language that tokei doesn't find", async (t) => {
  const dir = repoWith(t, { "a.c": "int x;\n" });
  await assert.rejects(countLines(dir, "Rust"), /no Rust files/);
});

test("formats counts", () => {
  assert.equal(formatCount(540), "540");
  assert.equal(formatCount(18595), "18.6k");
  assert.equal(formatCount(1035078), "1.04M");
});

test("escapes badge text", () => {
  assert.ok(renderBadge("<a>", "&").includes("&lt;a&gt;: &amp;"));
});

test("only recounts repos with new commits", async () => {
  const github = {
    headCommit: async () => "commit1",
    measure: async () => ({ language: "Rust", lines: 10 }),
  };
  const store = new Store(":memory:", github);
  await store.update("a/b");

  github.measure = async () => ({ language: "Rust", lines: 20 });
  await store.updateAll();
  assert.equal(store.get("a/b").lines, 10);

  github.headCommit = async () => "commit2";
  await store.updateAll();
  assert.equal(store.get("a/b").lines, 20);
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
  assert.equal(store.get("a/b").lines, 10);
});
