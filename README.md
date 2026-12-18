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

## Free agent alerts

`.github/workflows/moves-alert.yml` runs every hour and sends a phone notification when there's a new green move on the Team HQ dashboard's Moves tab: a free agent you can add right now who projects more rest-of-season points (FantasyPros) than one of your players at his position, or who would make your best lineup this week, without the two projections disagreeing. It checks every ESPN league on the account behind `SWID`.

Setup:

1. Install the **ntfy** app on your phone and subscribe to a topic name that's hard to guess (anyone who knows it can read the alerts).
2. Add that topic name as a repository secret called `NTFY_TOPIC` (Settings → Secrets and variables → Actions). It also uses the `ESPN_S2` and `SWID` secrets above.
3. Run it once from the Actions tab (Free agent alerts → Run workflow). With "Also send a test notification" ticked (the default), your phone gets a test alert with the current number of green moves. Scheduled runs only notify when there's a new green move, so a quiet phone usually just means there's nothing to pick up.

Each move is sent once while it lasts. Because this repo is public, the log only shows how many moves were found, not who they are.

## Team HQ (hosted)

`team/` is the Team HQ dashboard (start/sit, waivers, moves, rankings) as a static page, served by
GitHub Pages at `<your Pages site>/team/`. The **Refresh Team HQ data** workflow rebuilds
`team/data/snapshot.json` every 3 hours from ESPN (secrets `ESPN_S2`, `SWID`) and FantasyPros; run it
from the Actions tab for fresh data. The cookies are never written to the page or the snapshot.
