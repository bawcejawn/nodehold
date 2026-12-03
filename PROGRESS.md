# PROGRESS.md — Nodehold

Log only. Claude Code appends a short entry after each completed task.

Format:

```
## YYYY-MM-DD — T1.1
What changed:
Check: pass / fail
Commit:
```

## 2026-12-01 — Phase 1 (T1.1–T1.11)
What changed: Vite + React + TS app, Hono Worker, D1 `nodehold` schema (every table and index in section 8.1), pure integer game math in `src/game/`, signed httpOnly guest session, `/api/health` and `/api/me` (tick on read, no write), feature flags (all four off), `npm run check`, Windows README, app chrome with Play free, top bar and bottom nav. Also optional Koinos wallet sign-in (Kondor signs a message; the server checks the signature; no keys handled) so a base can be saved to a wallet, as Carl asked.
Check: pass
Commit: d0ad07c … 9437111

## 2026-12-01 — Phase 2 (T2.1–T2.6)
What changed: new players start with 200 Core, 100 Pulse, level 1 buildings, 24-hour newbie shield, placed in a nursery sector 2–4 tiles from others and never next to Node Core 4+. Six house bases per nursery sector (hidden from boards) so there is always something to scout. Core and Pulse persist only on mutations (leftover milliseconds carry over). Upgrades with exact costs, Node Core gate, vault cap and 409 on stale revision. Base screen, Tonight's Nodehold strip, How it works overlay.
Check: pass
Commit: ec2c9db, 134a029

## 2026-12-01 — Phase 3 (T3.1–T3.8)
What changed: 32×32 map, four-direction scout with 8 moves per reset and 6-hour intel, Manhattan range. `POST /api/raids` is the only resolver: idempotency key, shields, newbie shield not broken by attacking, 8-hour shield broken by attacking, anti-bully (attempt not spent), out of range, 3 attempts, 1 request per 2 seconds, revision guards inside one D1 batch. Reports for both sides, Revenge (+10, once, 24 hours). Map, Raid confirm, Raid result and Reports screens (stockpile band, never exact Core). Headless smoke runs examples A and B and idempotency.
Check: pass (smoke: 1,000 Core and 10 Pulse; defender reward 120; replay pays once)
Commit: ec2c9db, 003f661, 134a029

## 2026-12-01 — Phase 4 (T4.1–T4.9)
What changed: Pulse Beacon tick, producer VHP cache (15-minute cron, public balance read only, last good values kept when the RPC is down, "as of" line), 1–5% boost with the 8% combined cap, adopt once per reset, leaderboards (players, season, producers), midnight UTC reset, streak with one weekly skip and a streak-shield token, daily hook JSON, season id, six free skins, shop buy 403, sponsor landmarks from config, delegation copy only. Producer list and VHP contract id come only from env, never source.
Check: pass
Commit: ec2c9db, 003f661

## 2026-12-01 — Phase 5 (T5.1–T5.6)
What changed: all ten screens; policy tests for gambling words, "steal VHP", committed addresses/keys, gitignored `.dev.vars`, flags false; keyboard map control, visible focus, contrast ≥ 4.5:1 (checked), reduced motion, 360 px with no sideways scroll (checked in a headless browser); README with Windows steps and Carl's launch checklist.
Check: pass (lint, typecheck, 99 tests, raid smoke)
Push: Carl approved pushing in this session, so the branch is pushed and a pull request opened. Nothing is deployed.

Not verified here: wallet sign-in against a real Kondor wallet, and producer VHP against a live Koinos RPC (both need Carl's own setup). Both paths have unit tests with fakes.

## 2026-12-01 — v2 Phase 1 (V1.1–V1.6)
What changed: guided first session, training drill (`POST /api/drill`), daily missions (`daily_progress` table, `POST /api/missions/:index/claim`, counters bumped inside the upgrade, scout and raid batches), vault meter and upgrade hint, raid preview bars and replay, circuit-board restyle. New migration `0002_missions.sql` (the practice build applies it on every boot). Upgrades stay instant (Carl, 2026-12-01).
Check: pass (lint, typecheck, 113 tests, raid smoke). Played the drill, upgrades, scout and first raid end to end in the practice build in a headless browser.
Deploy note: the Cloudflare database needs `npx wrangler d1 migrations apply nodehold --remote` once before this version goes live.

## 2026-12-01 — v2 Phase 2 (V2.1–V2.4)
What changed: isometric SVG map (`src/web/iso.tsx`), tap-to-walk with a path preview, drag to pan, signal caches (`src/game/caches.ts`, migration `0003_caches.sql`, pickup inside the scout-move batch with a revision guard), day/night tint. The grid rules (4 directions, 8 moves, Manhattan range) are unchanged.
Check: pass (lint, typecheck, 118 tests, raid smoke). Walked to a base and picked up caches in the practice build in a headless browser.
Deploy note: run `npx wrangler d1 migrations apply nodehold --remote` again for 0003.

## 2026-12-01 — v2 early-game safety net (V1.7–V1.10)
What changed: sure-loss warning on the raid sheet, rookie retry against outposts, outpost loot floor and 4-hour outpost shield, Overclock (`POST /api/overclock`, migration `0004_overclock.sql`). Loot from real players is unchanged.
Check: pass (lint, typecheck, 122 tests, raid smoke). Checked Overclock and the raid warning in the practice build.
Deploy note: `npx wrangler d1 migrations apply nodehold --remote` covers 0004 too.

## 2026-12-01 — v2 overhaul step 1: feel pass (O1.1–O1.5)
What changed: `src/web/sfx.ts`, `src/web/fx.tsx`, `src/web/boot.tsx` (opening defense and Rank-up sheet), `src/game/rank.ts`, migration `0005_milestones.sql`, intro and rank claim routes, collect bubble and upgrade fanfare on Base.
Check: pass (lint, typecheck, 125 tests, raid smoke). Played the opening, collected the loot and saw the Rank 2 sheet after an upgrade in the practice build in a headless browser.
Deploy note: `npx wrangler d1 migrations apply nodehold --remote` covers 0005 too.

## 2026-12-01 — v2 overhaul step 2: raids you can watch (O2.1–O2.3)
What changed: `src/game/replay.ts` (battle script, stars), new `BattleScene` in `src/web/art.tsx`, replay styles. Combat math and rewards are unchanged; no migration.
Check: pass (lint, typecheck, 142 tests, raid smoke). Watched Strike (win, 1 star), Swarm and Siege (held) drills in the practice build in a headless browser.

## 2026-12-01 — v2 overhaul step 3: explore the Wastes (O3.1–O3.6)
What changed: new Explore tab (`src/web/screens/World.tsx`), `src/game/world.ts`, `src/game/campaign.ts`, `src/worker/routes/campaign.ts`, migration `0006_campaign.sql`. The Map tab is now labelled Raid. The guide card is hidden on Explore so the world fills the screen.
Check: pass (lint, typecheck, 156 tests, raid smoke). Walked the road, beat gym 1 for 3 stars and saw gym 2 open in the practice build in a headless browser.
Deploy note: `npx wrangler d1 migrations apply nodehold --remote` covers 0006 too.

## 2026-12-01 — v2 overhaul step 4: upgrades with choices (O4.1–O4.3)
What changed: `src/game/perks.ts`, `src/web/mods.tsx`, mods applied in raids, drill, gyms, shards and map intel; `RaidInput` takes optional attack and defense bonuses (no change when 0), migration `0007_mods.sql`. Outline note: mods add small percentages to raid attack and defense (up to about +35% each at max level), a change to the locked combat numbers.
Check: pass (lint, typecheck, 162 tests, raid smoke). Upgraded Raid Camp, picked Overdrive and saw Attack +3% in the practice build in a headless browser.
Deploy note: `npx wrangler d1 migrations apply nodehold --remote` covers 0007 too.

## 2026-12-01 — v2 overhaul step 5: units (O5.1–O5.4)
What changed: `src/game/units.ts`, `src/worker/power.ts` (mods + squad), `src/worker/routes/units.ts`, stray recruit route, warden drops, starter units, `src/web/squad.tsx`, unit art in `art.tsx`, migration `0008_units.sql`. The replay's unit type is renamed `ReplayUnitKind`.
Check: pass (lint, typecheck, 169 tests, raid smoke). Recruited a stray Relay Drone in the Wastes and saw it in the squad in the practice build.
Deploy note: `npx wrangler d1 migrations apply nodehold --remote` covers 0008 too.

## 2026-12-01 — v2 overhaul step 6: next goal (O6.1–O6.2)
What changed: `src/game/goal.ts`, `src/web/goal.tsx`, goal-target walking in `World.tsx`. No server change, no migration.
Check: pass (lint, typecheck, 174 tests, raid smoke). In the practice build, tapping the goal bar four times recruited a stray and beat gyms 1 to 3 with no other navigation.

## 2026-12-02 — v2 overhaul step 7: base layout (O7.1–O7.3)
What changed: `src/game/layout.ts`, `src/web/layout.tsx`, layout loading in `src/worker/power.ts`, `POST /api/layout` in `routes/base.ts`, layout in raid defense and intel in `routes/world.ts`, migration `0009_layouts.sql`. The raid smoke test gives its defenders an empty layout so the worked examples keep their exact numbers.
Check: pass (lint, typecheck, 183 tests, raid smoke). In the practice build, moved all pieces to the west lane and saved: +6% vs Strike, +0% vs Siege.
Deploy note: `npx wrangler d1 migrations apply nodehold --remote` covers 0009 too.

## 2026-12-02 — v2 overhaul step 8: clear core loop (O8.1–O8.4)
What changed: `src/game/strength.ts`, `src/web/loop.tsx` (Strength stat, sound button, loop card), top bar, Base order, goal bar hidden during the guide. No server change, no migration.
Check: pass (lint, typecheck, 186 tests, raid smoke). In the practice build Strength went 249 to 352 after upgrading Node Core and Raid Camp, and the speaker button muted sound.

## 2026-12-02 — v2 overhaul step 9: raids inside Explore (O9.1–O9.4)
What changed: plots and `placeBases` in `src/game/world.ts`, `src/worker/routes/bases.ts`, raid placement check in `routes/world.ts`, `src/web/raid.tsx` (raid sheet moved out of the map), bases in `World.tsx`, map screen and `iso.tsx` removed. No migration.
Check: pass (lint, typecheck, 193 tests, raid smoke). In the practice build, walked into Quiet Validator from Explore and won the raid (+120 Core, +5 Pulse) with the battle replay.

## 2026-12-02 — v2 overhaul step 10: a base you can see grow (O10.1–O10.4)
What changed: `src/web/basescene.tsx`, `src/web/welcome.tsx`, lane option in `buildReplay`, Base screen uses the scene instead of the tile grid, defense reports replay on your base, practice demo raids. No server change, no migration.
Check: pass (lint, typecheck, tests, raid smoke). In the practice build: the base grew as buildings levelled, a Siege demo raid came from the south and broke the south walls, and the welcome-back card showed after a pretend 30-hour absence.

## 2026-12-02 — v2 overhaul step 11: rivals (O11.1–O11.3)
What changed: `src/game/rivals.ts`, `src/worker/routes/rivals.ts`, `src/web/rivals.tsx`, Reports screen and nav label, `queueWalk` in `goal.tsx`. No migration (rating is computed from this week's raids).
Check: pass (lint, typecheck, tests, raid smoke). In the practice build the Rivals tab ranked you #4 of 4 nearby, and "Next rival" walked to Quiet Validator in Explore and opened the raid sheet.

## 2026-12-02 — v2 overhaul step 12: Node Index (O12.1–O12.4)
What changed: `src/game/collection.ts`, `src/worker/routes/collection.ts`, prime flag on strays in `routes/campaign.ts`, badge on `/api/rivals`, `src/web/nodeindex.tsx`, Prime look in `UnitArt` and Explore. Migration `0010_node_index.sql` (needs applying on Cloudflare before deploy).
Check: pass (lint, typecheck, 207 tests, raid smoke). In the practice build the Index showed 2 of 16 found and "Today: a Prime Arc Sentry waits in zone 2".

## 2026-12-02 — v2 overhaul step 13: weekly world events (O13.1–O13.3)
What changed: `src/game/events.ts`, event bonus in `routes/campaign.ts` and `routes/missions.ts` (Overclock), `event` in the `/api/me` view, `src/web/events.tsx` strip on Base and Explore, welcome-back line. Tests that checked exact gym and Overclock Core now include the week's bonus. No migration.
Check: pass (lint, typecheck, 211 tests, raid smoke). In the practice build this week shows Block Storm with 4 days left and Power Surge next.

## 2026-12-02 — v2 overhaul step 14: building milestones and unlock track (O14.1–O14.3)
What changed: `src/game/unlocks.ts`, milestone bonus in `POST /api/buildings/:type/upgrade`, "Coming up" track and next-level unlocks on the Base screen, milestone burst after an upgrade. No migration.
Check: pass (lint, typecheck, 215 tests, raid smoke). In the practice build "Coming up" listed Walls 2, Turrets 2 and Node Core 3, and the Walls sheet listed its next-level unlocks.

## 2026-12-02 — v2 overhaul step 15: unit forms (O15.1–O15.2)
What changed: `UNIT_FORMS`, `unitForm`, `unitFormName` in `src/game/units.ts`; `form`/`formName` in the `/api/me` units; `evolved` on unit level-up; form layers in `UnitArt`; Squad and Node Index show forms. No migration.
Check: pass (lint, typecheck, 217 tests, raid smoke). In the practice build a Mite Swarm levelled to 3 and evolved into Hive Cluster.

## 2026-12-02 — v2 overhaul step 16: rivals that fight back (O16.1–O16.4)
What changed: `src/game/rivalraids.ts`, `POST /api/rivals/sync` and Nemesis in `routes/rivals.ts`, migration `0011_rival_sync.sql` (needs applying on Cloudflare before deploy), sync hook in `welcome.tsx`, Nemesis card on Base and Rivals, crews on the weekly board, guide-only Base while the guide runs.
Check: pass (lint, typecheck, 223 tests, raid smoke). In the practice build, after skipping a day, Relay Outpost broke in and took 464 Core; it became the Nemesis with a Get revenge button.

## 2026-12-02 — v2 overhaul step 17: risk in Explore (O17.1–O17.3)
What changed: `src/game/hunters.ts`, gold shard pay and `POST /api/world/caught` in `routes/campaign.ts`, migration `0012_hunters.sql` (apply on Cloudflare before deploy), hunters and gold shards in `World.tsx`. Also O16.5: rival crews grow to your Node Core level when they raid you.
Check: pass (lint, typecheck, 230 tests, raid smoke). In the practice build a hunter spotted the scout, chased, caught it and took 30 Core, and the scout went back to the start.

## 2026-12-02 — v2 overhaul step 18: Explore looks and controls (O18.1–O18.4)
What changed: tile art and fog/minimap styles in `styles.css`; fog of war, `MiniMap` and the destination marker in `World.tsx`. No migration.
Check: pass (lint, typecheck, 230 tests, raid smoke). In the practice build the fog cleared while walking, the minimap showed the uncovered area, and tapping the map walked the scout.

## 2026-12-02 — v2 overhaul step 19: EMP spikes and hunter zaps (O19.1–O19.4)
What changed: `empSpots`/`hunterBounty` in `src/game/hunters.ts`, `ZAP_SIGNAL_POINTS` in `rivals.ts`, `POST /api/world/emp` and `/api/world/zap` in `routes/campaign.ts`, zaps counted in `routes/rivals.ts`, EMP and scared hunters in `World.tsx`. Migration `0013_world_claims.sql` (apply on Cloudflare before deploy).
Check: pass (lint, typecheck, 234 tests, raid smoke). In the practice build, grabbing the EMP turned the zone's hunter blue, touching it paid 40 Core and +6 Signal Rating.

## 2026-12-02 — v2 overhaul step 20: Wanted bounty (O20.1–O20.2)
What changed: `wantedBounty`/`WANTED_*` in `src/game/rivals.ts`, `src/worker/wanted.ts`, bounty in `POST /api/raids` (`routes/world.ts`), `wanted` on `/api/rivals` and `/api/world/bases`, `WantedCard` in `rivals.tsx`, tag in `World.tsx`. Uses `world_claims` from 0013.
Check: pass (lint, typecheck, 235 tests, raid smoke). In the practice build after skipping days, the crew that raided you showed as Nemesis and Wanted with a 600 Core bounty.

## 2026-12-02 — v2 overhaul step 21: launch prep (O21.1–O21.3)
What changed: `crewRaidKept` (`rivalraids.ts`), players-only titles and crew step-back in `routes/rivals.ts`, `minWalkMs` (`world.ts`), `src/worker/reach.ts` used by shard, stray and EMP pickups in `routes/campaign.ts`. Migration `0014_world_pos.sql` (apply on Cloudflare before deploy). Display names are generated by the game, so no name filter is needed yet.
Check: pass (lint, typecheck, 237 tests, raid smoke).

## 2026-12-02 — v2 overhaul step 22: free seasons (O22.1–O22.2)
What changed: `src/game/seasons.ts`, 2 season skins in `cosmetics.ts`, `src/worker/seasons.ts`, season data in `GET /api/rivals` and settling in `POST /api/rivals/sync`, Season tab and result card in `rivals.tsx`. Migration `0015_seasons.sql` (apply on Cloudflare before deploy).
Check: pass (lint, typecheck, 240 tests, raid smoke). In the practice build, skipping 4 weeks showed "Season 1 is over" and a fresh Season 2 board.

## 2026-12-02 — v2 overhaul step 23: base art and sound (O23.1–O23.2)
What changed: `basescene.tsx` (gradients, circuit pattern, plinths, conduits), base styles, `sfx.ts` (bus, music loop), Music toggle in `Menu.tsx`. No migration.
Check: pass (lint, typecheck, 240 tests, raid smoke). Practice-build screenshots at level 1 and level 7 look right.

## 2026-12-02 — v2 overhaul step 24: Hard Fork (O24.1–O24.3)
What changed: `src/game/fork.ts`, `POST /api/fork` in `routes/base.ts`, fork bonus in `boostsFor` and `combinePower`, `fork` in `/api/me`, `forkBadge` on Rivals nodes, `src/web/fork.tsx` card and confirm sheet. Upgrade route now skips milestones already paid. Migration `0016_hard_fork.sql`.
Check: pass (lint, typecheck, 246 tests, raid smoke). Practice build: forked at Node Core 8, buildings reset, badge shows.

## 2026-12-02 — v2 overhaul step 25: planned attacks with stars (O25.1–O25.3)
Carl asked for Clash-style features. Raids are now planned battles on the real base. Old stance-only raids still work for computer crews and old clients. Migration `0017_battles.sql`.
Check: pass (lint, typecheck, 255 tests, raid smoke). Practice build: planned an attack, watched it, got 2 and 3 stars.

## 2026-12-02 — v2 overhaul step 26: train and spend troops (O26.1–O26.2)
`src/game/army.ts`, `src/worker/army.ts`, `routes/army.ts` (`GET /api/army`, `POST /api/army/train`), Army Camp card on Base. Migration `0018_army.sql`.
Check: pass (lint, typecheck, 259 tests, raid smoke).

## 2026-12-02 — v2 overhaul step 27: builders and upgrade timers (O27.1–O27.3)
Carl asked for builders and upgrade timers (short, fair, no paid speed-ups). `src/game/builders.ts`, `src/worker/builds.ts` (`finishBuilds` in `loadLive` and for raid defenders), upgrade route starts a build. Migration `0019_builds.sql`.
Check: pass (lint, typecheck, 261 tests, raid smoke). Practice build: two builders busy, countdowns on tiles, Army Camp training.

## 2026-12-02 — v2 overhaul step 28: trophies, Star Bonus, achievements (O28.1–O28.3)
Carl asked to keep researching what brings players back. Added the league ladder, a daily stars goal and long-term achievements. `src/game/leagues.ts`, `starbonus.ts`, `achievements.ts`, `routes/goals.ts`. Migration `0020_trophies.sql`.
Check: pass (lint, typecheck, 266 tests, raid smoke). Practice build: +12 trophies after a 3-star win, Star Bonus 3/5, Flawless ready to claim.

## 2026-12-02 — v2 overhaul step 29: obvious troops and defending, lively and live battles (O29.1–O29.4)
Carl's playtest: could not find how to use troops or defend in Explore, still bland. Explore now has Army and Attack buttons, ⚔ tags, a first-attack prompt and a hunter alert with the way to the EMP. Battles have effects and are now live (Carl approved lifting "no real-time combat" for raids). No migration.
Check: pass (lint, typecheck, 269 tests, raid smoke). Practice build: live battle with Surge, 3 stars, +12 trophies.

## 2026-12-02 — v2 overhaul step 30: hunters without the reset, defense that matters (O30.1–O30.3)
Carl: hunters' reset to the start is annoying, and the game still misses a core loop. Diagnosis: the defend half of the loop was missing (crew raids were number rolls, so your base never mattered). Hunters are now a light hazard (PR #35). Crew raids are now real battles on your layout with replays, and the layout editor has a Test button. No migration.
Check: pass (lint, typecheck, 275 tests, raid smoke). Practice build: layout test shows each side, replay of the weakest side.

## 2026-12-03 — playtest review, fixes 1 and 2 (O31.1–O31.2)
Carl's playtest bot dead-ended after one raid: the guide hid the troop card and waited on an unread report. Fixed, and the guide is now one loop (practice battle, Node Core, Vault, raid, train). Gyms and the drill now use troop drops (new GET /campaign/:stage/plan). No migration.
Check: pass (lint, typecheck, 276 tests, raid smoke). Practice build: practice battle won 3 stars, troop card visible during the guide.

## 2026-12-03 — playtest review, fixes 3 to 7 (O32.1–O32.2)
Economy rebalanced so upgrades cost more than they pay back and raids are the best Core. Top bar trimmed, reset shown as a clock time, Vault warning, rival crew countdown (`nextCrewRaidAt` on /me). No migration.
Check: pass (277 tests, raid smoke).

## 2026-12-03 — playtest review, fix 8 (O33)
Fork math, stale-revision retry, no stacked pop-ups, mod Pick now, hunters stun instead of draining Core, more explanations. No migration (hunter_hits stays, unused).
Check: pass (275 tests, raid smoke).

## 2026-12-03 — playtest review, fix 10 (O34)
Server checks for multiplayer: raids need drops, gyms have a reach check. Smoke test rewritten for troop battles (example A: 3 stars, 1,320 Core, troops spent; example B: one Mite, defender holds). No migration.
Check: pass (276 tests, raid smoke).

## 2026-12-03 — unlock ladder, defenses (O35)
Arc Tower and Mines unlock with Node Core. Battle engine: optional setup.tower / setup.mines (old replays unaffected), blasts in each tick for the board effects. Layout editor shows tools only once unlocked. Tuned so a camp two levels up still wins stars but loses more troops; crews get +45% troops per tower and +10% per mine. No migration.
Check: pass (285 tests, raid smoke).

## 2026-12-03 — unlock ladder, troops (O36)
TroopKind is no longer the same as Stance: five kinds, each mapped to a stance for attack bonuses (TROOP_STANCE). setup.army entries for new kinds are optional so old battle JSON replays. Battles with only Menders left end early. Migration 0021_army_more.sql (not deployed).
Check: pass (291 tests, raid smoke).

## 2026-12-03 — Node Core ladder (O37)
nodeCoreBrings/nodeCoreLadder in unlocks.ts, built from the real unlock constants so it can't drift. No migration.
Check: pass (292 tests, raid smoke).

## 2026-12-03 — second chance on a lost raid (O38)
POST /raids returns secondChance; raids_used is not bumped for the first loss of the day (after the rookie retry). Smoke example B now checks the kept attempt. No migration.
Check: pass (292 tests, raid smoke).

## 2026-12-03 — leftover stance and scouting code (O39)
Deleted GET /map, POST /scout/move, loadScout/scoutMovesLeft, PowerPreview. resolveRaid still builds the raid outcome object inside POST /raids (the battle overrides winner and loot); a later refactor can replace it. No migration.
Check: pass (290 tests, raid smoke).

## 2026-12-03 — playtest of untested areas (O40)
Scripted Playwright run on the practice build: 1 lost raid (second chance kept the attempt), 3 wins, then the limit; gym 1 beaten (+180 Core, +4 Pulse with 3 stars); 9 hours away showed a crew raid held off with a Watch button. Two small UI fixes. No migration.
