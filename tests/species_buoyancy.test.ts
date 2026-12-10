import { describe, expect, it } from 'vitest';
import { SPECIES_CONFIGS } from '../src/simulation/species';
import { GravityField } from '../src/space/fields/GravityField';

describe('Species buoyancy profiles', () => {
  const gravity = new GravityField(2.4, 1.0);

  it('gives the celestial ray a stronger upward buoyancy than the leviathan', () => {
    const leviathan = gravity.netVerticalAcceleration(SPECIES_CONFIGS[0].relativeDensity ?? 1);
    const ray = gravity.netVerticalAcceleration(SPECIES_CONFIGS[1].relativeDensity ?? 1);
    expect(ray).toBeGreaterThan(leviathan);
    expect(ray).toBeGreaterThan(0);
  });

  it('allows denser schooling species to settle while the guppy remains positively buoyant', () => {
    const guppy = gravity.netVerticalAcceleration(SPECIES_CONFIGS[3].relativeDensity ?? 1);
    const tang = gravity.netVerticalAcceleration(SPECIES_CONFIGS[5].relativeDensity ?? 1);
    expect(guppy).toBeGreaterThan(0);
    expect(tang).toBeLessThan(0);
  });

  it('keeps every configured species density finite and physically positive', () => {
    for (const species of SPECIES_CONFIGS) {
      expect(species.relativeDensity).toBeGreaterThan(0);
      expect(Number.isFinite(species.relativeDensity)).toBe(true);
    }
  });
});
