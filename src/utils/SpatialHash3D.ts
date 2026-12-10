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
    this.rebuild(items);
  }

  /** Rebuilds membership while retaining existing bucket arrays. */
  public rebuild(items: readonly T[]): void {
    for (const bucket of this.cells.values()) bucket.length = 0;

    for (const item of items) {
      const p = item.position;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) continue;
      const key = this.key(
        Math.floor(p.x / this.cellSize),
        Math.floor(p.y / this.cellSize),
        Math.floor(p.z / this.cellSize)
      );
      let bucket = this.cells.get(key);
      if (!bucket) {
        bucket = [];
        this.cells.set(key, bucket);
      }
      bucket.push(item);
    }
  }

  /**
   * Fills a caller-owned array, avoiding a fresh candidate-array allocation for
   * every observer. The output is cleared before each query.
   */
  public queryInto(
    position: { x: number; y: number; z: number },
    radius: number,
    result: T[]
  ): T[] {
    result.length = 0;
    if (
      !Number.isFinite(position.x) ||
      !Number.isFinite(position.y) ||
      !Number.isFinite(position.z) ||
      !Number.isFinite(radius) ||
      radius < 0
    ) return result;

    const range = Math.ceil(radius / this.cellSize);
    const cx = Math.floor(position.x / this.cellSize);
    const cy = Math.floor(position.y / this.cellSize);
    const cz = Math.floor(position.z / this.cellSize);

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

  /** Convenience allocating query; hot loops should prefer queryInto(). */
  public query(position: { x: number; y: number; z: number }, radius: number): T[] {
    return this.queryInto(position, radius, []);
  }

  private key(x: number, y: number, z: number): string {
    return `${x},${y},${z}`;
  }
}
