import { describe, expect, it } from 'vitest';
import { interpolatePositionInto } from '../src/rendering/positionInterpolation';

describe('render-only position interpolation', () => {
  it('interpolates between snapshots without changing either input', () => {
    const previous = new Float32Array([0, 2, 4]);
    const current = { x: 10, y: 6, z: 0 };
    const out = { x: 0, y: 0, z: 0 };

    interpolatePositionInto(previous, current.x, current.y, current.z, 0.25, out, 12);

    expect(out).toEqual({ x: 2.5, y: 3, z: 3 });
    expect(Array.from(previous)).toEqual([0, 2, 4]);
    expect(current).toEqual({ x: 10, y: 6, z: 0 });
  });

  it('snaps newly spawned organisms with no previous sample to current', () => {
    const out = { x: 0, y: 0, z: 0 };
    interpolatePositionInto(undefined, 3, -2, 8, 0, out);
    expect(out).toEqual({ x: 3, y: -2, z: 8 });
  });

  it('snaps teleports and respawns rather than interpolating across discontinuities', () => {
    const out = { x: 0, y: 0, z: 0 };
    interpolatePositionInto(new Float32Array([0, 0, 0]), 7, 0, 0, 0.1, out);
    expect(out).toEqual({ x: 7, y: 0, z: 0 });
  });

  it('clamps interpolation alpha and treats non-finite alpha as current state', () => {
    const previous = new Float32Array([0, 0, 0]);
    const out = { x: 0, y: 0, z: 0 };
    interpolatePositionInto(previous, 4, 2, 1, 2, out);
    expect(out).toEqual({ x: 4, y: 2, z: 1 });
    interpolatePositionInto(previous, 4, 2, 1, Number.NaN, out);
    expect(out).toEqual({ x: 4, y: 2, z: 1 });
  });
});
