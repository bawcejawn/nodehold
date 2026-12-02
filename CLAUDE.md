# CLAUDE.md — Nodehold

You are building Nodehold, a free-to-play idle base-defense game. The design is locked in `NODEHOLD_OUTLINE.md`. Follow it.

## Standing rules

- Work only on branch `game/nodehold`. Never commit to `main`.
- Never push, open a pull request, merge, deploy, or publish unless Carl has just said yes in this session.
- Never read, create, print, or use private keys, seed phrases, passwords, or tokens. Never put wallet addresses or contract addresses in source, tests, docs, or screenshots. `.dev.vars` is gitignored. Only `.dev.vars.example` with empty placeholders may be committed.
- Nothing may cost money beyond Carl's existing Claude Pro and Cursor subscriptions. Do not upgrade Cloudflare or buy APIs.
- Free to play, not gambling. No entry fees, wagers, player-funded prizes, loot boxes, or paid randomness. Do not use the words bet, wager, odds, parlay, jackpot, or gamble in player-facing text. Real VHP is never taken from another player. Core cannot be cashed out.
- Keep `VHP_PURCHASES_ENABLED`, `COSMETICS_PURCHASES_ENABLED`, `SEASON_PASS_ENABLED`, and `WEEKLY_PRIZE_ENABLED` false.
- Do not build clans, 3D or live walking, real-time combat, or prize payouts. Exception: Carl approved live troop drops in raids on 2026-12-02 (the server re-sims the taps).

## Harness loop

1. Read this file, `TASKS.md`, and `PROGRESS.md`.
2. Pick the first unchecked task in the current phase of `TASKS.md`.
3. Implement it.
4. Run `npm run check`.
5. If it is red, fix and rerun until green. Do not skip tests.
6. Commit locally on `game/nodehold` (never push) with the task id in the message.
7. Mark the task done in `TASKS.md` and append a short note to `PROGRESS.md`.
8. Repeat.
9. Stop only for a question Carl must answer, for push / publish approval, or for secrets, keys, or spending.

## Current phase

All five phases are done (2026-12-01). v1 is feature-complete on branch `game/nodehold`. Next steps are Carl's launch checklist in README.md. Carl approved pushing this branch and opening a pull request; deploying still needs his separate yes.
