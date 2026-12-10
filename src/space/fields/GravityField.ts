/**
 * Uniform gravitational acceleration coupled to Archimedean buoyancy.
 *
 * Coordinates use +Y upward. Relative density is organism density divided by
 * ambient water density: values above one settle, values below one rise.
 * Acceleration is expressed in aquarium simulation units, not SI metres.
 */
export interface GravitySample {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export class GravityField {
  constructor(
    public readonly strength = 0.72,
    public readonly fluidDensity = 1.0,
  ) {
    if (!Number.isFinite(strength) || strength < 0) throw new Error('Gravity strength must be finite and non-negative');
    if (!Number.isFinite(fluidDensity) || fluidDensity <= 0) throw new Error('Fluid density must be finite and positive');
  }

  public sample(_x = 0, _y = 0, _z = 0): GravitySample {
    return { x: 0, y: -this.strength, z: 0 };
  }

  /** Net gravity-minus-buoyancy acceleration for a body in still water. */
  public netVerticalAcceleration(relativeDensity: number): number {
    const density = Number.isFinite(relativeDensity) ? Math.max(0.05, relativeDensity) : 1.0;
    return -this.strength * (1 - this.fluidDensity / density);
  }
}
