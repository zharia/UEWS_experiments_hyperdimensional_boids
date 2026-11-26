/**
 * Task 002 (v0.0.3) — Feature Registry v2 Completion: Dynamic Environmental Fields
 * Deterministic, explicit-w analytical field evaluation for marine phenomena:
 * - Hydrodynamic current flow field (CurrentField)
 * - Upwelling & nutrient dispersion field (NutrientField)
 * - Particulate turbidity & sediment transport field (TurbidityField)
 *
 * Conforms to Task 007B / Task 002 temporal-isolation invariants:
 * Pure explicit-w evaluation without reliance on mutable global time.
 */

import { Vector3D } from './types';

const W_STEP = (Math.PI * 2.0) / 100.0;

/**
 * 3D Hydrodynamic Current Velocity Field
 */
export class CurrentField {
  /**
   * Evaluates hydrodynamic velocity vector and magnitude at (x, z, w).
   */
  public static sample(
    x: number,
    z: number,
    w: number
  ): { vector: Vector3D; magnitude: number } {
    // Primary benthic drift along the shelf with bathymetric curvature
    const kx = 0.18;
    const kz = 0.22;

    // Harmonic flow components strictly periodic across W_PERIOD = 100.0
    const u = Math.sin(kx * x - W_STEP * w) * Math.cos(kz * z) * 0.7 + 0.35;
    const v = Math.cos(kx * x * 0.5 + kz * z * 0.5) * 0.12 * Math.sin(W_STEP * w);
    const wFlow = Math.cos(kz * z - 2.0 * W_STEP * w) * 0.5;

    const vector: Vector3D = {
      x: u,
      y: v,
      z: wFlow,
    };

    const magnitude = Math.sqrt(vector.x * vector.x + vector.y * vector.y + vector.z * vector.z);

    return { vector, magnitude };
  }
}

/**
 * Dissolved Nutrients & Upwelling Field
 */
export class NutrientField {
  /**
   * Evaluates relative nutrient concentration [0.0, 1.0] at (x, z, w, elevation).
   * Trench upwelling and shelf divergence enrich benthic vegetation and filter feeders.
   */
  public static sample(
    x: number,
    z: number,
    w: number,
    elevation: number = -6.5
  ): number {
    // Deep benthic trench is nutrient-rich (deeper = higher nutrients)
    const depthFactor = Math.min(1.0, Math.max(0.1, (-elevation - 5.0) / 3.0));

    // Spatial upwelling plumes (central trench and eastern rise)
    const plume1 = Math.exp(-((x + 1.0) ** 2 + (z + 2.0) ** 2) / 12.0) * 0.35;
    const plume2 = Math.exp(-((x - 6.0) ** 2 + (z - 0.5) ** 2) / 16.0) * 0.25;

    // Temporal tidal pulsation modulated periodically across 100 Tau
    const pulse = 0.85 + 0.15 * Math.sin(w * W_STEP + x * 0.1);

    const raw = (depthFactor * 0.55 + plume1 + plume2) * pulse;
    return Math.min(1.0, Math.max(0.05, raw));
  }
}

/**
 * Suspended Particulate & Turbidity Field
 */
export class TurbidityField {
  /**
   * Evaluates water column turbidity / suspended sediment [0.0, 1.0] at (x, z, w).
   */
  public static sample(
    x: number,
    z: number,
    w: number,
    slope: number = 0.1,
    currentMagnitude: number = 0.5
  ): number {
    // Shear suspension from currents over steep slopes
    const shear = currentMagnitude * slope * 0.45;

    // Sediment delta plume on eastern plateau
    const deltaPlume = Math.exp(-((x - 8.5) ** 2 + (z + 2.0) ** 2) / 18.0) * 0.35;

    // Low background turbidity in pelagic clear water (strictly 100-Tau periodic)
    const background = 0.10 + 0.05 * Math.sin(w * W_STEP + z * 0.15);

    const raw = background + shear + deltaPlume;
    return Math.min(1.0, Math.max(0.0, raw));
  }
}
