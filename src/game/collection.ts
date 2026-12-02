// Node Index: a collection of every unit you have found, plus rare Prime forms.
// Prime strays appear on fixed days at fixed spots, the same for everyone. Always free, never bought.
import { worldEventFor } from './events';
import { STRAYS_PER_DAY, UNIT_KINDS, UNITS, type UnitKind, strayKind } from './units';

export type IndexPageId = 'raiders' | 'defenders' | 'prime';

export interface IndexPage {
  id: IndexPageId;
  name: string;
  kinds: readonly UnitKind[];
  /** True when the page needs the Prime form of each unit. */
  prime: boolean;
  /** Core paid once when the page is full. */
  core: number;
  /** A title you keep. Just a name, no power. */
  title: string;
}

export const INDEX_PAGES: readonly IndexPage[] = [
  { id: 'raiders', name: 'Raiders', kinds: UNIT_KINDS.filter((k) => UNITS[k].role === 'raider'), prime: false, core: 400, title: 'Raid Collector' },
  { id: 'defenders', name: 'Defenders', kinds: UNIT_KINDS.filter((k) => UNITS[k].role === 'defender'), prime: false, core: 400, title: 'Wall Keeper' },
  { id: 'prime', name: 'Prime forms', kinds: UNIT_KINDS, prime: true, core: 2000, title: 'Prime Archivist' },
];

export function isIndexPage(id: string): id is IndexPageId {
  return INDEX_PAGES.some((p) => p.id === id);
}

function mix(day: number): number {
  let h = Math.imul((day % 100000) + 91, 2246822519) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 16), 2654435761);
  h ^= h >>> 13;
  return h >>> 0;
}

/** Which stray spot (if any) holds a Prime unit on this day. About every other day, and every day in Prime Week. */
export function primeStray(day: number): number | null {
  const h = mix(day);
  if (h % 2 !== 0 && !worldEventFor(day).primeDaily) return null;
  return (h >>> 1) % STRAYS_PER_DAY;
}

/** The next day (from today) with a Prime stray, within two weeks. */
export function nextPrime(day: number): { inDays: number; kind: UnitKind; index: number } | null {
  for (let d = 0; d < 14; d++) {
    const i = primeStray(day + d);
    if (i !== null) return { inDays: d, kind: strayKind(day + d, i), index: i };
  }
  return null;
}

export interface PageProgress {
  found: number;
  total: number;
  full: boolean;
}

export function pageProgress(page: IndexPage, owned: ReadonlySet<UnitKind>, primes: ReadonlySet<UnitKind>): PageProgress {
  const have = page.prime ? primes : owned;
  const found = page.kinds.filter((k) => have.has(k)).length;
  return { found, total: page.kinds.length, full: found === page.kinds.length };
}

/** The best title among claimed pages (later pages rank higher). */
export function bestIndexTitle(claimed: Iterable<string>): string | null {
  const set = new Set(claimed);
  for (const p of [...INDEX_PAGES].reverse()) if (set.has(p.id)) return p.title;
  return null;
}
