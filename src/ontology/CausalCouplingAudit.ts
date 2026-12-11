/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AquariumOntology,
  AquariumOntologyService,
  OntologyRelation,
  OntologyRelationType,
} from './AquariumOntology';

export type CausalCouplingStatus = 'behaviourally_active' | 'partial' | 'metadata_only';

export type CausalProvenance =
  | 'authoritative_ecology'
  | 'boids_kinematics'
  | 'microfauna_behaviour'
  | 'presentation_only'
  | 'none';

export interface CausalRelationAuditEntry {
  sourceId: string;
  targetId: string;
  type: OntologyRelationType;
  weight: number;
  status: CausalCouplingStatus;
  provenance: CausalProvenance;
  runtimeEvidence: string;
  authoritativeGap: string;
  sourceFiles: string[];
}

export interface CompleteCausalLoopSpec {
  id: string;
  label: string;
  chain: string[];
  coveredRelationKeys: string[];
  summary: string;
  sourceFiles: string[];
}

export interface CausalCouplingSummary {
  totalRelations: number;
  behaviourallyActive: number;
  partial: number;
  metadataOnly: number;
  ontologyEdgeQueriedAtRuntime: boolean;
  byRelationType: Record<
    OntologyRelationType,
    {
      total: number;
      behaviourallyActive: number;
      partial: number;
      metadataOnly: number;
    }
  >;
}

export interface CausalCouplingAuditReport {
  summary: CausalCouplingSummary;
  entries: CausalRelationAuditEntry[];
  completeCausalLoops: CompleteCausalLoopSpec[];
  unmappedRelations: OntologyRelation[];
  orphanAuditEntries: CausalRelationAuditEntry[];
}

export function relationKey(
  rel: Pick<OntologyRelation, 'sourceId' | 'targetId' | 'type'>
): string {
  return `${rel.sourceId}|${rel.type}|${rel.targetId}`;
}

export const COMPLETE_CAUSAL_LOOPS: readonly CompleteCausalLoopSpec[] = [
  {
    id: 'foraging_survival_loop',
    label: 'Resource (food_pellet / detritus) -> Foraging -> Energy -> Survival & Detritus',
    chain: [
      'ResourceSystem (food_pellet / detritus; note biofilm_patch is missed by BehaviourSystem filter)',
      'PerceptionSystem.canPerceive (10 Hz visual/lateral-line + 4D w gate)',
      'BehaviourSystem.generateCandidates (hunger > 0.25 & type in {food, biofilm, detritus, food_pellet} -> feed)',
      'EcologySimulation consumption (< 1.4m & preferredFoodTypes)',
      'ResourceSystem.consume (quantity drop + 0.08x nutrients field excretion)',
      'EcologicalAgent.consumeFood (energy gain, hunger drop, food_discovered memory)',
      'EcologicalSignalField ("feeding" cue) + EcologicalEventLedger (FEEDING)',
      'EcologicalAgent.updateDrives / advanceLifecycle (survival vs. health<=0 starvation DEATH + detritus spawn)',
      'PopulationManager.synchronize / recordDeath (live cohort count & biomass change)',
    ],
    coveredRelationKeys: [
      'species:nerite_snail|grazes-on|species:biofilm_periphyton',
      'species:golden_guppy|grazes-on|species:biofilm_periphyton',
      'species:hermit_crab|scavenges-on|species:biofilm_periphyton',
    ],
    summary:
      'Complete authoritative loop executed on fixed 1/60s steps when food_pellet or detritus triggers feed mode; declared ontology edges targeting biofilm_periphyton are partial because BehaviourSystem checks "biofilm" instead of ResourceSystem\'s "biofilm_patch".',
    sourceFiles: [
      'src/ecology/resources/ResourceSystem.ts',
      'src/agents/perception/PerceptionSystem.ts',
      'src/agents/behaviour/BehaviourSystem.ts',
      'src/agents/agent/EcologicalAgent.ts',
      'src/simulation/EcologySimulation.ts',
      'src/population/PopulationManager.ts',
    ],
  },
  {
    id: 'energy_reproduction_population_loop',
    label: 'Energy -> Courtship & Spawning -> Population Growth',
    chain: [
      'EcologicalAgent.consumeFood / updateDrives (energy >= minEnergyToReproduce, health >= 65)',
      'EcologicalAgent.canReproduce (mature lifecycle + recoveryInterval)',
      'AnticCandidateGenerator (COURTSHIP_DISPLAY -> REPRODUCTIVE_SPAWNING at distance < 6m & affinity gate)',
      'AnticScheduler.onReproduction -> EcologySimulation.handleAgentReproduction',
      'Parent reproductive energyCost deduction + offspring EcologicalAgent creation',
      'EcologicalEventLedger (REPRODUCTION) + PopulationManager.recordBirth / synchronize',
    ],
    coveredRelationKeys: [
      'species:golden_guppy|grazes-on|species:biofilm_periphyton',
      'species:nerite_snail|grazes-on|species:biofilm_periphyton',
    ],
    summary:
      'Active demographic loop: food_pellet/detritus foraging sustains energy above reproductive thresholds, triggering courtship/spawning and increasing authoritative population counts (with unbridged 3D boid omission caveat).',
    sourceFiles: [
      'src/agents/agent/EcologicalAgent.ts',
      'src/antics/candidates/AnticCandidateGenerator.ts',
      'src/antics/scheduler/AnticScheduler.ts',
      'src/simulation/EcologySimulation.ts',
      'src/population/PopulationManager.ts',
    ],
  },
];

type AuditDefinition = Omit<CausalRelationAuditEntry, 'weight'>;

const AUDIT_DEFINITIONS: readonly AuditDefinition[] = [
  // Trophic grazing & predation
  {
    sourceId: 'species:nerite_snail',
    targetId: 'species:biofilm_periphyton',
    type: 'grazes-on',
    status: 'partial',
    provenance: 'authoritative_ecology',
    runtimeEvidence:
      'Default agent fauna_snail_1 includes biofilm_patch in preferredFoodTypes and EcologySimulation can consume biofilm_rock_center once already in feed mode (e.g., via detritus/food_pellet), regains energy, and excretes 0.08x nutrients.',
    authoritativeGap:
      'BehaviourSystem.generateCandidates checks r.type === "biofilm" instead of ResourceSystem\'s "biofilm_patch", so biofilm_patch alone never triggers feed behaviour; MicroFauna glass-cleaning also runs uncoupled from energy.',
    sourceFiles: [
      'src/agents/behaviour/BehaviourSystem.ts',
      'src/simulation/EcologySimulation.ts',
      'src/species/Species.ts',
      'src/ecology/resources/ResourceSystem.ts',
      'src/simulation/microFauna.ts',
    ],
  },
  {
    sourceId: 'species:mystery_snail',
    targetId: 'species:biofilm_periphyton',
    type: 'grazes-on',
    status: 'partial',
    provenance: 'microfauna_behaviour',
    runtimeEvidence:
      'SpeciesRegistry defines mystery_snail preferredFoodTypes (biofilm_patch, detritus) and MicroFaunaSimulation snails clear ProceduralFloraSimulation glass biofilm radially.',
    authoritativeGap:
      'Zero mystery_snail cognitive agents spawn in EcologySimulation.initializeDefaultPopulation(), BehaviourSystem filters for "biofilm" instead of "biofilm_patch", and MicroFauna glass clearance has no energy feedback.',
    sourceFiles: [
      'src/species/Species.ts',
      'src/agents/behaviour/BehaviourSystem.ts',
      'src/simulation/EcologySimulation.ts',
      'src/simulation/microFauna.ts',
    ],
  },
  {
    sourceId: 'species:bioluminescent_tang',
    targetId: 'phylum:chlorophyta',
    type: 'grazes-on',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Declared ontology edge only; boids4D plant-loitering is an untrophic random wander near plant positions without Chlorophyta biomass depletion.',
    authoritativeGap:
      'SpeciesRegistry bioluminescent_tang preferredFoodTypes are ["biofilm_patch", "food_pellet"] (excluding vegetation_frond), and zero Chlorophyta/vegetation_frond resources exist in default ResourceSystem.',
    sourceFiles: [
      'src/species/Species.ts',
      'src/ecology/resources/ResourceSystem.ts',
      'src/simulation/boids4D.ts',
    ],
  },
  {
    sourceId: 'species:golden_guppy',
    targetId: 'species:biofilm_periphyton',
    type: 'grazes-on',
    status: 'partial',
    provenance: 'authoritative_ecology',
    runtimeEvidence:
      'Five golden_guppy cognitive agents (meso_agent_2,5,8,11,14) include biofilm_patch in preferredFoodTypes and consume food_pellet/detritus (plus opportunistic biofilm_patch if already feeding) for energy, survival, and reproduction.',
    authoritativeGap:
      'BehaviourSystem checks r.type === "biofilm" rather than "biofilm_patch", preventing biofilm_patch from initiating feed selection; unbridged golden_guppy boids (meso_agent_16+) eat visual pellets without energy accounting.',
    sourceFiles: [
      'src/agents/behaviour/BehaviourSystem.ts',
      'src/species/Species.ts',
      'src/simulation/EcologySimulation.ts',
      'src/ecology/resources/ResourceSystem.ts',
    ],
  },
  {
    sourceId: 'species:titan_discus',
    targetId: 'species:firefly_ostracod',
    type: 'preys-on',
    status: 'metadata_only',
    provenance: 'boids_kinematics',
    runtimeEvidence:
      'Macro discus boids disperse nearby firefly ostracods via hydrodynamic wake repulsion in BoidSimulation4D.updateFireflies().',
    authoritativeGap:
      'Zero ostracod predation, mortality, removal, or energy gain occurs in BoidSimulation4D or EcologySimulation.',
    sourceFiles: [
      'src/simulation/boids4D.ts',
      'src/simulation/EcologySimulation.ts',
    ],
  },
  {
    sourceId: 'species:azure_discus',
    targetId: 'species:ghost_shrimp',
    type: 'preys-on',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Declared ontology link only; ghost shrimp in MicroFaunaSimulation dart away from nearby generic fish without species-specific azure_discus predation.',
    authoritativeGap:
      'No shrimp mortality, predation damage, or predatory energy intake exists for azure_discus.',
    sourceFiles: [
      'src/simulation/microFauna.ts',
      'src/simulation/EcologySimulation.ts',
    ],
  },
  {
    sourceId: 'species:sea_nettle',
    targetId: 'species:firefly_ostracod',
    type: 'preys-on',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Sea nettle medusae simulate spring-damper bell pulsing in MicroFaunaSimulation with no reference to fireflies.',
    authoritativeGap:
      'Zero nematocyst capture, firefly mortality, or trophic energy flow is implemented.',
    sourceFiles: ['src/simulation/microFauna.ts', 'src/simulation/boids4D.ts'],
  },
  {
    sourceId: 'order:sepiida',
    targetId: 'species:ghost_shrimp',
    type: 'preys-on',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Sepiida (cuttlefish) are rendered with swimming/hover shader animation inside TaxonomicOrdersManager.',
    authoritativeGap:
      'TaxonomicOrdersManager has zero interaction, stalking, or mortality coupling with MicroFaunaSimulation shrimp.',
    sourceFiles: ['src/rendering/taxonomicOrders.ts', 'src/simulation/microFauna.ts'],
  },
  {
    sourceId: 'order:syngnathiformes',
    targetId: 'species:firefly_ostracod',
    type: 'preys-on',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Syngnathiformes (seahorses) animate visually inside TaxonomicOrdersManager without inspecting FireflyBoid4D positions.',
    authoritativeGap:
      'Zero ambush predation, firefly removal, or energetic gain occurs.',
    sourceFiles: ['src/rendering/taxonomicOrders.ts', 'src/simulation/boids4D.ts'],
  },
  {
    sourceId: 'order:nudibranchia',
    targetId: 'order:scleractinia',
    type: 'grazes-on',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Nudibranchs and stony corals animate independently in TaxonomicOrdersManager and CoralEcosystemManager.',
    authoritativeGap:
      'Zero coral tissue consumption, grazing damage, or energy accounting links these taxa.',
    sourceFiles: ['src/rendering/taxonomicOrders.ts', 'src/rendering/coralEcosystem.ts'],
  },

  // Suspension & detritus guilds
  {
    sourceId: 'order:comatulida',
    targetId: 'species:firefly_ostracod',
    type: 'filter-feeds-on',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Feather star pinnate arm posture animates visually in TaxonomicOrdersManager.',
    authoritativeGap:
      'No ostracod capture, plankton depletion, or metabolic state exists for Crinoids.',
    sourceFiles: ['src/rendering/taxonomicOrders.ts', 'src/simulation/boids4D.ts'],
  },
  {
    sourceId: 'order:ophiurida',
    targetId: 'species:firefly_ostracod',
    type: 'filter-feeds-on',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Brittle star arms animate visually in TaxonomicOrdersManager without reading firefly populations.',
    authoritativeGap:
      'No suspension capture or energy/population coupling exists.',
    sourceFiles: ['src/rendering/taxonomicOrders.ts', 'src/simulation/boids4D.ts'],
  },
  {
    sourceId: 'order:salpida',
    targetId: 'species:biofilm_periphyton',
    type: 'filter-feeds-on',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Salp chains drift along 4D trajectories in BenthicAndPelagicNoveltiesManager / TaxonomicOrdersManager.',
    authoritativeGap:
      'Zero biofilm or particle consumption reduces ResourceSystem or ProceduralFloraSimulation biomass.',
    sourceFiles: ['src/rendering/taxonomicOrders.ts', 'src/ecology/resources/ResourceSystem.ts'],
  },
  {
    sourceId: 'species:garden_eel',
    targetId: 'species:firefly_ostracod',
    type: 'filter-feeds-on',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Garden eels sway and retract on disturbance/macro fish proximity in BenthicAndPelagicNoveltiesManager.',
    authoritativeGap:
      'Zero snapping predation, ostracod depletion, or energy gain occurs.',
    sourceFiles: ['src/rendering/benthicNovelties.ts', 'src/simulation/boids4D.ts'],
  },
  {
    sourceId: 'species:hermit_crab',
    targetId: 'species:biofilm_periphyton',
    type: 'scavenges-on',
    status: 'partial',
    provenance: 'authoritative_ecology',
    runtimeEvidence:
      'Default benthic agent fauna_hermit_1 includes detritus, food_pellet, and biofilm_patch in preferredFoodTypes and actively consumes detritus/food_pellet (plus nearby biofilm_patch while feeding) to sustain energy/survival.',
    authoritativeGap:
      'BehaviourSystem checks "biofilm" instead of "biofilm_patch", so biofilm_patch alone cannot trigger foraging; MicroFauna crabs also forage 3D wafers without feeding fauna_hermit_1.',
    sourceFiles: [
      'src/agents/behaviour/BehaviourSystem.ts',
      'src/species/Species.ts',
      'src/simulation/EcologySimulation.ts',
      'src/ecology/resources/ResourceSystem.ts',
      'src/simulation/microFauna.ts',
    ],
  },
  {
    sourceId: 'species:shore_crab',
    targetId: 'species:biofilm_periphyton',
    type: 'scavenges-on',
    status: 'partial',
    provenance: 'microfauna_behaviour',
    runtimeEvidence:
      'SpeciesRegistry defines shore_crab diet (detritus, biofilm_patch, food_pellet) and MicroFaunaSimulation shore crabs navigate toward substrate food wafers/pellets.',
    authoritativeGap:
      'Zero shore_crab cognitive agents spawn in default EcologySimulation, and MicroFaunaSimulation feeding has no metabolic energy or population effect.',
    sourceFiles: [
      'src/species/Species.ts',
      'src/simulation/EcologySimulation.ts',
      'src/simulation/microFauna.ts',
    ],
  },
  {
    sourceId: 'order:valvatida',
    targetId: 'species:biofilm_periphyton',
    type: 'scavenges-on',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Sea star instances anchor visually on sand/rock surfaces in TaxonomicOrdersManager.',
    authoritativeGap:
      'Zero biofilm depletion or metabolic coupling exists.',
    sourceFiles: ['src/rendering/taxonomicOrders.ts', 'src/ecology/resources/ResourceSystem.ts'],
  },

  // Symbioses, cleaning mutualisms & anchoring
  {
    sourceId: 'order:scleractinia',
    targetId: 'kingdom:cyanobacteria',
    type: 'hosts-symbiont',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'CoralEcosystemManager modulates visual polyp fluorescence via light/Chrono-Lens uniforms only.',
    authoritativeGap:
      'No endosymbiont density, photosynthate energy transfer, or bleaching state couples corals to cyanobacteria.',
    sourceFiles: ['src/rendering/coralEcosystem.ts', 'src/simulation/EcologySimulation.ts'],
  },
  {
    sourceId: 'order:cardiida',
    targetId: 'kingdom:cyanobacteria',
    type: 'hosts-symbiont',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Giant clam mantle iridophores animate shader colors in TaxonomicOrdersManager.',
    authoritativeGap:
      'No photosymbiont population, light-driven carbon exchange, or survival loop exists.',
    sourceFiles: ['src/rendering/taxonomicOrders.ts', 'src/simulation/EcologySimulation.ts'],
  },
  {
    sourceId: 'order:actiniaria',
    targetId: 'kingdom:cyanobacteria',
    type: 'hosts-symbiont',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'AnemoneEcosystemManager scales tentacle expansion by 4D w bandwidth and water flow.',
    authoritativeGap:
      'No microbial symbiont variable or photosynthetic energy transfer exists.',
    sourceFiles: ['src/rendering/anemoneEcosystem.ts', 'src/simulation/EcologySimulation.ts'],
  },
  {
    sourceId: 'phylum:annelida',
    targetId: 'kingdom:cyanobacteria',
    type: 'chemosynthesizes-from',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Hydrothermal tube worms retract on proximity/vortices in BenthicAndPelagicNoveltiesManager.',
    authoritativeGap:
      'No sulfide concentration pool, trophosome bacterial symbiont, or chemosynthetic energy budget exists.',
    sourceFiles: ['src/rendering/benthicNovelties.ts', 'src/space/fields/EnvironmentalField.ts'],
  },
  {
    sourceId: 'species:ghost_shrimp',
    targetId: 'species:titan_discus',
    type: 'cleans',
    status: 'metadata_only',
    provenance: 'microfauna_behaviour',
    runtimeEvidence:
      'MicroFaunaSimulation cleaner-shrimp station logic explicitly skips fish.regime === "macro_pelagic" (titan_discus), cleaning only meso schooling fish; macro fish are instead orbited by meso boids near archPortal in BoidSimulation4D.',
    authoritativeGap:
      'Declared shrimp-cleans-titan_discus mutualism never executes in MicroFaunaSimulation or EcologySimulation.',
    sourceFiles: ['src/simulation/microFauna.ts', 'src/simulation/boids4D.ts'],
  },
  {
    sourceId: 'species:ghost_shrimp',
    targetId: 'species:celestial_ray',
    type: 'cleans',
    status: 'metadata_only',
    provenance: 'microfauna_behaviour',
    runtimeEvidence:
      'MicroFaunaSimulation cleaner-shrimp station loop filters out all macro_pelagic fish (including celestial_ray), firing only on meso fish.',
    authoritativeGap:
      'Zero ghost shrimp cleaning interactions or health/parasite outcomes occur for celestial_ray.',
    sourceFiles: ['src/simulation/microFauna.ts', 'src/simulation/boids4D.ts'],
  },
  {
    sourceId: 'species:neon_tetra',
    targetId: 'phylum:tracheophyta',
    type: 'shelters-in',
    status: 'partial',
    provenance: 'authoritative_ecology',
    runtimeEvidence:
      'SpeciesRegistry gives neon_tetra habitatPreferences.VEGETATION = 0.9, HabitatManager evolves VEGETATION coverDensity from light/nutrients/oxygen, and BehaviourSystem generates migrate/shelter candidates from habitat suitability.',
    authoritativeGap:
      'Authoritative VEGETATION coverDensity is uncoupled from rendered Tracheophyta plant instances, and BoidSimulation4D shelterZones include only cavern/shipwreck—not seagrass canopies.',
    sourceFiles: [
      'src/species/Species.ts',
      'src/ecology/habitats/HabitatManager.ts',
      'src/simulation/EcologySimulation.ts',
      'src/simulation/boids4D.ts',
    ],
  },
  {
    sourceId: 'species:bioluminescent_tang',
    targetId: 'order:scleractinia',
    type: 'shelters-in',
    status: 'partial',
    provenance: 'authoritative_ecology',
    runtimeEvidence:
      'SpeciesRegistry sets bioluminescent_tang habitatPreferences.CAVE_SHELTER = 0.9 with refuge memory on cave entry in EcologySimulation, and meso boids seek cavern/shipwreck shelterZones when startled in BoidSimulation4D.',
    authoritativeGap:
      'BoidSimulation4D treats reef/coral obstacles as repulsion zones rather than dynamic Scleractinia CoralEcosystemManager shelters.',
    sourceFiles: [
      'src/species/Species.ts',
      'src/simulation/EcologySimulation.ts',
      'src/simulation/boids4D.ts',
      'src/rendering/coralEcosystem.ts',
    ],
  },
  {
    sourceId: 'order:syngnathiformes',
    targetId: 'phylum:ochrophyta',
    type: 'anchors-on',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Syngnathiformes in TaxonomicOrdersManager spawn at fixed benthic coordinates without reading SeaweedEcosystemManager kelp stipes.',
    authoritativeGap:
      'Zero physical attachment, kelp canopy dependency, or population coupling exists.',
    sourceFiles: ['src/rendering/taxonomicOrders.ts', 'src/rendering/seaweedEcosystem.ts'],
  },
  {
    sourceId: 'order:actiniaria',
    targetId: 'order:scleractinia',
    type: 'anchors-on',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'AnemoneEcosystemManager places polyps using static anchorX/anchorZ coordinates resolved against geological reefMap/rockMap terrain surfaces.',
    authoritativeGap:
      'Anemones never query CoralEcosystemManager (Scleractinia) colony geometry, growth, or presence.',
    sourceFiles: ['src/rendering/anemoneEcosystem.ts', 'src/rendering/coralEcosystem.ts'],
  },
  {
    sourceId: 'species:hermit_crab',
    targetId: 'class:gastropoda',
    type: 'shelters-in',
    status: 'partial',
    provenance: 'microfauna_behaviour',
    runtimeEvidence:
      'MicroFaunaSimulation simulates hermit crabs with static spiral shell geometry and periodic "shell_inspection" behavioural posture.',
    authoritativeGap:
      'Shell availability, shell growth switching, and coupling to Gastropoda snail survival/mortality are absent.',
    sourceFiles: ['src/simulation/microFauna.ts', 'src/rendering/microFaunaRender.ts'],
  },

  // Biome couplings
  {
    sourceId: 'species:neon_tetra',
    targetId: 'biome:sunlit_lagoon',
    type: 'inhabits-biome',
    status: 'partial',
    provenance: 'boids_kinematics',
    runtimeEvidence:
      'BoidSimulation4D biases neon_tetra (speciesIndex 0) w coordinates around getSpeciesBiomeCenter() near sunlit_lagoon (w ≈ 0).',
    authoritativeGap:
      'EcologySimulation initializes all meso agents uniformly near w = 50 ± 7.5 and never constrains cognitive survival/reproduction by BiomeField4D.',
    sourceFiles: ['src/simulation/boids4D.ts', 'src/biome/BiomeField4D.ts', 'src/simulation/EcologySimulation.ts'],
  },
  {
    sourceId: 'species:golden_guppy',
    targetId: 'biome:sunlit_lagoon',
    type: 'inhabits-biome',
    status: 'partial',
    provenance: 'boids_kinematics',
    runtimeEvidence:
      'BoidSimulation4D centers golden_guppy boids (speciesIndex 1) around sunlit_lagoon via getSpeciesBiomeCenter().',
    authoritativeGap:
      'Cognitive EcologySimulation agents do not enforce sunlit_lagoon w preference on metabolism or reproduction.',
    sourceFiles: ['src/simulation/boids4D.ts', 'src/biome/BiomeField4D.ts', 'src/simulation/EcologySimulation.ts'],
  },
  {
    sourceId: 'phylum:tracheophyta',
    targetId: 'biome:sunlit_lagoon',
    type: 'inhabits-biome',
    status: 'partial',
    provenance: 'presentation_only',
    runtimeEvidence:
      'Plant/seaweed rendering modulates presence and coloration with computeWPresence() and biome sunlit_lagoon parameters.',
    authoritativeGap:
      'Presence modulation alters visual scale/bloom only without affecting authoritative ResourceSystem primary production.',
    sourceFiles: ['src/rendering/seaweedEcosystem.ts', 'src/biome/BiomeField4D.ts'],
  },
  {
    sourceId: 'species:azure_discus',
    targetId: 'biome:coral_crest',
    type: 'inhabits-biome',
    status: 'partial',
    provenance: 'boids_kinematics',
    runtimeEvidence:
      'BoidSimulation4D macro azure_discus spawns centered on getSpeciesBiomeCenter(3) = 25 (coral_crest).',
    authoritativeGap:
      'Cognitive azure_discus agent (macro_agent_3) spawns near w ≈ 50 and incurs no biome fitness penalty.',
    sourceFiles: ['src/simulation/boids4D.ts', 'src/biome/BiomeField4D.ts', 'src/simulation/EcologySimulation.ts'],
  },
  {
    sourceId: 'order:scleractinia',
    targetId: 'biome:coral_crest',
    type: 'inhabits-biome',
    status: 'partial',
    provenance: 'presentation_only',
    runtimeEvidence:
      'CoralEcosystemManager modulates colony polyp extension and growth-form visibility by toroidalDistanceW to coral_crest preferredW.',
    authoritativeGap:
      'Modulates GPU shader/visibility presence only; no authoritative reef calcification or habitat feedback occurs.',
    sourceFiles: ['src/rendering/coralEcosystem.ts', 'src/biome/BiomeField4D.ts'],
  },
  {
    sourceId: 'order:cardiida',
    targetId: 'biome:coral_crest',
    type: 'inhabits-biome',
    status: 'partial',
    provenance: 'presentation_only',
    runtimeEvidence:
      'TaxonomicOrdersManager giant clams compute 4D toroidal presence around preferredW in the coral_crest regime.',
    authoritativeGap:
      'Visual emergence/opacity only; zero authoritative population or filtration feedback.',
    sourceFiles: ['src/rendering/taxonomicOrders.ts', 'src/biome/BiomeField4D.ts'],
  },
  {
    sourceId: 'species:titan_discus',
    targetId: 'biome:twilight_canyon',
    type: 'inhabits-biome',
    status: 'partial',
    provenance: 'boids_kinematics',
    runtimeEvidence:
      'BoidSimulation4D macro titan_discus spawns centered on getSpeciesBiomeCenter(4) = 50 (twilight_canyon).',
    authoritativeGap:
      'Authoritative EcologySimulation imposes no biome boundary or metabolic cost outside w ≈ 50.',
    sourceFiles: ['src/simulation/boids4D.ts', 'src/biome/BiomeField4D.ts', 'src/simulation/EcologySimulation.ts'],
  },
  {
    sourceId: 'phylum:annelida',
    targetId: 'biome:twilight_canyon',
    type: 'inhabits-biome',
    status: 'partial',
    provenance: 'presentation_only',
    runtimeEvidence:
      'Hydrothermal tube worms track terrain elevation across twilight_canyon / caldera w-slices in BenthicAndPelagicNoveltiesManager and night/biome glow.',
    authoritativeGap:
      'Purely visual benthic reaction; no authoritative agent or population state exists for Annelida.',
    sourceFiles: ['src/rendering/benthicNovelties.ts', 'src/biome/BiomeField4D.ts'],
  },
  {
    sourceId: 'species:celestial_ray',
    targetId: 'biome:abyssal_trench',
    type: 'inhabits-biome',
    status: 'partial',
    provenance: 'boids_kinematics',
    runtimeEvidence:
      'BoidSimulation4D macro celestial_ray spawns centered on getSpeciesBiomeCenter(5) = 75 (abyssal_trench).',
    authoritativeGap:
      'Cognitive celestial_ray agent (macro_agent_2) spawns near w ≈ 50 and has no biome suitability constraint.',
    sourceFiles: ['src/simulation/boids4D.ts', 'src/biome/BiomeField4D.ts', 'src/simulation/EcologySimulation.ts'],
  },
  {
    sourceId: 'species:bioluminescent_tang',
    targetId: 'biome:abyssal_trench',
    type: 'inhabits-biome',
    status: 'partial',
    provenance: 'boids_kinematics',
    runtimeEvidence:
      'BoidSimulation4D meso bioluminescent_tang (speciesIndex 2) centers on getSpeciesBiomeCenter(2) = 75 (abyssal_trench).',
    authoritativeGap:
      'Cognitive bioluminescent_tang agents spawn near w ≈ 50 and lack biome-dependent energetics.',
    sourceFiles: ['src/simulation/boids4D.ts', 'src/biome/BiomeField4D.ts', 'src/simulation/EcologySimulation.ts'],
  },
  {
    sourceId: 'species:crown_jelly',
    targetId: 'biome:abyssal_trench',
    type: 'inhabits-biome',
    status: 'partial',
    provenance: 'microfauna_behaviour',
    runtimeEvidence:
      'Soft-body medusae in MicroFaunaSimulation modulate swimming pulse/visual glow intensity smoothly across w and abyssal_trench.',
    authoritativeGap:
      'No ecological energy budget, predation, or population growth couples medusae to abyssal_trench.',
    sourceFiles: ['src/simulation/microFauna.ts', 'src/biome/BiomeField4D.ts'],
  },
  {
    sourceId: 'species:firefly_ostracod',
    targetId: 'biome:abyssal_trench',
    type: 'inhabits-biome',
    status: 'partial',
    provenance: 'boids_kinematics',
    runtimeEvidence:
      'Firefly ostracod photophore flashIntensity scales dynamically by biome.fireflyScale (peaking at 1.45 in abyssal_trench) inside BoidSimulation4D.updateFireflies().',
    authoritativeGap:
      'Alters bioluminescent kinematics/amplitude only; no firefly ecology population or trophic state exists.',
    sourceFiles: ['src/simulation/boids4D.ts', 'src/biome/BiomeField4D.ts'],
  },
  {
    sourceId: 'order:plant_genomes',
    targetId: 'biome:abyssal_trench',
    type: 'inhabits-biome',
    status: 'partial',
    provenance: 'presentation_only',
    runtimeEvidence:
      'PlantLifecycleSimulation tracks activeBiomeContext and procedural botanical genomes weight morphogenetic emergence toward preferred biome w slices.',
    authoritativeGap:
      'Does not feed authoritative ResourceSystem primary production or HabitatManager coverDensity.',
    sourceFiles: ['src/simulation/plantLifecycle.ts', 'src/biome/BiomeField4D.ts'],
  },
  {
    sourceId: 'phenomenon:submarine_lava_flow',
    targetId: 'biome:twilight_canyon',
    type: 'couples-to-landscape',
    status: 'partial',
    provenance: 'presentation_only',
    runtimeEvidence:
      'GeologicalFormationManager modulates blackVentHeat and GpuLavaSimulation step drive from volcanoPresence (w ≈ 50 twilight_canyon) and biome.abyssalGlow.',
    authoritativeGap:
      'Does not deform authoritative Landscape4DField elevation or inject heat into DiscreteEnvironmentalFieldGrid.',
    sourceFiles: ['src/rendering/geologicalFormations.ts', 'src/rendering/gpuLavaSimulation.ts'],
  },
  {
    sourceId: 'phenomenon:submarine_lava_flow',
    targetId: 'biome:abyssal_trench',
    type: 'couples-to-landscape',
    status: 'partial',
    provenance: 'presentation_only',
    runtimeEvidence:
      'GeologicalFormationManager boosts blackVentHeat and caldera illumination proportionally to biome.abyssalGlow (highest in abyssal_trench) during GpuLavaSimulation updates.',
    authoritativeGap:
      'Affects magma shader/GPU advection state only, with zero feedback into EcologySimulation water temperature or habitats.',
    sourceFiles: ['src/rendering/geologicalFormations.ts', 'src/rendering/gpuLavaSimulation.ts'],
  },
  {
    sourceId: 'phenomenon:submarine_lava_flow',
    targetId: 'phylum:annelida',
    type: 'couples-to-landscape',
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence:
      'Hydrothermal tube worms in BenthicAndPelagicNoveltiesManager never read blackVentHeat, LavaSimulation molten fraction, or volcanic vent temperature.',
    authoritativeGap:
      'Colonies animate solely from elapsedTime, terrain elevation, and physical proximity to macro fish/vortices.',
    sourceFiles: ['src/rendering/benthicNovelties.ts', 'src/rendering/geologicalFormations.ts'],
  },
];

const AUDIT_BY_KEY = new Map<string, AuditDefinition>(
  AUDIT_DEFINITIONS.map((def) => [relationKey(def), def])
);

const ALL_RELATION_TYPES: OntologyRelationType[] = [
  'grazes-on',
  'preys-on',
  'filter-feeds-on',
  'scavenges-on',
  'hosts-symbiont',
  'chemosynthesizes-from',
  'cleans',
  'shelters-in',
  'anchors-on',
  'inhabits-biome',
  'couples-to-landscape',
];

export function getRelationAuditEntry(
  rel: Pick<OntologyRelation, 'sourceId' | 'targetId' | 'type' | 'weight'>,
  ontology: AquariumOntologyService = AquariumOntology
): CausalRelationAuditEntry {
  const matchedRelation = ontology
    .getAllRelations()
    .find(
      (candidate) =>
        candidate.sourceId === rel.sourceId &&
        candidate.targetId === rel.targetId &&
        candidate.type === rel.type
    );
  const weight = rel.weight ?? matchedRelation?.weight ?? 0;
  const def = AUDIT_BY_KEY.get(relationKey(rel));
  if (def) {
    return { ...def, weight };
  }
  return {
    sourceId: rel.sourceId,
    targetId: rel.targetId,
    type: rel.type,
    weight,
    status: 'metadata_only',
    provenance: 'none',
    runtimeEvidence: 'No runtime causal audit entry mapped for this declared ontology edge.',
    authoritativeGap: 'Unverified edge; treated as metadata_only until traced to executable behaviour.',
    sourceFiles: [],
  };
}

export function auditOntologyRelations(
  ontology: AquariumOntologyService = AquariumOntology
): CausalCouplingAuditReport {
  const relations = ontology.getAllRelations();
  const entries: CausalRelationAuditEntry[] = [];
  const unmappedRelations: OntologyRelation[] = [];
  const seenKeys = new Set<string>();

  const byRelationType = {} as CausalCouplingSummary['byRelationType'];
  for (const relType of ALL_RELATION_TYPES) {
    byRelationType[relType] = {
      total: 0,
      behaviourallyActive: 0,
      partial: 0,
      metadataOnly: 0,
    };
  }

  let behaviourallyActive = 0;
  let partial = 0;
  let metadataOnly = 0;

  for (const rel of relations) {
    const key = relationKey(rel);
    seenKeys.add(key);
    if (!AUDIT_BY_KEY.has(key)) {
      unmappedRelations.push(rel);
    }
    const entry = getRelationAuditEntry(rel, ontology);
    entries.push(entry);

    const bucket = byRelationType[entry.type];
    bucket.total += 1;
    if (entry.status === 'behaviourally_active') {
      behaviourallyActive += 1;
      bucket.behaviourallyActive += 1;
    } else if (entry.status === 'partial') {
      partial += 1;
      bucket.partial += 1;
    } else {
      metadataOnly += 1;
      bucket.metadataOnly += 1;
    }
  }

  const orphanAuditEntries: CausalRelationAuditEntry[] = [];
  for (const def of AUDIT_DEFINITIONS) {
    if (!seenKeys.has(relationKey(def))) {
      orphanAuditEntries.push({ ...def, weight: 0 });
    }
  }

  return {
    summary: {
      totalRelations: relations.length,
      behaviourallyActive,
      partial,
      metadataOnly,
      ontologyEdgeQueriedAtRuntime: false,
      byRelationType,
    },
    entries,
    completeCausalLoops: [...COMPLETE_CAUSAL_LOOPS],
    unmappedRelations,
    orphanAuditEntries,
  };
}
