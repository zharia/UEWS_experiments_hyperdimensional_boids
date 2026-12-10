/**
 * Stable per-entity phase scheduling for deterministic work distribution.
 * Phase is derived solely from identity, never iteration order or RNG state.
 */

export function stablePhaseOffset(entityId: string, periodSeconds: number): number {
  if (!Number.isFinite(periodSeconds) || periodSeconds <= 0) return 0;
  let hash = 2166136261;
  for (let i = 0; i < entityId.length; i++) {
    hash ^= entityId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // Avalanche FNV-1a's result so sequential IDs distribute across buckets.
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  hash ^= hash >>> 16;
  const unit = (hash >>> 0) / 0x100000000;
  return unit * periodSeconds;
}

/**
 * Number of phase boundaries crossed in (previousTime, currentTime].
 * This remains correct for variable time scales and multi-period advances.
 */
export function elapsedPhasePeriods(
  previousTime: number,
  currentTime: number,
  phaseOffset: number,
  periodSeconds: number
): number {
  if (
    !Number.isFinite(previousTime) ||
    !Number.isFinite(currentTime) ||
    !Number.isFinite(phaseOffset) ||
    !Number.isFinite(periodSeconds) ||
    periodSeconds <= 0 ||
    currentTime <= previousTime
  ) return 0;

  const offset = ((phaseOffset % periodSeconds) + periodSeconds) % periodSeconds;
  const before = Math.floor((previousTime + offset) / periodSeconds);
  const after = Math.floor((currentTime + offset) / periodSeconds);
  return Math.max(0, after - before);
}
