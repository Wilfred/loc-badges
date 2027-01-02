# Lines of Code Badges

[![Lines of code](https://loc.wilfred.me.uk/Wilfred/loc-badges.svg)](https://loc.wilfred.me.uk/Wilfred/loc-badges)

A simple web service for badges showing LOC metrics.

```markdown
[![Lines of code](https://loc.wilfred.me.uk/Wilfred/difftastic.svg)](https://loc.wilfred.me.uk/Wilfred/difftastic)
```

The badge shows the repository's lines of code (LOC), including comments and
blank lines, in its most common language, as measured by
[tokei](https://github.com/XAMPPRocky/tokei). JSON and TOML are never chosen as the
most common language. Files marked `linguist-vendored` or `linguist-generated` in
`.gitattributes` are not counted.

The badge links to a page showing the code, comment and blank lines in every
language, and the commit that was measured.

A repository is counted when its badge or page is first requested. Counts are stored in
SQLite along with the commit that was measured. Repositories are checked hourly, and
recounted if their HEAD commit has changed. The home page shows when each count was
last updated.

## Running

Requires Node 22.18 or later, git and [tokei](https://github.com/XAMPPRocky/tokei).

```sh
npm install
npm start
```

| Variable   | Default         | Purpose                                  |
| ---------- | --------------- | ---------------------------------------- |
| `PORT`     | `3000`          | Port to listen on                        |
| `OWNERS`   | `Wilfred`       | Comma-separated GitHub accounts to serve |
| `DATABASE` | `loc-badges.db` | Path of the SQLite database              |

With Docker, which includes git and tokei:

```sh
docker run -p 3000:3000 -v loc-badges:/app/data ghcr.io/wilfred/loc-badges
```
