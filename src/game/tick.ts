// Idle income, computed on read (NODEHOLD_OUTLINE.md section 2.3).
// BigInt is used inside so long absences never lose precision.

export const BOOST_CAP_BP = 800; // +8% hard cap on combined producer and beacon bonuses
/** Hard Fork adds up to +25% on top of that cap (5 forks x 5%), so the most any node earns is +33%. */
export const FORK_BOOST_MAX_BP = 2500;
export const TOTAL_BOOST_CAP_BP = BOOST_CAP_BP + FORK_BOOST_MAX_BP;
const MS_PER_HOUR = 3_600_000n;

/** Combined Core-rate bonus in basis points, capped at 800. */
export function combinedBoostBp(producerBoostBp: number, beaconBoostBp: number): number {
  const total = Math.max(0, producerBoostBp) + Math.max(0, beaconBoostBp);
  return Math.min(BOOST_CAP_BP, total);
}

/** Core earned over elapsedMs: floor(rate * elapsed * (10000 + boost) / (3_600_000 * 10000)). */
export function coreEarned(corePerHour: number, elapsedMs: number, boostBp: number): number {
  if (elapsedMs <= 0 || corePerHour <= 0) return 0;
  // The producer and beacon part is capped in combinedBoostBp; the Hard Fork bonus sits on top of it.
  const boost = BigInt(Math.min(TOTAL_BOOST_CAP_BP, Math.max(0, boostBp)));
  const earned =
    (BigInt(corePerHour) * BigInt(Math.floor(elapsedMs)) * (10000n + boost)) / (MS_PER_HOUR * 10000n);
  return Number(earned);
}

/**
 * Core after idle accrual. Idle income cannot push Core above the vault capacity;
 * the extra is discarded. Core already above capacity (for example from raid loot)
 * is kept, it just stops growing until it is spent.
 */
export function accrueCore(stored: number, earned: number, capacity: number): number {
  if (stored >= capacity) return stored;
  return Math.min(capacity, stored + earned);
}

/** Pulse earned from the Pulse Beacon: floor(2 * level * elapsed / 3_600_000). No cap, no boost. */
export function pulseEarned(beaconLevel: number, elapsedMs: number): number {
  if (elapsedMs <= 0) return 0;
  return Number((2n * BigInt(beaconLevel) * BigInt(Math.floor(elapsedMs))) / MS_PER_HOUR);
}

/** Add Core to a vault (defense reward); overflow above capacity is discarded. */
export function fitIntoVault(stored: number, amount: number, capacity: number): number {
  if (stored >= capacity) return stored;
  return Math.min(capacity, stored + amount);
}

/**
 * Milliseconds of elapsed time "used up" by the Core already credited, so the
 * leftover fraction of a Core carries over to the next tick instead of being lost.
 */
export function consumedCoreMs(corePerHour: number, earned: number, boostBp: number, elapsedMs: number): number {
  if (earned <= 0 || corePerHour <= 0) return 0;
  // The producer and beacon part is capped in combinedBoostBp; the Hard Fork bonus sits on top of it.
  const boost = BigInt(Math.min(TOTAL_BOOST_CAP_BP, Math.max(0, boostBp)));
  const num = BigInt(earned) * MS_PER_HOUR * 10000n;
  const den = BigInt(corePerHour) * (10000n + boost);
  const ms = Number((num + den - 1n) / den); // ceiling
  return Math.min(Math.max(0, Math.floor(elapsedMs)), ms);
}

/** Same as consumedCoreMs, for Pulse from the Pulse Beacon. */
export function consumedPulseMs(beaconLevel: number, earned: number, elapsedMs: number): number {
  if (earned <= 0) return 0;
  const den = 2n * BigInt(beaconLevel);
  const ms = Number((BigInt(earned) * MS_PER_HOUR + den - 1n) / den);
  return Math.min(Math.max(0, Math.floor(elapsedMs)), ms);
}
