import { describe, it, expect } from 'vitest';
import { BoidSimulation4D } from '../src/simulation/boids4D';

describe('Boid simulation seeded stochastic state', () => {
  it('reproduces firefly spawning, food identifiers, pellet drift and stochastic motion from the same seed', () => {
    const a = new BoidSimulation4D(2, 30, 20, 24680);
    const b = new BoidSimulation4D(2, 30, 20, 24680);

    expect(a.spawnSingleFirefly(900)).toEqual(b.spawnSingleFirefly(900));

    a.addFood(1, -2, 0.5);
    b.addFood(1, -2, 0.5);
    expect(a.foodPellets[0]).toEqual(b.foodPellets[0]);
    expect(a.foodPellets[0].id).toBe('food_1');

    for (let step = 0; step < 40; step++) {
      a.update(1 / 60);
      b.update(1 / 60);
    }

    expect(a.boids).toEqual(b.boids);
    expect(a.fireflies).toEqual(b.fireflies);
    expect(a.foodPellets).toEqual(b.foodPellets);
  });
});
