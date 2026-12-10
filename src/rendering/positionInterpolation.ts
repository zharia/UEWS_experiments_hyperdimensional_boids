export interface Position3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Interpolate a presentation position without mutating either simulation sample.
 * Missing history and large discontinuities (spawn/teleport/respawn) snap to current.
 */
export function interpolatePositionInto(
  previous: ArrayLike<number> | undefined,
  currentX: number,
  currentY: number,
  currentZ: number,
  alpha: number,
  out: Position3,
  maxDisplacement = 12
): void {
  if (!previous || previous.length < 3) {
    out.x = currentX;
    out.y = currentY;
    out.z = currentZ;
    return;
  }

  const dx = currentX - previous[0];
  const dy = currentY - previous[1];
  const dz = currentZ - previous[2];
  if (
    !Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz) ||
    dx * dx + dy * dy + dz * dz > maxDisplacement * maxDisplacement
  ) {
    out.x = currentX;
    out.y = currentY;
    out.z = currentZ;
    return;
  }

  const t = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1;
  out.x = previous[0] + dx * t;
  out.y = previous[1] + dy * t;
  out.z = previous[2] + dz * t;
}
