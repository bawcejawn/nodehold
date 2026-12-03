# TASKS.md — Nodehold v1

Work top to bottom. Claude Code marks a box only after `npm run check` is green and a local commit exists for that task.

## Phase 1 — Foundation

- [x] T1.1 Create the `nodehold` repo folder (not inside KnodeGames2), branch `game/nodehold`, Vite + React + TypeScript front end, Hono Worker, D1 database named `nodehold`, wrangler.toml, package.json scripts, .gitignore, README.
- [x] T1.2 Confirm `CLAUDE.md`, `TASKS.md`, and `PROGRESS.md` are in the root (add them if they are missing).
- [x] T1.3 Add `.dev.vars.example` with empty `SESSION_SECRET` and `KOINOS_RPC_URL`. Gitignore `.dev.vars`. Never write a real secret.
- [x] T1.4 Write `migrations/0001_init.sql` with every table and index in NODEHOLD_OUTLINE.md section 8.1.
- [x] T1.5 Write `src/game/` pure math (costs, tick, combat, loot, shields, anti-bully) with integer math only. Unit tests for cost table 2.2, worked examples A and B in 2.5, vault overflow, and the 8% boost cap.
- [x] T1.6 Guest auth: `POST /api/auth/guest`, `POST /api/auth/logout`, signed httpOnly session cookie using `SESSION_SECRET` from the environment.
- [x] T1.7 `GET /api/health` and `GET /api/me` (tick computed on read, no write).
- [x] T1.8 Feature flags module; all four money-related flags default false.
- [x] T1.9 `npm run check` runs lint, typecheck, unit tests, and `npm run smoke` (placeholder allowed until Phase 3).
- [x] T1.10 Local `npx wrangler d1 migrations apply nodehold --local` and `npx wrangler dev` documented in README for Windows PowerShell.
- [x] T1.11 Empty app chrome: first "Play free" screen, top bar placeholders, bottom nav (Base, Map, Reports, Pulse, Menu).

## Phase 2 — Base and economy

- [x] T2.1 First guest login creates a player: 200 Core, 100 Pulse, all buildings level 1, 24-hour newbie shield, nursery placement not adjacent to Node Core 4+.
- [x] T2.2 Persist accrued Core and Pulse only on mutations. GET routes only compute.
- [x] T2.3 `GET /api/base` and `POST /api/buildings/:type/upgrade` with exact costs, Node Core gate, vault capacity and protect percent, revision optimistic lock (409 if stale).
- [x] T2.4 Base screen: seven tiles, live Core and Pulse, upgrade sheet, Tonight's Nodehold strip.
- [x] T2.5 First-run How it works overlay with section 1 copy.
- [x] T2.6 Tests: insufficient Core, level gate, costs to reach levels 2–8, vault overflow, tick over a known elapsed time, 8% boost cap.

## Phase 3 — Map and raids

- [x] T3.1 32×32 sectors, `GET /api/map`, four-direction scout, 8 moves per reset, 6-hour intel, Manhattan range from the Raid Camp table.
- [x] T3.2 `POST /api/raids` is the only combat resolver. Client may send defenderId, stance, optional revenge, idempotency key — never a winner or loot.
- [x] T3.3 Exact integer formulas and worked examples A and B.
- [x] T3.4 Rules: 3 attempts, shields, newbie shield not broken by attacking, 8-hour shield broken if the holder attacks, no self-raid, no out-of-range, no raid on Node Core more than 3 levels below (attempt not spent), revision locks, 1 request per 2 seconds.
- [x] T3.5 Attacker win: capped loot, 8-hour defender shield, break attacker's non-newbie shield. Defender win: consolation Core, no new shield, attempt spent. Reports for both.
- [x] T3.6 Revenge: 24 hours, +10 stance percent, one attempt, no shield bypass.
- [x] T3.7 Map, Raid confirm, Raid result, and Reports screens. Do not show exact enemy Core; use a stockpile band plus defense mix.
- [x] T3.8 Headless smoke: examples A and B plus idempotency; wire it into `npm run check`.

## Phase 4 — Pulse, producers, retention

- [x] T4.1 Pulse Beacon idle tick. Raid Pulse changes from Phase 3 still correct.
- [x] T4.2 Producer cache from `KOINOS_RPC_URL`, 15-minute D1 cache, stale-as-of fallback, 1–5% boost, combined cap 8%. No VHP movement. No receiver address in source.
- [x] T4.3 Adopt producer (once per reset). Pulse screen says wallets are not raided and Pulse is not VHP.
- [x] T4.4 Leaderboards: player Pulse, season Pulse, producers by sum of adopters' Pulse. No payouts.
- [x] T4.5 Midnight UTC reset refills 3 raids and 8 scout moves. Streak with one skip per week. Seven-day streak grants one streak-shield token (max 1).
- [x] T4.6 `GET /api/me/daily-hook` and Tonight's Nodehold strip.
- [x] T4.7 Season id in config. Season Pulse vs all-time Pulse. No auto prizes.
- [x] T4.8 Six free cosmetic unlocks. Shop buy returns 403 while flags are off. No weekly-prize payout code.
- [x] T4.9 Config-only sponsorship landmarks. Delegation is a copy-only note.

## Phase 5 — Polish and stop

- [x] T5.1 All ten screens in outline section 9, copy-accurate.
- [x] T5.2 No forbidden gambling words; never say players steal VHP.
- [x] T5.3 Keyboard access, visible focus, 4.5:1 contrast, reduced motion, 360 px layout, nav does not hide buttons.
- [x] T5.4 README for Windows beginners: install, migrate, dev, check, what they should see. Include Carl's launch checklist (he does those steps; the tool does not).
- [x] T5.5 Confirm `.dev.vars` is gitignored, no secrets in git, all four money-related flags default false.
- [x] T5.6 `npm run check` fully green, including raid smoke. Ask "Ready to push branch game/nodehold?" and do not push.

## v2 Phase 1 — Clear first session, more to do (Carl's answers, 2026-12-01)

- [x] V1.1 Guided first session: training drill, Node Core, Raid Camp, scout, first raid, first report. Can be hidden.
- [x] V1.2 Training drill: real combat math against a walls-heavy practice target scaled to your Raid Camp. Only Strike wins. First win pays 150 Core once. Never spends a raid.
- [x] V1.3 Daily missions: four a day (upgrade, scout, raid, win), same for everyone, rotating by UTC day. 100 Core x Node Core + 2 Pulse each, and a daily cache of 250 Core x Node Core + 5 Pulse for all four. Rewards fit into the Vault.
- [x] V1.4 Vault meter with Core per hour, time to full and the safe share. "Suggested next" upgrade hint.
- [x] V1.5 Raid preview bars (your attack per stance vs their last-known defense) and a short, skippable raid replay on every result.
- [x] V1.6 Sci-fi circuit-board look: drawn building icons, chip tiles, circuit background.

## v2 Phase 2 — Isometric map

- [x] V2.1 Isometric 2.5D sector map drawn as SVG: circuit-board ground, node towers sized by Node Core, shield domes, gold in-range rings, red Revenge rings, relay towers for featured producers, a hovering scout drone.
- [x] V2.2 Tap any tile to plan a walk (dotted path, moves it uses), then Walk; the scout glides tile by tile. Drag or swipe to pan, three zoom levels, arrow keys still work.
- [x] V2.3 Signal caches: 3 a day per player, 2 to 5 steps from home, fixed by player and day. Walking onto one pays 30 Core x Node Core + 1 Pulse once (`cache_pickups`, migration 0003).
- [x] V2.4 Day and night tint that darkens toward the daily reset.

## v2 Phase 3 — Producer layer: block bonus with diminishing returns (next)

## v2 Phase 4 — More daily content (next)

## v2 — Early-game safety net (Carl, 2026-12-01: "lost my first 2 raids, no Core left")

- [x] V1.7 Warn before a raid that last-known intel says will fail; ask again before sending. Warn on unscouted targets.
- [x] V1.8 Rookie retry: for the first 3 days, a lost raid on a computer outpost gives the attempt back (never against a real player).
- [x] V1.9 Outposts: a win always pays at least 60 Core x Raid Camp (capped at what the outpost holds), and they shield for 4 hours instead of 8.
- [x] V1.10 Overclock: collect one hour of Generator output once every 3 hours (`timers`, migration 0004).

## v2 Overhaul step 1 — Feel pass (Carl, 2026-12-01: "I don't feel the instant draw")

- [x] O1.1 Synthesized sound effects (Web Audio, no files) and phone vibration, with a Sound on/off toggle in Menu.
- [x] O1.2 Screen effects: spark bursts, floating "+Core" numbers, Core orbs that fly into the top bar, screen shake. Off under reduced motion.
- [x] O1.3 Boot-up opening: tap the power button, zap 10 raider drones, collect +200 Core once (`POST /api/intro/claim`).
- [x] O1.4 Node Rank: every building level is +1 rank; each rank pays Core (and Pulse) once, collected from a celebration sheet (`POST /api/rank/claim`, `milestones`, migration 0005).
- [x] O1.5 One-tap collect bubble on the Generator, upgrade fanfare, and a raid replay that lands with sound and shake.

## v2 Overhaul step 2 — Raids you can watch

- [x] O2.1 Deterministic battle script (`src/game/replay.ts`): raiders walk in by stance (darts, rams, mites), turrets fire, walls break, the core falls. Built from the server's result, so the replay never disagrees with it, and seeded by the raid id so it looks the same on every device.
- [x] O2.2 Raid stars: 1 for a win, 2 at 20% over their defense, 3 at 50% over. Shown after every won raid.
- [x] O2.3 Animated replay on an isometric board with sound (shots, wall breaks, core blast, win or lose), Skip, and reduced-motion support. Used for raids, defense reports and the drill.

## v2 Overhaul step 3 — Explore the Wastes (Carl, 2026-12-01: "more like a world users can walk around and explore")

- [x] O3.1 Top-down overworld (`src/game/world.ts`): a fixed 30x80 tile map with a winding road through four zones (Orphan Flats, Stale Ridge, Reorg Canyon, Genesis Rift), pylons, coolant pools and firewall gates.
- [x] O3.2 A walking scout robot: arrow keys or WASD, an on-screen pad, or tap to walk (shortest path). The position is remembered on the device.
- [x] O3.3 40 node gyms (`src/game/campaign.ts`), a warden every 10 that opens the next zone's gate. Same stance math as raids; 1 to 3 stars; first win and each new star pay Core and Pulse once (`POST /api/campaign/:stage/attack`).
- [x] O3.4 Gym energy: 5, one back every 20 minutes, only a win spends it.
- [x] O3.5 Data shards: 12 a day (3 per zone), hidden off the road, 25 Core x Node Core each (`POST /api/world/shards/:index/collect`).
- [x] O3.6 Gyms point back to the base: the Raid Camp level you need, and a "Power up my node" button after loot.
- Migration 0006 (`campaign_progress`, `campaign_energy`, `world_shards`). The old sector map stays as the Raid tab for player raids.

## v2 Overhaul step 4 — Upgrades with choices (Carl, 2026-12-01: "unlimited upgrade... got boring after about 30 seconds")

- [x] O4.1 Node mods (`src/game/perks.ts`): every new level 2 to 8 of Raid Camp, Walls or Turrets offers a pick of two permanent mods (Overdrive or Salvager; Hardened plating or Deep vault; Targeting AI or Counter-battery). Picks stack.
- [x] O4.2 Mods are real: attack in raids, the drill and gyms; defense and safe Core when raided; more Core from gyms, shards and outposts (never from players). Map intel and previews include them (`POST /api/mods`, migration 0007).
- [x] O4.3 Mod picker opens right after the upgrade (before the rank-up), a Node power card on Base, and a mod list in each building's sheet.

## v2 Overhaul step 5 — Units you find and level up

- [x] O5.1 Eight original creature-bots (`src/game/units.ts`): raiders Spark Dart, Breach Ram, Mite Swarm, Relay Drone; defenders Bulwark Bot, Arc Sentry, Patch Crab, Mirror Node. Each adds a stance attack, defense or safe-Core bonus per level.
- [x] O5.2 Ways to get them, all free and fixed by day and place (no paid or random draws): two starters with the opening reward, 4 stray units a day in the Wastes (one per zone), and a unit drop from each zone warden's first fall.
- [x] O5.3 Finding one you have adds a copy; copies plus Core level a unit up to 5. A squad of 3 raiders and 3 defenders adds power (`POST /api/units/:kind/level`, `POST /api/units/:kind/equip`, migration 0008).
- [x] O5.4 Power from mods and squad counts in raids, defense, the drill, gyms, loot and previews. Squad panel and Node power card on Base.

## v2 Overhaul step 6 — Next goal

- [x] O6.1 `nextGoal` (`src/game/goal.ts`) picks one clear next action: pick a mod, collect rank or mission rewards, recruit a stray, beat the next gym you can win, upgrade Raid Camp for a gym you cannot, level up a unit, grab shards, upgrade a building, raid, or come back after the reset.
- [x] O6.2 A goal bar under the top bar on every screen. Tapping it switches screens, opens the right sheet, and in the Wastes walks the scout to the target (and into the gym).

## v2 Overhaul step 7 — Base layout

- [x] O7.1 A 7×7 layout grid around the core (`src/game/layout.ts`). Walls give 2 pieces per level, Turrets 1 per level. Strike attacks from the west, Siege from the south, Swarm from every side. Walls in a lane and Turrets beside it add up to +15% defense against that stance.
- [x] O7.2 Every base starts with a balanced layout. `POST /api/layout` saves your own (migration 0009). Raids, map intel and raid previews use the defender's layout for the chosen stance. Computer outposts get no layout bonus.
- [x] O7.3 Layout editor on Base: tap to place Walls and Turrets, live bonus per stance, Balanced reset, Save.

## v2 Overhaul step 8 — Make the core loop clear

- [x] O8.1 Speaker button in the top bar turns sound on or off (kept in sync with the Menu toggle).
- [x] O8.2 One Strength number (`src/game/strength.ts`): best attack plus defense with mods, units and layout, divided by 10. Shown first in the top bar; it pops "+N Strength" when it rises.
- [x] O8.3 Loop card at the top of Base: grow Core, get stronger, win more Core, hold your base, each with live numbers and a button. Buildings now come before bonuses, squad and layout on Base.
- [x] O8.4 The next-goal bar hides while the getting-started guide shows, so there is only one pointer at a time.

## v2 Overhaul step 9 — Raids inside Explore

- [x] O9.1 36 base plots beside the Wastes road, 9 per zone (`buildWorld().plots`). Your sector's closest nodes stand on them, nearest first (`placeBases`).
- [x] O9.2 `GET /api/world/bases` lists them with their defense and a win hint per stance; `POST /api/world/bases/:id/visit` counts for the "walk up to bases" mission. Raids now need the target in your Wastes and its zone open (the scout range check is gone).
- [x] O9.3 Bases in Explore: outposts gold, players teal, ★ beatable, ⚔ raided you (revenge), shield bubble, dimmed when locked or still growing. Walk into one to open the raid sheet and watch the battle.
- [x] O9.4 The isometric raid map and its nav tab are retired. Guide, goal bar, loop card, reports and help text point to Explore. Mission "Walk your scout 6 tiles" is now "Pick up 2 data shards".

## v2 Overhaul step 10 — A base you can see grow

- [x] O10.1 Base scene (`src/web/basescene.tsx`): a top-down base with the Node Core in the middle, your Walls and Turrets where your layout puts them, and the other buildings around the edge. Each building changes look at levels 3 and 6. Tap a building to upgrade it; ones you can afford glow.
- [x] O10.2 Defense replays play on your own base: raiders come in from their stance's side (Strike west, Siege south, Swarm all around), your turrets fire and the walls they hit break (`BASE_LANES` in `replay.ts`).
- [x] O10.3 Welcome-back card after 20+ minutes away: Core waiting, raids on your base with Watch buttons, revenge, and what is new today. It shows before the mod picker and rank-up.
- [x] O10.4 Practice tools: watch a pretend raid on your base (nothing saved).

## v2 Overhaul step 11 — Rivals

- [x] O11.1 Signal Rating (`src/game/rivals.ts`): a weekly score from raids (win = 10 per star, +5 for revenge; lose = -3; hold off a raid = +8; get broken into = -4; never below 0). Weeks run Monday to Sunday UTC. Top 3 nearby players get a title for the week (Sector Prime, Signal Keeper, Relay Captain). Titles only, no prizes.
- [x] O11.2 `GET /api/rivals`: you and the nodes in your Wastes with Strength, attack, defense, rating, who raided you this week, revenge, and their plot. Read only.
- [x] O11.3 The Reports tab is now Rivals: your Strength rank and rating, a "Next rival" card (revenge first, then a base you can beat, then whoever is just above you) that walks you there in Explore, and Strength / This week boards with Go buttons. Raid reports sit below.

## v2 Overhaul step 12 — Node Index

- [x] O12.1 Node Index (`src/game/collection.ts`): three pages (Raiders, Defenders, Prime forms), 16 spots. A full page pays Core once (400, 400, 2,000) and gives a title you keep (Raid Collector, Wall Keeper, Prime Archivist). Titles only, no power.
- [x] O12.2 Prime strays: about every other day one of the day's strays is a gold Prime unit, at a fixed spot, the same for everyone. Recruiting it adds its Prime form to the Index (and counts as a copy as usual). Free, never bought.
- [x] O12.3 `GET /api/index`, `POST /api/index/:page/claim`; migration `0010_node_index.sql` (`unit_primes`, `index_claims`). Your best title shows next to your name on the Rivals board.
- [x] O12.4 Node Index sheet from the Squad card: found count, today's or the next Prime, silhouettes for what is missing, and a claim button on full pages.

## v2 Overhaul step 13 — Weekly world events

- [x] O13.1 Four world events rotate each Monday-to-Sunday UTC week, the same for everyone (`src/game/events.ts`): Gym Rush (gyms +50% Core), Prime Week (a Prime stray every day), Block Storm (data shards double Core), Power Surge (Overclock +50% Core). Fixed by the calendar, no random rolls, nothing to buy.
- [x] O13.2 The server applies the bonus for shards, gyms and Overclock; `primeStray` gives a Prime every day in Prime Week. `/api/me` returns `event` with when it ends and what is next.
- [x] O13.3 Event strip on Base (with days left and next week's event) and in Explore; the welcome-back card names the event on a new day.

## v2 Overhaul step 14 — Building milestones and unlock track

- [x] O14.1 Building milestones (`src/game/unlocks.ts`): the first time any building reaches level 4 it pays +400 Core and +3 Pulse; level 8 pays +5,000 Core and +15 Pulse. Paid in the upgrade itself (fits the Vault) and recorded in `milestones` as `bm:<building>:<level>`. No migration.
- [x] O14.2 `levelUnlocks`: what a level opens (milestone, new mod, layout pieces, Node Core cap, new look at 3 and 6). Shown in each building's sheet.
- [x] O14.3 "Coming up" on Base: the next three upgrades that open something, cheapest first, always keeping the nearest milestone in view. Tap one to open its building.

## v2 Overhaul step 15 — Unit forms

- [x] O15.1 Every unit changes form at level 3 and level 5: a new name (for example Spark Dart → Arc Lance → Storm Comet) and a new look (a crest and aura, then a crown and orbiting sparks). Looks only; power still comes from level.
- [x] O15.2 Squad shows the form name, a Form tag and when the next form comes; levelling into a new form plays an "Evolved into …" burst. The Node Index shows your units in their current form. `POST /api/units/:kind/level` returns `evolved`.

## v2 Overhaul step 16 — Rivals that fight back

- [x] O16.1 Rival crews (`src/game/rivalraids.ts`): the computer-run bases in your Wastes raid you on a fixed schedule (one chance per 8-hour slot, about half of them; catches up at most a day). Their attack scales with your Node Core, so Walls, Turrets, layout and defender units decide it. They take Core above your safe share (never Pulse), shields are respected, and a loss shields you as usual. Fixed by the calendar and your id, no random rolls.
- [x] O16.2 `POST /api/rivals/sync` lands due raids with defender reports and replays (migration `0011_rival_sync.sql`). The app syncs on load, every 5 minutes and when you come back to the tab; the welcome-back card syncs first. Practice time skips sync too.
- [x] O16.3 Nemesis: whoever took the most Core from you this week, on Base and Rivals, with Get revenge / Strike back that walks you there. Rival crews are on the weekly board (tagged "crew").
- [x] O16.5 A crew that raids you grows to your Node Core level (Walls and Turrets one behind), so its Strength matches the threat.
- [x] O16.4 While the getting-started guide runs, Base shows just the guide and your buildings, so the tile it points at is on screen.

## v2 Overhaul step 17 — Risk in Explore

- [x] O17.1 Glitch hunters (`src/game/hunters.ts`): 1, 2, 2 and 3 per zone, patrolling fixed daily routes between shard spots. Within 4 tiles in your zone they chase you (slower than you: 230 ms a tile vs your 150 ms) and give up past 8 tiles or after 15 seconds.
- [x] O17.2 Caught: you drop Core above your safe share (30 × zone × Node Core level) and go back to the start; 20-second cooldown. `POST /api/world/caught`, migration `0012_hunters.sql`.
- [x] O17.3 Gold shards: one per zone per day pays 4× Core, and the zone's first hunter patrols right past it.

## v2 Overhaul step 18 — Explore looks and controls

- [x] O18.1 Circuit-board map art: board ground with traces, vias and parts; roads are glowing data buses that flow (colour per zone); walls are chips with gold pins; pools ripple.
- [x] O18.2 Fog of war: unseen board is dark and clears in a radius of about 4 tiles as you walk. Saved per player on this device. Tap fog to walk toward it.
- [x] O18.3 Minimap (top left, hide/show, remembered): shows what you uncovered, gyms, bases (revenge in red), your spot and destination. Tap it to walk there.
- [x] O18.4 Destination marker on the map while you walk a tapped path.

## v2 Overhaul step 19 — Turn the tables on Glitch Hunters

- [x] O19.1 EMP spikes (`empSpots` in `src/game/hunters.ts`): one per zone per day, 2 to 5 tiles from a hunter's patrol, never on a shard or stray. `POST /api/world/emp` (once per zone per day), migration `0013_world_claims.sql`.
- [x] O19.2 For 10 seconds the hunters in that zone turn blue and run from you. Touch one to zap it: `POST /api/world/zap` pays 40 × zone × Node Core Core (fits the Vault), once per hunter per day, and only while the EMP is live (3 s grace).
- [x] O19.3 Each zap adds 6 to your weekly Signal Rating (`signalRating(raids, id, zaps)`), so Explore skill counts on the Rivals board.
- [x] O19.4 Explore shows EMP spikes, scared hunters and a ⚡ countdown chip. The minimap shows spikes and the hunters you can see.

## v2 Overhaul step 20 — Wanted bounty

- [x] O20.1 Wanted (`findWanted` in `src/worker/wanted.ts`): the nearby node (player or crew) with the most raid wins this week. Shown on Rivals (its own card, or a line on the Nemesis card when they are the same), with a 🎯 tag on its base in Explore and a gold dot on the minimap.
- [x] O20.2 Beat the Wanted node: the game pays a bounty of 150 × your Node Core Core (fits the Vault, never taken from anyone) and +10 Signal Rating, once a day per target. Stored in `world_claims` (kind `bounty`), so no new migration.

## v2 Overhaul step 21 — Launch prep (fair world)

- [x] O21.1 Rival crews step back as real players move in (`crewRaidKept`): each real neighbour drops about a tenth of crew raids, none at 10 or more.
- [x] O21.2 Weekly titles go to players only; crews stay on the board to chase.
- [x] O21.3 Explore anti-cheat: the server remembers where it last saw you (`world_pos`, migration `0014_world_pos.sql`) and refuses a shard, stray or EMP pickup you could not have walked to in time (half walking speed, 1 s slack). A hunter catch puts you back at the start.

## v2 Overhaul step 22 — Free seasons

- [x] O22.1 Seasons (`src/game/seasons.ts`): back-to-back 4-week seasons (Season 1 holds 2 Dec 2026). Season rating = Signal Rating over the season. Rivals gets a "Season N" tab with an "on track" title for the top 3 players.
- [x] O22.2 When a season ends, your first sync writes your finish once (`season_results`, migration `0015_seasons.sql`, `src/worker/seasons.ts`): top 3 players nearby keep a season title and unlock base looks (Signal Halo for the top 3, Prime Crown for #1). A "Season N is over" card shows your result. Titles and looks only, no prizes; `SEASON_PASS_ENABLED` stays false.

## v2 Overhaul step 23 — Base art and sound pass

- [x] O23.1 Base scene art: circuit-board ground, power conduits flowing from every building to the core, buildings with depth (plinths, shading, windows, rivets, ribs), chip-style walls with pins, shaded turrets, a glowing core, drifting motes.
- [x] O23.2 Sound: every effect runs through one soft compressor and echo; richer tap, zap, win and lose. A quiet original ambient music loop made in the browser (no files), starts on the first tap, pauses in the background, Music on/off in Menu (sound off also stops it).

## v2 Overhaul step 24 — Hard Fork (prestige)

- [x] O24.1 Hard Fork at Node Core 8: every building back to level 1, Core to 500, layout cleared, 24-hour shield. Keeps units, Node Index, titles, skins and Pulse. Up to 5 forks.
- [x] O24.2 Lasting bonus per fork: +5% Core income and +2% attack. Fork badge (Fork I–V) on Base and Rivals.
- [x] O24.3 Building milestones and rank rewards already paid never pay twice after a fork. Migration 0016 adds `players.forks`.

## v2 Overhaul step 25 — Planned attacks with stars (Clash-style)

- [x] O25.1 Shared, deterministic battle engine (`src/game/battle.ts`): Sparks, Rams and Mites against the real 7x7 base (core, turrets, walls, Generator, Vault, Raid Camp, Pulse Beacon). Turrets fire, walls block (Rams smash them, Mites crawl over). 1–3 stars: half the base, the Core, everything.
- [x] O25.2 `POST /api/raids` takes `drops`; the server runs the battle, loot follows how much was destroyed. `GET /api/raids/plan/:id` and `GET /api/raids/:id/battle`. Migration 0017 adds `raids.stars`, `destruction`, `battle`.
- [x] O25.3 Attack sheet: see their base, pick a troop, tap the edge to drop squads (Undo, Clear, Quick plan). The battle plays back with live stars and %, for the attacker and the defender.

## v2 Overhaul step 26 — Train and spend troops

- [x] O26.1 Army Camp: train Sparks, Rams and Mites with Core, one after another (6–45 seconds each, no paid speed-ups). Camp space grows with the Raid Camp. New nodes start with a small army.
- [x] O26.2 Attacks use your trained troops; every troop you drop is spent (a rookie retry gives them back). Migration 0018 adds the `army` table.

## v2 Overhaul step 27 — Builders and upgrade timers

- [x] O27.1 Builders: 2 to start, a 3rd at Node Core 4 and a 4th at Node Core 7. Never bought.
- [x] O27.2 Upgrade timers by level reached: level 2 instant, then 30s, 2m, 10m, 30m, 1h, 2h. No paid speed-ups. Finished upgrades apply on the next visit (Core is counted at the old rate until the finish time), and before anyone attacks you. Migration 0019 adds `builds`.
- [x] O27.3 Base: countdown chips on buildings, a Builders strip, upgrade time in the building sheet. Hard Fork clears upgrades in progress.

## v2 Overhaul step 28 — Reasons to come back (trophies, Star Bonus, achievements)

- [x] O28.1 Trophies and 7 leagues (Copper to Prime). Stars win trophies, a failed attack or a lost defense costs a few; outposts give half and never lose any. League bonus: +5% to +30% loot on wins, paid by the game. Trophies tab on Rivals. Migration 0020.
- [x] O28.2 Daily Star Bonus: win 5 stars in a day for a fixed Core and Pulse reward.
- [x] O28.3 Achievements in 3 tiers (stars, three-star wins, defenses, Node Core, trophies, units) with fixed one-time rewards, in Menu.

## v2 Overhaul step 29 — Make troops, defending and battles obvious

- [x] O29.1 Explore: Army button (to the Army Camp), Attack nearest base button, ⚔ tags on bases you can attack, a first-attack prompt, and a red alert when a Glitch Hunter chases you with the way to the nearest ⚡ EMP.
- [x] O29.2 Attack sheet: a 3-step guide on your first attack, glowing drop squares.
- [x] O29.3 Battle effects: explosions and "Destroyed!" when buildings fall, screen shake when the Core goes down, hit flashes, troop puffs, turret and blast sounds.
- [x] O29.4 Live battles (Carl said yes on 2026-12-02): the clock starts at your first drop, you keep dropping squads while it runs, and fire ⚡ Surge (troops hit harder) and ✺ EMP Blast (turrets stop) once each. The browser runs the same battle; the server replays your taps (drop times, boosts, end time) and its result counts. Closing the sheet mid-battle ends it, so it cannot be thrown away and retried.
- [x] O30.1 Glitch Hunters (Carl hated the reset): a catch no longer sends you to the start. You stay put, drop half the old Core penalty, and hunters ignore you for 20 seconds. They see less far, chase slower and give up sooner.
- [x] O30.2 Defense that matters: rival crews attack your real base layout with the battle engine. A crew scouts two sides and comes in from the weaker one. Raids while away store stars, destruction, side and a replay; holding wins trophies, losing costs half a normal loss.
- [x] O30.3 Base layout Test: a crew tries all four sides of your layout (saved or not), shows how each side held, and lets you watch the weakest side. Defense replays say which side they broke in from, with a "Fix my layout" button.
- [x] O31.1 Playtest fix 1: the army could not be refilled because the guide hid the Raid Camp troops card and got stuck on a "read your report" step. The card now always shows, the guide has a "Train more troops" step, and an empty army in the attack sheet has a Train troops button.
- [x] O31.2 Playtest fix 2: one combat system. Gyms and the practice drill are troop-drop battles (gyms lend a full camp, so your army is not spent). The guide, How it works, mods and rivals text no longer mention stances. Crews pick their side with a cheap turret count, so the server runs one battle per crew raid.
- [x] O32.1 Playtest fix 3: economy. Rank rewards are 20 x rank + 30 (always below the upgrade that earned them), missions 60 x Node Core (bonus 150 x), shards 15 x Node Core, a won outpost raid pays up to 250 x Raid Camp by destruction, player raids up to 300 x Raid Camp. Vault capacity +1,000 at levels 1-7.
- [x] O32.2 Playtest fixes 4, 5, 6, 7: simpler top bar (Core, Pulse, Raids, Resets at a clock time, with tooltips; Strength left the top bar), a "Vault nearly full" warning from 80%, and a rival crew countdown in Tonight's strip with a link to test your layout.
- [x] O33 Playtest fix 8: Hard Fork's +5% per fork is no longer cut by the 8% boost cap (forks sit on top, up to +33% total). A "stale" POST is retried once with the fresh revision, and the "another tab" wording is gone. Rank-up and mod pick pop-ups wait until other sheets close, so dialogs don't stack. "Pick waiting" is a Pick now button. Glitch Hunters stun you for 1.5 s and take no Core (the Core drain is parked until the server can check catches; /world/caught removed). How it works explains gyms, trophies, Pulse and units.
- [x] O34 Playtest fix 10 (multiplayer prep): every raid must be a troop-drop battle (POST /raids without drops is refused, so nobody can skip spending troops). Gym attacks check that your scout could have walked to the gym. The raid smoke test now runs two worked troop-drop raids. README points at main.
- [x] O35 Unlock ladder, defenses: Arc Towers unlock at Node Core 4 (a second at 7) and blast up to 4 troops in a group every 1.5 s; Mines unlock at Node Core 5 (4 at 8), stay hidden from attackers and go off once. New pieces are placed for you on free tiles, and you can move them in the layout editor. Rams target Arc Towers, Mites avoid them. Rival crews bring more troops against towers and mines so a default base still breaks sometimes. Bots, gyms and crews all use the same layouts. No migration (layouts are JSON).
- [x] O36 Unlock ladder, troops: Arcers unlock at Node Core 3 (shoot buildings from 2.5 tiles) and Menders at Node Core 6 (heal troops near them, never attack; turrets shoot fighters first, Arc Towers and mines still hit Menders). Locked troops show in the Raid Camp card with their unlock level. Gyms lend the troops your Node Core has unlocked. Old armies and old replays still load. Migration 0021 adds the army columns.
- [x] O37 Unlock track: "Coming up" on the Base leads with what the next Node Core level brings, and opens the full Node Core ladder (levels 1 to 8: troops, defenses, builders, Hard Fork). The Node Core upgrade sheet lists the same unlocks.
- [x] O38 Second chance (review "Missing: retry a lost raid"): your first lost raid each day does not use the attempt, so you can try again right away. The troops you dropped are still spent, so it cannot be farmed. Tracked as a 'retry' row in world_claims (no migration). The result screen and How it works explain it.
- [x] O39 Cleanup (review "Remove/park"): removed the old scout/move and map endpoints (and their signal-cache tests), the unused scout fields in /api/me and the daily hook, the old stance power preview, and the "Pick Strike, Siege or Swarm" check. Old base replays now name troops (Sparks, Rams, Mites) instead of stances. The scouts table stays until a migration drops it.
- [x] O40 Bot playtest of the untested areas on the practice build (raids until the daily limit, second chance, gym 1 win, 9 hours away with a crew raid held off, defense report): all worked with no console errors. Fixes: Explore shows "No raids left · back at <time>" instead of an Attack button that only opened an error, and the gym card says what each extra star pays.
