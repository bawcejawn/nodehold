import { describe, expect, it } from 'vitest';
import { INDEX_PAGES, STRAYS_PER_DAY, UNIT_KINDS, type UnitKind, bestIndexTitle, nextPrime, pageProgress, primeStray, strayKind } from '../../src/game';

describe('node index', () => {
  it('has a raider page, a defender page and a Prime page covering every unit', () => {
    expect(INDEX_PAGES.map((p) => p.id)).toEqual(['raiders', 'defenders', 'prime']);
    expect(new Set([...INDEX_PAGES[0]!.kinds, ...INDEX_PAGES[1]!.kinds])).toEqual(new Set(UNIT_KINDS));
    expect(INDEX_PAGES[2]!.kinds).toEqual(UNIT_KINDS);
  });

  it('Prime strays are fixed by day, on a real spot, and show up often but not daily', () => {
    let days = 0;
    for (let d = 20000; d < 20200; d++) {
      const i = primeStray(d);
      expect(primeStray(d)).toBe(i);
      if (i === null) continue;
      days++;
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(STRAYS_PER_DAY);
    }
    expect(days).toBeGreaterThan(60);
    expect(days).toBeLessThan(140);
  });

  it('nextPrime names the day, the unit and the spot', () => {
    const p = nextPrime(20000)!;
    expect(primeStray(20000 + p.inDays)).toBe(p.index);
    expect(strayKind(20000 + p.inDays, p.index)).toBe(p.kind);
    for (let d = 0; d < p.inDays; d++) expect(primeStray(20000 + d)).toBeNull();
  });

  it('counts a page as full only with every unit (or Prime form) found', () => {
    const raiders = INDEX_PAGES[0]!;
    const some = new Set<UnitKind>(['dart', 'ram']);
    expect(pageProgress(raiders, some, new Set())).toEqual({ found: 2, total: 4, full: false });
    expect(pageProgress(raiders, new Set(UNIT_KINDS), new Set()).full).toBe(true);
    expect(pageProgress(INDEX_PAGES[2]!, new Set(UNIT_KINDS), new Set(['dart'])).found).toBe(1);
  });

  it('the best title comes from the latest page claimed', () => {
    expect(bestIndexTitle([])).toBeNull();
    expect(bestIndexTitle(['raiders'])).toBe('Raid Collector');
    expect(bestIndexTitle(['raiders', 'prime'])).toBe('Prime Archivist');
  });
});
