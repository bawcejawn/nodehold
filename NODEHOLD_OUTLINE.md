# Nodehold: full build outline

Locked design for Carl Padavano / Knode Games. v1 is Nodehold plus the Pulse Outpost producer layer, built in from day one.

This is a one-shot, complete, playable game. Later upgrades are fine, but players must be able to idle, build, scout, raid, defend, and climb Pulse boards at launch. Buying Core with VHP, the cosmetic season pass as a paid track, and any weekly VHP prize stay **off** at launch (feature flags, lawyer review first).

| | |
|---|---|
| Game | Nodehold |
| Branch for Claude Code | `game/nodehold` |
| Repo | **New repo named `nodehold` (recommended).** Do not put this inside KnodeGames2 for v1, so the live site stays untouched. A link or subdomain (`nodehold.knodegames.com`) can come later. If Carl later prefers a folder in KnodeGames2, the same branch name still applies. |
| Stack | Cloudflare Pages (Vite + React + TypeScript) + a Cloudflare Worker API (Hono) + D1. Koinos is used only for optional wallet identity and (later, flagged) VHP purchases. Public producer VHP is read from a public Koinos RPC and cached. |
| Reset | 00:00 UTC, the same as Knode's Mana reset. That is 7:00 PM Eastern Standard Time, and 8:00 PM Eastern Daylight Time. The UI must show the correct local Eastern time, or say "the Knode daily reset (midnight UTC)." |
| Size | A focused two or three days with Claude Code, if this outline is followed and scope is not expanded. |

**Ground rules (every prompt, every commit):**

- Work only on branch `game/nodehold`. Never commit to `main`.
- Never push, open a pull request, merge, deploy, or publish unless Carl has just said yes. Then still wait if anything would cost money.
- Never read, create, print, or use private keys, seed phrases, WIFs, tokens, or passwords. Never put secrets, wallet addresses, or contract addresses in source, tests, docs, screenshots, or chat. Use `.dev.vars` (gitignored) and Wrangler secrets. Ship only `.dev.vars.example` with empty placeholders.
- Nothing may cost money beyond Carl's existing Cursor and Claude Pro subscriptions. No paid Cloudflare plan, paid API, or paid RPC unless Carl has agreed first.
- Free to play, not gambling: no entry fees, wagers, player-funded prizes, loot boxes, or paid randomness. Do not use the words bet, wager, odds, parlay, jackpot, or gamble in player-facing text. Real VHP is never taken from another player. Core cannot be cashed out.
- End each Claude Code session with: (1) files changed, (2) commands run and whether they passed, (3) a beginner "How to check it worked" checklist.

---

## 1. Pitch and the 30-second how-to-play

**Pitch.** Nodehold is an idle base-defense game on a shared 2D grid, themed around Koinos nodes. Your node makes **Core** while you are away. You spend Core to grow seven buildings, walk a scout one tile at a time, and raid a nearby base for a capped share of its unprotected Core and **Pulse**. Pulse is in-game Power — it feels like stealable strength, but it is not real VHP and it cannot be cashed out. You adopt a real Koinos block producer; their public VHP gives a small, capped Core bonus, so backing a stronger node matters without paying to win. The game is free to play. Buying Core with VHP, if it is ever turned on, is optional, one-way, capped, and routed to Carl's producer.

**How to play (30 seconds).**

1. Open Nodehold and play as a guest. Your base is already making Core.
2. Spend Core to upgrade a building: Node Core, Generator, Vault, Walls, Turrets, Raid Camp, or Pulse Beacon.
3. Open the map. Tap an adjacent tile to move your scout. When you are in range of a neighbor, tap that base, pick a stance (Strike, Siege, or Swarm), and send a raid. Their base defends itself; you do not wait for them.
4. Come back later. Read the report: Core earned, who raided you, and whether your shield is up. Then upgrade once and raid once more if you have attempts left.

First-run overlay copy: "Free to play. No fees to enter. Core stays in the game and cannot be cashed out. Other players can take only a capped share of unprotected Core and Pulse, never your real VHP or wallet."

---

## 2. Core loop and systems (exact numbers)

Daily loop: come back → read the report → spend Core on one upgrade → scout and send up to three raids → leave it running.

All math is integer math (use floor division). No random numbers in combat, loot, or purchases.

### 2.1 Starting a new player

- 200 Core, 100 Pulse.
- All seven buildings at level 1.
- A 24-hour **newbie shield** (cannot be raided; attacking does **not** break this shield).
- Placed on an empty tile in a nursery sector, not adjacent to any player whose Node Core is 4 or higher.
- 3 raid attempts and 8 scout moves for the current reset window.
- No producer adopted yet (boost is 0% until they pick one; the game should prompt them gently on first visit).

### 2.2 The seven buildings

Other buildings cannot be upgraded above the current Node Core level. All seven use the same upgrade cost to reach level n (n is 2 through 8):

`cost(n) = round(150 * 2.2^(n-2))`

| Level | Cost to reach | Generator Core/hour | Vault capacity | Vault protected | Walls defense | Turrets defense | Raid Camp attack | Scout range (tiles) | Pulse Beacon Pulse/hour |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | — | 60 | 2,000 | 30% | 6 | 8 | 10 | 1 | 2 |
| 2 | 150 | 120 | 3,500 | 32% | 12 | 16 | 20 | 1 | 4 |
| 3 | 330 | 180 | 5,500 | 34% | 18 | 24 | 30 | 1 | 6 |
| 4 | 726 | 240 | 8,500 | 36% | 24 | 32 | 40 | 2 | 8 |
| 5 | 1,597 | 300 | 13,000 | 40% | 30 | 40 | 50 | 2 | 10 |
| 6 | 3,514 | 360 | 20,000 | 44% | 36 | 48 | 60 | 2 | 12 |
| 7 | 7,730 | 420 | 32,000 | 50% | 42 | 56 | 70 | 3 | 14 |
| 8 | 17,007 | 480 | 50,000 | 55% | 48 | 64 | 80 | 3 | 16 |

Notes:

- Generator Core/hour before bonuses = `60 * level`.
- Walls defense = `6 * level`. Turrets defense = `8 * level`.
- Raid Camp attack (before stance) = `10 * level`. Range = `1 + floor((level - 1) / 3)`.
- Pulse Beacon Pulse/hour = `2 * level`.
- Protected share never goes above 55%, so a raid always has something to take from a stocked vault.
- Cost to take one building from 1 to 8 = 31,054 Core. All seven = 217,378 Core. A level-1 Generator makes 1,440 Core a day, so maxing the base is a long, healthy goal, not a same-day finish.

### 2.3 Idle Core (tick on read, no cron)

```
rate = 60 * generator_level
boost = producer_boost_bp + beacon_boost_bp   # in basis points, 1% = 100
if boost > 800: boost = 800                   # hard cap +8%
earned = floor(rate * elapsed_ms * (10000 + boost) / (3600_000 * 10000))
stored = min(vault_capacity, core_stored + earned)
```

- `producer_boost_bp` is 0 if no producer is adopted, otherwise 100 to 500 (1% to 5%). See section 3.
- `beacon_boost_bp` = `50 * (pulse_beacon_level - 1)` (0% at level 1, 3.5% at level 8).
- Combined Core-rate bonuses cap at 800 basis points (8%).
- If the vault is full, extra Core is discarded (the player should upgrade the Vault).
- **GET endpoints compute this and must not write.** Persist accrued Core, Pulse, and `core_updated_at` / `pulse_updated_at` only on a mutation (upgrade, raid, adopt, collect, or being raided).
- Pulse idle: `pulse_earned = floor(2 * beacon_level * elapsed_ms / 3600_000)`, no vault cap, no producer boost. Persist the same way.

### 2.4 Map, scout, and range

- The world is a set of **sectors**, each a 32 by 32 square grid. Coordinates are integers, 0 to 31. Movement is four directions (no diagonals).
- Each player home occupies one tile. A tile holds at most one base.
- The player has a scout token, which starts at home. Tap an **adjacent** empty or occupied tile to move (8 moves per reset). Moving onto or beside a base **scouts** it: the game stores that base's Walls level, Turrets level, Node Core level, and shield status for 6 hours.
- You may raid a base if your scout is within your Raid Camp range (Chebyshev? No: **Manhattan** distance ≤ range, to match 4-direction movement).
- The map shows occupied tiles in the current sector. Unscouted bases show as a node with no wall/turret split. Scouted bases show the last-known mix and whether they look walls-heavy, turrets-heavy, or balanced.
- New sectors open when a nursery sector has fewer than 20 empty, safely placeable tiles.

### 2.5 Async raids (server-authoritative, deterministic)

The client sends only: `defender_id`, `stance` (`strike` | `siege` | `swarm`), and an **idempotency key**. The server loads both bases, accrues idle resources, checks rules, resolves combat, writes results, and returns a report. The client never sends a winner, loot, or power numbers.

**Stance (skill, not chance):**

| Defender mix | Rule | Strike | Siege | Swarm |
|---|---|---:|---:|---:|
| Walls-heavy | `walls_level > turrets_level + 1` | 125 | 85 | 100 |
| Turrets-heavy | `turrets_level > walls_level + 1` | 85 | 125 | 100 |
| Balanced | otherwise | 100 | 100 | 115 |

Multipliers are in percent (125 means 1.25).

```
attack = raid_camp_level * 10 * stance_pct
defense = (walls_level * 6 + turrets_level * 8) * 100
# attacker wins only if attack > defense; a tie goes to the defender
```

A Revenge raid (see 2.8) uses `stance_pct + 10` (so 125 becomes 135), still deterministic.

**If the attacker wins:**

```
unprotected_core = floor(defender_core * (100 - protect_pct) / 100)
ratio_minus_one = attack / defense - 1          # use integer: (attack - defense) / defense
loot_pct = 10 + floor(5 * (attack - defense) / defense)
if loot_pct < 10: loot_pct = 10
if loot_pct > 20: loot_pct = 20
loot_core = min(200 * attacker_raid_camp_level, floor(unprotected_core * loot_pct / 100))
unprotected_pulse = floor(defender_pulse * (100 - protect_pct) / 100)
loot_pulse = min(10 * attacker_raid_camp_level, floor(unprotected_pulse * 8 / 100))
```

The defender loses that Core and Pulse; the attacker gains them. The defender gets an **8-hour shield**. If the attacker had a normal (non-newbie) shield, it ends.

**If the defender wins:**

- Attacker loot is 0. The attempt is still spent.
- Defender reward: `20 * walls_level + 20 * turrets_level` Core, fitted into their vault (overflow discarded).
- No new shield (they were not successfully raided).

**Worked example A — attacker wins (use this in tests):**

- Attacker Raid Camp 5, stance Strike. Defender Walls 3, Turrets 1 (walls-heavy).
- `attack = 5 * 10 * 125 = 6,250`. `defense = (18 + 8) * 100 = 2,600`. 6,250 > 2,600, attacker wins.
- `loot_pct = 10 + floor(5 * (6250 - 2600) / 2600) = 10 + 7 = 17`.
- Defender has 10,000 Core, protect 34% (Vault 3). `unprotected_core = 6,600`. `loot_core = min(1,000, 1,122) = 1,000`.
- Defender has 200 Pulse. `unprotected_pulse = 132`. `loot_pulse = min(50, 10) = 10`.

**Worked example B — defender wins:**

- Attacker Raid Camp 3, Strike. Defender Walls 4, Turrets 2 (walls-heavy).
- `attack = 3 * 10 * 125 = 3,750`. `defense = (24 + 16) * 100 = 4,000`. 3,750 is not greater than 4,000, defender wins.
- Attacker loot is 0. Defender reward = `20*4 + 20*2 = 120` Core.

### 2.6 Shields, newbie protection, and raid rules

The server must reject a raid (no attempt spent, except where noted) if any of these is true:

- The attacker has no attempts left (attempt not spent if already zero; if spent in a concurrent request, the second is rejected).
- The scout is out of range.
- The target is yourself, missing, or not a player base.
- The target has an active newbie shield or an active 8-hour shield.
- The target's Node Core is more than 3 levels below the attacker's (anti-bullying). The attempt is not spent; show "That node is still growing. Try a closer match."
- A matching idempotency key already exists (return the first report; do not resolve twice).

Other shield rules:

- Newbie shield: 24 hours from account creation. Cannot be raided. **Attacking does not break it.**
- After a successful raid against you: 8-hour shield. If you send a raid while this shield is up, the shield ends (you chose to fight).
- You cannot raid while... you can raid, but it breaks a non-newbie shield as above.
- Daily login streak reward: one stored **streak shield** token (max 1). Activating it starts an 8-hour shield if you do not already have one.

### 2.7 Defense win reward

Covered above: `20 * walls_level + 20 * turrets_level` Core, vault-capped.

### 2.8 Revenge

For 24 hours after you are successfully raided, the report shows **Revenge**. It highlights that base on the map, costs one normal raid attempt, adds +10 to stance percent, and does **not** bypass a shield or newbie shield. Only one Revenge bonus can be used per incoming raid.

---

## 3. Pulse layer

- **Pulse** is in-game Power. It goes up from the Pulse Beacon (idle) and from winning raids (stolen Pulse). It goes down when you are raided. It is never real VHP, never withdrawable, and never taken from a wallet.
- **Adopt a producer:** the player picks from a cached list of real Koinos producers (name + public VHP only; no addresses required in the UI if a public name exists; if only an address is known, show a shortened form in the app, and never put Carl's receiver address in source). One adoption at a time; changing is free and allowed once per reset window.
- **Producer boost:** `producer_boost_bp = 100 + floor(400 * producer_vhp / max_vhp)`, clipped to 100–500. `max_vhp` is the highest VHP in the cache (at least 1). A small producer still gives 1%. The top producer gives 5%. Combined with the beacon, total Core-rate bonus still caps at 8%. This is a read of **public** VHP only. The game never stakes, swaps, or moves a player's VHP for this boost.
- Cache producer VHP for 15 minutes in D1. Fetch from `KOINOS_RPC_URL` (env). If the RPC fails, keep the last good cache and show "Producer stats as of [time]. Boosts will update when the network is reachable."
- **Leaderboards (reset window / season / all-time):** (1) players by Pulse, (2) producers by the sum of their adopters' Pulse. House / test bots can be flagged `eligible_for_prizes = 0` and hidden from prize consideration later. v1 can show all live players and hide flagged bot accounts.
- **Optional weekly VHP prize:** flag `WEEKLY_PRIZE_ENABLED` defaults to **false**. v1 must **not** implement payouts. If the flag is false, a short note may say "A free weekly prize, funded by Knode or a sponsor, may come later. There is no entry fee, and player VHP is never taken to fund it." Turning this on needs a **lawyer's review** and Carl's explicit yes. If it is ever built, it is sponsor-funded, no entry fee, not player-funded, and bots are excluded.

---

## 4. VHP-to-Core purchases (flagged off at launch)

- Flag `VHP_PURCHASES_ENABLED` defaults to **false**. When false, the shop shows only free cosmetic unlocks and a quiet line: "Buying Core with VHP is not open yet."
- When (later) true: the player may buy fixed Core packages. The purchase is **one-way**. Core is **not withdrawable**. VHP is routed to Carl's producer. The destination address and VHP package prices live only in Wrangler secrets / env, never in the repo or the client bundle.
- Caps (config, defaults): at most **3 purchases per player per reset-week** (7 reset windows), and at most **5,000 Core** from purchases per player per reset-week. Reject anything over the cap.
- Suggested packages (Core amounts only; VHP prices are Carl's to set in secrets): 500, 1,500, 4,000.
- The free path stays fully competitive. 5,000 Core is a modest boost (a few hours of a mid-level Generator), not enough to max a base.
- Server grants Core only after a verified on-chain transfer matching the invoice. Never trust the client. This on-chain work is **Carl's later step**, not part of the launch build beyond a stub that stays disabled.
- **Lawyer's review is required before this flag is turned on.** This is product design, not legal advice. Feature-flag it so v1 can launch as a complete free game.

---

## 5. Revenue for Carl (no loot boxes, wagers, or entry fees)

1. **VHP-to-Core purchases** (flagged off until lawyer review): VHP goes to Carl's block producer.
2. **Base skins / cosmetics:** six free unlocks in v1 (see section 6). Extra paid skins use flag `COSMETICS_PURCHASES_ENABLED` (default false) and the same legal bucket as VHP-to-Core. Cosmetics never change power.
3. **Cosmetic season pass:** flag `SEASON_PASS_ENABLED` default false. When on, it may only grant cosmetics, never Pulse, Core rates, or raid power. Lawyer review if it costs VHP.
4. **Producer sponsorship slots:** v1 is config-only. Carl lists one or two featured producer names in config; they appear as map landmarks. No self-serve payment in v1.
5. **Delegation referral (copy only in v1):** a short, honest note that players who like the game can support a producer by delegating VHP outside the game. The game does not perform the delegation.

No loot boxes, no entry fees, no wagers, no paid randomness, no player-funded prizes.

---

## 6. Retention hooks (healthy)

- **Daily streak:** any authenticated action during a reset window counts that day. Missing **one** day per week does not break the streak (one skip). A 7-day streak grants one 8-hour streak-shield token (max 1 stored). Copy is calm; no fake countdown pressure.
- **7 PM ET / midnight UTC reset:** raid attempts and scout moves refill. The home screen has a "Tonight's Nodehold" strip: Core waiting, raids left, streak, time until reset.
- **Raid report inbox:** every raid (as attacker or defender) leaves a plain-language report. Unread count on the home screen.
- **Revenge:** section 2.8.
- **Seasons:** `SEASON_ID` in config (start at `1` or `preseason`). Season Pulse is a separate counter that can reset when Carl starts a new season. All-time Pulse is kept. No auto prizes in v1.
- **Clans:** not in v1. Leave a single "Clans are coming later" line off or in a future menu; do not build them.
- **Daily Card hook:** `GET /api/me/daily-hook` returns JSON: `{ coreWaiting, raidsLeft, scoutMovesLeft, streak, shieldEndsAt, resetAt }`. This is how a future Knode Daily Card can show "Collect Core · send one raid" without this game living inside KnodeGames2 yet.
- **Free cosmetics:** unlock a skin at streak 3, streak 7, Node Core 3, Node Core 5, first successful defense, first successful raid. Skins are cosmetic only.

Do not: take away earned Core or Pulse except by the published raid rules; use fake urgency; use loot boxes; require a purchase to stay competitive.

---

## 7. Tech architecture (one stack)

**Choice: Cloudflare Pages + Worker + D1. Own repo `nodehold`.**

Why this stack:

- One free Cloudflare account covers the static front end, the API, and the database.
- Raids must be **server-authoritative**. A static-only or client-only game would be cheatable.
- D1 is SQL, which is easy to test and to explain to a beginner.
- `wrangler dev` runs the Worker and D1 locally on Windows, with no paid account required.
- Koinos stays where it belongs: optional Kondor (or similar) login later, public RPC reads for producer VHP, and a flagged, later VHP purchase. v1 play is **guest-first** and complete without a wallet.

Why not KnodeGames2 for v1: a two-day build should not risk the live site. Why not Supabase for v1: Carl's existing Supabase project is for WinFairly; mixing a game into it is messy, and this stack keeps the front end and API together. Why not a full on-chain game for v1: too much contract work for a couple of days, and combat authority still needs a server or a heavy contract.

**Local and deploy shape:**

- `apps` is unnecessary; one repo: `src/web` (Vite React), `src/worker` (Hono API), `src/game` (pure rules, no I/O), `migrations/`, `tests/`.
- `npx wrangler dev` serves the API and the built (or Vite-proxied) front end on `http://localhost:8787`.
- Auth: `POST /api/auth/guest` creates a player and sets a signed httpOnly cookie. `SESSION_SECRET` is a Wrangler secret (local: `.dev.vars`). Optional later: `POST /api/auth/kondor` with a signed message to attach a Koinos address. Never store a private key.
- Guest is enough to play 100% of v1 except the flagged VHP purchase.

**Honest free-tier limits** (Cloudflare Workers / Pages / D1 free plan, as published in Cloudflare's docs):

| Resource | Free plan | Comfort zone | When it would cost money |
|---|---|---|---|
| Worker / Pages Function requests | 100,000 per day, reset at 00:00 UTC | About 2,000 daily players at ~20 API calls per visit (static assets do not count) | Workers Paid is **$5 per month** to raise the cap. Ask Carl first. Over the cap, players see error 1027. |
| Worker CPU | 10 ms per request on free | Fine if handlers stay thin and D1 I/O is not counted as CPU | If a handler hits the CPU limit (error 1102), stop and ask Carl before upgrading. |
| D1 reads | 5 million rows/day | Comfortable if map and boards use indexes (`sector_id, x, y`, Pulse rank) | Paid plan. Ask first. Over the cap, queries fail for the rest of the UTC day. |
| D1 writes | 100,000 rows/day | Comfortable because GET does not write. Mutations only. | Same. A write-on-every-poll design would blow this — do not do that. |
| D1 storage | 5 GB total, 10 databases | Plenty for v1 | Paid plan if storage were ever exceeded. Ask first. |
| Pages builds | 500 per month, 20,000 files, 25 MiB per file | Plenty | A paid Pages/Workers plan, only with Carl's OK. |
| Koinos RPC | Public URL, free, may rate-limit | Cache 15 minutes | A paid or self-hosted RPC would be a new cost. Ask first. |

v1 must run entirely on the free plan. If traffic or CPU approaches a cap, the app should degrade politely and we ask Carl before any paid upgrade.

---

## 8. Data model, API, tick math, anti-cheat

### 8.1 Tables (D1, SQLite)

`players`: id (text pk), display_name, guest_key_hash, koinos_address (nullable, unique), sector_id, x, y, core, pulse, season_pulse, core_updated_at, pulse_updated_at, node_core_lvl, generator_lvl, vault_lvl, walls_lvl, turrets_lvl, raid_camp_lvl, pulse_beacon_lvl, adopted_producer_id (nullable), adopted_at, shield_ends_at, newbie_shield_ends_at, raids_used, scouts_used, period_id, streak, streak_skips_used_week, streak_week_id, streak_shield_tokens, last_seen_period_id, revision (integer, optimistic lock), eligible_for_prizes (default 1), created_at.

`sectors`: id, kind (`nursery` | `open`), created_at.

`scouts`: player_id pk, sector_id, x, y, moves_used, period_id.

`scouts_intel`: player_id, target_id, walls_lvl, turrets_lvl, node_core_lvl, shielded, expires_at, PRIMARY KEY (player_id, target_id).

`raids`: id, attacker_id, defender_id, stance, revenge (0/1), idempotency_key UNIQUE, period_id, attack, defense, winner (`attacker` | `defender`), loot_core, loot_pulse, defense_reward_core, created_at.

`reports`: id, player_id, raid_id, role (`attacker` | `defender`), unread (0/1), body, created_at.

`producers_cache`: producer_id, display_name, vhp, updated_at, featured (0/1).

`invoices`: id, player_id, kind (`core` | `cosmetic` | `pass`), package_id, core_amount, status (`disabled` | `pending` | `paid` | `cancelled`), created_at. No chain data in v1 while the flag is off; when later enabled, store only a tx id after server verification, never keys.

`cosmetics`: player_id, skin_id, unlocked_at, PRIMARY KEY (player_id, skin_id).

`config`: key, value (feature flags and `SEASON_ID`, `SPONSOR_PRODUCER_IDS` as names).

`periods`: id (the UTC date of the reset, e.g. `2026-12-02` for the window starting 00:00 UTC 2 Dec), starts_at, ends_at.

Indexes: `players(sector_id, x, y)`, `players(pulse desc)`, `players(season_pulse desc)`, `players(adopted_producer_id)`, `reports(player_id, unread)`, `raids(idempotency_key)`, `producers_cache(vhp desc)`.

### 8.2 API

All mutating routes require the session cookie, check `revision` where they change the base, and return the new revision.

- `GET /api/health`
- `POST /api/auth/guest` — create or resume
- `POST /api/auth/logout`
- `GET /api/me` — player, computed Core/Pulse, flags, reset time (no write)
- `GET /api/me/daily-hook` — Daily Card payload (no write)
- `GET /api/base` — buildings, costs, next-level gates (no write)
- `POST /api/base/collect` — persist accrued Core/Pulse (optional; upgrades also persist)
- `POST /api/buildings/:type/upgrade` — type is one of the seven slugs
- `GET /api/map?sector=&x=&y=` — tiles and visible bases
- `POST /api/scout/move` — `{ dir: "n"|"s"|"e"|"w" }`
- `POST /api/raids` — `{ defenderId, stance, revenge?, idempotencyKey }`
- `GET /api/reports` and `POST /api/reports/:id/read`
- `GET /api/producers` and `POST /api/producers/:id/adopt`
- `GET /api/leaders?board=pulse|season|producer`
- `POST /api/shields/streak` — spend a streak-shield token
- `GET /api/shop` — skins and flag-aware purchase stubs
- `POST /api/shop/buy` — must 403 when flags are off

### 8.3 Anti-cheat

- Combat and loot exist only on the Worker. Ignore client-supplied totals.
- Use server time, never the client's clock.
- Optimistic `revision` on the player row; reject stale upgrades and raids (409).
- Idempotency keys on raids (and future invoices).
- Rate limit: 1 raid request per 2 seconds per player; 1 upgrade per second; sensible caps on map polls.
- Spend checks and vault math only after server-side tick.
- Feature-flagged purchases never grant Core without a verified transfer (and not at all in v1).
- Do not expose other players' exact current Core. After a scout, show a band (e.g. "stockpile looks light / fair / heavy") plus the defense mix.

---

## 9. Screens (wireframes)

All screens share a top bar: name, Core (live count), Pulse, raids left, shield badge, time to reset. Bottom nav on phone: Base, Map, Reports, Pulse, Menu.

1. **First run / guest.** Centered title "Nodehold." Line: "Grow your node. Raid nearby bases. Core stays in the game." Buttons: "Play free" and "How it works." Small print from section 1.
2. **Base (home).** Center: a simple 2D yard, seven building tiles in a compact layout (Core in the middle, the others around it). Each tile shows name, level, and one effect line (e.g. "120 Core/hour"). A selected tile opens a sheet: next cost, gate ("Upgrade Node Core first"), and Upgrade. "Tonight's Nodehold" strip under the top bar. If a report is unread, a dot on Reports.
3. **How it works.** Four short steps, then Close. No jargon.
4. **Map.** A pan-and-zoom 32×32 grid. Your home is marked. Your scout is a distinct mark. Occupied tiles are nodes. Tapping a tile either moves the scout (if adjacent and moves remain) or shows "Move closer." Tapping a base in range opens the raid sheet. A legend: you, scout, neighbor, shielded, sponsor landmark.
5. **Raid confirm.** Target's last-known mix (or "Scout this base first"). Three stance buttons with one line each: "Strike beats walls-heavy. Siege beats turrets-heavy. Swarm beats a balanced base." Expected outcome is **not** a spoiler of loot; it may say "Your camp is stronger / even / weaker than their last-known defense." Button: "Send raid" (uses 1 attempt). If shielded: "This node is shielded until [time]."
6. **Raid result.** Win or defend, loot or consolation, new shield if any, Revenge if you were the defender and lost. Button: "Back to map."
7. **Reports.** A list, newest first: "You raided [name] · +1,000 Core · +10 Pulse" or "[name] raided you · they took 400 Core · shield until [time] · Revenge." Tap to open the result.
8. **Pulse / producer.** Current Pulse, adopted producer, 1–5% boost, a short "wallets are not raided" line. List of producers (name, public VHP, boost). Adopt button. Two boards: players, producers.
9. **Shop / cosmetics.** Free unlocks and equipped skin. If purchase flags are off, no buy buttons for Core or a pass — only the "not open yet" line.
10. **Menu.** How it works, season name, flags-safe account line (guest; optional wallet later), "Free to play," credits. No settings that change rules.

Phone first (360 px). Desktop can show Base and Map side by side, but it is not required for v1.

---

## 10. Claude Code prompt pack

There are **5 prompts**, in `prompts/` of the build pack. Before Prompt 1, drag this outline into the Claude Code chat (or paste it). Each prompt repeats the ground rules at the top of this file.

After the prompts, see also the Claude Project kit (`claude-project-kit/`) if Carl is using a Claude Project and the self-building harness (`CLAUDE.md`, `TASKS.md`, `npm run check`).

**Prompt 1 — Foundation:** repo scaffold, D1 schema, session auth, pure math module + unit tests, feature flags default off, empty app chrome, `npm run check`, local `wrangler dev`.

**Prompt 2 — Base and economy:** new-player setup, tick-on-read, upgrades and Node Core gate, vault cap, Base screen, first-run how-to-play, tests.

**Prompt 3 — Map and raids:** sector map, scout moves, server-authoritative deterministic raids, shields, loot caps, reports, revenge, anti-bully, headless raid smoke test.

**Prompt 4 — Pulse and retention:** producer cache and adopt, boost cap, leaderboards, streak and reset, Daily Card hook, cosmetics unlocks, shop stubs, flags still off, no prize payouts.

**Prompt 5 — Polish and launch readiness:** copy, mobile, accessibility, full `npm run check`, README for Windows, confirm no secrets and flags off, then **stop and ask** "Ready to push branch game/nodehold?" Do not push or deploy.

### Launch checklist (Carl does these himself)

1. Play the local build and walk the "How to check it worked" list from Prompt 5.
2. Have a lawyer review VHP-to-Core, any cosmetic VHP purchase, and any weekly VHP prize **before** those flags are turned on. v1 can launch with all of those flags off.
3. Create a free Cloudflare account if he does not have one. Do not upgrade to a paid plan unless he has agreed to the cost.
4. Put secrets in Wrangler only (`SESSION_SECRET`, later `KOINOS_RPC_URL` if not public, later purchase secrets). Never paste keys into chat, GitHub, or the repo.
5. When he wants a GitHub repo, create `nodehold` (private is fine) and **approve a push** of `game/nodehold`. Nobody pushes without that yes.
6. Deploy to Cloudflare Pages / Workers only after he asks to publish. Point a subdomain later if he wants (`nodehold.knodegames.com`).
7. Guest play must work with **no** on-chain game id and no VHP transfer. On-chain purchase wiring is a later, separate step he owns, after legal review.
8. Keep `VHP_PURCHASES_ENABLED`, `COSMETICS_PURCHASES_ENABLED`, `SEASON_PASS_ENABLED`, and `WEEKLY_PRIZE_ENABLED` false until he turns them on after review.
9. If the dashboard approaches 100,000 Worker requests a day, 100,000 D1 writes a day, or CPU errors, stop and decide before paying $5/month for Workers Paid.
10. Never share contract addresses, keys, or wallet addresses publicly.

---

## 11. Balance sheet, risks, and open questions

The building table in section 2.2 is the balance sheet. Combat and loot formulas, including both worked examples, are in section 2.5.

**Risks**

- Unfair-feeling loot: mitigated by the vault, the 10–20% band, the per-raid cap, the 8-hour shield, and newbie / anti-bully rules.
- Looking like gambling or a money transmitter: mitigated by one-way non-withdrawable Core, Pulse instead of stealable VHP, flags off at launch, and a lawyer review before any real VHP moves.
- "Invest to win" from producer VHP: boost is only 1–5%, combined cap 8%, free path competitive, purchase cap 5,000 Core/week.
- Free-tier ceilings: design avoids write-on-GET; still ask before any paid plan.
- 10 ms Worker CPU: keep handlers thin; if error 1102 appears, ask before upgrading.
- Scope creep (live movement, 3D, clans, real-time combat, prize payouts): out of v1.
- Public RPC downtime: use the last cache and say so.
- Legal uncertainty: do not turn flags on without review. This outline is not legal advice.

**Open questions for Carl** (batch these; do not block the free v1 build)

1. Confirm a new repo named `nodehold` (recommended) rather than a folder in KnodeGames2.
2. Confirm all money-related flags stay off at launch (recommended).
3. Confirm the 3-purchase and 5,000 Core weekly caps for a later enablement.
4. Later domain: a subdomain of knodegames.com, or a path? Not needed for local v1.
5. He will enter any producer destination and VHP prices into secrets himself, never in chat.
6. Season 1 start: ship as `preseason`, or name a start date later.
7. Cosmetics at launch: free unlocks only (recommended), or also a paid shop after legal review.

---

## Appendix: slugs and copy words

Building slugs: `node_core`, `generator`, `vault`, `walls`, `turrets`, `raid_camp`, `pulse_beacon`.

Stances: `strike`, `siege`, `swarm`.

Player-facing resource names: Core, Pulse. Never call Pulse "VHP." Never say players steal VHP.

