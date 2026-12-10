import { describe, expect, it } from 'vitest';
import { GravityField } from '../src/space/fields/GravityField';

describe('GravityField', () => {
  it('provides a consistent downward vector in aquarium coordinates', () => {
    const gravity = new GravityField(2.4, 1.0);
    expect(gravity.sample(4, 2, -3)).toEqual({ x: 0, y: -2.4, z: 0 });
  });

  it('cancels gravity for neutrally buoyant bodies', () => {
    const gravity = new GravityField(2.4, 1.0);
    expect(gravity.netVerticalAcceleration(1.0)).toBeCloseTo(0, 12);
  });

  it('settles dense bodies and raises buoyant bodies', () => {
    const gravity = new GravityField(2.4, 1.0);
    expect(gravity.netVerticalAcceleration(1.2)).toBeLessThan(0);
    expect(gravity.netVerticalAcceleration(0.8)).toBeGreaterThan(0);
  });

  it('sanitizes invalid relative density without producing non-finite acceleration', () => {
    const gravity = new GravityField();
    expect(Number.isFinite(gravity.netVerticalAcceleration(Number.NaN))).toBe(true);
    expect(Number.isFinite(gravity.netVerticalAcceleration(Number.POSITIVE_INFINITY))).toBe(true);
  });

  it('rejects invalid field constants', () => {
    expect(() => new GravityField(-1, 1)).toThrow();
    expect(() => new GravityField(1, 0)).toThrow();
  });
});
