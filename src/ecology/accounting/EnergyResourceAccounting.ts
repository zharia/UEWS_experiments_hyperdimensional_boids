/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { EcologicalAgent } from '../../agents/agent/EcologicalAgent';
import type { EcologicalResource, ResourceType } from '../resources/ResourceSystem';

/**
 * Canonical M3.2 normalized units and metabolic conversion constants:
 * - Agent internal metabolic reserve is normalized to Energy Units (`EU`) on [0, 100].
 * - Environmental edible/decomposable resource pools are measured in Resource Biomass Units (`RU`).
 * - Assimilation converts consumed `RU` into `EU` via `species.traits.resourceRequirements.consumptionRate` (EU/RU).
 */
export const ENERGY_UNIT_LABEL = 'EU (0-100 scale)';
export const RESOURCE_UNIT_LABEL = 'RU (resource biomass units)';
export const AGENT_MAX_ENERGY_EU = 100.0;
export const FEEDING_BITE_MAX_RU = 0.5;
export const LOCOMOTION_ENERGY_COST_PER_SPEED_SECOND = 0.04;
export const MATURATION_GROWTH_COST_EU = 5.0;
export const REPRODUCTION_TRANSFER_EFFICIENCY = 0.75;
export const CONSUMPTION_EXCRETION_NUTRIENT_RATIO = 0.08;

export interface ResourceConsumeRecord {
  resourceId: string;
  resourceType: ResourceType;
  takenRU: number;
  residualRemovedRU: number;
}

export interface EnergyResourceAccountingSnapshot {
  energyUnit: string;
  resourceUnit: string;

  // Vital demographic and trophic event counters
  birthsTotal: number;
  deathsTotal: number;
  starvationDeathsTotal: number;
  senescenceDeathsTotal: number;
  feedingEventsTotal: number;

  // Agent Energy Accounting (EU)
  initialLivingEnergyEU: number;
  currentLivingEnergyEU: number;
  expectedLivingEnergyEU: number;
  energyDiscrepancyEU: number;
  totalEnergyInflowEU: number;
  totalEnergyOutflowEU: number;
  netEnergyFlowEU: number;
  energyBreakdown: {
    foragingGrossGainEU: number;
    foragingStoredEU: number;
    foragingOverflowEU: number;
    basalMetabolismEU: number;
    locomotionMetabolismEU: number;
    growthMaturationEU: number;
    reproductionParentCostEU: number;
    offspringSeedEU: number;
    reproductionOverheadEU: number;
    starvationDeathResidualEU: number;
    senescenceDeathResidualEU: number;
    anticEnergyDeltaInEU: number;
    anticEnergyDeltaOutEU: number;
  };

  // Resource Biomass Accounting (RU)
  initialResourceStockRU: number;
  currentResourceStockRU: number;
  expectedResourceStockRU: number;
  resourceDiscrepancyRU: number;
  totalResourceInflowRU: number;
  totalResourceOutflowRU: number;
  netResourceFlowRU: number;
  totalResourceConsumedRU: number;
  totalResourceDepletedRU: number;
  resourceBreakdown: {
    droppedFoodRU: number;
    primaryProductionRU: number;
    detritusFromMortalityRU: number;
    consumedFoodPelletRU: number;
    consumedBiofilmRU: number;
    consumedVegetationRU: number;
    consumedDetritusRU: number;
    dissolvedRU: number;
    decayedExpiredRU: number;
    currentByType: Record<ResourceType, number>;
  };
}

export interface IEnergyResourceAccountingJSON {
  birthsTotal: number;
  deathsTotal: number;
  starvationDeathsTotal: number;
  senescenceDeathsTotal: number;
  feedingEventsTotal: number;
  initialLivingEnergyEU: number;
  foragingGrossGainEU: number;
  foragingStoredEU: number;
  foragingOverflowEU: number;
  basalMetabolismEU: number;
  locomotionMetabolismEU: number;
  growthMaturationEU: number;
  reproductionParentCostEU: number;
  offspringSeedEU: number;
  reproductionOverheadEU: number;
  starvationDeathResidualEU: number;
  senescenceDeathResidualEU: number;
  anticEnergyDeltaInEU: number;
  anticEnergyDeltaOutEU: number;
  initialResourceStockRU: number;
  droppedFoodRU: number;
  primaryProductionRU: number;
  detritusFromMortalityRU: number;
  consumedFoodPelletRU: number;
  consumedBiofilmRU: number;
  consumedVegetationRU: number;
  consumedDetritusRU: number;
  dissolvedRU: number;
  decayedExpiredRU: number;
}

function finiteNonNegative(val: number): number {
  return Number.isFinite(val) && val > 0 ? val : 0;
}

export class EnergyResourceAccounting {
  public birthsTotal: number = 0;
  public deathsTotal: number = 0;
  public starvationDeathsTotal: number = 0;
  public senescenceDeathsTotal: number = 0;
  public feedingEventsTotal: number = 0;

  // Energy pools & cumulative flows (EU)
  public initialLivingEnergyEU: number = 0;
  public foragingGrossGainEU: number = 0;
  public foragingStoredEU: number = 0;
  public foragingOverflowEU: number = 0;
  public basalMetabolismEU: number = 0;
  public locomotionMetabolismEU: number = 0;
  public growthMaturationEU: number = 0;
  public reproductionParentCostEU: number = 0;
  public offspringSeedEU: number = 0;
  public reproductionOverheadEU: number = 0;
  public starvationDeathResidualEU: number = 0;
  public senescenceDeathResidualEU: number = 0;
  public anticEnergyDeltaInEU: number = 0;
  public anticEnergyDeltaOutEU: number = 0;

  // Resource pools & cumulative flows (RU)
  public initialResourceStockRU: number = 0;
  public droppedFoodRU: number = 0;
  public primaryProductionRU: number = 0;
  public detritusFromMortalityRU: number = 0;
  public consumedFoodPelletRU: number = 0;
  public consumedBiofilmRU: number = 0;
  public consumedVegetationRU: number = 0;
  public consumedDetritusRU: number = 0;
  public dissolvedRU: number = 0;
  public decayedExpiredRU: number = 0;

  public reset(agents: readonly EcologicalAgent[], resources: readonly EcologicalResource[]): void {
    this.birthsTotal = 0;
    this.deathsTotal = 0;
    this.starvationDeathsTotal = 0;
    this.senescenceDeathsTotal = 0;
    this.feedingEventsTotal = 0;

    this.initialLivingEnergyEU = EnergyResourceAccounting.sumLivingEnergy(agents);
    this.foragingGrossGainEU = 0;
    this.foragingStoredEU = 0;
    this.foragingOverflowEU = 0;
    this.basalMetabolismEU = 0;
    this.locomotionMetabolismEU = 0;
    this.growthMaturationEU = 0;
    this.reproductionParentCostEU = 0;
    this.offspringSeedEU = 0;
    this.reproductionOverheadEU = 0;
    this.starvationDeathResidualEU = 0;
    this.senescenceDeathResidualEU = 0;
    this.anticEnergyDeltaInEU = 0;
    this.anticEnergyDeltaOutEU = 0;

    this.initialResourceStockRU = EnergyResourceAccounting.sumResourceStock(resources);
    this.droppedFoodRU = 0;
    this.primaryProductionRU = 0;
    this.detritusFromMortalityRU = 0;
    this.consumedFoodPelletRU = 0;
    this.consumedBiofilmRU = 0;
    this.consumedVegetationRU = 0;
    this.consumedDetritusRU = 0;
    this.dissolvedRU = 0;
    this.decayedExpiredRU = 0;
  }

  public static sumLivingEnergy(agents: readonly EcologicalAgent[]): number {
    let sum = 0;
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (ag.lifecycle !== 'dead' && Number.isFinite(ag.energy)) {
        sum += ag.energy;
      }
    }
    return sum;
  }

  public static sumResourceStock(resources: readonly EcologicalResource[]): number {
    let sum = 0;
    for (let i = 0; i < resources.length; i++) {
      const q = resources[i].quantity;
      if (Number.isFinite(q)) {
        sum += q;
      }
    }
    return sum;
  }

  public recordMetabolism(basalEU: number, locomotionEU: number): void {
    this.basalMetabolismEU += finiteNonNegative(basalEU);
    this.locomotionMetabolismEU += finiteNonNegative(locomotionEU);
  }

  public recordMaturationGrowth(growthCostEU: number): void {
    this.growthMaturationEU += finiteNonNegative(growthCostEU);
  }

  public recordFeeding(
    resourceType: ResourceType,
    takenRU: number,
    residualRemovedRU: number,
    grossGainEU: number,
    storedEU: number,
    overflowEU: number
  ): void {
    const safeTaken = finiteNonNegative(takenRU);
    const safeResidual = finiteNonNegative(residualRemovedRU);
    if (safeTaken > 0) {
      this.feedingEventsTotal++;
      switch (resourceType) {
        case 'food_pellet':
          this.consumedFoodPelletRU += safeTaken;
          break;
        case 'biofilm_patch':
          this.consumedBiofilmRU += safeTaken;
          break;
        case 'vegetation_frond':
          this.consumedVegetationRU += safeTaken;
          break;
        case 'detritus':
          this.consumedDetritusRU += safeTaken;
          break;
        default:
          break;
      }
    }
    this.decayedExpiredRU += safeResidual;

    this.foragingGrossGainEU += finiteNonNegative(grossGainEU);
    this.foragingStoredEU += finiteNonNegative(storedEU);
    this.foragingOverflowEU += finiteNonNegative(overflowEU);
  }

  public recordReproduction(
    parentCostEU: number,
    offspringSeedEU: number,
    overheadEU: number
  ): void {
    this.birthsTotal++;
    this.reproductionParentCostEU += finiteNonNegative(parentCostEU);
    this.offspringSeedEU += finiteNonNegative(offspringSeedEU);
    this.reproductionOverheadEU += finiteNonNegative(overheadEU);
  }

  public recordDeath(
    cause: 'starvation' | 'senescence',
    residualEnergyEU: number,
    detritusSpawnedRU: number
  ): void {
    this.deathsTotal++;
    const safeResidual = finiteNonNegative(residualEnergyEU);
    if (cause === 'starvation') {
      this.starvationDeathsTotal++;
      this.starvationDeathResidualEU += safeResidual;
    } else {
      this.senescenceDeathsTotal++;
      this.senescenceDeathResidualEU += safeResidual;
    }
    this.detritusFromMortalityRU += finiteNonNegative(detritusSpawnedRU);
  }

  public recordFoodDrop(amountRU: number): void {
    this.droppedFoodRU += finiteNonNegative(amountRU);
  }

  public recordResourceCycling(
    primaryProductionRU: number,
    dissolvedRU: number,
    decayedExpiredRU: number
  ): void {
    this.primaryProductionRU += finiteNonNegative(primaryProductionRU);
    this.dissolvedRU += finiteNonNegative(dissolvedRU);
    this.decayedExpiredRU += finiteNonNegative(decayedExpiredRU);
  }

  public recordAnticEnergyDelta(appliedDeltaEU: number): void {
    if (!Number.isFinite(appliedDeltaEU) || appliedDeltaEU === 0) return;
    if (appliedDeltaEU > 0) {
      this.anticEnergyDeltaInEU += appliedDeltaEU;
    } else {
      this.anticEnergyDeltaOutEU += -appliedDeltaEU;
    }
  }

  public getSnapshot(
    agents: readonly EcologicalAgent[],
    resources: readonly EcologicalResource[]
  ): EnergyResourceAccountingSnapshot {
    const currentLivingEnergyEU = EnergyResourceAccounting.sumLivingEnergy(agents);
    const totalEnergyInflowEU = this.foragingGrossGainEU + this.anticEnergyDeltaInEU;
    const totalEnergyOutflowEU =
      this.basalMetabolismEU +
      this.locomotionMetabolismEU +
      this.growthMaturationEU +
      this.reproductionOverheadEU +
      this.foragingOverflowEU +
      this.starvationDeathResidualEU +
      this.senescenceDeathResidualEU +
      this.anticEnergyDeltaOutEU;
    const expectedLivingEnergyEU =
      this.initialLivingEnergyEU + totalEnergyInflowEU - totalEnergyOutflowEU;

    const currentByType: Record<ResourceType, number> = {
      food_pellet: 0,
      biofilm_patch: 0,
      shelter_crevice: 0,
      vegetation_frond: 0,
      detritus: 0,
    };
    let currentResourceStockRU = 0;
    for (let i = 0; i < resources.length; i++) {
      const r = resources[i];
      if (Number.isFinite(r.quantity)) {
        currentResourceStockRU += r.quantity;
        currentByType[r.type] = (currentByType[r.type] ?? 0) + r.quantity;
      }
    }

    const totalResourceInflowRU =
      this.droppedFoodRU + this.primaryProductionRU + this.detritusFromMortalityRU;
    const totalResourceConsumedRU =
      this.consumedFoodPelletRU +
      this.consumedBiofilmRU +
      this.consumedVegetationRU +
      this.consumedDetritusRU;
    const totalResourceDepletedRU =
      totalResourceConsumedRU + this.dissolvedRU + this.decayedExpiredRU;
    const expectedResourceStockRU =
      this.initialResourceStockRU + totalResourceInflowRU - totalResourceDepletedRU;

    return {
      energyUnit: ENERGY_UNIT_LABEL,
      resourceUnit: RESOURCE_UNIT_LABEL,
      birthsTotal: this.birthsTotal,
      deathsTotal: this.deathsTotal,
      starvationDeathsTotal: this.starvationDeathsTotal,
      senescenceDeathsTotal: this.senescenceDeathsTotal,
      feedingEventsTotal: this.feedingEventsTotal,
      initialLivingEnergyEU: this.initialLivingEnergyEU,
      currentLivingEnergyEU,
      expectedLivingEnergyEU,
      energyDiscrepancyEU: currentLivingEnergyEU - expectedLivingEnergyEU,
      totalEnergyInflowEU,
      totalEnergyOutflowEU,
      netEnergyFlowEU: totalEnergyInflowEU - totalEnergyOutflowEU,
      energyBreakdown: {
        foragingGrossGainEU: this.foragingGrossGainEU,
        foragingStoredEU: this.foragingStoredEU,
        foragingOverflowEU: this.foragingOverflowEU,
        basalMetabolismEU: this.basalMetabolismEU,
        locomotionMetabolismEU: this.locomotionMetabolismEU,
        growthMaturationEU: this.growthMaturationEU,
        reproductionParentCostEU: this.reproductionParentCostEU,
        offspringSeedEU: this.offspringSeedEU,
        reproductionOverheadEU: this.reproductionOverheadEU,
        starvationDeathResidualEU: this.starvationDeathResidualEU,
        senescenceDeathResidualEU: this.senescenceDeathResidualEU,
        anticEnergyDeltaInEU: this.anticEnergyDeltaInEU,
        anticEnergyDeltaOutEU: this.anticEnergyDeltaOutEU,
      },
      initialResourceStockRU: this.initialResourceStockRU,
      currentResourceStockRU,
      expectedResourceStockRU,
      resourceDiscrepancyRU: currentResourceStockRU - expectedResourceStockRU,
      totalResourceInflowRU,
      totalResourceOutflowRU: totalResourceDepletedRU,
      netResourceFlowRU: totalResourceInflowRU - totalResourceDepletedRU,
      totalResourceConsumedRU,
      totalResourceDepletedRU,
      resourceBreakdown: {
        droppedFoodRU: this.droppedFoodRU,
        primaryProductionRU: this.primaryProductionRU,
        detritusFromMortalityRU: this.detritusFromMortalityRU,
        consumedFoodPelletRU: this.consumedFoodPelletRU,
        consumedBiofilmRU: this.consumedBiofilmRU,
        consumedVegetationRU: this.consumedVegetationRU,
        consumedDetritusRU: this.consumedDetritusRU,
        dissolvedRU: this.dissolvedRU,
        decayedExpiredRU: this.decayedExpiredRU,
        currentByType,
      },
    };
  }

  public toJSON(): IEnergyResourceAccountingJSON {
    return {
      birthsTotal: this.birthsTotal,
      deathsTotal: this.deathsTotal,
      starvationDeathsTotal: this.starvationDeathsTotal,
      senescenceDeathsTotal: this.senescenceDeathsTotal,
      feedingEventsTotal: this.feedingEventsTotal,
      initialLivingEnergyEU: this.initialLivingEnergyEU,
      foragingGrossGainEU: this.foragingGrossGainEU,
      foragingStoredEU: this.foragingStoredEU,
      foragingOverflowEU: this.foragingOverflowEU,
      basalMetabolismEU: this.basalMetabolismEU,
      locomotionMetabolismEU: this.locomotionMetabolismEU,
      growthMaturationEU: this.growthMaturationEU,
      reproductionParentCostEU: this.reproductionParentCostEU,
      offspringSeedEU: this.offspringSeedEU,
      reproductionOverheadEU: this.reproductionOverheadEU,
      starvationDeathResidualEU: this.starvationDeathResidualEU,
      senescenceDeathResidualEU: this.senescenceDeathResidualEU,
      anticEnergyDeltaInEU: this.anticEnergyDeltaInEU,
      anticEnergyDeltaOutEU: this.anticEnergyDeltaOutEU,
      initialResourceStockRU: this.initialResourceStockRU,
      droppedFoodRU: this.droppedFoodRU,
      primaryProductionRU: this.primaryProductionRU,
      detritusFromMortalityRU: this.detritusFromMortalityRU,
      consumedFoodPelletRU: this.consumedFoodPelletRU,
      consumedBiofilmRU: this.consumedBiofilmRU,
      consumedVegetationRU: this.consumedVegetationRU,
      consumedDetritusRU: this.consumedDetritusRU,
      dissolvedRU: this.dissolvedRU,
      decayedExpiredRU: this.decayedExpiredRU,
    };
  }

  public fromJSON(data: Partial<IEnergyResourceAccountingJSON>): void {
    if (!data || typeof data !== 'object') return;
    this.birthsTotal = finiteNonNegative(data.birthsTotal ?? 0);
    this.deathsTotal = finiteNonNegative(data.deathsTotal ?? 0);
    this.starvationDeathsTotal = finiteNonNegative(data.starvationDeathsTotal ?? 0);
    this.senescenceDeathsTotal = finiteNonNegative(data.senescenceDeathsTotal ?? 0);
    this.feedingEventsTotal = finiteNonNegative(data.feedingEventsTotal ?? 0);

    this.initialLivingEnergyEU = finiteNonNegative(data.initialLivingEnergyEU ?? 0);
    this.foragingGrossGainEU = finiteNonNegative(data.foragingGrossGainEU ?? 0);
    this.foragingStoredEU = finiteNonNegative(data.foragingStoredEU ?? 0);
    this.foragingOverflowEU = finiteNonNegative(data.foragingOverflowEU ?? 0);
    this.basalMetabolismEU = finiteNonNegative(data.basalMetabolismEU ?? 0);
    this.locomotionMetabolismEU = finiteNonNegative(data.locomotionMetabolismEU ?? 0);
    this.growthMaturationEU = finiteNonNegative(data.growthMaturationEU ?? 0);
    this.reproductionParentCostEU = finiteNonNegative(data.reproductionParentCostEU ?? 0);
    this.offspringSeedEU = finiteNonNegative(data.offspringSeedEU ?? 0);
    this.reproductionOverheadEU = finiteNonNegative(data.reproductionOverheadEU ?? 0);
    this.starvationDeathResidualEU = finiteNonNegative(data.starvationDeathResidualEU ?? 0);
    this.senescenceDeathResidualEU = finiteNonNegative(data.senescenceDeathResidualEU ?? 0);
    this.anticEnergyDeltaInEU = finiteNonNegative(data.anticEnergyDeltaInEU ?? 0);
    this.anticEnergyDeltaOutEU = finiteNonNegative(data.anticEnergyDeltaOutEU ?? 0);

    this.initialResourceStockRU = finiteNonNegative(data.initialResourceStockRU ?? 0);
    this.droppedFoodRU = finiteNonNegative(data.droppedFoodRU ?? 0);
    this.primaryProductionRU = finiteNonNegative(data.primaryProductionRU ?? 0);
    this.detritusFromMortalityRU = finiteNonNegative(data.detritusFromMortalityRU ?? 0);
    this.consumedFoodPelletRU = finiteNonNegative(data.consumedFoodPelletRU ?? 0);
    this.consumedBiofilmRU = finiteNonNegative(data.consumedBiofilmRU ?? 0);
    this.consumedVegetationRU = finiteNonNegative(data.consumedVegetationRU ?? 0);
    this.consumedDetritusRU = finiteNonNegative(data.consumedDetritusRU ?? 0);
    this.dissolvedRU = finiteNonNegative(data.dissolvedRU ?? 0);
    this.decayedExpiredRU = finiteNonNegative(data.decayedExpiredRU ?? 0);
  }
}
