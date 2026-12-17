// Pulls every season of the ESPN league and rewrites data.js.
// Needs ESPN_S2 and SWID (cookies from a signed-in ESPN session) because the league is private.
// Usage: ESPN_S2=... SWID=... node scripts/refresh.mjs
import { writeFileSync, readFileSync, existsSync } from "node:fs";

const LEAGUE_ID = process.env.LEAGUE_ID || "1731362252";
const { ESPN_S2, SWID } = process.env;
if (!ESPN_S2 || !SWID) { console.error("Set ESPN_S2 and SWID."); process.exit(1); }

const base = (y) => `https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/${y}/segments/0/leagues/${LEAGUE_ID}`;
async function get(year) {
  const url = `${base(year)}?view=mTeam&view=mMatchupScore&view=mSettings&view=mStandings`;
  const r = await fetch(url, { headers: { Cookie: `espn_s2=${ESPN_S2}; SWID=${SWID}` } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`ESPN ${year}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

// Points each player scored while in a team's starting lineup (bench = 20, IR = 21), across every week played.
const POS = { 1: "QB", 2: "RB", 3: "WR", 4: "TE", 5: "K", 16: "D/ST" };
async function starterPoints(year, lastPeriod) {
  const players = {}; // pid -> [name, position]
  const byTeam = {}; // teamId -> { pid: [points, starts] }
  for (let sp = 1; sp <= lastPeriod; sp++) {
    const r = await fetch(`${base(year)}?view=mBoxscore&scoringPeriodId=${sp}`, { headers: { Cookie: `espn_s2=${ESPN_S2}; SWID=${SWID}` } });
    if (!r.ok) throw new Error(`ESPN ${year} week ${sp}: HTTP ${r.status}`);
    const j = await r.json();
    for (const m of j.schedule || []) {
      for (const side of [m.home, m.away]) {
        const entries = side?.rosterForCurrentScoringPeriod?.entries;
        if (!entries) continue;
        const team = (byTeam[side.teamId] ||= {});
        for (const e of entries) {
          if (e.lineupSlotId === 20 || e.lineupSlotId === 21) continue;
          const pl = e.playerPoolEntry?.player;
          if (!pl) continue;
          players[e.playerId] = [pl.fullName, POS[pl.defaultPositionId] || ""];
          const rec = (team[e.playerId] ||= [0, 0]);
          rec[0] += e.playerPoolEntry.appliedStatTotal || 0;
          rec[1] += 1;
        }
      }
    }
  }
  const starters = {};
  for (const [tid, map] of Object.entries(byTeam)) {
    starters[tid] = Object.entries(map)
      .map(([pid, [pts, n]]) => [Number(pid), Math.round(pts * 100) / 100, n])
      .sort((a, b) => b[1] - a[1]);
  }
  return { players, starters };
}

export function transform(j) {
  const names = {};
  for (const m of j.members || []) names[m.id] = `${m.firstName || ""} ${m.lastName || ""}`.trim() || m.displayName;
  const teams = j.teams.map((t) => {
    const o = t.record?.overall || {};
    return {
      id: t.id,
      name: (t.name || `${t.location || ""} ${t.nickname || ""}`).trim(),
      owner: t.primaryOwner ? names[t.primaryOwner] || null : null,
      w: o.wins || 0, l: o.losses || 0, t: o.ties || 0,
      pf: Math.round((o.pointsFor || 0) * 100) / 100,
      pa: Math.round((o.pointsAgainst || 0) * 100) / 100,
      seed: t.playoffSeed || 0,
      finalRank: t.rankCalculatedFinal || 0,
    };
  });
  const pts = (side, m) => (m.winner === "UNDECIDED" ? null : Math.round(side.totalPoints * 100) / 100);
  const matchups = (j.schedule || []).map((m) => [
    m.matchupPeriodId,
    m.home.teamId, pts(m.home, m),
    m.away ? m.away.teamId : null, m.away ? pts(m.away, m) : null,
  ]);
  return {
    year: j.seasonId,
    regSeasonWeeks: j.settings.scheduleSettings.matchupPeriodCount,
    playoffTeams: j.settings.scheduleSettings.playoffTeamCount,
    // NFL weeks in each matchup period, only where a matchup spans more than one week (e.g. 2-week playoff rounds)
    weeksPerPeriod: Object.fromEntries(Object.entries(j.settings.scheduleSettings.matchupPeriods || {})
      .filter(([, wks]) => wks.length > 1).map(([mp, wks]) => [mp, wks.length])),
    complete: teams.some((t) => t.finalRank > 0),
    teams,
    matchups,
  };
}

async function main() {
  let year = Number(process.env.SEASON) || new Date().getUTCFullYear();
  let latest = await get(year);
  if (!latest) { year -= 1; latest = await get(year); }
  if (!latest) throw new Error("Could not find the league for this year or last year.");
  const years = [...(latest.status?.previousSeasons || []), year].sort();
  const seasons = [];
  const players = {};
  for (const y of years) {
    const j = y === year ? latest : await get(y);
    if (!j) continue;
    const season = transform(j);
    const last = Math.min(j.status?.latestScoringPeriod || j.scoringPeriodId || 1, j.status?.finalScoringPeriod || 18);
    const sp = await starterPoints(y, last);
    Object.assign(players, sp.players);
    // starters: [playerId, points while starting, games started], best first
    for (const t of season.teams) t.starters = sp.starters[t.id] || [];
    seasons.push(season);
  }
  const today = new Date().toISOString().slice(0, 10);
  const body = { league: latest.settings.name, leagueId: Number(LEAGUE_ID), players, seasons };
  // Only bump the date when the data actually changed, so unchanged runs don't commit.
  const prev = existsSync("data.js") ? readFileSync("data.js", "utf8") : "";
  const prevBody = prev.match(/\/\*BODY\*\/([\s\S]*)\/\*END\*\//)?.[1];
  const bodyJson = JSON.stringify(body);
  const updated = prevBody === bodyJson ? (prev.match(/updated: "([^"]+)"/)?.[1] || today) : today;
  const out = `// Generated by scripts/refresh.mjs from ESPN. Do not edit by hand.
// matchups: [matchupPeriod, homeTeamId, homePoints, awayTeamId|null, awayPoints|null]
window.LEAGUE_DATA = Object.assign({ updated: "${updated}" }, /*BODY*/${bodyJson}/*END*/);
`;
  writeFileSync("data.js", out);
  console.log(`Wrote ${seasons.length} seasons (${years.join(", ")}). Updated: ${updated}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
