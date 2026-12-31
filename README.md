# Lines of Code Badges

![Lines of code](https://loc.wilfred.me.uk/Wilfred/loc-badges.svg)

A simple web service for badges showing LOC metrics.

```markdown
![Lines of code](https://loc.wilfred.me.uk/Wilfred/difftastic.svg)
```

The badge shows the repository's lines of code (LOC), including comments and
blank lines, in its primary language, as detected by GitHub. Files marked
`linguist-vendored` or `linguist-generated` in `.gitattributes` are not counted.

A repository is counted when its badge is first requested. Counts are stored in
SQLite, and repositories with new commits are recounted hourly. Every repository is
recounted daily, because GitHub can be slow to detect a language change.

## Running

Requires Node 22.18 or later, git and [tokei](https://github.com/XAMPPRocky/tokei).

```sh
npm install
npm start
```

| Variable       | Default         | Purpose                                      |
| -------------- | --------------- | -------------------------------------------- |
| `PORT`         | `3000`          | Port to listen on                            |
| `OWNERS`       | `Wilfred`       | Comma-separated GitHub accounts to serve     |
| `DATABASE`     | `loc-badges.db` | Path of the SQLite database                  |
| `GITHUB_TOKEN` |                 | Optional, for a higher GitHub API rate limit |

With Docker, which includes git and tokei:

```sh
docker run -p 3000:3000 -v loc-badges:/app/data ghcr.io/wilfred/loc-badges
```
