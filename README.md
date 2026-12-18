# Radke Squad Leaderboard

Family fantasy football leaderboard for the Radke Squad ESPN league: all-time standings, champions, league records, and a page for each season.

It's a static site (`index.html` + `data.js`), so you can open `index.html` locally or serve it with GitHub Pages.

## Auto-refresh

`.github/workflows/refresh.yml` runs every day at 7 AM Eastern (and on demand from the Actions tab). It runs `scripts/refresh.mjs`, which pulls every season from ESPN and rewrites `data.js`, committing only when something changed.

Because the league is private, the workflow needs two repository secrets (Settings → Secrets and variables → Actions):

- `ESPN_S2`: the `espn_s2` cookie from a signed-in espn.com session
- `SWID`: the `SWID` cookie, including the curly braces

These cookies expire after roughly a year. When the workflow starts failing with HTTP 401, replace them.

To refresh locally: `ESPN_S2=... SWID=... node scripts/refresh.mjs`

Colter's personal dashboard and free agent alerts live in the separate `team-hq` repo.
