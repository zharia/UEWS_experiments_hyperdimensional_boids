/**
 * Task 002 (v0.0.3) — Feature Registry v2 Completion: Deterministic Visual Validation
 * Implements Section 26 reproducible experiential and w-slice validation procedure.
 * Evaluates representative w slices across the 4D landscape domain:
 * w = 0, w = 25, w = 50, w = 75, w = 100.
 */

import { LandscapeFeatureRegistry } from './LandscapeFeatureRegistry';
import { AuthoritativeEnvironmentalSampler } from './AuthoritativeEnvironmentalSampler';
import { LandscapeEvolutionSystem } from './LandscapeEvolutionSystem';

export interface WSliceEvaluation {
  w: number;
  totalFeatures: number;
  visibleFeatures: number;
  meanSurfaceElevation: number;
  elevationSpan: { min: number; max: number };
  slopeSpan: { min: number; max: number };
  biologicalFeatureCount: number;
  geologicalFeatureCount: number;
  structuralFeatureCount: number;
  meanCurrent: number;
  meanNutrients: number;
  negativeSpaceRatio: number; // Fraction of spatial sampling points free of obstructive structural features
  regionalDistribution: Record<string, number>;
  coherent: boolean;
}

export interface VisualValidationReport {
  timestamp: string;
  seed: number;
  slices: WSliceEvaluation[];
  geologicalEvolutionDetected: boolean;
  structuresRemainCoherent: boolean;
  biologicalAssociationsValid: boolean;
  negativeSpacePreserved: boolean;
  regionsDistinguishable: boolean;
  featureDensityAcceptable: boolean;
  overallStatus: 'PASS' | 'FAIL';
}

export class VisualValidator {
  /**
   * Executes a deterministic experiential validation procedure across five canonical w slices.
   */
  public static evaluateEnvironment(seed: number = 4242): VisualValidationReport {
    const evoSystem = new LandscapeEvolutionSystem(seed);
    const registry = evoSystem.featureRegistry;
    const sampler = new AuthoritativeEnvironmentalSampler((x, z, w) => evoSystem.resolveSurfaceAt(x, z, w));

    const wSlices = [0, 25, 50, 75, 100];
    const sliceEvaluations: WSliceEvaluation[] = [];

    const bounds = { minX: -14.0, maxX: 14.0, minZ: -6.0, maxZ: 6.0 };
    const sampleGridPoints: Array<{ x: number; z: number }> = [];
    for (let x = bounds.minX; x <= bounds.maxX; x += 2.0) {
      for (let z = bounds.minZ; z <= bounds.maxZ; z += 2.0) {
        sampleGridPoints.push({ x, z });
      }
    }

    for (const w of wSlices) {
      evoSystem.setTime4D(w);
      const evaluatedStates = registry.evaluateAll(w, (x, z, evalW) => evoSystem.resolveSurfaceAt(x, z, evalW ?? w));

      let visibleCount = 0;
      let bioCount = 0;
      let geoCount = 0;
      let structCount = 0;
      const regionalCounts: Record<string, number> = {
        REGION_WEST: 0,
        REGION_CENTRAL: 0,
        REGION_EAST: 0,
      };

      for (const feat of registry.list()) {
        const state = evaluatedStates.get(feat.id);
        if (state && state.visible) {
          visibleCount++;
          if (feat.domain === 'colony' || feat.domain === 'vegetation') bioCount++;
          if (feat.domain === 'geology' || feat.domain === 'geomorphology') geoCount++;
          if (feat.domain === 'structure') structCount++;

          // Region assignment
          const reg = registry.getRegions().find(r => {
            const p = feat.position4D;
            return p.x >= r.bounds.minX && p.x <= r.bounds.maxX;
          });
          if (reg) {
            regionalCounts[reg.id] = (regionalCounts[reg.id] ?? 0) + 1;
          }
        }
      }

      // Sample grid bathymetry and dynamics
      let minElev = Infinity;
      let maxElev = -Infinity;
      let elevSum = 0;
      let minSlope = Infinity;
      let maxSlope = -Infinity;
      let currentSum = 0;
      let nutrientSum = 0;

      for (const pt of sampleGridPoints) {
        const cond = sampler.sample(pt.x, pt.z, w);
        elevSum += cond.elevation;
        if (cond.elevation < minElev) minElev = cond.elevation;
        if (cond.elevation > maxElev) maxElev = cond.elevation;

        if (cond.slope < minSlope) minSlope = cond.slope;
        if (cond.slope > maxSlope) maxSlope = cond.slope;

        currentSum += cond.current;
        nutrientsSum: nutrientSum += cond.nutrients;
      }

      const pointCount = sampleGridPoints.length;
      const meanElev = elevSum / pointCount;
      const meanCurrent = currentSum / pointCount;
      const meanNutrients = nutrientSum / pointCount;

      // Negative space: fraction of grid points further than 2.0 units from any currently visible structural feature
      let openPoints = 0;
      const allPositions = Array.from(evaluatedStates.values())
        .filter((s) => s.visible)
        .map((s) => s.projectedPosition);
      for (const pt of sampleGridPoints) {
        let isOccupied = false;
        for (const pos of allPositions) {
          const distSq = (pt.x - pos.x) ** 2 + (pt.z - pos.z) ** 2;
          if (distSq < 4.0) {
            isOccupied = true;
            break;
          }
        }
        if (!isOccupied) openPoints++;
      }
      const negativeSpaceRatio = openPoints / pointCount;

      sliceEvaluations.push({
        w,
        totalFeatures: registry.count(),
        visibleFeatures: visibleCount,
        meanSurfaceElevation: meanElev,
        elevationSpan: { min: minElev, max: maxElev },
        slopeSpan: { min: minSlope, max: maxSlope },
        biologicalFeatureCount: bioCount,
        geologicalFeatureCount: geoCount,
        structuralFeatureCount: structCount,
        meanCurrent,
        meanNutrients,
        negativeSpaceRatio,
        regionalDistribution: regionalCounts,
        coherent: visibleCount >= 10 && maxElev > minElev && negativeSpaceRatio >= 0.25,
      });
    }

    // High-level architectural invariant checks (Section 26)
    // 1. Geological evolution: mean surface elevation varies across w slices while closing seamlessly at 100 <-> 0
    const meanElevations = sliceEvaluations.map(s => s.meanSurfaceElevation);
    const minMeanElev = Math.min(...meanElevations);
    const maxMeanElev = Math.max(...meanElevations);
    const elevW0 = sliceEvaluations[0].meanSurfaceElevation;
    const elevW100 = sliceEvaluations[4].meanSurfaceElevation;
    const geologicalEvolutionDetected =
      maxMeanElev - minMeanElev > 0.01 && Math.abs(elevW100 - elevW0) < 1e-4;

    // 2. Coherent structures: all slices remain coherent
    const structuresRemainCoherent = sliceEvaluations.every(s => s.coherent);

    // 3. Biological associations: all slices maintain biological features
    const biologicalAssociationsValid = sliceEvaluations.every(s => s.biologicalFeatureCount > 0);

    // 4. Negative space preserved: at least 30% open space on average
    const avgNegativeSpace = sliceEvaluations.reduce((sum, s) => sum + s.negativeSpaceRatio, 0) / sliceEvaluations.length;
    const negativeSpacePreserved = avgNegativeSpace >= 0.30;

    // 5. Regions distinguishable: all regions contain features
    const regionsDistinguishable = sliceEvaluations.every(s =>
      s.regionalDistribution.REGION_WEST > 0 &&
      s.regionalDistribution.REGION_CENTRAL > 0 &&
      s.regionalDistribution.REGION_EAST > 0
    );

    // 6. Feature density is bounded (not pathological, e.g. < 150 features)
    const featureDensityAcceptable = sliceEvaluations.every(s => s.visibleFeatures < 150);

    const overallStatus =
      geologicalEvolutionDetected &&
      structuresRemainCoherent &&
      biologicalAssociationsValid &&
      negativeSpacePreserved &&
      regionsDistinguishable &&
      featureDensityAcceptable
        ? 'PASS'
        : 'FAIL';

    return {
      timestamp: new Date().toISOString(),
      seed,
      slices: sliceEvaluations,
      geologicalEvolutionDetected,
      structuresRemainCoherent,
      biologicalAssociationsValid,
      negativeSpacePreserved,
      regionsDistinguishable,
      featureDensityAcceptable,
      overallStatus,
    };
  }
}
