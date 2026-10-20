/**
 * Task 002 (v0.0.3) — Feature Registry v2 Completion: Authoritative Environmental Sampler
 *
 * Implements the core architectural requirement (Section 4 & 7):
 * - One authoritative environmental evaluation path for all procedural generators.
 * - Explicit-w evaluation preserving Task 007B temporal isolation invariants.
 * - Distinct condition provenance classification: MEASURED / SIMULATED, DERIVED, APPROXIMATED, PLACEHOLDER.
 * - Headless and renderer-independent execution (Section 27).
 */

import {
  EnvironmentalConditions,
  EnvironmentalPreferences,
  EnvironmentalProvenance,
  EnvironmentalSampler,
  evaluateDetailedSuitability,
  SuitabilityResult,
} from './environmentalTypes';
import { CurrentField, NutrientField, TurbidityField } from './dynamicFields';
import { Landscape4DField } from './Landscape4DField';
import { LandscapeGeometryEvaluator } from './LandscapeGeometry';
import { SurfaceResolution, Vector3D } from './types';

export type SurfaceResolverFn = (x: number, z: number, w: number) => SurfaceResolution;

export class AuthoritativeEnvironmentalSampler implements EnvironmentalSampler {
  private readonly resolveSurface: SurfaceResolverFn;

  constructor(resolveSurface?: SurfaceResolverFn) {
    if (resolveSurface) {
      this.resolveSurface = resolveSurface;
    } else {
      // Default standalone evaluator using Landscape4DField + LandscapeGeometryEvaluator
      const defaultField = new Landscape4DField(4242);
      const geomEvaluator = new LandscapeGeometryEvaluator(defaultField);
      this.resolveSurface = (x: number, z: number, w: number): SurfaceResolution => {
        const metrics = geomEvaluator.evaluateMetrics(x, z, w);
        return {
          elevation: metrics.height,
          normal: metrics.normal,
          curvature: metrics.meanCurvature,
          gradient: metrics.gradient,
          flowDelta: { x: 0, y: 0, z: 0 },
        };
      };
    }
  }

  /**
   * Factory method creating an authoritative sampler bound to a seeded 4D landscape.
   */
  public static createDefault(seed: number = 4242): AuthoritativeEnvironmentalSampler {
    const field = new Landscape4DField(seed);
    const geom = new LandscapeGeometryEvaluator(field);
    return new AuthoritativeEnvironmentalSampler((x, z, w) => {
      const metrics = geom.evaluateMetrics(x, z, w);
      return {
        elevation: metrics.height,
        normal: metrics.normal,
        curvature: metrics.meanCurvature,
        gradient: metrics.gradient,
        flowDelta: { x: 0, y: 0, z: 0 },
      };
    });
  }

  /**
   * Samples authoritative environmental conditions at (x, z, w).
   * Strict Explicit-w Invariant: Does NOT read or mutate any external simulation time.
   */
  public sample(x: number, z: number, w: number): EnvironmentalConditions {
    const surf = this.resolveSurface(x, z, w);
    const elevation = surf.elevation;
    const normal = surf.normal;
    const curvature = surf.curvature;
    const flowDelta = surf.flowDelta;

    // 1. Slope derived from gradient magnitude
    const slope = Math.sqrt(surf.gradient.dx * surf.gradient.dx + surf.gradient.dz * surf.gradient.dz);

    // 2. Substrate derived deterministically from bathymetry, slope, and geographic zone
    let substrate: string;
    if (slope > 0.40) {
      // Steep escarpments expose solid bedrock
      substrate = 'exposed_rock';
    } else if (slope > 0.22 && Math.abs(x) < 4.5 && z > -3.0) {
      // Central reef periphery accumulates biogenic coral rubble
      substrate = 'coral_rubble';
    } else if (z < -3.2 && elevation < -6.5) {
      // Deep quiescent central trench deposits fine silt
      substrate = 'silt';
    } else if (x > 6.0 && slope < 0.12) {
      // Eastern terrace features loose carbonate sand
      substrate = 'sand';
    } else if (slope > 0.15 && slope <= 0.22) {
      substrate = 'gravel';
    } else {
      substrate = 'sand';
    }

    // 3. Hydrodynamic currents (analytical dynamic field)
    const currentSample = CurrentField.sample(x, z, w);
    const currentVector: Vector3D = currentSample.vector;
    const current = currentSample.magnitude;

    // 4. Incident illumination (attenuated through water column according to Lambert-Beer law)
    // Surface reference at y = 0.0, seabed between -7.8 and -5.0
    const depthBelowSurface = Math.max(0.1, -elevation);
    const waterAttenuation = Math.exp(-0.22 * depthBelowSurface);
    const incidentAngle = Math.max(0.05, normal.y);
    const light = Math.min(1.0, Math.max(0.0, waterAttenuation * incidentAngle * 1.75));

    // 5. Wave / hydrodynamic exposure
    const exposure = Math.min(1.0, Math.max(0.0, ((elevation + 7.5) / 2.5) * 0.55 + (current / 2.0) * 0.45));

    // 6. Temperature (Celsius) with depth lapse rate and temporal variation
    const temperature = 20.2 + (elevation + 6.5) * 1.05 + Math.sin(w * 0.025 + x * 0.05) * 0.4;

    // 7. Salinity (PSU, placeholder proxy)
    const salinity = 34.8 + Math.cos(x * 0.06 + w * 0.015) * 0.25;

    // 8. Dissolved nutrients (upwelling & trench accumulation)
    const nutrients = NutrientField.sample(x, z, w, elevation);

    // 9. Turbidity (particulate transport)
    const turbidity = TurbidityField.sample(x, z, w, slope, current);

    // Explicit provenance classification (Section 5)
    const provenance: Record<string, EnvironmentalProvenance> = {
      elevation: 'MEASURED',
      depth: 'MEASURED',
      surfaceY: 'MEASURED',
      normal: 'MEASURED',
      curvature: 'MEASURED',
      flowDelta: 'MEASURED',
      slope: 'DERIVED',
      substrate: 'DERIVED',
      light: 'DERIVED',
      current: 'APPROXIMATED',
      currentVector: 'APPROXIMATED',
      exposure: 'APPROXIMATED',
      nutrients: 'APPROXIMATED',
      turbidity: 'APPROXIMATED',
      temperature: 'APPROXIMATED',
      salinity: 'PLACEHOLDER',
    };

    return {
      depth: elevation,
      elevation,
      surfaceY: elevation,
      slope,
      normal,
      curvature,
      substrate,
      light,
      current,
      currentVector,
      temperature,
      salinity,
      nutrients,
      exposure,
      turbidity,
      flowDelta,
      provenance,
    };
  }

  /**
   * Samples conditions across a structured spatial grid within given bounds at explicit w.
   */
  public sampleRegion(
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
    w: number,
    resolution: number = 2.0
  ): EnvironmentalConditions[] {
    const samples: EnvironmentalConditions[] = [];
    const step = Math.max(0.5, resolution);

    for (let x = bounds.minX; x <= bounds.maxX; x += step) {
      for (let z = bounds.minZ; z <= bounds.maxZ; z += step) {
        samples.push(this.sample(x, z, w));
      }
    }

    return samples;
  }

  /**
   * Evaluates deterministic environmental suitability with diagnostic breakdown.
   */
  public suitability(
    requirements: EnvironmentalPreferences,
    conditions: EnvironmentalConditions
  ): SuitabilityResult {
    return evaluateDetailedSuitability(conditions, requirements);
  }
}
