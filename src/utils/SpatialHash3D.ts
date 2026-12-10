/**
 * Rebuild-per-tick 3D spatial hash for bounded local-perception queries.
 *
 * The index is a conservative candidate filter only: callers must retain their
 * exact distance, field-of-view and latent-dimension perception checks.
 */
export interface SpatialPosition3D {
  position: { x: number; y: number; z: number };
}

export class SpatialHash3D<T extends SpatialPosition3D> {
  private readonly cells = new Map<string, T[]>();

  constructor(items: readonly T[], public readonly cellSize: number = 6.5) {
    if (!Number.isFinite(cellSize) || cellSize <= 0) {
      throw new RangeError('SpatialHash3D cellSize must be finite and positive');
    }

    for (const item of items) {
      const p = item.position;
      const key = this.key(
        Math.floor(p.x / cellSize),
        Math.floor(p.y / cellSize),
        Math.floor(p.z / cellSize)
      );
      let bucket = this.cells.get(key);
      if (!bucket) {
        bucket = [];
        this.cells.set(key, bucket);
      }
      bucket.push(item);
    }
  }

  public query(position: { x: number; y: number; z: number }, radius: number): T[] {
    if (!Number.isFinite(radius) || radius < 0) return [];
    const range = Math.ceil(radius / this.cellSize);
    const cx = Math.floor(position.x / this.cellSize);
    const cy = Math.floor(position.y / this.cellSize);
    const cz = Math.floor(position.z / this.cellSize);
    const result: T[] = [];

    for (let x = cx - range; x <= cx + range; x++) {
      for (let y = cy - range; y <= cy + range; y++) {
        for (let z = cz - range; z <= cz + range; z++) {
          const bucket = this.cells.get(this.key(x, y, z));
          if (bucket) {
            for (const item of bucket) result.push(item);
          }
        }
      }
    }
    return result;
  }

  private key(x: number, y: number, z: number): string {
    return `${x},${y},${z}`;
  }
}
