import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

import cookieSession from "cookie-session";
import express, { type Express, type Request } from "express";

import type { Auth } from "./auth.ts";
import { countBadge, statusBadge } from "./badge.ts";
import { homePage } from "./home.ts";
import type { Store } from "./store.ts";

// Proxies give up on slow responses, so answer before they do.
const MAX_WAIT_MS = 3000;
const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

interface Options {
  store: Store;
  /** The GitHub user who can add repos. */
  admin: string;
  /** Undefined if logging in isn't configured. */
  auth: Auth | undefined;
  sessionSecret: string;
}

export function createApp(options: Options): Express {
  const { store, admin, auth, sessionSecret } = options;

  function isAdmin(username: unknown): boolean {
    return (
      typeof username === "string" &&
      username.toLowerCase() === admin.toLowerCase()
    );
  }

  function repoName(
    request: Request<{ owner: string; name: string }>,
  ): string | undefined {
    const owner = request.params.owner.toLowerCase();
    const name = request.params.name.toLowerCase();
    const valid =
      /^[a-z0-9_-]+$/.test(owner) && /^(?!\.{1,2}$)[a-z0-9._-]+$/.test(name);
    return valid ? `${owner}/${name}` : undefined;
  }

  const app = express();
  app.disable("x-powered-by");
  // Use X-Forwarded-Proto to decide whether cookies are marked as secure.
  app.set("trust proxy", true);

  app.get("/:owner/:name.svg", (request, response, next) => {
    const name = repoName(request);
    const repo = name && store.get(name);
    if (repo) {
      const svg = repo.language
        ? countBadge(repo.language, repo.lines)
        : statusBadge("none");
      response
        .type("svg")
        .set("Cache-Control", "public, max-age=3600")
        .send(svg);
    } else if (name && store.isUpdating(name)) {
      response
        .type("svg")
        .set("Cache-Control", "no-cache")
        .send(statusBadge("counting…"));
    } else {
      next();
    }
  });

  app.use(
    cookieSession({
      secret: sessionSecret,
      maxAge: SESSION_MAX_AGE_MS,
      // Lax, not strict, so the cookie is sent when GitHub redirects back.
      sameSite: "lax",
    }),
  );

  app.get("/", (request, response) => {
    const username: unknown = request.session?.username;
    response.set("Cache-Control", "private, no-cache").send(
      homePage({
        repos: store.all(),
        canLogIn: auth !== undefined,
        isAdmin: isAdmin(username),
      }),
    );
  });

  if (auth) {
    app.get("/login", (request, response) => {
      const state = randomBytes(32).toString("base64url");
      request.session = { state };
      response.set("Cache-Control", "no-store").redirect(auth.loginUrl(state));
    });

    app.get("/login/callback", async (request, response) => {
      const { code, state } = request.query;
      const expectedState: unknown = request.session?.state;
      request.session = null;
      response.set("Cache-Control", "no-store").type("text");

      if (
        typeof code !== "string" ||
        typeof expectedState !== "string" ||
        state !== expectedState
      ) {
        response.status(400).send("Login failed. Try again at /login\n");
        return;
      }

      let username;
      try {
        username = await auth.username(code);
      } catch (error) {
        console.error(
          "Login failed:",
          error instanceof Error ? error.message : error,
        );
        response.status(502).send("Login failed. Try again at /login\n");
        return;
      }
      if (!isAdmin(username)) {
        response.status(403).send(`Only ${admin} can log in.\n`);
        return;
      }
      request.session = { username };
      response.redirect("/");
    });
  }

  app.post("/logout", (request, response) => {
    request.session = null;
    response.redirect(303, "/");
  });

  // Browsers don't let other sites send PUT requests, which prevents CSRF.
  app.put("/:owner/:name", async (request, response) => {
    response.type("text");
    if (!isAdmin(request.session?.username)) {
      response.status(403).send(`Only ${admin} can add repositories.\n`);
      return;
    }
    const name = repoName(request);
    if (!name) {
      response.status(400).send("Invalid repository name.\n");
      return;
    }

    const succeeded = await Promise.race([
      store.update(name),
      sleep(MAX_WAIT_MS, undefined, { ref: false }),
    ]);
    if (succeeded === undefined) {
      response.status(202).send(`Counting ${name}.\n`);
    } else if (succeeded) {
      response.send(`Added ${name}.\n`);
    } else {
      response.status(502).send(`Could not count ${name}.\n`);
    }
  });

  app.use((_request, response) => {
    response
      .status(404)
      .type("text")
      .send("Not found. Badges are at /OWNER/REPO.svg\n");
  });

  return app;
}
