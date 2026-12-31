# Lines of Code Badges

![Lines of code](https://loc.wilfred.me.uk/Wilfred/loc-badges.svg)

A simple web service for badges showing LOC metrics.

```markdown
![Lines of code](https://loc.wilfred.me.uk/Wilfred/difftastic.svg)
```

The badge shows the repository's lines of code (LOC), including comments and
blank lines, in its most common language, as measured by
[tokei](https://github.com/XAMPPRocky/tokei). JSON, TOML and files marked
`linguist-vendored` or `linguist-generated` in `.gitattributes` are not counted.

Anyone can view the counts, but only the `ADMIN` user can add repositories, by logging
in with GitHub on the home page. Counts are stored in SQLite along with the commit
that was measured. Repositories are checked hourly, and recounted if their HEAD
commit has changed. The home page shows when each count was last updated.

## Running

Requires Node 22.18 or later, git and [tokei](https://github.com/XAMPPRocky/tokei).

```sh
npm install
npm start
```

| Variable               | Default         | Purpose                               |
| ---------------------- | --------------- | ------------------------------------- |
| `PORT`                 | `3000`          | Port to listen on                     |
| `ADMIN`                | `Wilfred`       | GitHub user who can add repositories  |
| `GITHUB_CLIENT_ID`     |                 | Client ID of the GitHub OAuth app     |
| `GITHUB_CLIENT_SECRET` |                 | Client secret of the GitHub OAuth app |
| `SESSION_SECRET`       | Random          | Key for signing session cookies       |
| `DATABASE`             | `loc-badges.db` | Path of the SQLite database           |

To enable logging in, [create a GitHub OAuth app](https://github.com/settings/applications/new)
with the callback URL `https://YOUR_HOST/login/callback`, then set its client ID and
secret. If the server is behind a proxy that handles HTTPS, the proxy should set
`X-Forwarded-Proto`. Without a `SESSION_SECRET`, restarting the server logs you out.

With Docker, which includes git and tokei:

```sh
docker run -p 3000:3000 -v loc-badges:/app/data \
  -e GITHUB_CLIENT_ID -e GITHUB_CLIENT_SECRET -e SESSION_SECRET \
  ghcr.io/wilfred/loc-badges
```
