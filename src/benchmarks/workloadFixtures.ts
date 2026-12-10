/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { MicroFaunaPopulationConfig } from '../types';

export type WorkloadTier = 'small' | 'nominal' | 'stress';

export interface WorkloadFixture {
  readonly id: WorkloadTier;
  readonly label: string;
  readonly description: string;
  readonly seed: number;
  readonly dt: number;
  readonly warmupTicks: number;
  readonly measureTicks: number;
  readonly macroCount: number;
  readonly mesoCount: number;
  readonly fireflyCount: number;
  readonly microFauna: Readonly<MicroFaunaPopulationConfig>;
  readonly ecologyAgentCount: number;
  readonly volumetricGrid: {
    readonly nx: number;
    readonly ny: number;
    readonly nz: number;
    readonly stepCadenceHz: number;
  };
  readonly landscapeMesh: {
    readonly width: number;
    readonly depth: number;
    readonly widthSegments: number;
    readonly heightSegments: number;
  };
}

export const WORKLOAD_FIXTURES: Readonly<Record<WorkloadTier, WorkloadFixture>> = Object.freeze({
  small: Object.freeze({
    id: 'small',
    label: 'Small Baseline',
    description:
      'Low-density diagnostic baseline for quick CI/smoke regression checks and sparse-swarm neighbor baseline.',
    seed: 5005,
    dt: 1 / 60,
    warmupTicks: 60,
    measureTicks: 300,
    macroCount: 1,
    mesoCount: 40,
    fireflyCount: 60,
    microFauna: Object.freeze({ crabs: 2, snails: 2, shrimp: 2, medusae: 2 }),
    ecologyAgentCount: 10,
    volumetricGrid: Object.freeze({ nx: 28, ny: 14, nz: 12, stepCadenceHz: 30 }),
    landscapeMesh: Object.freeze({
      width: 28.36,
      depth: 12.36,
      widthSegments: 64,
      heightSegments: 32,
    }),
  }),
  nominal: Object.freeze({
    id: 'nominal',
    label: 'Nominal Production Default',
    description:
      'Matches live application launch configuration (3 macro, 190 meso, 240 fireflies, 16 microfauna, 20 ecology agents).',
    seed: 5005,
    dt: 1 / 60,
    warmupTicks: 120,
    measureTicks: 600,
    macroCount: 3,
    mesoCount: 190,
    fireflyCount: 240,
    microFauna: Object.freeze({ crabs: 4, snails: 4, shrimp: 4, medusae: 4 }),
    ecologyAgentCount: 20,
    volumetricGrid: Object.freeze({ nx: 28, ny: 14, nz: 12, stepCadenceHz: 30 }),
    landscapeMesh: Object.freeze({
      width: 28.36,
      depth: 12.36,
      widthSegments: 64,
      heightSegments: 32,
    }),
  }),
  stress: Object.freeze({
    id: 'stress',
    label: 'Stress Ceiling',
    description:
      'Upper clamping limits of current boid sliders (8 macro, 500 meso, 500 fireflies) plus 30 microfauna and 60 ecology agents.',
    seed: 5005,
    dt: 1 / 60,
    warmupTicks: 120,
    measureTicks: 600,
    macroCount: 8,
    mesoCount: 500,
    fireflyCount: 500,
    microFauna: Object.freeze({ crabs: 8, snails: 6, shrimp: 8, medusae: 8 }),
    ecologyAgentCount: 60,
    volumetricGrid: Object.freeze({ nx: 28, ny: 14, nz: 12, stepCadenceHz: 30 }),
    landscapeMesh: Object.freeze({
      width: 28.36,
      depth: 12.36,
      widthSegments: 64,
      heightSegments: 32,
    }),
  }),
});

export const WORKLOAD_TIERS: readonly WorkloadTier[] = ['small', 'nominal', 'stress'];

export function getWorkloadFixture(tier: WorkloadTier): WorkloadFixture {
  return WORKLOAD_FIXTURES[tier];
}
