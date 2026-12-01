# Nodehold

A free-to-play idle base-defense game for Knode Games, themed around Koinos nodes.
Your node makes **Core** while you are away. Spend Core on seven buildings, walk a
scout across a 32×32 map, and raid nearby bases for a capped share of their
unprotected Core and **Pulse**. Pulse is in-game Power: it is not real VHP and it
cannot be cashed out. Wallets are never raided.

- Free to play. No entry fees, no wagers, no loot boxes, no paid randomness.
- Guest play is the whole game. A Koinos wallet (Kondor) is optional and only
  saves your base so you can open it on another device. Signing in never moves
  VHP or KOIN, and the game never sees keys.
- All money-related feature flags are **off**: `VHP_PURCHASES_ENABLED`,
  `COSMETICS_PURCHASES_ENABLED`, `SEASON_PASS_ENABLED`, `WEEKLY_PRIZE_ENABLED`.

The locked design is in [`NODEHOLD_OUTLINE.md`](NODEHOLD_OUTLINE.md). Build progress is in
[`TASKS.md`](TASKS.md) and [`PROGRESS.md`](PROGRESS.md).

## Play online

- **Practice version (GitHub Pages):** https://bawcejawn.github.io/nodehold/ . The whole game runs in your browser and saves in that browser only. You raid computer-run bases, and **Menu → Practice tools** lets you skip time ahead. It is rebuilt automatically every time `main` changes.
- **Multiplayer version (Cloudflare, free plan):** one shared server and database, so players can scout and raid each other. Set up with the launch checklist below.

---

## Play it on your Windows PC (beginner steps)

You only do this once. Each numbered step is one thing to do.

### A. Install the tools

1. Open **Microsoft Edge** (or Chrome) and go to **https://nodejs.org**.
2. Click the big green **LTS** download button. Open the file when it finishes and click **Next** on every screen, then **Install**, then **Finish**. Keep the default options.
3. Go to **https://git-scm.com/download/win**. Click **Click here to download**. Open the file and click **Next** on every screen, then **Install**, then **Finish**.
4. Click the **Start** button, type **PowerShell**, and click **Windows PowerShell**. A blue or black window opens. This is where you type the commands below.
5. Type `node -v` and press **Enter**. You should see something like `v22.11.0`. Then type `git --version` and press **Enter**. You should see `git version 2.…`.
   If either says "not recognized", close PowerShell, open it again, and retry.

### B. Get the game onto your PC

6. In PowerShell, type each line and press **Enter** after each one:

   ```powershell
   cd $HOME
   git clone https://github.com/bawcejawn/nodehold.git
   cd nodehold
   git checkout game/nodehold
   ```

   You should see `Switched to a new branch 'game/nodehold'` (or `Already on`).

7. Install the game's parts (this takes a minute or two):

   ```powershell
   npm install
   ```

   It is fine if you see a few yellow "warn" lines. It worked if the last lines say `added … packages`.

8. Set up your local game database and your private local settings file:

   ```powershell
   npm run setup
   ```

   This makes a file called `.dev.vars` with a random secret that only lives on your PC (git ignores it, so it is never uploaded). It also creates the local database and adds three **demo** producers so the Pulse screen has something to show. You should see `Created .dev.vars…` and green check marks next to `0001_init.sql`.

### C. Play

9. Start the game:

   ```powershell
   npm run dev
   ```

   Wait until you see `Ready on http://localhost:8787`. If Windows asks whether to allow network access, click **Allow**.

10. Open **http://localhost:8787** in Edge or Chrome. You should see the **Nodehold** title and a **Play free** button.
11. To stop the game, click on the PowerShell window and press **Ctrl + C**. To play again later, open PowerShell and type `cd $HOME\nodehold` then `npm run dev`.

### What you should see (how to check it worked)

- [ ] **Play free** opens your base with **200 Core** and **100 Pulse**, and a **How it works** box. Click **Close**.
- [ ] Seven buildings, all **Lv 1**. The Core number in the top bar goes up about once a minute (60 Core an hour).
- [ ] Refresh the page (press **F5**). You are still on the same base, with the same name.
- [ ] Tap **Node Core** → **Upgrade** (costs 150 Core). Then tap **Generator**: it now costs 150 Core and can be upgraded. Before Node Core 2, Generator said "Upgrade Node Core first."
- [ ] Tap **Map**. You see your home (green), your scout (gold dot), and some neighbor bases (grey). Tap a tile next to your scout to move it. Moving next to a base scouts it.
- [ ] Tap a base that has a gold ring (in range), pick **Strike**, **Siege** or **Swarm**, and press **Send raid**. A result appears. At Raid Camp level 1 most raids are held off; upgrade Raid Camp to win.
- [ ] **Reports** lists the raid. **Pulse** shows producers you can adopt and the leaderboards. **Menu → Skins** shows the free skins.

### Run the full check (lint, types, tests, raid smoke test)

```powershell
npm run check
```

It is green when the last line says `smoke: all raid checks passed`.

---

## How it is built

| Part | Where | What |
|---|---|---|
| Game rules | `src/game/` | Pure integer math: costs, idle tick, combat, loot, shields, streaks. No I/O. |
| API | `src/worker/` | Cloudflare Worker using Hono. The **only** place raids are resolved. |
| Database | `migrations/0001_init.sql` | Cloudflare D1 (SQLite). |
| Web app | `src/web/` | Vite + React + TypeScript, phone first (360 px). |
| Tests | `tests/unit`, `tests/api`, `tests/smoke` | Unit tests, API tests against a local D1, and the raid smoke test. |

One Worker serves both the API (`/api/*`) and the built web app (Workers static
assets), all on the Cloudflare **free** plan. GET routes never write to the
database; Core is computed on read and saved only when you do something.

### Settings

`wrangler.toml` holds the public settings (flags, season id, sponsor landmark names).
Private settings go in `.dev.vars` on your PC, or Wrangler secrets for the live game.
Never commit `.dev.vars`, and never paste these values into chat or GitHub.

| Name | Where | What |
|---|---|---|
| `SESSION_SECRET` | `.dev.vars` / Wrangler secret | Signs login cookies. `npm run setup` makes one for local play. |
| `KOINOS_RPC_URL` | `.dev.vars` / Wrangler secret | A public Koinos RPC address for reading producer VHP. Optional. |
| `KOINOS_VHP_CONTRACT_ID` | `.dev.vars` / Wrangler secret | The VHP token contract id, used to read public balances. Optional. |
| `PRODUCERS_JSON` | `.dev.vars` / Wrangler secret | The producer list, like `[{"id":"short-name","name":"Shown name","address":"…"}]`. Optional. |
| `SEASON_ID` | `wrangler.toml` | `preseason` until you start Season 1. |
| `SPONSOR_PRODUCER_NAMES` | `wrangler.toml` | Up to two producer names shown as map landmarks. |

Without the three producer settings the live game simply shows "The producer list
is not set up yet." Producer stats refresh every 15 minutes (a free cron trigger);
if the RPC is down, the last numbers stay and the Pulse screen says how old they are.

---

## Launch checklist (Carl does these; the tools do not)

1. Play the local build and walk the "What you should see" list above.
2. Have a lawyer review VHP-to-Core, any cosmetic VHP purchase, and any weekly VHP prize **before** those flags are turned on. v1 launches with all of those flags off.
3. Create a free Cloudflare account at https://dash.cloudflare.com/sign-up if you do not have one. Do not upgrade to a paid plan unless you have agreed to the cost.
4. In PowerShell in the `nodehold` folder, run `npx wrangler login` and click **Allow** in the browser.
5. Run `npx wrangler d1 create nodehold`. Copy the `database_id` it prints into `wrangler.toml` (it replaces the zeros). A database id is not a secret.
6. Run `npx wrangler d1 migrations apply nodehold --remote`.
7. Put secrets in Wrangler only. Run `npx wrangler secret put SESSION_SECRET` and, when it asks, paste a long random value you made yourself on your PC (for example the output of `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). Later, the producer settings the same way. Never paste keys into chat, GitHub, or the repo.
8. Approve the push of branch `game/nodehold` and the merge into `main` when you are happy. Nobody pushes or deploys without your yes.
9. Deploy only when you decide to publish: `npm run build` then `npx wrangler deploy`. Point a subdomain later if you want (`nodehold.knodegames.com`).
10. Guest play must work with **no** on-chain game id and no VHP transfer. On-chain purchase wiring is a later, separate step you own, after legal review.
11. Keep `VHP_PURCHASES_ENABLED`, `COSMETICS_PURCHASES_ENABLED`, `SEASON_PASS_ENABLED`, and `WEEKLY_PRIZE_ENABLED` false until you turn them on after review.
12. If the Cloudflare dashboard approaches 100,000 Worker requests a day, 100,000 D1 writes a day, or shows CPU errors (1102), stop and decide before paying $5/month for Workers Paid.
13. Never share contract addresses, keys, or wallet addresses publicly.
