import { describe, expect, it } from 'vitest';
import { HabitatManager } from '../src/ecology/habitats/HabitatManager';
import { DiscreteEnvironmentalFieldGrid } from '../src/space/fields/EnvironmentalField';

describe('Habitat succession', () => {
  it('increases viable vegetative and benthic cover under favourable field conditions', () => {
    const habitats = new HabitatManager();
    const fields = new DiscreteEnvironmentalFieldGrid();
    const vegetation = habitats.getHabitat('habitat_vegetation')!;
    const benthic = habitats.getHabitat('habitat_benthic')!;
    const vegetationBefore = vegetation.environment.coverDensity;
    const benthicBefore = benthic.environment.coverDensity;

    habitats.update([], fields, [], 120, 0);

    expect(vegetation.environment.coverDensity).toBeGreaterThan(vegetationBefore);
    expect(benthic.environment.coverDensity).toBeGreaterThan(benthicBefore);
  });

  it('reduces cover under disturbance while keeping it bounded', () => {
    const habitats = new HabitatManager();
    const fields = new DiscreteEnvironmentalFieldGrid();
    const vegetation = habitats.getHabitat('habitat_vegetation')!;
    const initialCover = vegetation.environment.coverDensity;

    habitats.update([], fields, [], 20, 1);

    expect(vegetation.environment.coverDensity).toBeLessThan(initialCover);
    expect(vegetation.environment.coverDensity).toBeGreaterThanOrEqual(0);
    expect(vegetation.environment.coverDensity).toBeLessThanOrEqual(1);
  });

  it('does not spontaneously turn open water or cave shelter into vegetative cover', () => {
    const habitats = new HabitatManager();
    const fields = new DiscreteEnvironmentalFieldGrid();
    const openWater = habitats.getHabitat('habitat_open_water')!;
    const cave = habitats.getHabitat('habitat_cave_shelter')!;
    const openBefore = openWater.environment.coverDensity;
    const caveBefore = cave.environment.coverDensity;

    habitats.update([], fields, [], 200, 1);

    expect(openWater.environment.coverDensity).toBe(openBefore);
    expect(cave.environment.coverDensity).toBe(caveBefore);
  });

  it('remains bounded under extreme elapsed intervals and invalid disturbance', () => {
    const habitats = new HabitatManager();
    const fields = new DiscreteEnvironmentalFieldGrid();

    habitats.update([], fields, [], 1e9, Number.NaN);

    for (const habitat of habitats.getAllHabitats()) {
      expect(Number.isFinite(habitat.environment.coverDensity)).toBe(true);
      expect(habitat.environment.coverDensity).toBeGreaterThanOrEqual(0);
      expect(habitat.environment.coverDensity).toBeLessThanOrEqual(1);
    }
  });
});
