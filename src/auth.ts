import { OAuthApp } from "@octokit/oauth-app";

/** Logs users in with GitHub. */
export interface Auth {
  /** The GitHub page where users log in. */
  loginUrl(state: string): string;
  /** The username of whoever GitHub issued `code` to. */
  username(code: string): Promise<string>;
}

export function githubAuth(clientId: string, clientSecret: string): Auth {
  const app = new OAuthApp({
    clientType: "oauth-app",
    clientId,
    clientSecret,
  });
  return {
    loginUrl: (state) =>
      app.getWebFlowAuthorizationUrl({ state, allowSignup: false }).url,
    username: async (code) => {
      const octokit = await app.getUserOctokit({ code });
      const { data } = await octokit.request("GET /user");
      return data.login;
    },
  };
}
