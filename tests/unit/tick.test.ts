import { describe, expect, it } from 'vitest';
import { BOOST_CAP_BP, accrueCore, combinedBoostBp, coreEarned, fitIntoVault, pulseEarned } from '../../src/game';

const HOUR = 3_600_000;

describe('idle Core tick', () => {
  it('a level-1 Generator makes 60 Core an hour and 1,440 a day', () => {
    expect(coreEarned(60, HOUR, 0)).toBe(60);
    expect(coreEarned(60, 24 * HOUR, 0)).toBe(1440);
  });

  it('floors partial Core', () => {
    expect(coreEarned(60, 59_999, 0)).toBe(0);
    expect(coreEarned(60, 60_000, 0)).toBe(1);
    expect(coreEarned(120, 90 * 60_000, 0)).toBe(180);
  });

  it('applies a boost in basis points', () => {
    // 5% boost on 120/hour for 10 hours = 1,260
    expect(coreEarned(120, 10 * HOUR, 500)).toBe(1260);
  });

  it('stays exact over very long absences', () => {
    expect(coreEarned(480, 365 * 24 * HOUR, 800)).toBe(Math.floor((480 * 365 * 24 * 10800) / 10000));
  });

  it('returns 0 for no elapsed time or clock skew', () => {
    expect(coreEarned(60, 0, 0)).toBe(0);
    expect(coreEarned(60, -5000, 0)).toBe(0);
  });
});

describe('8% boost cap', () => {
  it('caps producer + beacon at 800 bp', () => {
    expect(BOOST_CAP_BP).toBe(800);
    expect(combinedBoostBp(500, 350)).toBe(800);
    expect(combinedBoostBp(300, 350)).toBe(650);
    expect(combinedBoostBp(0, 0)).toBe(0);
  });

  it('coreEarned never applies more than 8% plus the Hard Fork bonus (33%) even if asked to', () => {
    expect(coreEarned(100, 100 * HOUR, 5000)).toBe(13300);
  });
});

describe('vault overflow', () => {
  it('discards idle Core above capacity', () => {
    expect(accrueCore(1900, 500, 2000)).toBe(2000);
    expect(accrueCore(2000, 500, 2000)).toBe(2000);
    expect(accrueCore(100, 500, 2000)).toBe(600);
  });

  it('keeps Core that is already above capacity but does not grow it', () => {
    expect(accrueCore(10_000, 500, 5500)).toBe(10_000);
  });

  it('fits defense rewards into the vault', () => {
    expect(fitIntoVault(1950, 120, 2000)).toBe(2000);
    expect(fitIntoVault(100, 120, 2000)).toBe(220);
  });
});

describe('Pulse tick', () => {
  it('Beacon level 1 makes 2 Pulse an hour, no cap', () => {
    expect(pulseEarned(1, HOUR)).toBe(2);
    expect(pulseEarned(8, 1000 * HOUR)).toBe(16000);
    expect(pulseEarned(1, HOUR - 1)).toBe(1);
  });
});
