/**
 * Ecology Simulation Coordinator.
 *
 * Core coordinator linking:
 *  - SimulationClock (multi-scalar temporal progression)
 *  - SeededRandom (deterministic pseudo-random execution)
 *  - DiscreteEnvironmentalFieldGrid (spatially addressable fields)
 *  - ResourceSystem (ecological resources)
 *  - EcologicalAgent[] (autonomous agents with drives, memory, perception, relationships)
 *  - AnticScheduler (episodic antics generation and execution)
 *  - PhaseTransitionEngine (ecosystem phases and state-based transitions)
 *  - ObserverModel (independent world with observer modulation)
 *  - WorldPersistenceService (continuous state survival across restarts)
 */

import { SeededRandom } from '../core/random/SeededRandom';
import { SimulationClock } from '../core/clock/SimulationClock';
import { elapsedPhasePeriods, stablePhaseOffset } from '../core/clock/StaggeredSchedule';
import { DiscreteEnvironmentalFieldGrid } from '../space/fields/EnvironmentalField';
import { EcologicalResource, ResourceSystem } from '../ecology/resources/ResourceSystem';
import { EcologicalAgent } from '../agents/agent/EcologicalAgent';
import { AnticScheduler } from '../antics/scheduler/AnticScheduler';
import { AnticHistory } from '../antics/history/AnticHistory';
import { PhaseTransitionEngine } from '../phases/transitions/PhaseTransitionEngine';
import { ObserverModel } from '../observer/ObserverModel';
import { WorldPersistenceService } from '../core/persistence/WorldPersistence';
import { IWorldStateV02 } from '../core/state/WorldState';
import { Vector3D } from '../space/physical/Vector3D';
import { TankBounds3D } from '../agents/locomotion/SteeringSubstrate';
import { Antic } from '../antics/antic/Antic';
import { PopulationManager } from '../population/PopulationManager';
import { HabitatManager } from '../ecology/habitats/HabitatManager';
import { EcologicalEventLedger, CausalGateCheck } from '../history/EcologicalEventLedger';
import { SpeciesRegistry } from '../species/Species';
import { EnvironmentalWorldManager } from '../ecology/environment/EnvironmentalWorldManager';
import { EnvironmentalSignature } from '../ecology/environment/EnvironmentalState';
import { AcousticField } from '../ecology/acoustic/AcousticField';
import { AcousticDerivation } from '../ecology/acoustic/AcousticDerivation';
import { AcousticProjection } from '../ecology/acoustic/AcousticProjection';
import { AcousticEvent, AcousticTelemetry } from '../ecology/acoustic/AcousticState';
import {
  CANONICAL_PERCEPTION_W_RADIUS,
  toroidalDistanceW,
  toroidalMidpointW,
} from '../space/Metric4D';
import { SpatialHash3D } from '../utils/SpatialHash3D';
import { EcologicalSignalField } from '../ecology/events/EcologicalSignalField';
import {
  AGENT_MAX_ENERGY_EU,
  EnergyResourceAccounting,
  EnergyResourceAccountingSnapshot,
  FEEDING_BITE_MAX_RU,
  REPRODUCTION_TRANSFER_EFFICIENCY,
} from '../ecology/accounting/EnergyResourceAccounting';
import {
  DEFAULT_INHERITANCE_CONFIG,
  HeritableTraitPopulationSummary,
  InheritanceConfig,
  inheritHeritableTraits,
  summarizeHeritableTraitPopulation,
} from '../ecology/genetics/HeritableTraits';

export interface EcologyTelemetry {
  currentPhase: string;
  phaseDurationSeconds: number;
  simulationTime: number;
  agentCount: number;
  activeAntics: { id: string; type: string; phase: string; salience: number; progress: number }[];
  recentAntics: { type: string; time: number; outcome: string }[];
  candidateAnticsCount: number;
  averageEnergy: number;
  averageHunger: number;
  averageCuriosity: number;
  averageFear: number;
  totalBiomass: number;
  biodiversityIndex: number;
  observerState: string;
  demographics?: {
    birthCount: number;
    juvenileCount: number;
    matureCount: number;
    senescentCount: number;
  };
  habitats?: { id: string; name: string; occupancy: number; suitabilityAvg: number }[];
  environmentalSignature?: EnvironmentalSignature;
  acousticTelemetry?: AcousticTelemetry;
  energyResourceAccounting: EnergyResourceAccountingSnapshot;
  traitSummary: HeritableTraitPopulationSummary;
}

export class EcologySimulation {
  public random: SeededRandom;
  public clock: SimulationClock;
  public fields: DiscreteEnvironmentalFieldGrid;
  public resources: ResourceSystem;
  public environment: EnvironmentalWorldManager;
  public agents: EcologicalAgent[] = [];
  public anticHistory: AnticHistory;
  public anticScheduler: AnticScheduler;
  public phaseEngine: PhaseTransitionEngine;
  public observer: ObserverModel;
  public persistence: WorldPersistenceService;
  public populations: PopulationManager;
  public habitats: HabitatManager;
  public eventLedger: EcologicalEventLedger;
  public acousticField: AcousticField;
  public acousticDerivation: AcousticDerivation;
  public acousticProjection: AcousticProjection;
  public ecologicalSignals: EcologicalSignalField;
  public accounting: EnergyResourceAccounting;
  public inheritanceConfig: InheritanceConfig = { ...DEFAULT_INHERITANCE_CONFIG };

  // Reused perception working sets. Staggered per-agent perception runs every
  // fixed tick, so these must persist across ticks rather than allocate per slice.
  private readonly livingAgentBuffer: EcologicalAgent[] = [];
  private readonly nearbyAgentCandidates: EcologicalAgent[] = [];
  private readonly nearbyResourceCandidates: EcologicalResource[] = [];
  private readonly nearbySignalCandidates: import('../ecology/events/EcologicalSignalField').EcologicalSignal[] = [];
  private readonly agentSpatialIndex = new SpatialHash3D<EcologicalAgent>([], 6.5);
  private readonly resourceSpatialIndex = new SpatialHash3D<EcologicalResource>([], 6.5);
  private readonly agentSchedulePhases = new WeakMap<
    EcologicalAgent,
    { perception: number; behaviour: number }
  >();

  private getAgentSchedulePhases(agent: EcologicalAgent): { perception: number; behaviour: number } {
    let phases = this.agentSchedulePhases.get(agent);
    if (!phases) {
      phases = {
        perception: stablePhaseOffset(agent.id, SimulationClock.PERIOD_PERCEPTION),
        behaviour: stablePhaseOffset(agent.id, SimulationClock.PERIOD_BEHAVIOUR),
      };
      this.agentSchedulePhases.set(agent, phases);
    }
    return phases;
  }

  public bounds: TankBounds3D = {
    minX: -14.0,
    maxX: 14.0,
    minY: -7.0,
    maxY: 7.0,
    minZ: -6.0,
    maxZ: 6.0,
  };

  private _agentIdCounter: number = 100;
  private fixedStepAccumulator: number = 0;
  private feedingEventsSinceEcology: number = 0;
  private static readonly FIXED_STEP_SECONDS = 1 / 60;
  private static readonly MAX_FIXED_STEPS_PER_UPDATE = 12;

  constructor(seed?: number) {
    this.random = new SeededRandom(seed);
    this.clock = new SimulationClock();
    this.fields = new DiscreteEnvironmentalFieldGrid();
    this.resources = new ResourceSystem(this.random);
    this.anticHistory = new AnticHistory(50);
    this.anticScheduler = new AnticScheduler(this.random, this.anticHistory);
    this.phaseEngine = new PhaseTransitionEngine('COLONISATION');
    this.observer = new ObserverModel('WATCHING');
    this.persistence = new WorldPersistenceService();
    this.populations = new PopulationManager();
    this.habitats = new HabitatManager();
    this.eventLedger = new EcologicalEventLedger(300);
    this.ecologicalSignals = new EcologicalSignalField(256);
    this.environment = new EnvironmentalWorldManager(this.random);

    this.acousticField = new AcousticField();
    this.acousticDerivation = new AcousticDerivation(this.acousticField, { seed: seed ? seed + 4000 : 5004 });
    this.acousticProjection = new AcousticProjection(this.acousticField);
    this.accounting = new EnergyResourceAccounting();

    // Register reproduction and explicit energy-delta accounting hooks from antic scheduler
    this.anticScheduler.onReproduction = (parentAId, parentBId, location) => {
      this.handleAgentReproduction(parentAId, parentBId, location);
    };
    this.anticScheduler.onEnergyDelta = (_agent, appliedDeltaEU) => {
      this.accounting.recordAnticEnergyDelta(appliedDeltaEU);
    };

    this.initializeDefaultPopulation();
  }

  public resetAccountingBaseline(): void {
    this.accounting.reset(this.agents, this.resources.resources);
  }

  public initializeDefaultPopulation(): void {
    this.agents = [];

    // Macro Pelagic Titans (Discus & Rays)
    const macroSpecies = ['titan_discus', 'celestial_ray', 'azure_discus'];
    for (let i = 0; i < 3; i++) {
      const pos = new Vector3D(
        (this.random.next() - 0.5) * 16.0,
        -1.0 + (this.random.next() - 0.5) * 4.0,
        (this.random.next() - 0.5) * 6.0
      );
      const vel = new Vector3D(
        (this.random.next() - 0.5) * 1.5,
        (this.random.next() - 0.5) * 0.8,
        (this.random.next() - 0.5) * 1.5
      );
      const agent = new EcologicalAgent(
        `macro_agent_${i + 1}`,
        macroSpecies[i % macroSpecies.length],
        pos,
        50.0 + (this.random.next() - 0.5) * 10.0,
        vel,
        this.random.next() * Math.PI * 2
      );
      agent.drives.set('territoriality', 0.6);
      agent.drives.set('curiosity', 0.5);
      this.agents.push(agent);
    }

    // Meso Schooling Pioneers
    const mesoSpecies = ['neon_tetra', 'golden_guppy', 'bioluminescent_tang'];
    for (let i = 0; i < 15; i++) {
      const pos = new Vector3D(
        (this.random.next() - 0.5) * 20.0,
        -2.0 + (this.random.next() - 0.5) * 5.0,
        (this.random.next() - 0.5) * 8.0
      );
      const vel = new Vector3D(
        (this.random.next() - 0.5) * 1.5,
        (this.random.next() - 0.5) * 0.8,
        (this.random.next() - 0.5) * 1.5
      );
      const agent = new EcologicalAgent(
        `meso_agent_${i + 1}`,
        mesoSpecies[i % mesoSpecies.length],
        pos,
        50.0 + (this.random.next() - 0.5) * 15.0,
        vel,
        this.random.next() * Math.PI * 2
      );
      agent.drives.set('socialisation', 0.75);
      agent.drives.set('curiosity', 0.6);
      this.agents.push(agent);
    }

    // Benthic Micro-Fauna Representatives (Hermit crab & Nerite snail)
    const crab = new EcologicalAgent(
      'fauna_hermit_1',
      'hermit_crab',
      new Vector3D(-4.0, -6.5, 0.0),
      50.0,
      new Vector3D(0.2, 0, 0),
      0
    );
    crab.drives.set('exploration', 0.8);
    crab.drives.set('rest', 0.4);
    this.agents.push(crab);

    const snail = new EcologicalAgent(
      'fauna_snail_1',
      'nerite_snail',
      new Vector3D(3.5, -6.6, 1.2),
      50.0,
      new Vector3D(0.1, 0, 0),
      0
    );
    snail.drives.set('hunger', 0.65);
    this.agents.push(snail);

    // Synchronize populations and accounting baseline
    this.populations.synchronize(this.agents, 0);
    this.accounting.reset(this.agents, this.resources.resources);

    this.eventLedger.recordEvent({
      eventType: 'PERTURBATION',
      timestamp: 0,
      phase: 'COLONISATION',
      significance: 0.9,
      description: 'Aquarium artificial ecology initialized with initial colonization cohort.',
      participants: this.agents.map((a) => a.id),
      effects: { initialAgentCount: this.agents.length },
    });
  }

  /**
   * Spawns new offspring clutch when reproductive antic resolves successfully,
   * enforcing eligibility, parental reserve floor, species & tank carrying capacities,
   * conserved parental energy transfer, biparental trait inheritance, and lineage tracking.
   */
  public handleAgentReproduction(parentAId: string, parentBId: string, location: any): EcologicalAgent | null {
    if (parentAId === parentBId) return null;
    const parentA = this.agents.find((a) => a.id === parentAId);
    const parentB = this.agents.find((a) => a.id === parentBId);
    if (!parentA || !parentB) return null;
    if (parentA.species !== parentB.species) return null;

    const simTime = this.clock.simulationTime;
    if (!parentA.canReproduce(simTime) || !parentB.canReproduce(simTime)) {
      return null;
    }

    const remainingCapacity = this.populations.getRemainingCapacity(parentA.species, this.agents);
    if (remainingCapacity < 1) {
      return null;
    }

    const sp = parentA.speciesTraits;
    const requestedClutch = Math.max(1, Math.floor(sp.traits.reproduction.clutchSize || 1));
    const spawnCount = Math.min(requestedClutch, remainingCapacity);

    // Deduct reproductive metabolic cost and conserve energy across the entire clutch
    const cost = sp.traits.reproduction.energyCost;
    const parentABefore = parentA.energy;
    const parentBBefore = parentB.energy;
    parentA.energy = Math.max(10, parentABefore - cost);
    parentA.lastReproductionTime = simTime;
    parentB.energy = Math.max(10, parentBBefore - cost);
    parentB.lastReproductionTime = simTime;
    const deductedA = Math.max(0, parentABefore - parentA.energy);
    const deductedB = Math.max(0, parentBBefore - parentB.energy);
    const totalInvestmentEU = deductedA + deductedB;
    const totalOffspringPoolEU = Math.min(
      AGENT_MAX_ENERGY_EU * spawnCount,
      totalInvestmentEU * REPRODUCTION_TRANSFER_EFFICIENCY
    );
    const reproductionOverheadEU = Math.max(0, totalInvestmentEU - totalOffspringPoolEU);
    const perOffspringSeedEU = Math.min(AGENT_MAX_ENERGY_EU, totalOffspringPoolEU / spawnCount);

    const safeLocX = Number.isFinite(location?.x) ? location.x : parentA.position.x;
    const safeLocY = Number.isFinite(location?.y) ? location.y : parentA.position.y;
    const safeLocZ = Number.isFinite(location?.z) ? location.z : parentA.position.z;
    const nextGeneration = Math.max(parentA.generation, parentB.generation) + 1;
    const lineageRootId = parentA.lineage.lineageRootId || parentA.id;
    const offspringTemporalW = toroidalMidpointW(parentA.latentState.temporalW, parentB.latentState.temporalW);

    const offspringCohort: EcologicalAgent[] = [];
    let primaryHabitatId: string | undefined;

    for (let c = 0; c < spawnCount; c++) {
      const offspringId = `agent_gen_${++this._agentIdCounter}`;
      const spawnPos = new Vector3D(
        Math.max(this.bounds.minX, Math.min(this.bounds.maxX, safeLocX + (this.random.next() - 0.5) * 1.5)),
        Math.max(this.bounds.minY, Math.min(this.bounds.maxY, safeLocY + (this.random.next() - 0.5) * 1.5)),
        Math.max(this.bounds.minZ, Math.min(this.bounds.maxZ, safeLocZ + (this.random.next() - 0.5) * 1.5))
      );
      const spawnHabitat = this.habitats.getHabitatAt(spawnPos);
      if (c === 0) primaryHabitatId = spawnHabitat?.id;

      const inheritance = inheritHeritableTraits(
        parentA.heritableTraits,
        parentB.heritableTraits,
        this.random,
        this.inheritanceConfig
      );

      const offspring = new EcologicalAgent(
        offspringId,
        parentA.species,
        spawnPos,
        offspringTemporalW,
        new Vector3D(
          (this.random.next() - 0.5) * 1.0,
          (this.random.next() - 0.5) * 0.5,
          (this.random.next() - 0.5) * 1.0
        ),
        this.random.next() * Math.PI * 2,
        {
          heritableTraits: inheritance.traits,
          lineage: {
            generation: nextGeneration,
            parentIds: [parentA.id, parentB.id],
            lineageRootId,
            birthTimeSeconds: simTime,
            birthHabitatId: spawnHabitat?.id ?? parentA.currentHabitatId,
          },
        }
      );

      offspring.lifecycle = 'birth';
      offspring.ageSeconds = 0;
      offspring.energy = perOffspringSeedEU;
      offspring.currentHabitatId = spawnHabitat?.id;

      // Positive initial bond with parents
      offspring.relationships.modifyRelationship(parentA.id, 0.8, 0.8, 0, simTime);
      offspring.relationships.modifyRelationship(parentB.id, 0.8, 0.8, 0, simTime);
      parentA.relationships.modifyRelationship(offspring.id, 0.8, 0.8, 0, simTime);
      parentB.relationships.modifyRelationship(offspring.id, 0.8, 0.8, 0, simTime);

      this.agents.push(offspring);
      this.populations.recordBirth(offspring.species, offspring.id, simTime);
      offspringCohort.push(offspring);
    }

    this.accounting.recordReproduction(totalInvestmentEU, totalOffspringPoolEU, reproductionOverheadEU);

    const primaryOffspring = offspringCohort[0];
    const parentDist = parentA.position.distanceTo(parentB.position);
    const parentDeltaW = toroidalDistanceW(parentA.latentState.temporalW, parentB.latentState.temporalW);
    const parentRel = parentA.relationships.getRelationship(parentB.id);
    const repSpec = sp.traits.reproduction;
    const offspringIds = offspringCohort.map((o) => o.id);

    this.eventLedger.recordEvent({
      eventType: 'REPRODUCTION',
      timestamp: simTime,
      participants: [parentA.id, parentB.id, ...offspringIds],
      location: primaryOffspring.position,
      habitatId: primaryHabitatId ?? parentA.currentHabitatId,
      phase: this.phaseEngine.currentPhase,
      significance: 0.85,
      description:
        offspringCohort.length > 1
          ? `Clutch of ${offspringCohort.length} ${primaryOffspring.species} offspring [${offspringIds.join(', ')}] born to parents [${parentA.id}] and [${parentB.id}].`
          : `New ${primaryOffspring.species} offspring [${primaryOffspring.id}] born to parents [${parentA.id}] and [${parentB.id}].`,
      cause: {
        description: 'Successful courtship display and reproductive spawning ritual',
        rule: 'AnticCandidateGenerator:COURTSHIP_DISPLAY -> REPRODUCTIVE_SPAWNING',
      },
      effects: {
        offspringId: primaryOffspring.id,
        offspringIds,
        clutchSize: offspringCohort.length,
        generation: nextGeneration,
        lineageRootId,
        parentIds: [parentA.id, parentB.id],
        inheritedTraits: primaryOffspring.heritableTraits,
      },
      causalTrace: {
        perception: {
          summary: `Conspecific pairing between ${parentA.id} and ${parentB.id} at d3=${parentDist.toFixed(2)}m, Δw=${parentDeltaW.toFixed(1)}w`,
          distance: parentDist,
          deltaW: parentDeltaW,
        },
        decision: {
          behaviour: 'COURTSHIP_DISPLAY -> REPRODUCTIVE_SPAWNING',
          reason: `Mutual affinity ${parentRel.affinity.toFixed(2)} >= ${repSpec.minPartnerAffinity.toFixed(2)}`,
        },
        stateChange: {
          summary: `Spawned ${offspringCohort.length} Gen-${nextGeneration} offspring (${primaryOffspring.id}); deducted reproductive energy cost ${repSpec.energyCost.toFixed(1)}% per parent`,
        },
        environment: this.sampleEnvironmentSnapshot(primaryOffspring.position, primaryHabitatId ?? parentA.currentHabitatId),
        gates: [
          {
            gate: 'courtship_distance',
            label: 'Pair physical proximity',
            passed: parentDist < 6.0,
            observed: `${parentDist.toFixed(2)}m`,
            threshold: '< 6.00m',
          },
          {
            gate: 'courtship_delta_w',
            label: 'Toroidal 4D w slice radius',
            passed: parentDeltaW <= CANONICAL_PERCEPTION_W_RADIUS,
            observed: `${parentDeltaW.toFixed(1)}w`,
            threshold: `<= ${CANONICAL_PERCEPTION_W_RADIUS.toFixed(1)}w`,
          },
          {
            gate: 'partner_affinity',
            label: 'Mutual social affinity',
            passed: parentRel.affinity >= repSpec.minPartnerAffinity,
            observed: parentRel.affinity.toFixed(2),
            threshold: `>= ${repSpec.minPartnerAffinity.toFixed(2)}`,
          },
          {
            gate: 'recovery_interval',
            label: 'Parental recovery cooldown',
            passed: true,
            observed: `${repSpec.recoveryInterval.toFixed(0)}s cooldown reset`,
            threshold: `>= ${repSpec.recoveryInterval.toFixed(0)}s`,
          },
          {
            gate: 'carrying_capacity',
            label: 'Population carrying capacity headroom',
            passed: true,
            observed: `${remainingCapacity} slots available (${offspringCohort.length} spawned)`,
            threshold: '>= 1 slot',
          },
        ],
      },
    });

    return primaryOffspring;
  }

  private sampleEnvironmentSnapshot(pos: { x: number; y: number; z: number }, habitatId?: string) {
    return {
      habitatId,
      nutrients: this.fields.sample(pos.x, pos.y, pos.z, 'nutrients'),
      oxygen: this.fields.sample(pos.x, pos.y, pos.z, 'oxygen'),
      temperature: this.fields.sample(pos.x, pos.y, pos.z, 'temperature'),
      illumination: this.fields.sample(pos.x, pos.y, pos.z, 'illumination'),
      turbidity: this.environment.water.turbidity,
    };
  }

  /**
   * Main multi-scalar step loop.
   * Handles 60Hz movement, 10Hz perception, 2Hz behaviour, 1Hz antics, 0.1Hz fields/ecology, 0.02Hz phases.
   */
  /**
   * Accumulates wall-time deltas and advances the authoritative ecology in
   * deterministic 60 Hz quanta. Rendering may run faster or slower; it never
   * changes the integration timestep. At most 200 ms / 12 substeps are accepted
   * per call to prevent an unbounded catch-up spiral after stalls or tab resume.
   */
  public update(rawDt?: number, algaeCoverage: number = 20.0, disturbanceStrength: number = 0.0): {
    simDt: number;
    newAntics: Antic[];
    completedAntics: Antic[];
    acousticEvents: AcousticEvent[];
  } {
    if (rawDt === undefined) {
      return this.updateFixedStep(undefined, algaeCoverage, disturbanceStrength);
    }
    if (!Number.isFinite(rawDt) || rawDt <= 0) {
      return { simDt: 0, newAntics: [], completedAntics: [], acousticEvents: [] };
    }

    this.fixedStepAccumulator = Math.min(
      0.2,
      this.fixedStepAccumulator + Math.min(rawDt, 0.2)
    );
    let simDt = 0;
    let steps = 0;
    const newAntics: Antic[] = [];
    const completedAntics: Antic[] = [];
    const acousticEvents: AcousticEvent[] = [];

    while (
      this.fixedStepAccumulator + 1e-10 >= EcologySimulation.FIXED_STEP_SECONDS &&
      steps < EcologySimulation.MAX_FIXED_STEPS_PER_UPDATE
    ) {
      const result = this.updateFixedStep(
        EcologySimulation.FIXED_STEP_SECONDS,
        algaeCoverage,
        disturbanceStrength
      );
      simDt += result.simDt;
      newAntics.push(...result.newAntics);
      completedAntics.push(...result.completedAntics);
      acousticEvents.push(...result.acousticEvents);
      this.fixedStepAccumulator -= EcologySimulation.FIXED_STEP_SECONDS;
      steps++;
    }

    // Drop excess whole-step backlog if a pathological delta reaches the cap;
    // preserve only the fractional remainder for smooth resumption.
    if (
      steps >= EcologySimulation.MAX_FIXED_STEPS_PER_UPDATE &&
      this.fixedStepAccumulator >= EcologySimulation.FIXED_STEP_SECONDS
    ) {
      this.fixedStepAccumulator %= EcologySimulation.FIXED_STEP_SECONDS;
    }

    return { simDt, newAntics, completedAntics, acousticEvents };
  }

  /**
   * Advances exactly one authoritative ecology quantum.
   *
   * AquariumSceneManager uses this entry point inside the aquarium-wide
   * fixed-step scheduler. The legacy update(rawDt) API retains its own
   * accumulator for standalone callers and tests.
   */
  public stepFixed(
    fixedDt: number = EcologySimulation.FIXED_STEP_SECONDS,
    algaeCoverage: number = 20.0,
    disturbanceStrength: number = 0.0
  ): {
    simDt: number;
    newAntics: Antic[];
    completedAntics: Antic[];
    acousticEvents: AcousticEvent[];
  } {
    if (!Number.isFinite(fixedDt) || fixedDt <= 0) {
      return { simDt: 0, newAntics: [], completedAntics: [], acousticEvents: [] };
    }
    if (Math.abs(fixedDt - EcologySimulation.FIXED_STEP_SECONDS) > 1e-9) {
      throw new RangeError('EcologySimulation.stepFixed requires the canonical 1/60-second quantum');
    }
    return this.updateFixedStep(fixedDt, algaeCoverage, disturbanceStrength, false);
  }

  private updateFixedStep(rawDt?: number, algaeCoverage: number = 20.0, disturbanceStrength: number = 0.0, applyTimeScale: boolean = true): {
    simDt: number;
    newAntics: Antic[];
    completedAntics: Antic[];
    acousticEvents: AcousticEvent[];
  } {
    const safeAlgae = Number.isFinite(algaeCoverage) ? Math.max(0, Math.min(100, algaeCoverage)) : 20.0;
    const safeDisturb = Number.isFinite(disturbanceStrength) ? Math.max(0, Math.min(1, disturbanceStrength)) : 0.0;
    const { simDt, triggers, channelDts } = this.clock.advance(rawDt, applyTimeScale);
    const simTime = this.clock.simulationTime;
    let newAntics: Antic[] = [];
    let completedAntics: Antic[] = [];

    if (simDt <= 0) {
      return { simDt: 0, newAntics: [], completedAntics: [], acousticEvents: [] };
    }

    this.observer.update();
    this.environment.update(simDt, simTime);
    this.ecologicalSignals.update(simDt);

    // 1. Locomotion & Steering (Runs every tick, ~60Hz)
    for (const agent of this.agents) {
      agent.applySteering(this.bounds, simDt, this.random.next());
      // Kinematic tail-beat oscillation
      agent.burstPhase = (agent.burstPhase + simDt * 3.5) % 1.0;
      if (agent.velocity.length() < 1.0) {
        agent.isBursting = false;
      }
    }

    // 2. Perception (10Hz per agent, phase-staggered across fixed simulation ticks)
    {
      const perceptionPeriod = SimulationClock.PERIOD_PERCEPTION;
      const previousSimTime = simTime - simDt;
      const recentAcousticEvents = this.acousticDerivation.getRecentEvents();
      // For larger populations, avoid testing every organism against every other
      // organism. The hash is only a conservative 3D broad phase; canPerceive()
      // remains authoritative for exact distance, FOV and toroidal-w semantics.
      const livingAgents = this.livingAgentBuffer;
      livingAgents.length = 0;
      for (const candidate of this.agents) {
        if (candidate.lifecycle !== 'dead') livingAgents.push(candidate);
      }
      const useAgentIndex = livingAgents.length >= 24;
      if (useAgentIndex) this.agentSpatialIndex.rebuild(livingAgents);
      const useResourceIndex = this.resources.resources.length >= 32;
      if (useResourceIndex) this.resourceSpatialIndex.rebuild(this.resources.resources);

      // Occupancy is a snapshot of this perception slice. Compute it once.
      const occupancyMap = this.habitats.getOccupancy(this.agents);

      for (const agent of this.agents) {
        if (agent.lifecycle === 'dead') continue;
        const perceptionPeriodsElapsed = elapsedPhasePeriods(
          previousSimTime,
          simTime,
          this.getAgentSchedulePhases(agent).perception,
          perceptionPeriod
        );
        if (perceptionPeriodsElapsed === 0) continue;
        const localSignals = this.ecologicalSignals.queryInto(agent.position, 10.0, this.nearbySignalCandidates);
        for (const signal of localSignals) {
          const distance = agent.position.distanceTo(signal.position);
          const proximity = Math.max(0, 1 - distance / 10.0);
          const perceivedStrength = signal.intensity * proximity;
          if (signal.type === 'feeding') {
            agent.drives.add('curiosity', perceivedStrength * 0.08);
          } else if (signal.type === 'disturbance' || signal.type === 'alarm') {
            agent.drives.add('fear', perceivedStrength * 0.06);
          }
        }


        // Habitat occupancy and suitability evaluation
        const previousHabitatId = agent.currentHabitatId;
        const currentHabitat = this.habitats.getHabitatAt(agent.position);
        agent.currentHabitatId = currentHabitat?.id;
        // Record refuge discovery on entry, not every perception tick. Re-entry
        // reinforces the same compact memory rather than creating duplicates.
        if (currentHabitat?.type === 'CAVE_SHELTER' && previousHabitatId !== currentHabitat.id) {
          agent.memory.addMemory(
            'shelter_found',
            currentHabitat.center,
            simTime,
            0.65,
            0.35,
            currentHabitat.id,
            { habitatId: currentHabitat.id }
          );
        }

        let migrationTarget: { habitatId: string; position: Vector3D; suitabilityDelta: number } | undefined;
        if (currentHabitat) {
          const ranked = this.habitats.evaluateHabitatSuitabilities(
            agent.speciesTraits,
            agent.energy,
            this.resources.resources,
            occupancyMap
          );
          const currentRankItem = ranked.find((r) => r.habitat.id === currentHabitat.id);
          const currentSuitability = currentRankItem ? currentRankItem.suitability : 1.0;
          const best = ranked[0];
          if (best && best.habitat.id !== currentHabitat.id && (best.suitability - currentSuitability) > 0.3) {
            migrationTarget = {
              habitatId: best.habitat.id,
              position: best.habitat.center,
              suitabilityDelta: best.suitability - currentSuitability,
            };
          }
        }

        // Collect perceived agents within non-omniscient sensory radius
        const sensoryRadius = Math.max(
          agent.perception.config.visualRadius,
          agent.perception.config.auditoryRadius
        );
        const nearbyAgents = useAgentIndex
          ? this.agentSpatialIndex.queryInto(agent.position, sensoryRadius, this.nearbyAgentCandidates)
          : livingAgents;
        const perceivedAgentCheckPairs = nearbyAgents
          .filter((other) => other.id !== agent.id)
          .map((other) => {
            const check = agent.perception.canPerceive(
              agent.position,
              agent.velocity,
              agent.latentState,
              other.position,
              other.latentState
            );
            return { other, check };
          })
          .filter((item) => item.check.perceivable);

        const perceivedOtherAgents = perceivedAgentCheckPairs.map((item) => {
          const rel = agent.relationships.getRelationship(item.other.id);
          return {
            id: item.other.id,
            species: item.other.species,
            position: item.other.position,
            velocity: item.other.velocity,
            distance: item.check.distance,
            apparentSize: 1.0,
            affinity: rel.affinity,
            fear: rel.fear,
            isConspecific: item.other.species === agent.species,
          };
        });

        // Collect perceived resources
        const nearbyResources = useResourceIndex
          ? this.resourceSpatialIndex.queryInto(agent.position, sensoryRadius, this.nearbyResourceCandidates)
          : this.resources.resources;
        const perceivedRes = nearbyResources
          .map((r) => {
            const check = agent.perception.canPerceive(
              agent.position,
              agent.velocity,
              agent.latentState,
              r.position
            );
            return {
              id: r.id,
              type: r.type,
              position: r.position,
              distance: check.distance,
              quantity: r.quantity,
              salience: check.salience,
              perceivable: check.perceivable,
            };
          })
          .filter((r) => r.perceivable);

        // Acoustic & Lateral Line Perception (Bi-directional sensory feedback)
        const perceivedAcoustics = agent.perception.senseAcousticEvents(
          agent.position,
          recentAcousticEvents,
          this.acousticField,
          agent.speciesTraits.traits.acousticSensory
        );
        const acousticSensoryState = agent.perception.senseAcousticSensoryState(
          agent.position,
          this.acousticField,
          agent.speciesTraits.traits.acousticSensory
        );
        const hadStartle = agent.startleCooldown > 0;
        agent.registerAcousticStimulation(perceivedAcoustics, acousticSensoryState, simTime);
        if (!hadStartle && agent.startleCooldown > 0) {
          const startlingEvent = perceivedAcoustics.find((event) => event.isStartling);
          this.ecologicalSignals.emit(
            'alarm',
            agent.position,
            startlingEvent?.perceivedIntensity ?? 0.5,
            6.0
          );
        }

        const canReproNow = agent.canReproduce(simTime);
        agent.lastPerceptionSummary = {
          simTime,
          turbidityUsed: 0,
          perceivedAgents: perceivedAgentCheckPairs.map((item) => ({
            id: item.other.id,
            kind: 'agent',
            speciesOrType: item.other.species,
            distance: item.check.distance,
            salience: item.check.salience,
            deltaW: toroidalDistanceW(agent.latentState.temporalW, item.other.latentState.temporalW),
            channel:
              item.check.distance <= agent.perception.config.auditoryRadius
                ? 'lateral_line'
                : 'vision',
          })),
          perceivedResources: perceivedRes.map((r) => ({
            id: r.id,
            kind: 'resource',
            speciesOrType: r.type,
            distance: r.distance,
            salience: r.salience,
            channel:
              r.distance <= agent.perception.config.auditoryRadius
                ? 'lateral_line'
                : 'vision',
          })),
          perceivedAcousticsCount: perceivedAcoustics.length,
          canReproduce: canReproNow,
        };

        // Behaviour candidates generation
        const candidates = agent.behaviour.generateCandidates(
          agent.id,
          agent.position,
          agent.drives,
          agent.memory,
          agent.relationships,
          perceivedOtherAgents,
          perceivedRes,
          safeDisturb > 0.4 ? [{ id: 'disturb', type: 'disturbance', position: new Vector3D(0, 0, 0), distance: 5, threatLevel: safeDisturb }] : [],
          simTime,
          migrationTarget,
          canReproNow,
          perceivedAcoustics,
          acousticSensoryState,
          agent.speciesTraits.traits.resourceRequirements.preferredFoodTypes
        );

        agent.behaviour.selectBehaviour(candidates, simTime);
      }
    }

    // 3. Drives and Lifecycle (0.5s per agent, phase-staggered)
        {
      const behaviourPeriod = SimulationClock.PERIOD_BEHAVIOUR;
      const previousSimTime = simTime - simDt;
      for (let i = this.agents.length - 1; i >= 0; i--) {
        const agent = this.agents[i];
        const behaviourPeriodsElapsed = elapsedPhasePeriods(
          previousSimTime,
          simTime,
          this.getAgentSchedulePhases(agent).behaviour,
          behaviourPeriod
        );
        if (behaviourPeriodsElapsed === 0) continue;
        const behaviourDt = behaviourPeriodsElapsed * behaviourPeriod;

        const metabolic = agent.updateDrives(behaviourDt);
        this.accounting.recordMetabolism(metabolic.basalExpendedEU, metabolic.locomotionExpendedEU);
        agent.updateMemory(behaviourDt);

        // Advance lifecycle
        const lifeResult = agent.advanceLifecycle(behaviourDt);
        if (lifeResult.growthExpenditureEU > 0) {
          this.accounting.recordMaturationGrowth(lifeResult.growthExpenditureEU);
        }
        if (lifeResult.transitioned) {
          if (lifeResult.currentStage === 'dead') {
            const isStarvation = agent.health <= 0;
            const causeStr = isStarvation ? 'Starvation and metabolic collapse' : 'Senescence and old age';
            const residualEnergyEU = Math.max(0, agent.energy);
            this.populations.registerDeath(agent, simTime);

            // Decompose body into detritus biomass
            const detritus = this.resources.addDetritus(
              agent.position,
              simTime,
              (agent.speciesTraits.traits.biomassPerIndividual || 1.0) * 1.5,
              agent.id
            );
            this.accounting.recordDeath(
              isStarvation ? 'starvation' : 'senescence',
              residualEnergyEU,
              detritus.quantity
            );

            this.eventLedger.recordEvent({
              eventType: 'DEATH',
              timestamp: simTime,
              participants: [agent.id],
              location: agent.position,
              habitatId: agent.currentHabitatId,
              phase: this.phaseEngine.currentPhase,
              significance: 0.8,
              description: `Organism [${agent.id}] (${agent.species}) perished. Cause: ${causeStr}. Biomass returned to detritus pool.`,
              cause: {
                description: causeStr,
                rule: isStarvation ? 'EcologicalAgent:health<=0' : 'EcologicalAgent:ageSeconds>=maxLifespan',
              },
              effects: { detritusId: detritus.id, ageSeconds: agent.ageSeconds },
              causalTrace: {
                stateChange: {
                  summary: `Lifecycle ${lifeResult.previousStage} -> dead; spawned detritus ${detritus.id} (${detritus.quantity.toFixed(2)}u)`,
                  energyBefore: agent.energy,
                  energyAfter: agent.energy,
                },
                environment: this.sampleEnvironmentSnapshot(agent.position, agent.currentHabitatId),
                gates: [
                  {
                    gate: 'starvation_health',
                    label: 'Health collapse gate',
                    passed: isStarvation,
                    observed: `${agent.health.toFixed(1)}%`,
                    threshold: '<= 0.0%',
                  },
                  {
                    gate: 'lifespan_limit',
                    label: 'Max lifespan gate',
                    passed: agent.ageSeconds >= agent.speciesTraits.traits.lifespan.maxLifespan,
                    observed: `${agent.ageSeconds.toFixed(1)}s`,
                    threshold: `>= ${agent.speciesTraits.traits.lifespan.maxLifespan.toFixed(1)}s`,
                  },
                ],
              },
            });
          } else {
            const spLife = agent.speciesTraits.traits.lifespan;
            this.eventLedger.recordEvent({
              eventType: 'LIFECYCLE_TRANSITION',
              timestamp: simTime,
              participants: [agent.id],
              location: agent.position,
              habitatId: agent.currentHabitatId,
              phase: this.phaseEngine.currentPhase,
              significance: 0.45,
              description: `Organism [${agent.id}] transitioned from ${lifeResult.previousStage} to ${lifeResult.currentStage}.`,
              cause: {
                description: `Age ${agent.ageSeconds.toFixed(1)}s, energy ${agent.energy.toFixed(1)}%, health ${agent.health.toFixed(1)}%`,
                rule: 'EcologicalAgent:advanceLifecycle',
              },
              effects: { newStage: lifeResult.currentStage },
              causalTrace: {
                stateChange: {
                  summary: `Lifecycle stage ${lifeResult.previousStage} -> ${lifeResult.currentStage}`,
                  energyAfter: agent.energy,
                },
                environment: this.sampleEnvironmentSnapshot(agent.position, agent.currentHabitatId),
                gates: [
                  {
                    gate: 'age_threshold',
                    label: 'Stage age progression',
                    passed: true,
                    observed: `${agent.ageSeconds.toFixed(1)}s`,
                    threshold:
                      lifeResult.currentStage === 'mature'
                        ? `>= ${spLife.juvenileDuration.toFixed(1)}s`
                        : `>= ${(spLife.juvenileDuration + spLife.matureDuration).toFixed(1)}s or health < 40%`,
                  },
                ],
              },
            });
          }
        }

        // Clean up dead carcasses that have settled on the substrate for over 30s
        if (agent.lifecycle === 'dead' && agent.ageSeconds > agent.speciesTraits.traits.lifespan.maxLifespan + 30.0) {
          this.agents.splice(i, 1);
          continue;
        }

        // Check if agent can consume nearby food or detritus
        if (agent.behaviour.currentBehaviour.type === 'feed' && agent.lifecycle !== 'dead') {
          for (const res of this.resources.resources) {
            const allowed = agent.speciesTraits.traits.resourceRequirements.preferredFoodTypes;
            const distToRes = agent.position.distanceTo(res.position);
            if (allowed.includes(res.type) && distToRes < 1.4) {
              const energyBefore = agent.energy;
              const hungerBefore = agent.drives.get('hunger');
              const consumeDetails = this.resources.consumeDetailed(res.id, FEEDING_BITE_MAX_RU, this.fields);
              const taken = consumeDetails.takenRU;
              if (taken > 0) {
                const consumeOutcome = agent.consumeFood(taken, simTime);
                this.accounting.recordFeeding(
                  res.type,
                  taken,
                  consumeDetails.residualRemovedRU,
                  consumeOutcome.grossGainEU,
                  consumeOutcome.storedEU,
                  consumeOutcome.overflowEU
                );
                const energyAfter = agent.energy;
                const hungerAfter = agent.drives.get('hunger');
                this.feedingEventsSinceEcology++;
                this.ecologicalSignals.emit('feeding', agent.position, Math.min(1, taken / FEEDING_BITE_MAX_RU), 8.0);

                const perceivedEntry = agent.lastPerceptionSummary?.perceivedResources.find(
                  (r) => r.id === res.id
                );
                const perceptionCheck = agent.perception.canPerceive(
                  agent.position,
                  agent.velocity,
                  agent.latentState,
                  res.position
                );
                const decisionTrace = agent.behaviour.lastDecisionTrace;
                const perceptionChannel: 'vision' | 'lateral_line' =
                  perceivedEntry?.channel ??
                  (perceptionCheck.distance <= agent.perception.config.auditoryRadius
                    ? 'lateral_line'
                    : 'vision');

                const gates: CausalGateCheck[] = [
                  {
                    gate: 'perception_boundary',
                    label: 'Sensory perception gate',
                    passed: Boolean(perceivedEntry) || perceptionCheck.perceivable,
                    observed: `${distToRes.toFixed(2)}m (${perceptionChannel})`,
                    threshold: `<= max(${agent.perception.config.visualRadius.toFixed(1)}m vis, ${agent.perception.config.auditoryRadius.toFixed(1)}m aud)`,
                  },
                  {
                    gate: 'hunger_motivation',
                    label: 'Feeding hunger threshold',
                    passed: hungerBefore > 0.25,
                    observed: hungerBefore.toFixed(2),
                    threshold: '> 0.25 (visual) / > 0.40 (memory)',
                  },
                  {
                    gate: 'behaviour_mode',
                    label: 'Selected behaviour state',
                    passed: true,
                    observed: decisionTrace
                      ? `feed (${decisionTrace.selectedScore.toFixed(2)})`
                      : 'feed',
                    threshold: decisionTrace?.runnerUpBehaviour
                      ? `> ${decisionTrace.runnerUpBehaviour} (${(decisionTrace.runnerUpScore ?? 0).toFixed(2)})`
                      : 'highest candidate score',
                  },
                  {
                    gate: 'diet_preference',
                    label: 'Species preferred diet',
                    passed: true,
                    observed: res.type,
                    threshold: allowed.join(', '),
                  },
                  {
                    gate: 'consumption_reach',
                    label: 'Contact consumption distance',
                    passed: distToRes < 1.4,
                    observed: `${distToRes.toFixed(2)}m`,
                    threshold: '< 1.40m',
                  },
                ];

                this.eventLedger.recordEvent({
                  eventType: 'FEEDING',
                  timestamp: simTime,
                  participants: [agent.id],
                  location: agent.position,
                  habitatId: agent.currentHabitatId,
                  phase: this.phaseEngine.currentPhase,
                  significance: 0.35,
                  description: `Organism [${agent.id}] consumed ${taken.toFixed(2)} units of ${res.type}.`,
                  cause: {
                    description: `${agent.behaviour.currentBehaviour.reason}; contact distance ${distToRes.toFixed(2)}m < 1.40m`,
                    rule: 'BehaviourSystem:feed & ResourceProximity<1.4m',
                  },
                  effects: {
                    resourceId: res.id,
                    resourceType: res.type,
                    consumedAmount: taken,
                    energyDelta: energyAfter - energyBefore,
                    hungerDelta: hungerAfter - hungerBefore,
                  },
                  causalTrace: {
                    perception: {
                      summary: `Sensed ${res.type} (${res.id}) via ${perceptionChannel} at ${distToRes.toFixed(2)}m (salience ${(perceivedEntry?.salience ?? perceptionCheck.salience).toFixed(2)})`,
                      channel: perceptionChannel,
                      distance: distToRes,
                      salience: perceivedEntry?.salience ?? perceptionCheck.salience,
                    },
                    decision: {
                      behaviour: 'feed',
                      score: decisionTrace?.selectedScore,
                      runnerUpBehaviour: decisionTrace?.runnerUpBehaviour,
                      runnerUpScore: decisionTrace?.runnerUpScore,
                      hysteresisHeld: decisionTrace?.hysteresisHeld,
                      reason: agent.behaviour.currentBehaviour.reason,
                    },
                    stateChange: {
                      summary: `Energy ${energyBefore.toFixed(1)}% -> ${energyAfter.toFixed(1)}% (+${(energyAfter - energyBefore).toFixed(1)}%), Hunger ${hungerBefore.toFixed(2)} -> ${hungerAfter.toFixed(2)}, Resource -${taken.toFixed(2)}u`,
                      energyBefore,
                      energyAfter,
                      hungerBefore,
                      hungerAfter,
                      resourceDelta: -taken,
                    },
                    environment: this.sampleEnvironmentSnapshot(res.position, agent.currentHabitatId),
                    gates,
                  },
                });
              }
            }
          }
        }
      }
    }

    // 4. Antics Engine (~1Hz)
    if (triggers.antics) {
      const isNight = this.fields.sample(0, 0, 0, 'illumination') < 0.25;
      const res = this.anticScheduler.step(
        this.agents,
        this.resources.resources,
        this.fields,
        simTime,
        this.observer.state,
        isNight,
        this.eventLedger,
        (speciesId) => this.populations.canAcceptBirth(speciesId, this.agents)
      );
      newAntics = res.newlyActivated;
      completedAntics = res.completed;

      // Antic Feedback Loop (Task 006 Priority 6):
      // Completed or newly activated antics feed back directly into local environmental fields and social state
      for (const antic of completedAntics) {
        // 1. Social relationship reinforcement between co-participants
        if (antic.participants.length >= 2) {
          for (let pA = 0; pA < antic.participants.length; pA++) {
            for (let pB = 0; pB < antic.participants.length; pB++) {
              if (pA === pB) continue;
              const agentA = this.agents.find((a) => a.id === antic.participants[pA].agentId);
              if (agentA) {
                const targetId = antic.participants[pB].agentId;
                const isAffinityAntic =
                  antic.type === 'COURTSHIP_DISPLAY' ||
                  antic.type === 'COOPERATIVE_SCHOOLING' ||
                  antic.type === 'REPRODUCTIVE_SPAWNING';
                agentA.relationships.modifyRelationship(
                  targetId,
                  isAffinityAntic ? 0.08 : -0.05,
                  0.05,
                  antic.type === 'TERRITORIAL_STANDOFF' ? 0.06 : -0.02,
                  simTime
                );
              }
            }
          }
        }

        // 2. Environmental perturbation / nutrient deposition from feeding & territorial bouts
        if (antic.type === 'FEEDING_FRENZY' || antic.type === 'SUBSTRATE_GRAZING' || antic.type === 'SCAVENGER_FEAST') {
          this.fields.add(antic.location.x, antic.location.y, antic.location.z, 'nutrients', 0.12);
        } else if (antic.type === 'TERRITORIAL_STANDOFF' || antic.type === 'PREDATOR_EVASION') {
          this.environment.applyFeedingDisturbance(antic.location, 0.45);
        }
      }
    }

    // 5. Environmental Fields & Habitat Cycling (~0.1Hz, using true accumulated interval channelDts.ecology)
    if (triggers.ecology) {
      const ecologyDt = channelDts.ecology > 0 ? channelDts.ecology : simDt;
      this.fields.update(ecologyDt, simTime);
      const resourceDelta = this.resources.update(ecologyDt, simTime, this.fields);
      this.accounting.recordResourceCycling(
        resourceDelta.primaryProductionRU,
        resourceDelta.dissolvedRU,
        resourceDelta.decayedExpiredRU
      );
      this.habitats.update(this.agents, this.fields, this.resources.resources, ecologyDt, this.environment.disturbance);
      this.populations.synchronize(this.agents, simTime);

      const speeds = this.agents.map((a) => a.velocity.length());
      const totalBiomass = this.populations.calculateTotalBiomass(this.agents);
      this.environment.recordAgentActivity(speeds, this.feedingEventsSinceEcology, totalBiomass);
      this.feedingEventsSinceEcology = 0;
    }

    // 6. Succession & Ecological Phase Transitions (~0.02Hz)
    if (triggers.succession) {
      const metrics = this.phaseEngine.calculateMetrics(
        this.agents,
        this.resources,
        this.fields,
        safeAlgae,
        safeDisturb
      );
      const prevPhase = this.phaseEngine.currentPhase;
      this.phaseEngine.evaluateTransitions(metrics, simTime);
      if (this.phaseEngine.currentPhase !== prevPhase) {
        this.environment.onSuccessionPhaseChanged(this.phaseEngine.currentPhase);
        this.eventLedger.recordEvent({
          eventType: 'PHASE_CHANGED',
          timestamp: simTime,
          phase: this.phaseEngine.currentPhase,
          significance: 0.95,
          description: `Ecological succession phase changed from ${prevPhase} to ${this.phaseEngine.currentPhase}.`,
          cause: {
            description: `Biomass: ${metrics.totalBiomass.toFixed(1)}, Biodiversity: ${metrics.biodiversityIndex.toFixed(2)}`,
            rule: 'PhaseTransitionEngine:evaluateTransitions',
          },
          effects: { newPhase: this.phaseEngine.currentPhase, oldPhase: prevPhase },
          causalTrace: {
            stateChange: {
              summary: `Succession phase ${prevPhase} -> ${this.phaseEngine.currentPhase}`,
            },
            environment: this.sampleEnvironmentSnapshot({ x: 0, y: 0, z: 0 }),
            gates: [
              {
                gate: 'succession_metrics',
                label: 'Macro-ecological phase transition',
                passed: true,
                observed: `Biomass ${metrics.totalBiomass.toFixed(1)}, Diversity ${metrics.biodiversityIndex.toFixed(2)}`,
                threshold: 'PhaseTransitionEngine hysteresis met',
              },
            ],
          },
        });
      }
    }

    // 7. Authoritative Acoustic Derivation (Continuous state + discrete events)
    const acousticEvents = this.acousticDerivation.update(
      simDt,
      simTime,
      this.environment,
      this.populations,
      this.habitats,
      this.eventLedger,
      this.anticScheduler.activeAntics,
      this.fields.sample(0, 0, 0, 'illumination')
    );

    return { simDt, newAntics, completedAntics, acousticEvents };
  }

  public dropFood(x: number, y: number, z: number, nutrition: number = 1.0): void {
    const pellet = this.resources.addFoodPellet(new Vector3D(x, y, z), this.clock.simulationTime, nutrition);
    this.accounting.recordFoodDrop(pellet.quantity);
    this.observer.recordInteraction();
    this.environment.applyFeedingDisturbance(pellet.position, nutrition);
    const habitat = this.habitats.getHabitatAt(pellet.position);

    this.eventLedger.recordEvent({
      eventType: 'RESOURCE_REGENERATION',
      timestamp: this.clock.simulationTime,
      location: pellet.position,
      habitatId: habitat?.id,
      phase: this.phaseEngine.currentPhase,
      significance: 0.5,
      description: `External nourishment introduced into water column at (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}).`,
      cause: { description: 'Observer nourishment drop applied water disturbance & food pellet', rule: 'EcologySimulation:dropFood' },
      effects: { resourceId: pellet.id, nutrition },
      causalTrace: {
        stateChange: {
          summary: `Spawned food_pellet ${pellet.id} (+${nutrition.toFixed(2)} nutrition)`,
          resourceDelta: nutrition,
        },
        environment: this.sampleEnvironmentSnapshot(pellet.position, habitat?.id),
        gates: [],
      },
    });
  }

  public triggerDisturbance(strength: number = 0.8): void {
    this.observer.recordInteraction();
    this.environment.applyDisturbance(strength);
    for (const agent of this.agents) {
      agent.drives.add('fear', strength * 0.6);
      agent.isBursting = true;
    }

    this.eventLedger.recordEvent({
      eventType: 'PERTURBATION',
      timestamp: this.clock.simulationTime,
      participants: this.agents.filter((a) => a.lifecycle !== 'dead').map((a) => a.id),
      phase: this.phaseEngine.currentPhase,
      significance: 0.75,
      description: `Environmental hydrodynamic disturbance ripple detected (strength: ${strength.toFixed(2)}).`,
      cause: { description: `Hydrodynamic disturbance pulse (${strength.toFixed(2)}) added fear (+${(strength * 0.6).toFixed(2)})`, rule: 'EcologySimulation:triggerDisturbance' },
      effects: { disturbanceStrength: strength },
      causalTrace: {
        stateChange: {
          summary: `Applied disturbance ${strength.toFixed(2)}; fear +${(strength * 0.6).toFixed(2)} & burst swimming`,
        },
        environment: this.sampleEnvironmentSnapshot({ x: 0, y: 0, z: 0 }),
        gates: [],
      },
    });
  }

  public pause(): void {
    this.clock.pause();
  }

  public resume(): void {
    this.clock.resume();
  }

  public setPaused(paused: boolean): boolean {
    return this.clock.setPaused(paused);
  }

  public togglePaused(): boolean {
    return this.clock.togglePaused();
  }

  public setTimeScale(scale: number): number {
    return this.clock.setTimeScale(scale);
  }

  public reset(): void {
    this.fixedStepAccumulator = 0;
    this.feedingEventsSinceEcology = 0;
    this.ecologicalSignals.clear();
    this.clock.reset(0, 1.0);
    this.initializeDefaultPopulation();
    this.phaseEngine.currentPhase = 'COLONISATION';
  }

  /**
   * Fast-forwards simulation during offline idle intervals
   */
  public catchUpIdleTime(elapsedWallSeconds: number): void {
    if (this.clock.isPaused || !Number.isFinite(elapsedWallSeconds) || elapsedWallSeconds <= 2) return;
    const maxCatchUp = 1800; // max 30 minutes simulated
    const clamped = Math.min(elapsedWallSeconds, maxCatchUp);
    const targetSimTime = this.clock.simulationTime + clamped;
    const steps = 15; // Run coarse update iterations to advance ecology & environment

    for (let s = 0; s < steps; s++) {
      this.update(0.2);
    }
    this.clock.setSimulationTime(targetSimTime);

    // Reconstruct present acoustic state at current simulation time
    this.acousticDerivation.update(
      0.1,
      this.clock.simulationTime,
      this.environment,
      this.populations,
      this.habitats,
      this.eventLedger,
      this.anticScheduler.activeAntics,
      this.fields.sample(0, 0, 0, 'illumination')
    );
  }

  /**
   * Captures full serializable world state snapshot
   */
  public captureWorldState(version: '0.1' | '0.2' = '0.1'): IWorldStateV02 {
    return {
      schemaVersion: version,
      savedAtWallTime: Date.now(),
      clock: this.clock.captureSnapshot(),
      phaseState: this.phaseEngine.toJSON(),
      agents: this.agents.map((a) => a.toJSON()),
      resources: this.resources.toJSON(),
      fields: this.fields.toJSON(),
      anticHistory: this.anticHistory.toJSON(),
      activeAntics: this.anticScheduler.activeAntics.map((a) => a.toJSON()),
      populations: this.populations.toJSON(),
      habitats: this.habitats.toJSON(),
      eventLedger: this.eventLedger.toJSON(),
      environmentalState: this.environment.toJSON(),
      energyResourceAccounting: this.accounting.toJSON(),
      metadata: {
        tankName: 'Chronos Artificial Ecology',
        description: 'Persistent hyperdimensional multi-scalar artificial ecology with emergent causal dynamics',
      },
    };
  }

  /**
   * Restores full world state from snapshot
   */
  public restoreWorldState(state: IWorldStateV02): void {
    this.fixedStepAccumulator = 0;
    this.feedingEventsSinceEcology = 0;
    this.ecologicalSignals.clear();
    this.clock.restoreSnapshot(state.clock);
    this.phaseEngine.fromJSON(state.phaseState);
    this.agents = state.agents.map((json) => EcologicalAgent.fromJSON(json));
    this.resources.fromJSON(state.resources);
    this.fields.fromJSON(state.fields);
    this.anticHistory.fromJSON(state.anticHistory);
    this.anticScheduler.activeAntics = (state.activeAntics || []).map((json) => Antic.fromJSON(json));

    if (state.populations) {
      this.populations.fromJSON(state.populations);
    } else {
      this.populations.synchronize(this.agents, this.clock.simulationTime);
    }

    if (state.habitats) {
      this.habitats.fromJSON(state.habitats);
    }

    if (state.eventLedger) {
      this.eventLedger.fromJSON(state.eventLedger);
    }

    if (state.environmentalState) {
      this.environment.fromJSON(state.environmentalState);
    }

    if (state.energyResourceAccounting) {
      this.accounting.fromJSON(state.energyResourceAccounting);
    } else {
      this.accounting.reset(this.agents, this.resources.resources);
    }

    // Process idle-time simulation if saved earlier
    if (state.savedAtWallTime) {
      const elapsedSeconds = (Date.now() - state.savedAtWallTime) / 1000.0;
      if (elapsedSeconds > 5.0) {
        this.catchUpIdleTime(elapsedSeconds);
      }
    }

    // Reconstruct present acoustic state immediately from authoritative restored world state
    this.acousticDerivation.update(
      0.1,
      this.clock.simulationTime,
      this.environment,
      this.populations,
      this.habitats,
      this.eventLedger,
      this.anticScheduler.activeAntics,
      this.fields.sample(0, 0, 0, 'illumination')
    );
  }

  public async save(): Promise<boolean> {
    const state = this.captureWorldState();
    return this.persistence.saveWorld(state);
  }

  public async load(): Promise<boolean> {
    const state = await this.persistence.loadWorld();
    if (state) {
      this.restoreWorldState(state);
      return true;
    }
    return false;
  }

  public getTelemetry(): EcologyTelemetry {
    let totalEnergy = 0;
    let totalHunger = 0;
    let totalCuriosity = 0;
    let totalFear = 0;

    let birthCount = 0;
    let juvenileCount = 0;
    let matureCount = 0;
    let senescentCount = 0;

    for (const a of this.agents) {
      totalEnergy += a.energy;
      totalHunger += a.drives.get('hunger');
      totalCuriosity += a.drives.get('curiosity');
      totalFear += a.drives.get('fear');

      if (a.lifecycle === 'birth') birthCount++;
      else if (a.lifecycle === 'juvenile') juvenileCount++;
      else if (a.lifecycle === 'mature' || a.lifecycle === 'adult') matureCount++;
      else if (a.lifecycle === 'senescent' || a.lifecycle === 'elder') senescentCount++;
    }

    const n = Math.max(1, this.agents.length);
    const metrics = this.phaseEngine.calculateMetrics(this.agents, this.resources, this.fields);

    return {
      currentPhase: this.phaseEngine.currentPhase,
      phaseDurationSeconds: this.clock.simulationTime - this.phaseEngine.phaseEnteredTime,
      simulationTime: this.clock.simulationTime,
      agentCount: this.agents.length,
      activeAntics: this.anticScheduler.activeAntics.map((a) => ({
        id: a.id,
        type: a.type,
        phase: a.currentPhase,
        salience: a.salience,
        progress: a.progress,
      })),
      recentAntics: this.anticHistory.getRecentAntics(5).map((r) => ({
        type: r.type,
        time: r.startTime,
        outcome: r.outcome,
      })),
      candidateAnticsCount: this.anticScheduler.candidateGenerator.generateCandidates(
        this.agents,
        this.resources.resources,
        this.clock.simulationTime
      ).length,
      averageEnergy: totalEnergy / n,
      averageHunger: totalHunger / n,
      averageCuriosity: totalCuriosity / n,
      averageFear: totalFear / n,
      totalBiomass: metrics.totalBiomass,
      biodiversityIndex: metrics.biodiversityIndex,
      observerState: this.observer.state,
      demographics: {
        birthCount,
        juvenileCount,
        matureCount,
        senescentCount,
      },
      habitats: this.habitats.getAllHabitats().map((h) => ({
        id: h.id,
        name: h.name,
        occupancy: h.occupantCount,
        suitabilityAvg: 0.8,
      })),
      environmentalSignature: this.environment.getSignature(),
      acousticTelemetry: this.acousticProjection.getTelemetry(
        this.clock.simulationTime,
        this.acousticDerivation.getRecentEvents(),
        this.observer.state
      ),
      energyResourceAccounting: this.accounting.getSnapshot(
        this.agents,
        this.resources.resources
      ),
      traitSummary: summarizeHeritableTraitPopulation(this.agents),
    };
  }
}

