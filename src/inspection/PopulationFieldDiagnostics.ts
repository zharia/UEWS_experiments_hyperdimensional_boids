/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AquariumOntology, TrophicGuild } from '../ontology';
import { EcologicalAgent } from '../agents/agent/EcologicalAgent';
import { HabitatType } from '../ecology/habitats/Habitat';
import {
  EcologicalMetrics,
  EcologicalPhaseType,
  PhaseTransitionRecord,
} from '../phases/phase/EcologicalPhase';
import { EcologySimulation } from '../simulation/EcologySimulation';
import { BoidSimulation4D } from '../simulation/boids4D';
import { MicroFaunaSimulation } from '../simulation/microFauna';
import { SpeciesRegistry } from '../species/Species';
import {
  DiscreteEnvironmentalFieldGrid,
  EnvironmentalChannelId,
} from '../space/fields/EnvironmentalField';
import {
  VolumetricChannelId,
  VolumetricEcologyField,
} from '../space/fields/VolumetricEcologyField';
import { SPECIES_CONFIGS } from '../simulation/species';
import {
  HeritableTraitPopulationSummary,
  summarizeHeritableTraitPopulation,
} from '../ecology/genetics/HeritableTraits';

export type DiagnosticFieldChannelId =
  | EnvironmentalChannelId
  | VolumetricChannelId;

export interface DistributionBin {
  label: string;
  lower: number;
  upper: number;
  count: number;
  share: number;
}

export interface DistributionSummary {
  count: number;
  total: number;
  min: number;
  max: number;
  mean: number;
  stdDev: number;
  p10: number;
  median: number;
  p90: number;
  bins: DistributionBin[];
}

export interface TaxonPopulationDiagnostic {
  species: string;
  taxonId: string | null;
  commonName: string;
  scientificName: string | null;
  trophicGuild: TrophicGuild;
  trophicGuildLabel: string;
  liveCount: number;
  deadCount: number;
  liveShare: number;
  carryingCapacity: number;
  occupancyRatio: number;
  birthsTotal: number;
  deathsTotal: number;
  biomassPerIndividual: number;
  totalBiomass: number;
  biomassShare: number;
  meanEnergy: number;
  meanHealth: number;
  lifecycleBreakdown: {
    birth: number;
    juvenile: number;
    mature: number;
    senescent: number;
  };
}

export interface GuildPopulationDiagnostic {
  guild: TrophicGuild;
  label: string;
  liveCount: number;
  liveShare: number;
  totalBiomass: number;
  biomassShare: number;
  speciesCount: number;
  speciesList: string[];
}

export interface DiversityDiagnostics {
  totalLiveAgents: number;
  speciesRichness: number;
  guildRichness: number;
  shannonEntropyH: number;
  pielouEvennessJ: number;
  simpsonDiversityD: number;
  effectiveSpeciesHillN1: number;
}

export interface HabitatDiagnosticSummary {
  id: string;
  name: string;
  type: HabitatType;
  occupantCount: number;
  capacity: number;
  occupancyRatio: number;
  coverDensity: number;
  nutrients: number;
  dissolvedOxygen: number;
  lightLevel: number;
  temperature: number;
}

export interface SuccessionDiagnostics {
  currentPhase: EcologicalPhaseType;
  phaseEnteredTime: number;
  phaseDurationSeconds: number;
  minPhaseDurationSeconds: number;
  hysteresisSatisfied: boolean;
  transitionCount: number;
  recentTransitions: PhaseTransitionRecord[];
  phaseMetrics: EcologicalMetrics;
  habitats: HabitatDiagnosticSummary[];
}

export interface BoidCohortDiagnosticSummary {
  totalBoids: number;
  macroPelagicCount: number;
  mesoSchoolingCount: number;
  fireflyCount: number;
  coupledAgentCount: number;
  bySpecies: { speciesName: string; count: number; regime: string }[];
}

export interface MicroFaunaCohortDiagnosticSummary {
  totalEntities: number;
  byCategory: Record<string, number>;
}

export interface PopulationDiagnosticsSnapshot {
  simulationTime: number;
  totalAgentRecords: number;
  liveAgentCount: number;
  deadAgentCount: number;
  lowEnergyCount: number;
  reproductiveReadyCount: number;
  cohortBiomassTotal: number;
  phaseEngineHeuristicBiomass: number;
  diversity: DiversityDiagnostics;
  biomassDistribution: DistributionSummary;
  energyDistribution: DistributionSummary;
  byTaxon: TaxonPopulationDiagnostic[];
  byGuild: GuildPopulationDiagnostic[];
  succession: SuccessionDiagnostics;
  boidCohort: BoidCohortDiagnosticSummary | null;
  microFaunaCohort: MicroFaunaCohortDiagnosticSummary | null;
  traitSummary: HeritableTraitPopulationSummary;
}

export interface UnifiedFieldChannelSummary {
  id: DiagnosticFieldChannelId;
  label: string;
  source: 'environmental_grid' | 'volumetric_field';
  unit: string;
  plane: 'xy' | 'xz';
  resolution: [number, number, number];
  min: number;
  max: number;
  mean: number;
  stdDev: number;
  surfaceMean: number;
  benthicMean: number;
  verticalDelta: number;
  suggestedDomain: [number, number];
  provenance: string;
}

export interface FieldDiagnosticsReport {
  hasVolumetricField: boolean;
  channels: UnifiedFieldChannelSummary[];
}

export interface NormalizedFieldSlice {
  channel: DiagnosticFieldChannelId;
  label: string;
  unit: string;
  source: 'environmental_grid' | 'volumetric_field';
  plane: 'xy' | 'xz';
  width: number;
  height: number;
  zIndex: number;
  zWorld: number;
  observedMin: number;
  observedMax: number;
  domainMin: number;
  domainMax: number;
  rawValues: Float32Array;
  normalizedValues: Float32Array;
}

interface ChannelMetadataSpec {
  id: DiagnosticFieldChannelId;
  label: string;
  source: 'environmental_grid' | 'volumetric_field';
  unit: string;
  suggestedDomain: [number, number];
  provenance: string;
}

export const FIELD_CHANNEL_SPECS: Record<DiagnosticFieldChannelId, ChannelMetadataSpec> = {
  nutrients: {
    id: 'nutrients',
    label: 'Organic Nutrients',
    source: 'environmental_grid',
    unit: 'rel',
    suggestedDomain: [0, 1.0],
    provenance: 'DiscreteEnvironmentalFieldGrid (diffusion & benthic settling)',
  },
  oxygen: {
    id: 'oxygen',
    label: 'Dissolved Oxygen',
    source: 'environmental_grid',
    unit: 'mg/L',
    suggestedDomain: [5.5, 9.0],
    provenance: 'DiscreteEnvironmentalFieldGrid (internal wave & depth relaxation)',
  },
  illumination: {
    id: 'illumination',
    label: 'Illumination',
    source: 'environmental_grid',
    unit: 'rel lux',
    suggestedDomain: [0, 1.0],
    provenance: 'DiscreteEnvironmentalFieldGrid (circadian depth-attenuated irradiance)',
  },
  temperature: {
    id: 'temperature',
    label: 'Water Temperature',
    source: 'environmental_grid',
    unit: '°C',
    suggestedDomain: [22.0, 27.0],
    provenance: 'DiscreteEnvironmentalFieldGrid (internal-wave thermocline profile)',
  },
  food: {
    id: 'food',
    label: 'Dissolved Food',
    source: 'environmental_grid',
    unit: 'rel',
    suggestedDomain: [0, 1.0],
    provenance: 'DiscreteEnvironmentalFieldGrid (pellet injection & bacterial decay)',
  },
  turbidity: {
    id: 'turbidity',
    label: 'Turbidity',
    source: 'environmental_grid',
    unit: 'rel NTU',
    suggestedDomain: [0, 1.0],
    provenance: 'DiscreteEnvironmentalFieldGrid (disturbance suspension)',
  },
  currentSpeed: {
    id: 'currentSpeed',
    label: 'Current Speed |u|',
    source: 'environmental_grid',
    unit: 'm/s',
    suggestedDomain: [0, 0.6],
    provenance: 'DiscreteEnvironmentalFieldGrid (convective & internal-wave velocity magnitude)',
  },
  silt: {
    id: 'silt',
    label: 'Suspended Silt',
    source: 'volumetric_field',
    unit: 'norm',
    suggestedDomain: [0, 1.0],
    provenance: 'VolumetricEcologyField (benthic resuspension, advection & Stokes settling)',
  },
  bloom: {
    id: 'bloom',
    label: 'Phytoplankton Bloom',
    source: 'volumetric_field',
    unit: 'norm',
    suggestedDomain: [0, 1.0],
    provenance: 'VolumetricEcologyField (light × nutrient logistic reaction-diffusion)',
  },
  biolum: {
    id: 'biolum',
    label: 'Bioluminescence',
    source: 'volumetric_field',
    unit: 'norm',
    suggestedDomain: [0, 1.0],
    provenance: 'VolumetricEcologyField (shear-activated & abyssal wake emission)',
  },
  clarity: {
    id: 'clarity',
    label: 'Optical Clarity',
    source: 'volumetric_field',
    unit: 'norm',
    suggestedDomain: [0, 1.0],
    provenance: 'VolumetricEcologyField (1 - 0.65·bloom - 0.72·silt)',
  },
  shearStress: {
    id: 'shearStress',
    label: 'Benthic Bed Shear',
    source: 'volumetric_field',
    unit: 'Shields θ',
    suggestedDomain: [0, 0.8],
    provenance: 'VolumetricEcologyField (2D benthic orbital wave + flow shear stress)',
  },
  erosionHeight: {
    id: 'erosionHeight',
    label: 'Sand Scour Δh',
    source: 'volumetric_field',
    unit: 'm',
    suggestedDomain: [-0.18, 0.18],
    provenance: 'VolumetricEcologyField (2D scour/deposition elevation anomaly)',
  },
  columnNutrient: {
    id: 'columnNutrient',
    label: 'Column Nutrients',
    source: 'volumetric_field',
    unit: 'rel',
    suggestedDomain: [0, 1.0],
    provenance: 'VolumetricEcologyField (cached substrate nutrient supply per column)',
  },
};

function interpolateQuantile(sortedAsc: readonly number[], q: number): number {
  const n = sortedAsc.length;
  if (n === 0) return 0;
  if (n === 1) return sortedAsc[0];
  const clampedQ = Math.max(0, Math.min(1, q));
  const idx = clampedQ * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (idx - lo);
}

/**
 * Computes empirical quantiles, mean, standard deviation, and histogram bins.
 */
export function computeDistributionSummary(
  values: readonly number[],
  fixedBinEdges?: readonly number[]
): DistributionSummary {
  const finite = values.filter((v) => Number.isFinite(v));
  const count = finite.length;
  if (count === 0) {
    return {
      count: 0,
      total: 0,
      min: 0,
      max: 0,
      mean: 0,
      stdDev: 0,
      p10: 0,
      median: 0,
      p90: 0,
      bins: [],
    };
  }

  const sorted = [...finite].sort((a, b) => a - b);
  let total = 0;
  let sumSq = 0;
  for (let i = 0; i < count; i++) {
    const v = sorted[i];
    total += v;
    sumSq += v * v;
  }
  const mean = total / count;
  const variance = Math.max(0, sumSq / count - mean * mean);

  const min = sorted[0];
  const max = sorted[count - 1];
  const edges: number[] = [];
  if (fixedBinEdges && fixedBinEdges.length >= 2) {
    edges.push(...fixedBinEdges);
  } else if (max - min <= 1e-9) {
    edges.push(min, max + 1e-6);
  } else {
    const binCount = 5;
    const step = (max - min) / binCount;
    for (let i = 0; i <= binCount; i++) {
      edges.push(min + i * step);
    }
  }

  const numBins = Math.max(1, edges.length - 1);
  const counts = new Array<number>(numBins).fill(0);
  for (let i = 0; i < count; i++) {
    const val = sorted[i];
    let assigned = numBins - 1;
    for (let b = 0; b < numBins; b++) {
      const upper = edges[b + 1];
      if (b === numBins - 1 ? val <= upper + 1e-9 : val < upper) {
        assigned = b;
        break;
      }
    }
    counts[assigned]++;
  }

  const bins: DistributionBin[] = [];
  for (let b = 0; b < numBins; b++) {
    const lower = edges[b];
    const upper = edges[b + 1];
    bins.push({
      label: `${lower.toFixed(1)}-${upper.toFixed(1)}`,
      lower,
      upper,
      count: counts[b],
      share: counts[b] / count,
    });
  }

  return {
    count,
    total,
    min,
    max,
    mean,
    stdDev: Math.sqrt(variance),
    p10: interpolateQuantile(sorted, 0.1),
    median: interpolateQuantile(sorted, 0.5),
    p90: interpolateQuantile(sorted, 0.9),
    bins,
  };
}

/**
 * Computes community diversity metrics from taxon abundance counts.
 */
export function computeDiversityFromCounts(
  taxonCounts: readonly number[],
  guildCount: number = 0
): DiversityDiagnostics {
  const positive = taxonCounts.filter((c) => Number.isFinite(c) && c > 0);
  const speciesRichness = positive.length;
  let total = 0;
  for (let i = 0; i < positive.length; i++) {
    total += positive[i];
  }
  if (total <= 0) {
    return {
      totalLiveAgents: 0,
      speciesRichness: 0,
      guildRichness: 0,
      shannonEntropyH: 0,
      pielouEvennessJ: 0,
      simpsonDiversityD: 0,
      effectiveSpeciesHillN1: 0,
    };
  }

  let shannonH = 0;
  let sumPSquared = 0;
  for (let i = 0; i < positive.length; i++) {
    const p = positive[i] / total;
    if (p > 0) {
      shannonH -= p * Math.log(p);
      sumPSquared += p * p;
    }
  }
  const safeH = Math.max(0, shannonH);
  const pielouEvennessJ =
    speciesRichness > 1 ? Math.min(1, Math.max(0, safeH / Math.log(speciesRichness))) : 0;
  const simpsonDiversityD = Math.max(0, Math.min(1, 1 - sumPSquared));
  const effectiveSpeciesHillN1 = Math.exp(safeH);

  return {
    totalLiveAgents: total,
    speciesRichness,
    guildRichness: guildCount,
    shannonEntropyH: safeH,
    pielouEvennessJ,
    simpsonDiversityD,
    effectiveSpeciesHillN1,
  };
}

function summarizeBoids(boidSim: BoidSimulation4D): BoidCohortDiagnosticSummary {
  const speciesTally = new Map<string, { count: number; regime: string }>();
  let coupledAgentCount = 0;
  for (let i = 0; i < boidSim.boids.length; i++) {
    const b = boidSim.boids[i];
    if (b.ecologicalAgentId) coupledAgentCount++;
    const cfg = SPECIES_CONFIGS[b.speciesIndex];
    const name = cfg?.name ?? `Species #${b.speciesIndex}`;
    const existing = speciesTally.get(name);
    if (existing) {
      existing.count++;
    } else {
      speciesTally.set(name, { count: 1, regime: b.regime });
    }
  }

  const bySpecies = Array.from(speciesTally.entries())
    .map(([speciesName, data]) => ({
      speciesName,
      count: data.count,
      regime: data.regime,
    }))
    .sort((a, b) => b.count - a.count || a.speciesName.localeCompare(b.speciesName));

  return {
    totalBoids: boidSim.boids.length,
    macroPelagicCount: boidSim.macroCount,
    mesoSchoolingCount: boidSim.mesoCount,
    fireflyCount: boidSim.fireflies.length,
    coupledAgentCount,
    bySpecies,
  };
}

function summarizeMicroFauna(microFaunaSim: MicroFaunaSimulation): MicroFaunaCohortDiagnosticSummary {
  const byCategory: Record<string, number> = {};
  for (let i = 0; i < microFaunaSim.entities.length; i++) {
    const cat = microFaunaSim.entities[i].category;
    byCategory[cat] = (byCategory[cat] ?? 0) + 1;
  }
  return {
    totalEntities: microFaunaSim.entities.length,
    byCategory,
  };
}

/**
 * Builds a complete, read-only population, diversity, distribution, and succession report
 * from authoritative simulation state. Does not mutate agents, PRNG, or fields.
 */
export function buildPopulationDiagnostics(
  ecologySim: EcologySimulation,
  options?: {
    boidSim?: BoidSimulation4D | null;
    microFaunaSim?: MicroFaunaSimulation | null;
    algaeCoverage?: number;
    disturbanceStrength?: number;
  }
): PopulationDiagnosticsSnapshot {
  const simTime = ecologySim.clock.simulationTime;
  const agents: readonly EcologicalAgent[] = ecologySim.agents;

  const liveEnergies: number[] = [];
  const liveBiomasses: number[] = [];

  interface TaxonAcc {
    species: string;
    liveCount: number;
    deadCount: number;
    totalBiomass: number;
    energySum: number;
    healthSum: number;
    biomassPerIndividual: number;
    lifecycleBreakdown: {
      birth: number;
      juvenile: number;
      mature: number;
      senescent: number;
    };
  }

  const taxonMap = new Map<string, TaxonAcc>();
  let liveAgentCount = 0;
  let deadAgentCount = 0;
  let lowEnergyCount = 0;
  let reproductiveReadyCount = 0;
  let cohortBiomassTotal = 0;

  for (let i = 0; i < agents.length; i++) {
    const ag = agents[i];
    let acc = taxonMap.get(ag.species);
    if (!acc) {
      const sp = SpeciesRegistry.getOrFallback(ag.species);
      acc = {
        species: ag.species,
        liveCount: 0,
        deadCount: 0,
        totalBiomass: 0,
        energySum: 0,
        healthSum: 0,
        biomassPerIndividual: sp.traits.biomassPerIndividual || 1.0,
        lifecycleBreakdown: { birth: 0, juvenile: 0, mature: 0, senescent: 0 },
      };
      taxonMap.set(ag.species, acc);
    }

    if (ag.lifecycle === 'dead') {
      deadAgentCount++;
      acc.deadCount++;
      continue;
    }

    liveAgentCount++;
    acc.liveCount++;
    acc.energySum += ag.energy;
    acc.healthSum += ag.health;
    acc.totalBiomass += acc.biomassPerIndividual;
    cohortBiomassTotal += acc.biomassPerIndividual;

    liveEnergies.push(ag.energy);
    liveBiomasses.push(acc.biomassPerIndividual);

    if (ag.energy < 30) lowEnergyCount++;
    if (
      (ag.lifecycle === 'mature' || ag.lifecycle === 'adult') &&
      ag.energy >= (ag.speciesTraits.traits.reproduction.minEnergyToReproduce ?? 75)
    ) {
      reproductiveReadyCount++;
    }

    if (ag.lifecycle === 'birth') acc.lifecycleBreakdown.birth++;
    else if (ag.lifecycle === 'juvenile') acc.lifecycleBreakdown.juvenile++;
    else if (ag.lifecycle === 'mature' || ag.lifecycle === 'adult') acc.lifecycleBreakdown.mature++;
    else if (ag.lifecycle === 'senescent' || ag.lifecycle === 'elder') acc.lifecycleBreakdown.senescent++;
  }

  // Include registered populations that might presently have 0 live agents
  for (const pop of ecologySim.populations.getAllPopulations()) {
    if (!taxonMap.has(pop.speciesId)) {
      const sp = SpeciesRegistry.getOrFallback(pop.speciesId);
      taxonMap.set(pop.speciesId, {
        species: pop.speciesId,
        liveCount: 0,
        deadCount: 0,
        totalBiomass: 0,
        energySum: 0,
        healthSum: 0,
        biomassPerIndividual: sp.traits.biomassPerIndividual || 1.0,
        lifecycleBreakdown: { birth: 0, juvenile: 0, mature: 0, senescent: 0 },
      });
    }
  }

  interface GuildAcc {
    guild: TrophicGuild;
    label: string;
    liveCount: number;
    totalBiomass: number;
    speciesSet: Set<string>;
  }
  const guildMap = new Map<TrophicGuild, GuildAcc>();

  const byTaxon: TaxonPopulationDiagnostic[] = [];
  const taxonCountsForDiversity: number[] = [];

  for (const acc of taxonMap.values()) {
    const pop = ecologySim.populations.getPopulation(acc.species);
    const ontologyNode = AquariumOntology.resolveNode(acc.species);
    const trophicGuild: TrophicGuild = ontologyNode?.trophicGuild ?? 'meso_omnivore';
    const trophicGuildLabel = AquariumOntology.getTrophicGuildLabel(trophicGuild);

    const carryingCapacity = pop?.carryingCapacity ?? 25;
    const liveShare = liveAgentCount > 0 ? acc.liveCount / liveAgentCount : 0;
    const biomassShare =
      cohortBiomassTotal > 0 ? acc.totalBiomass / cohortBiomassTotal : 0;

    byTaxon.push({
      species: acc.species,
      taxonId: ontologyNode?.id ?? null,
      commonName: ontologyNode?.commonName ?? acc.species,
      scientificName: ontologyNode?.scientificName ?? null,
      trophicGuild,
      trophicGuildLabel,
      liveCount: acc.liveCount,
      deadCount: acc.deadCount,
      liveShare,
      carryingCapacity,
      occupancyRatio: carryingCapacity > 0 ? acc.liveCount / carryingCapacity : 0,
      birthsTotal: pop?.birthsTotal ?? 0,
      deathsTotal: pop?.deathsTotal ?? 0,
      biomassPerIndividual: acc.biomassPerIndividual,
      totalBiomass: acc.totalBiomass,
      biomassShare,
      meanEnergy: acc.liveCount > 0 ? acc.energySum / acc.liveCount : 0,
      meanHealth: acc.liveCount > 0 ? acc.healthSum / acc.liveCount : 0,
      lifecycleBreakdown: acc.lifecycleBreakdown,
    });

    if (acc.liveCount > 0) {
      taxonCountsForDiversity.push(acc.liveCount);
      let gAcc = guildMap.get(trophicGuild);
      if (!gAcc) {
        gAcc = {
          guild: trophicGuild,
          label: trophicGuildLabel,
          liveCount: 0,
          totalBiomass: 0,
          speciesSet: new Set<string>(),
        };
        guildMap.set(trophicGuild, gAcc);
      }
      gAcc.liveCount += acc.liveCount;
      gAcc.totalBiomass += acc.totalBiomass;
      gAcc.speciesSet.add(acc.species);
    }
  }

  byTaxon.sort(
    (a, b) => b.liveCount - a.liveCount || a.species.localeCompare(b.species)
  );

  const byGuild: GuildPopulationDiagnostic[] = Array.from(guildMap.values())
    .map((g) => ({
      guild: g.guild,
      label: g.label,
      liveCount: g.liveCount,
      liveShare: liveAgentCount > 0 ? g.liveCount / liveAgentCount : 0,
      totalBiomass: g.totalBiomass,
      biomassShare:
        cohortBiomassTotal > 0 ? g.totalBiomass / cohortBiomassTotal : 0,
      speciesCount: g.speciesSet.size,
      speciesList: Array.from(g.speciesSet).sort(),
    }))
    .sort((a, b) => b.totalBiomass - a.totalBiomass || a.guild.localeCompare(b.guild));

  const diversity = computeDiversityFromCounts(taxonCountsForDiversity, byGuild.length);
  const energyDistribution = computeDistributionSummary(liveEnergies, [0, 20, 40, 60, 80, 100]);
  const biomassDistribution = computeDistributionSummary(liveBiomasses);

  const phaseMetrics = ecologySim.phaseEngine.calculateMetrics(
    ecologySim.agents,
    ecologySim.resources,
    ecologySim.fields,
    options?.algaeCoverage ?? 20.0,
    options?.disturbanceStrength ?? 0.0
  );

  const phaseDurationSeconds = Math.max(
    0,
    simTime - ecologySim.phaseEngine.phaseEnteredTime
  );
  const minPhaseDurationSeconds = ecologySim.phaseEngine.minPhaseDurationSeconds;

  const habitats: HabitatDiagnosticSummary[] = ecologySim.habitats
    .getAllHabitats()
    .map((h) => ({
      id: h.id,
      name: h.name,
      type: h.type,
      occupantCount: h.occupantCount,
      capacity: h.capacity,
      occupancyRatio: h.capacity > 0 ? h.occupantCount / h.capacity : 0,
      coverDensity: h.profile.coverDensity,
      nutrients: h.profile.nutrientBaseline,
      dissolvedOxygen: h.profile.dissolvedOxygen,
      lightLevel: h.profile.illumination,
      temperature: h.profile.temperature,
    }));

  return {
    simulationTime: simTime,
    totalAgentRecords: agents.length,
    liveAgentCount,
    deadAgentCount,
    lowEnergyCount,
    reproductiveReadyCount,
    cohortBiomassTotal,
    phaseEngineHeuristicBiomass: phaseMetrics.totalBiomass,
    diversity,
    biomassDistribution,
    energyDistribution,
    byTaxon,
    byGuild,
    succession: {
      currentPhase: ecologySim.phaseEngine.currentPhase,
      phaseEnteredTime: ecologySim.phaseEngine.phaseEnteredTime,
      phaseDurationSeconds,
      minPhaseDurationSeconds,
      hysteresisSatisfied: phaseDurationSeconds >= minPhaseDurationSeconds,
      transitionCount: ecologySim.phaseEngine.transitionHistory.length,
      recentTransitions: [...ecologySim.phaseEngine.transitionHistory],
      phaseMetrics,
      habitats,
    },
    boidCohort: options?.boidSim ? summarizeBoids(options.boidSim) : null,
    microFaunaCohort: options?.microFaunaSim
      ? summarizeMicroFauna(options.microFaunaSim)
      : null,
    traitSummary: summarizeHeritableTraitPopulation(agents),
  };
}

export const ENVIRONMENTAL_DIAGNOSTIC_CHANNELS: readonly EnvironmentalChannelId[] = [
  'nutrients',
  'oxygen',
  'illumination',
  'temperature',
  'food',
  'turbidity',
  'currentSpeed',
];

export const VOLUMETRIC_DIAGNOSTIC_CHANNELS: readonly VolumetricChannelId[] = [
  'silt',
  'bloom',
  'biolum',
  'clarity',
  'shearStress',
  'erosionHeight',
  'columnNutrient',
];

/**
 * Builds a unified read-only summary across all environmental grid and volumetric field channels.
 */
export function buildFieldDiagnosticsReport(
  fields: DiscreteEnvironmentalFieldGrid,
  volumetricField?: VolumetricEcologyField | null
): FieldDiagnosticsReport {
  const channels: UnifiedFieldChannelSummary[] = [];

  for (const ch of ENVIRONMENTAL_DIAGNOSTIC_CHANNELS) {
    const spec = FIELD_CHANNEL_SPECS[ch];
    const stats = fields.getChannelStats(ch);
    channels.push({
      id: ch,
      label: spec.label,
      source: 'environmental_grid',
      unit: spec.unit,
      plane: 'xy',
      resolution: [fields.resX, fields.resY, fields.resZ],
      min: stats.min,
      max: stats.max,
      mean: stats.mean,
      stdDev: stats.stdDev,
      surfaceMean: stats.surfaceMean,
      benthicMean: stats.benthicMean,
      verticalDelta: stats.surfaceMean - stats.benthicMean,
      suggestedDomain: spec.suggestedDomain,
      provenance: spec.provenance,
    });
  }

  if (volumetricField) {
    for (const ch of VOLUMETRIC_DIAGNOSTIC_CHANNELS) {
      const spec = FIELD_CHANNEL_SPECS[ch];
      const stats = volumetricField.getChannelStats(ch);
      channels.push({
        id: ch,
        label: spec.label,
        source: 'volumetric_field',
        unit: spec.unit,
        plane: stats.plane,
        resolution:
          stats.plane === 'xz'
            ? [volumetricField.nx, 1, volumetricField.nz]
            : [volumetricField.nx, volumetricField.ny, volumetricField.nz],
        min: stats.min,
        max: stats.max,
        mean: stats.mean,
        stdDev: stats.stdDev,
        surfaceMean: stats.surfaceMean,
        benthicMean: stats.benthicMean,
        verticalDelta: stats.surfaceMean - stats.benthicMean,
        suggestedDomain: spec.suggestedDomain,
        provenance: spec.provenance,
      });
    }
  }

  return {
    hasVolumetricField: Boolean(volumetricField),
    channels,
  };
}

export function isVolumetricChannel(
  channel: DiagnosticFieldChannelId
): channel is VolumetricChannelId {
  return (
    channel === 'silt' ||
    channel === 'bloom' ||
    channel === 'biolum' ||
    channel === 'clarity' ||
    channel === 'shearStress' ||
    channel === 'erosionHeight' ||
    channel === 'columnNutrient'
  );
}

/**
 * Extracts and normalizes a 2D diagnostic field slice into [0, 1] without mutating simulation buffers.
 */
export function sampleNormalizedFieldSlice(
  channel: DiagnosticFieldChannelId,
  fields: DiscreteEnvironmentalFieldGrid,
  volumetricField?: VolumetricEcologyField | null,
  options?: {
    zNorm?: number;
    scaleMode?: 'domain' | 'relative';
    outRaw?: Float32Array;
    outNormalized?: Float32Array;
  }
): NormalizedFieldSlice | null {
  const zNorm = Math.max(0, Math.min(1, options?.zNorm ?? 0.5));
  const scaleMode = options?.scaleMode ?? 'domain';
  const spec = FIELD_CHANNEL_SPECS[channel];

  let rawSlice: {
    plane: 'xy' | 'xz';
    width: number;
    height: number;
    zIndex: number;
    zWorld: number;
    min: number;
    max: number;
    values: Float32Array;
  };

  if (isVolumetricChannel(channel)) {
    if (!volumetricField) return null;
    const zIndex = Math.round(zNorm * Math.max(0, volumetricField.nz - 1));
    const slice = volumetricField.extractSlice2D(channel, zIndex, options?.outRaw);
    rawSlice = slice;
  } else {
    const zIndex = Math.round(zNorm * Math.max(0, fields.resZ - 1));
    const slice = fields.extractSliceXY(channel, zIndex, options?.outRaw);
    rawSlice = { ...slice, plane: 'xy' };
  }

  const len = rawSlice.width * rawSlice.height;
  const normalized =
    options?.outNormalized && options.outNormalized.length >= len
      ? options.outNormalized
      : new Float32Array(len);

  let domainMin = spec.suggestedDomain[0];
  let domainMax = spec.suggestedDomain[1];
  if (scaleMode === 'relative' || rawSlice.max > domainMax || rawSlice.min < domainMin) {
    if (scaleMode === 'relative') {
      domainMin = rawSlice.min;
      domainMax = rawSlice.max;
    } else {
      domainMin = Math.min(domainMin, rawSlice.min);
      domainMax = Math.max(domainMax, rawSlice.max);
    }
  }

  const span = domainMax - domainMin;
  for (let i = 0; i < len; i++) {
    normalized[i] =
      span > 1e-6
        ? Math.max(0, Math.min(1, (rawSlice.values[i] - domainMin) / span))
        : 0.5;
  }

  return {
    channel,
    label: spec.label,
    unit: spec.unit,
    source: spec.source,
    plane: rawSlice.plane,
    width: rawSlice.width,
    height: rawSlice.height,
    zIndex: rawSlice.zIndex,
    zWorld: rawSlice.zWorld,
    observedMin: rawSlice.min,
    observedMax: rawSlice.max,
    domainMin,
    domainMax,
    rawValues: rawSlice.values,
    normalizedValues: normalized,
  };
}

/**
 * Evaluates a perceptually clear false-color ramp in RGBA8 [0..255] for a normalized value [0..1].
 */
export function evaluateFieldColorRGBA(
  channel: DiagnosticFieldChannelId,
  t: number,
  outRgba: Uint8Array,
  byteOffset: number,
  alphaByte: number = 215
): void {
  const u = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  let r = 0;
  let g = 0;
  let b = 0;

  if (channel === 'oxygen' || channel === 'clarity') {
    // Deep sapphire -> cyan -> luminous seafoam
    r = 12 + u * u * 110;
    g = 52 + u * 190;
    b = 118 + Math.sin(u * Math.PI * 0.5) * 135;
  } else if (channel === 'nutrients' || channel === 'bloom' || channel === 'columnNutrient') {
    // Abyssal slate -> emerald -> chartreuse -> warm gold
    r = 14 + Math.max(0, u - 0.35) * 330;
    g = 48 + Math.min(1, u * 1.25) * 185;
    b = 76 + (1 - Math.abs(u - 0.35) * 1.4) * 65;
  } else if (channel === 'silt' || channel === 'turbidity' || channel === 'shearStress') {
    // Calm teal-slate -> warm amber -> terracotta orange
    r = 24 + Math.min(1, u * 1.4) * 225;
    g = 58 + Math.sin(u * Math.PI * 0.85) * 145;
    b = 82 - u * 45;
  } else if (channel === 'temperature' || channel === 'illumination' || channel === 'food') {
    // Cool indigo -> teal -> golden amber -> bright cream
    r = 22 + Math.min(1, u * 1.3) * 230;
    g = 36 + u * 188;
    b = 135 - Math.max(0, u - 0.45) * 120;
  } else if (channel === 'biolum') {
    // Midnight obsidian -> violet -> electric cyan-magenta glow
    r = 16 + Math.max(0, u - 0.5) * 240;
    g = 24 + u * 215;
    b = 88 + Math.min(1, u * 1.5) * 165;
  } else if (channel === 'erosionHeight') {
    // Diverging: scour (cool blue) <-> neutral slate <-> deposition (warm ochre)
    if (u < 0.5) {
      const s = 1 - u * 2;
      r = 45 - s * 25;
      g = 85 + s * 65;
      b = 130 + s * 120;
    } else {
      const s = (u - 0.5) * 2;
      r = 45 + s * 200;
      g = 85 + s * 80;
      b = 130 - s * 95;
    }
  } else {
    // currentSpeed / fallback viridis-like cyan-gold
    r = 25 + u * 210;
    g = 75 + Math.sin(u * Math.PI * 0.65) * 165;
    b = 160 - u * 80;
  }

  outRgba[byteOffset] = Math.max(0, Math.min(255, Math.round(r)));
  outRgba[byteOffset + 1] = Math.max(0, Math.min(255, Math.round(g)));
  outRgba[byteOffset + 2] = Math.max(0, Math.min(255, Math.round(b)));
  outRgba[byteOffset + 3] = Math.max(0, Math.min(255, Math.round(alphaByte)));
}

/**
 * Packs a normalized 2D slice into a caller-owned RGBA8 buffer without heap allocation.
 */
export function packNormalizedSliceRGBA(
  slice: NormalizedFieldSlice,
  outRgba: Uint8Array,
  alphaByte: number = 215
): void {
  const len = slice.width * slice.height;
  for (let i = 0; i < len; i++) {
    evaluateFieldColorRGBA(
      slice.channel,
      slice.normalizedValues[i],
      outRgba,
      i * 4,
      alphaByte
    );
  }
}
