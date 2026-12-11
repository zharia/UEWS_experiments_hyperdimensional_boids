/**
 * Population Manager.
 *
 * Coordinates multi-species cohorts across the ecological simulation.
 * Ensures consistent registration, mortality/birth event recording,
 * and demographic calculations.
 */

import { EcologicalAgent } from '../agents/agent/EcologicalAgent';
import { Population, IPopulationJSON } from './Population';

export const MAX_TOTAL_COGNITIVE_AGENTS = 100;

export const DEFAULT_SPECIES_CARRYING_CAPACITIES: Record<string, number> = {
  titan_discus: 8,
  celestial_ray: 6,
  azure_discus: 10,
  neon_tetra: 25,
  golden_guppy: 25,
  bioluminescent_tang: 20,
  hermit_crab: 12,
  nerite_snail: 15,
  shore_crab: 12,
  mystery_snail: 15,
  ghost_shrimp: 25,
};

export interface IPopulationManagerJSON {
  populations: IPopulationJSON[];
  maxTotalPopulation?: number;
}

export class PopulationManager {
  private _populations: Map<string, Population> = new Map();
  public maxTotalPopulation: number = MAX_TOTAL_COGNITIVE_AGENTS;

  constructor(maxTotalPopulation: number = MAX_TOTAL_COGNITIVE_AGENTS) {
    this.maxTotalPopulation = Math.max(1, Math.floor(maxTotalPopulation));
  }

  public getOrCreatePopulation(speciesId: string, carryingCapacity?: number): Population {
    let pop = this._populations.get(speciesId);
    if (!pop) {
      const defaultCap = DEFAULT_SPECIES_CARRYING_CAPACITIES[speciesId] ?? 25;
      pop = new Population(`pop_${speciesId}`, speciesId, carryingCapacity ?? defaultCap);
      this._populations.set(speciesId, pop);
    }
    return pop;
  }

  public setCarryingCapacity(speciesId: string, capacity: number): Population {
    const clampedCap = Math.max(0, Math.floor(capacity));
    const pop = this.getOrCreatePopulation(speciesId, clampedCap);
    pop.carryingCapacity = clampedCap;
    return pop;
  }

  public getRemainingCapacity(speciesId: string, agents: readonly EcologicalAgent[]): number {
    const pop = this.getOrCreatePopulation(speciesId);
    let liveTotal = 0;
    let liveSpecies = 0;
    for (let i = 0; i < agents.length; i++) {
      const ag = agents[i];
      if (ag.lifecycle === 'dead') continue;
      liveTotal++;
      if (ag.species === speciesId) liveSpecies++;
    }
    const speciesRemaining = Math.max(0, pop.carryingCapacity - liveSpecies);
    const globalRemaining = Math.max(0, this.maxTotalPopulation - liveTotal);
    return Math.min(speciesRemaining, globalRemaining);
  }

  public canAcceptBirth(speciesId: string, agents: readonly EcologicalAgent[]): boolean {
    return this.getRemainingCapacity(speciesId, agents) >= 1;
  }

  public getPopulation(speciesId: string): Population | undefined {
    return this._populations.get(speciesId);
  }

  public getAllPopulations(): Population[] {
    return Array.from(this._populations.values());
  }

  /**
   * Synchronizes population memberships with live agents list.
   */
  public synchronize(agents: EcologicalAgent[], simTime?: number): void {
    this.syncAgents(agents, simTime);
  }

  public syncAgents(agents: EcologicalAgent[], simTime?: number): void {
    const liveAgentIds = new Set(agents.filter((a) => a.lifecycle !== 'dead').map((a) => a.id));

    // Ensure all live agents are in their species' population
    for (const agent of agents) {
      if (agent.lifecycle === 'dead') continue;
      const pop = this.getOrCreatePopulation(agent.species);
      if (!pop.hasMember(agent.id)) {
        pop.addMember(agent.id);
      }
    }

    // Remove dead/missing agents from populations
    for (const pop of this._populations.values()) {
      for (const memberId of Array.from(pop.memberIds)) {
        if (!liveAgentIds.has(memberId)) {
          pop.removeMember(memberId, true, simTime);
        }
      }
    }
  }

  public registerBirth(agent: EcologicalAgent, simTime: number): void {
    const pop = this.getOrCreatePopulation(agent.species);
    pop.addMember(agent.id, simTime);
  }

  public recordBirth(speciesId: string, agentId: string, simTime?: number): void {
    const pop = this.getOrCreatePopulation(speciesId);
    pop.recordBirth(agentId, simTime);
  }

  public registerDeath(agent: EcologicalAgent, simTime: number): void {
    const pop = this.getOrCreatePopulation(agent.species);
    pop.removeMember(agent.id, true, simTime);
  }

  public recordDeath(speciesId: string, causeStr?: string, simTime?: number): void {
    const pop = this.getOrCreatePopulation(speciesId);
    pop.recordMortality(causeStr || '', causeStr, simTime);
  }

  public calculateTotalBiomass(agents: EcologicalAgent[]): number {
    const agentsMap = new Map(agents.map((a) => [a.id, a]));
    let totalBiomass = 0;
    for (const pop of this._populations.values()) {
      const demo = pop.getDemographics(agentsMap);
      totalBiomass += demo.totalBiomass;
    }
    return totalBiomass;
  }

  public calculateBiodiversity(agents: EcologicalAgent[]): number {
    const liveAgents = agents.filter((a) => a.lifecycle !== 'dead');
    const total = liveAgents.length;
    if (total <= 1) return 0;

    const counts: Record<string, number> = {};
    for (const a of liveAgents) {
      counts[a.species] = (counts[a.species] || 0) + 1;
    }

    // Shannon Wiener Diversity Index H = - sum(p_i * ln(p_i))
    let h = 0;
    for (const count of Object.values(counts)) {
      const p = count / total;
      if (p > 0) {
        h -= p * Math.log(p);
      }
    }
    return Math.max(0, h);
  }

  public toJSON(): IPopulationManagerJSON {
    return {
      populations: Array.from(this._populations.values()).map((p) => p.toJSON()),
      maxTotalPopulation: this.maxTotalPopulation,
    };
  }

  public fromJSON(json: IPopulationManagerJSON): void {
    this._populations.clear();
    if (json && typeof json.maxTotalPopulation === 'number' && Number.isFinite(json.maxTotalPopulation)) {
      this.maxTotalPopulation = Math.max(1, Math.floor(json.maxTotalPopulation));
    }
    if (json && Array.isArray(json.populations)) {
      for (const pJson of json.populations) {
        const pop = Population.fromJSON(pJson);
        this._populations.set(pop.speciesId, pop);
      }
    }
  }
}
