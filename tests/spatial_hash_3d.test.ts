import { describe, expect, it } from 'vitest';
import { SpatialHash3D } from '../src/utils/SpatialHash3D';

interface Item {
  id: number;
  position: { x: number; y: number; z: number };
}

describe('SpatialHash3D', () => {
  it('returns every point within the requested radius, including negative and cell-boundary coordinates', () => {
    const items: Item[] = [];
    for (let i = 0; i < 500; i++) {
      items.push({
        id: i,
        position: {
          x: ((i * 37) % 101) - 50.25,
          y: ((i * 19) % 67) - 33.5,
          z: ((i * 53) % 89) - 44.75,
        },
      });
    }
    items.push(
      { id: 500, position: { x: 6.5, y: 0, z: 0 } },
      { id: 501, position: { x: -6.5, y: 0, z: 0 } }
    );

    const index = new SpatialHash3D(items, 6.5);
    const probes = [
      { x: 0, y: 0, z: 0, radius: 6.5 },
      { x: -6.5, y: 0, z: 0, radius: 3.5 },
      { x: 13, y: -13, z: 6.5, radius: 12.25 },
      { x: 49.9, y: 32.9, z: 43.9, radius: 0.1 },
    ];

    for (const probe of probes) {
      const candidates = index.query(probe, probe.radius);
      const candidateIds = new Set(candidates.map((item) => item.id));
      const expected = items.filter((item) => {
        const dx = item.position.x - probe.x;
        const dy = item.position.y - probe.y;
        const dz = item.position.z - probe.z;
        return dx * dx + dy * dy + dz * dz <= probe.radius * probe.radius;
      });
      for (const item of expected) {
        expect(candidateIds.has(item.id)).toBe(true);
      }
    }
  });

  it('rejects invalid cell sizes and safely ignores invalid query radii', () => {
    expect(() => new SpatialHash3D<Item>([], 0)).toThrow(RangeError);
    expect(() => new SpatialHash3D<Item>([], Number.NaN)).toThrow(RangeError);
    const index = new SpatialHash3D<Item>([]);
    expect(index.query({ x: 0, y: 0, z: 0 }, -1)).toEqual([]);
    expect(index.query({ x: 0, y: 0, z: 0 }, Number.NaN)).toEqual([]);
  });
});
