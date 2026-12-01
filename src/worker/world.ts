import { NEWBIE_SHIELD_MS, SECTOR_SIZE, periodId } from '../game';
import { randomId } from './crypto';

/** Landmark tiles for featured producers (config only). Bases are never placed here. */
export const LANDMARK_TILES: readonly { x: number; y: number }[] = [
  { x: 4, y: 4 },
  { x: 27, y: 27 },
];

const MIN_SAFE_FREE_TILES = 20;

interface Occupant {
  x: number;
  y: number;
  node_core_lvl: number;
}

function key(x: number, y: number): string {
  return `${x},${y}`;
}

/** Tiles where a new player may be placed: empty, not a landmark, not next to Node Core 4+. */
export function safeTiles(occupants: Occupant[]): { x: number; y: number }[] {
  const taken = new Set(occupants.map((o) => key(o.x, o.y)));
  for (const l of LANDMARK_TILES) taken.add(key(l.x, l.y));
  const danger = new Set<string>();
  for (const o of occupants) {
    if (o.node_core_lvl < 4) continue;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) danger.add(key(o.x + dx, o.y + dy));
  }
  const out: { x: number; y: number }[] = [];
  for (let x = 0; x < SECTOR_SIZE; x++)
    for (let y = 0; y < SECTOR_SIZE; y++) {
      const k = key(x, y);
      if (!taken.has(k) && !danger.has(k)) out.push({ x, y });
    }
  return out;
}

function randomInt(maxExclusive: number): number {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return (b[0] as number) % maxExclusive;
}

/**
 * Pick a tile close to other bases (2 to 4 tiles from the nearest one) so a new
 * player has neighbors to scout, but is never right next to anyone.
 */
export function pickTile(occupants: Occupant[]): { x: number; y: number } | null {
  const tiles = safeTiles(occupants);
  if (tiles.length === 0) return null;
  if (occupants.length === 0) {
    const center = tiles.filter((t) => Math.abs(t.x - 16) <= 2 && Math.abs(t.y - 16) <= 2);
    const pool = center.length > 0 ? center : tiles;
    return pool[randomInt(pool.length)] ?? null;
  }
  const near = tiles.filter((t) => {
    let best = Infinity;
    for (const o of occupants) best = Math.min(best, Math.abs(o.x - t.x) + Math.abs(o.y - t.y));
    return best >= 2 && best <= 4;
  });
  const pool = near.length > 0 ? near : tiles;
  return pool[randomInt(pool.length)] ?? null;
}

const BOT_NAMES = ['Relay Outpost', 'Quiet Validator', 'Old Archive', 'Signal Tower', 'Mempool Camp', 'Ledger Den'];

/** House bases so a brand-new world always has something to scout and raid. Hidden from boards. */
const BOT_LAYOUT: readonly { dx: number; dy: number; node: number; walls: number; turrets: number; vault: number }[] = [
  { dx: -3, dy: 0, node: 1, walls: 1, turrets: 1, vault: 1 },
  { dx: 3, dy: 0, node: 2, walls: 2, turrets: 1, vault: 2 },
  { dx: 0, dy: -3, node: 2, walls: 1, turrets: 2, vault: 2 },
  { dx: 0, dy: 3, node: 3, walls: 3, turrets: 1, vault: 3 },
  { dx: -4, dy: -4, node: 3, walls: 2, turrets: 3, vault: 3 },
  { dx: 4, dy: 4, node: 3, walls: 3, turrets: 3, vault: 3 },
];

export function botInserts(db: D1Database, sectorId: number, now: number): D1PreparedStatement[] {
  return BOT_LAYOUT.map((b, i) =>
    db
      .prepare(
        `INSERT INTO players (id, display_name, sector_id, x, y, core, pulse, core_updated_at, pulse_updated_at,
           node_core_lvl, generator_lvl, vault_lvl, walls_lvl, turrets_lvl, raid_camp_lvl, pulse_beacon_lvl,
           period_id, is_bot, eligible_for_prizes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 100, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, 1, 0, ?)`,
      )
      .bind(
        `bot-${sectorId}-${i}`,
        BOT_NAMES[i] ?? `Outpost ${i + 1}`,
        sectorId,
        16 + b.dx,
        16 + b.dy,
        800,
        now,
        now,
        b.node,
        b.node,
        b.vault,
        b.walls,
        b.turrets,
        periodId(now),
        now,
      ),
  );
}

/** Current nursery sector; opens a new one (with house bases) when it is nearly full. */
export async function nurserySector(db: D1Database, now: number): Promise<number> {
  const sector = await db
    .prepare("SELECT id FROM sectors WHERE kind = 'nursery' ORDER BY id DESC LIMIT 1")
    .first<{ id: number }>();
  let id = sector?.id;
  if (id === undefined) {
    id = 1;
    await db.prepare("INSERT OR IGNORE INTO sectors (id, kind, created_at) VALUES (1, 'nursery', ?)").bind(now).run();
  }
  const bots = await db.prepare('SELECT COUNT(*) AS n FROM players WHERE sector_id = ? AND is_bot = 1').bind(id).first<{ n: number }>();
  if ((bots?.n ?? 0) === 0) await db.batch(botInserts(db, id, now));

  const occupants = await sectorOccupants(db, id);
  if (safeTiles(occupants).length < MIN_SAFE_FREE_TILES) {
    const next = id + 1;
    await db.batch([
      db.prepare("UPDATE sectors SET kind = 'open' WHERE id = ?").bind(id),
      db.prepare("INSERT INTO sectors (id, kind, created_at) VALUES (?, 'nursery', ?)").bind(next, now),
      ...botInserts(db, next, now),
    ]);
    return next;
  }
  return id;
}

export async function sectorOccupants(db: D1Database, sectorId: number): Promise<Occupant[]> {
  const res = await db
    .prepare('SELECT x, y, node_core_lvl FROM players WHERE sector_id = ?')
    .bind(sectorId)
    .all<Occupant>();
  return res.results;
}

const NAME_A = ['Amber', 'Cobalt', 'Silent', 'Rapid', 'Lucky', 'Solar', 'Iron', 'Velvet', 'Neon', 'Frost'];
const NAME_B = ['Node', 'Relay', 'Block', 'Shard', 'Beacon', 'Vault', 'Signal', 'Forge', 'Hash', 'Spark'];

export function guestName(): string {
  return `${NAME_A[randomInt(NAME_A.length)]} ${NAME_B[randomInt(NAME_B.length)]} ${100 + randomInt(900)}`;
}

/** Create a new player with the section 2.1 starting state. Returns the new id. */
export async function createPlayer(
  db: D1Database,
  now: number,
  opts: { guestKeyHash: string | null; koinosAddress: string | null; seasonId: string },
): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const sectorId = await nurserySector(db, now);
    const tile = pickTile(await sectorOccupants(db, sectorId));
    if (!tile) continue;
    const id = randomId(12);
    const pid = periodId(now);
    try {
      await db.batch([
        db
          .prepare(
            `INSERT INTO players (id, display_name, guest_key_hash, koinos_address, sector_id, x, y, core, pulse,
               season_id, core_updated_at, pulse_updated_at, newbie_shield_ends_at, period_id, created_at)
             SELECT ?, ?, ?, ?, ?, ?, ?, 200, 100, ?, ?, ?, ?, ?, ?
             WHERE NOT EXISTS (SELECT 1 FROM players WHERE sector_id = ? AND x = ? AND y = ?)`,
          )
          .bind(
            id,
            guestName(),
            opts.guestKeyHash,
            opts.koinosAddress,
            sectorId,
            tile.x,
            tile.y,
            opts.seasonId,
            now,
            now,
            now + NEWBIE_SHIELD_MS,
            pid,
            now,
            sectorId,
            tile.x,
            tile.y,
          ),
        db.prepare('INSERT INTO _guard (v) SELECT NULL WHERE changes() = 0'),
        db
          .prepare('INSERT INTO scouts (player_id, sector_id, x, y, moves_used, period_id) VALUES (?, ?, ?, ?, 0, ?)')
          .bind(id, sectorId, tile.x, tile.y, pid),
      ]);
      return id;
    } catch (err) {
      if (String(err).includes('_guard')) continue; // someone took the tile first; try again
      throw err;
    }
  }
  throw new Error('could not place a new base, please try again');
}
