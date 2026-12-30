const { DatabaseSync } = require("node:sqlite");

const { headCommit, measure } = require("./count");

/** Line counts for each repo, kept in SQLite. */
class Store {
  constructor(filename, github = { headCommit, measure }) {
    this.github = github;
    /** Repo name to the promise of its running update. */
    this.updates = new Map();
    this.db = new DatabaseSync(filename);
    // language is null for repos where GitHub detects none.
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS repos (
        name TEXT PRIMARY KEY,
        commit_hash TEXT NOT NULL,
        language TEXT,
        lines INTEGER NOT NULL
      ) STRICT
    `);
  }

  get(name) {
    return this.db.prepare("SELECT * FROM repos WHERE name = ?").get(name);
  }

  names() {
    return this.db
      .prepare("SELECT name FROM repos ORDER BY name")
      .all()
      .map((row) => row.name);
  }

  /**
   * Count `name` if it has new commits, adding it if it's not yet stored.
   * Resolves to false on failure, leaving any previous count in place.
   * Concurrent calls share one update.
   */
  update(name) {
    let running = this.updates.get(name);
    if (!running) {
      running = this.#count(name)
        .then(
          () => true,
          (error) => {
            console.error(`${name}: ${error.message}`);
            return false;
          },
        )
        .finally(() => this.updates.delete(name));
      this.updates.set(name, running);
    }
    return running;
  }

  /** Update every stored repo, one at a time to limit load. */
  async updateAll() {
    for (const name of this.names()) {
      await this.update(name);
    }
  }

  async #count(name) {
    const commit = await this.github.headCommit(name);
    if (this.get(name)?.commit_hash === commit) {
      return;
    }
    const { language, lines } = await this.github.measure(name);
    this.db
      .prepare("INSERT OR REPLACE INTO repos VALUES (?, ?, ?, ?)")
      .run(name, commit, language, lines);
    console.log(`${name}: ${lines} lines of ${language}`);
  }
}

module.exports = { Store };
