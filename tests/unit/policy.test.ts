// Guard rails from CLAUDE.md, checked on every `npm run check`.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

const playerFacing = [...files('src/web'), ...files('src/worker'), ...files('src/game')].filter((f) => /\.(tsx?|html|css)$/.test(f));

describe('player-facing text', () => {
  it('never uses gambling words', () => {
    for (const f of playerFacing) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/\b(bet|bets|betting|wager\w*|odds|parlay\w*|jackpot\w*|gambl\w*)\b/i);
    }
  });

  it('never says players steal or take VHP', () => {
    for (const f of playerFacing) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/\b(steal|stole|stolen|take|took|raid)\w*\s+(\w+\s+){0,2}VHP\b/i);
    }
  });
});

describe('secrets and flags', () => {
  it('.dev.vars is gitignored and the example has empty values only', () => {
    expect(readFileSync('.gitignore', 'utf8')).toMatch(/^\.dev\.vars$/m);
    const example = readFileSync('.dev.vars.example', 'utf8');
    for (const line of example.split('\n')) {
      if (line.startsWith('#') || line.trim() === '') continue;
      expect(line).toMatch(/^[A-Z_]+=$/);
    }
  });

  it('wrangler.toml keeps all four money flags false', () => {
    const toml = readFileSync('wrangler.toml', 'utf8');
    for (const flag of ['VHP_PURCHASES_ENABLED', 'COSMETICS_PURCHASES_ENABLED', 'SEASON_PASS_ENABLED', 'WEEKLY_PRIZE_ENABLED']) {
      expect(toml).toMatch(new RegExp(`^${flag} = "false"$`, 'm'));
    }
    expect(toml).not.toMatch(/SESSION_SECRET\s*=/);
  });

  it('no Koinos-style addresses or private keys are committed in source or tests', () => {
    const all = [...files('src'), ...files('tests'), ...files('migrations'), ...files('scripts'), 'wrangler.toml', 'README.md'];
    for (const f of all) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/\b1[1-9A-HJ-NP-Za-km-z]{32,33}\b/); // base58 Koinos address
      expect(text, f).not.toMatch(/\b5[HJK][1-9A-HJ-NP-Za-km-z]{49}\b/); // WIF private key
    }
  });

  it('there is no payout code', () => {
    for (const f of files('src')) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/\b(payout|pay_out|sendPrize|transferVhp)\b/i);
    }
  });
});
