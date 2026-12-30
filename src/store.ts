import { DatabaseSync } from "node:sqlite";

import { type Count, headCommit, measure } from "./count.ts";

interface GitHub {
  headCommit(name: string): Promise<string>;
  measure(name: string): Promise<Count>;
}

interface Repo extends Count {
  name: string;
  commit_hash: string;
}

/** Line counts for each repo, kept in SQLite. */
export class Store {
  private readonly github: GitHub;
  private readonly db: DatabaseSync;
  /** Repo name to the promise of its running update. */
  private readonly updates = new Map<string, Promise<boolean>>();

  constructor(filename: string, github: GitHub = { headCommit, measure }) {
    this.github = github;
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

  get(name: string): Repo | undefined {
    return this.db.prepare("SELECT * FROM repos WHERE name = ?").get(name) as
      Repo | undefined;
  }

  names(): string[] {
    const rows = this.db
      .prepare("SELECT name FROM repos ORDER BY name")
      .all() as { name: string }[];
    return rows.map((row) => row.name);
  }

  /**
   * Count `name` if it has new commits, adding it if it's not yet stored.
   * Resolves to false on failure, leaving any previous count in place.
   * Concurrent calls share one update.
   */
  update(name: string): Promise<boolean> {
    let running = this.updates.get(name);
    if (!running) {
      running = this.count(name)
        .then(
          () => true,
          (error: Error) => {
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
  async updateAll(): Promise<void> {
    for (const name of this.names()) {
      await this.update(name);
    }
  }

  private async count(name: string): Promise<void> {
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
