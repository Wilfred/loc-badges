import Database from "better-sqlite3";

import {
  headCommit,
  type LanguageCount,
  mainLanguage,
  measure,
  type Measurement,
  totalLines,
} from "./count.ts";

interface GitHub {
  headCommit(name: string): Promise<string>;
  measure(name: string): Promise<Measurement>;
}

export interface Repo {
  name: string;
  /** The main language, or null if there isn't one. */
  language: string | null;
  /** How many lines `language` has. */
  lines: number;
  /** The commit that was counted. */
  commit_hash: string;
  /** Milliseconds since the epoch. */
  commit_date: number;
  commit_message: string;
  /** Milliseconds since the epoch. */
  counted_at: number;
}

export interface RepoDetails extends Repo {
  /** Sorted by total lines, largest first. */
  languages: LanguageCount[];
}

/** Line counts for each repo, kept in SQLite. */
export class Store {
  private readonly github: GitHub;
  private readonly db: Database.Database;
  /** Repo name to the promise of its running update. */
  private readonly updates = new Map<string, Promise<boolean>>();

  constructor(filename: string, github: GitHub = { headCommit, measure }) {
    this.github = github;
    this.db = new Database(filename);
    // language is null for repos with no lines to count.
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS repos (
        name TEXT PRIMARY KEY,
        commit_hash TEXT NOT NULL,
        language TEXT,
        lines INTEGER NOT NULL,
        counted_at INTEGER NOT NULL
      ) STRICT
    `);
    this.migrate();
  }

  /** Add the data that databases created by older versions don't have. */
  private migrate(): void {
    if (this.db.pragma("user_version", { simple: true }) !== 0) {
      return;
    }
    // Clearing commit_hash makes the next update recount the repo. Its badge
    // keeps the previous count until then.
    this.db.transaction(() => {
      this.db.exec(`
        ALTER TABLE repos ADD COLUMN commit_date INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE repos ADD COLUMN commit_message TEXT NOT NULL DEFAULT '';
        UPDATE repos SET commit_hash = '';
        CREATE TABLE languages (
          repo TEXT NOT NULL,
          language TEXT NOT NULL,
          files INTEGER NOT NULL,
          code INTEGER NOT NULL,
          comments INTEGER NOT NULL,
          blanks INTEGER NOT NULL,
          PRIMARY KEY (repo, language)
        ) STRICT;
        PRAGMA user_version = 1;
      `);
    })();
  }

  get(name: string): Repo | undefined {
    return this.db.prepare("SELECT * FROM repos WHERE name = ?").get(name) as
      Repo | undefined;
  }

  /**
   * `name` with its count for each language. Undefined if it was last counted
   * by a version that didn't store these.
   */
  details(name: string): RepoDetails | undefined {
    const repo = this.get(name);
    if (!repo?.commit_hash) {
      return undefined;
    }
    const languages = this.db
      .prepare(
        `SELECT language, files, code, comments, blanks FROM languages
        WHERE repo = ? ORDER BY code + comments + blanks DESC, language`,
      )
      .all(name) as LanguageCount[];
    return { ...repo, languages };
  }

  /** Every stored repo, sorted by name. */
  all(): Repo[] {
    return this.db.prepare("SELECT * FROM repos ORDER BY name").all() as Repo[];
  }

  /**
   * Count `name` if its HEAD commit has changed, adding it if it's not yet
   * stored.
   * Resolves to false on failure, leaving any previous count in place.
   * Concurrent calls share one update.
   */
  update(name: string): Promise<boolean> {
    let running = this.updates.get(name);
    if (!running) {
      running = this.count(name)
        .then(
          () => true,
          (error: unknown) => {
            const message =
              error instanceof Error ? error.message : String(error);
            console.error(`${name}: ${message}`);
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
    for (const { name } of this.all()) {
      await this.update(name);
    }
  }

  private async count(name: string): Promise<void> {
    const head = await this.github.headCommit(name);
    if (this.get(name)?.commit_hash === head) {
      return;
    }
    const { commit, languages } = await this.github.measure(name);
    const main = mainLanguage(languages);
    const language = main?.language ?? null;
    const lines = main ? totalLines(main) : 0;

    this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO repos
          (name, commit_hash, commit_date, commit_message, language, lines, counted_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          name,
          commit.hash,
          commit.date,
          commit.message,
          language,
          lines,
          Date.now(),
        );
      this.db.prepare("DELETE FROM languages WHERE repo = ?").run(name);
      const insert = this.db.prepare(
        `INSERT INTO languages (repo, language, files, code, comments, blanks)
        VALUES (@repo, @language, @files, @code, @comments, @blanks)`,
      );
      for (const count of languages) {
        insert.run({ repo: name, ...count });
      }
    })();
    console.log(`${name}: ${lines} lines of ${language ?? "unknown language"}`);
  }
}
