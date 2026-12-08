/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { BiomeId } from '../biome/BiomeField4D';
import type { FeatureDomain } from '../landscape/taxonomy';

export type TaxonRank =
  | 'root'
  | 'domain'
  | 'kingdom'
  | 'phylum'
  | 'class'
  | 'order'
  | 'family'
  | 'genus'
  | 'species'
  | 'morphology'
  | 'lineage'
  | 'biome'
  | 'abiotic_domain';

export type TrophicGuild =
  | 'primary_producer'
  | 'photosymbiont_holobiont'
  | 'chemosymbiont'
  | 'herbivore_grazer'
  | 'detritivore_scavenger'
  | 'suspension_filterer'
  | 'meso_omnivore'
  | 'pelagic_forager'
  | 'ambush_predator'
  | 'bioluminescent_planktivore'
  | 'abiotic_substrate';

export type LocomotionRegime =
  | 'thunniform'
  | 'mobuliform'
  | 'subcarangiform'
  | 'amiiform'
  | 'anguilliform'
  | 'tripod_scuttle'
  | 'peristaltic_foot'
  | 'pleopod_dart'
  | 'jet_medusa'
  | 'ciliary_ctenophore'
  | 'colonial_salp'
  | 'tube_foot_creep'
  | 'sessile_anchored'
  | 'planktonic_drift'
  | 'non_motile';

export type HabitatZone =
  | 'OPEN_WATER'
  | 'SURFACE'
  | 'VEGETATION'
  | 'CAVE_SHELTER'
  | 'BENTHIC_SUBSTRATE'
  | 'HYDROTHERMAL_VENT'
  | 'TANK_GLASS';

export type OntologyRelationType =
  | 'grazes-on'
  | 'preys-on'
  | 'filter-feeds-on'
  | 'scavenges-on'
  | 'hosts-symbiont'
  | 'chemosynthesizes-from'
  | 'cleans'
  | 'shelters-in'
  | 'anchors-on'
  | 'inhabits-biome'
  | 'couples-to-landscape';

export interface OntologyNode {
  id: string;
  rank: TaxonRank;
  parentId: string | null;
  commonName: string;
  scientificName: string;
  trophicGuild: TrophicGuild;
  locomotion: LocomotionRegime;
  nativeBiomes: BiomeId[];
  habitats: HabitatZone[];
  landscapeDomains: FeatureDomain[];
  preferredW?: number;
  aliases?: string[];
  colorHex: string;
  description: string;
  speciesRegistryId?: string;
}

export interface OntologyRelation {
  sourceId: string;
  targetId: string;
  type: OntologyRelationType;
  weight?: number;
  note?: string;
}

export interface OntologyValidationReport {
  valid: boolean;
  nodeCount: number;
  relationCount: number;
  danglingParents: string[];
  danglingRelations: string[];
  cycles: string[];
}

export interface TaxonomicLineageSummary {
  node: OntologyNode;
  ancestors: OntologyNode[];
  domain?: OntologyNode;
  kingdom?: OntologyNode;
  phylum?: OntologyNode;
  taxonomicClass?: OntologyNode;
  order?: OntologyNode;
  family?: OntologyNode;
}

const TROPHIC_GUILD_LABELS: Record<TrophicGuild, string> = {
  primary_producer: 'Primary Producer (Photosynthetic)',
  photosymbiont_holobiont: 'Photosymbiont Holobiont',
  chemosymbiont: 'Chemoautotrophic Symbiont',
  herbivore_grazer: 'Herbivore & Biofilm Grazer',
  detritivore_scavenger: 'Benthic Detritivore & Scavenger',
  suspension_filterer: 'Suspension & Plankton Filterer',
  meso_omnivore: 'Meso-Column Omnivore',
  pelagic_forager: 'Pelagic Cruiser & Forager',
  ambush_predator: 'Cryptic Ambush Predator',
  bioluminescent_planktivore: 'Bioluminescent Planktivore',
  abiotic_substrate: 'Abiotic Geomorphic Matrix',
};

const RELATION_LABELS: Record<OntologyRelationType, string> = {
  'grazes-on': 'Grazes On',
  'preys-on': 'Preys On',
  'filter-feeds-on': 'Filter-Feeds On',
  'scavenges-on': 'Scavenges On',
  'hosts-symbiont': 'Hosts Symbiont',
  'chemosynthesizes-from': 'Chemosynthesizes From',
  cleans: 'Cleans',
  'shelters-in': 'Shelters In',
  'anchors-on': 'Anchors On',
  'inhabits-biome': 'Inhabits Biome',
  'couples-to-landscape': 'Couples To Landscape Domain',
};

const NODES: OntologyNode[] = [
  // =========================================================================
  // ROOT & DOMAINS
  // =========================================================================
  {
    id: 'chronos:biosphere',
    rank: 'root',
    parentId: null,
    commonName: 'Chronos Aquarium Biosphere',
    scientificName: 'Biosphaera chronos',
    trophicGuild: 'meso_omnivore',
    locomotion: 'non_motile',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['geology', 'geomorphology', 'substrate', 'structure', 'habitat', 'vegetation', 'colony', 'ecological', 'phenomenon'],
    colorHex: '#2dd4bf',
    description: 'Root ontological node unifying 4D pelagic, benthic, botanical, microbial, and geomorphic domains.',
  },
  {
    id: 'domain:eukarya',
    rank: 'domain',
    parentId: 'chronos:biosphere',
    commonName: 'Eukarya',
    scientificName: 'Eukaryota',
    trophicGuild: 'meso_omnivore',
    locomotion: 'non_motile',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['habitat', 'vegetation', 'colony', 'ecological'],
    colorHex: '#38bdf8',
    description: 'Nucleated multicellular fauna, macroalgae, and xenobotanical reef lineages.',
  },
  {
    id: 'domain:bacteria',
    rank: 'domain',
    parentId: 'chronos:biosphere',
    commonName: 'Bacteria & Biofilms',
    scientificName: 'Bacteria',
    trophicGuild: 'primary_producer',
    locomotion: 'non_motile',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['BENTHIC_SUBSTRATE', 'TANK_GLASS', 'HYDROTHERMAL_VENT'],
    landscapeDomains: ['substrate', 'colony', 'phenomenon'],
    colorHex: '#84cc16',
    description: 'Autotrophic biofilm mats, glass periphyton, and hydrothermal sulfur-oxidizing endosymbionts.',
  },
  {
    id: 'domain:geosphere',
    rank: 'abiotic_domain',
    parentId: 'chronos:biosphere',
    commonName: '4D Bathymetric Geosphere',
    scientificName: 'Geosphaera bathymetrica',
    trophicGuild: 'abiotic_substrate',
    locomotion: 'non_motile',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['BENTHIC_SUBSTRATE', 'CAVE_SHELTER', 'HYDROTHERMAL_VENT'],
    landscapeDomains: ['geology', 'geomorphology', 'substrate', 'structure', 'phenomenon'],
    colorHex: '#f59e0b',
    description: 'Spatiotemporal seabed formations, carbonate arches, basalt boulders, silica sand dunes, and vents.',
  },

  // =========================================================================
  // KINGDOMS
  // =========================================================================
  {
    id: 'kingdom:animalia',
    rank: 'kingdom',
    parentId: 'domain:eukarya',
    commonName: 'Marine & Reef Fauna',
    scientificName: 'Animalia',
    trophicGuild: 'meso_omnivore',
    locomotion: 'subcarangiform',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['habitat', 'colony', 'ecological'],
    colorHex: '#06b6d4',
    description: 'Motile chordates, crustaceans, mollusks, echinoderms, cnidarians, ctenophores, and annelids.',
  },
  {
    id: 'kingdom:plantae',
    rank: 'kingdom',
    parentId: 'domain:eukarya',
    commonName: 'Seagrasses & Green/Red Algae',
    scientificName: 'Plantae',
    trophicGuild: 'primary_producer',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon'],
    habitats: ['VEGETATION', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['vegetation', 'habitat', 'substrate'],
    colorHex: '#22c55e',
    description: 'Vascular marine angiosperms, green chlorophyte macroalgae, and red rhodophyte macroalgae.',
  },
  {
    id: 'kingdom:chromista',
    rank: 'kingdom',
    parentId: 'domain:eukarya',
    commonName: 'Kelps & Brown Macroalgae',
    scientificName: 'Chromista',
    trophicGuild: 'primary_producer',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon'],
    habitats: ['VEGETATION', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['vegetation', 'habitat', 'structure'],
    colorHex: '#65a30d',
    description: 'Phaeophyte kelps and wracks forming vertical canopy forests with pneumatocyst gas floats.',
  },
  {
    id: 'kingdom:xenobiota',
    rank: 'kingdom',
    parentId: 'domain:eukarya',
    commonName: 'Chrono-Botanical Hybrids',
    scientificName: 'Xenobiota chronos',
    trophicGuild: 'primary_producer',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['twilight_canyon', 'abyssal_trench'],
    habitats: ['VEGETATION', 'CAVE_SHELTER'],
    landscapeDomains: ['vegetation', 'colony', 'phenomenon'],
    colorHex: '#a855f7',
    description: 'Procedural 4D L-system morphogenetic lineages evolving across Tau epochs.',
  },
  {
    id: 'kingdom:cyanobacteria',
    rank: 'kingdom',
    parentId: 'domain:bacteria',
    commonName: 'Microbial Biofilms & Endosymbionts',
    scientificName: 'Cyanobacteriota',
    trophicGuild: 'primary_producer',
    locomotion: 'non_motile',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['BENTHIC_SUBSTRATE', 'TANK_GLASS', 'HYDROTHERMAL_VENT'],
    landscapeDomains: ['substrate', 'colony'],
    colorHex: '#a3e635',
    description: 'Photosynthetic biofilm films coating tank glass and rock, plus vent chemoautotrophic symbionts.',
  },

  // =========================================================================
  // PHYLUM CHORDATA (FISH, RAYS, GARDEN EELS, SEAHORSES, SALPS)
  // =========================================================================
  {
    id: 'phylum:chordata',
    rank: 'phylum',
    parentId: 'kingdom:animalia',
    commonName: 'Chordates',
    scientificName: 'Chordata',
    trophicGuild: 'pelagic_forager',
    locomotion: 'subcarangiform',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER', 'SURFACE', 'VEGETATION', 'CAVE_SHELTER'],
    landscapeDomains: ['habitat', 'ecological'],
    colorHex: '#38bdf8',
    description: 'Pelagic and reef-associated fishes, elasmobranch rays, and colonial tunicate salps.',
  },
  {
    id: 'class:actinopterygii',
    rank: 'class',
    parentId: 'phylum:chordata',
    commonName: 'Ray-Finned Fishes',
    scientificName: 'Actinopterygii',
    trophicGuild: 'pelagic_forager',
    locomotion: 'subcarangiform',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER', 'SURFACE', 'VEGETATION', 'CAVE_SHELTER'],
    landscapeDomains: ['habitat', 'ecological'],
    colorHex: '#0ea5e9',
    description: 'Hydrodynamic teleost fishes sculpted via Lighthill EBT gaits and Gielis cross-sections.',
  },
  {
    id: 'class:chondrichthyes',
    rank: 'class',
    parentId: 'phylum:chordata',
    commonName: 'Cartilaginous Rays',
    scientificName: 'Chondrichthyes',
    trophicGuild: 'pelagic_forager',
    locomotion: 'mobuliform',
    nativeBiomes: ['twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['habitat', 'geomorphology'],
    colorHex: '#22d3ee',
    description: 'Batoid cartilaginous gliders propelled by broad undulating pectoral disc waves.',
  },
  {
    id: 'class:thaliacea',
    rank: 'class',
    parentId: 'phylum:chordata',
    commonName: 'Pelagic Tunicates',
    scientificName: 'Thaliacea',
    trophicGuild: 'suspension_filterer',
    locomotion: 'colonial_salp',
    nativeBiomes: ['twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER'],
    landscapeDomains: ['phenomenon', 'habitat'],
    colorHex: '#67e8f9',
    description: 'Translucent barrel-shaped chordate filter feeders drifting in coordinated chains.',
  },

  // Chordata Orders & Species
  {
    id: 'order:cichliformes',
    rank: 'order',
    parentId: 'class:actinopterygii',
    commonName: 'Discus & Cichlids',
    scientificName: 'Cichliformes',
    trophicGuild: 'pelagic_forager',
    locomotion: 'subcarangiform',
    nativeBiomes: ['coral_crest', 'twilight_canyon'],
    habitats: ['OPEN_WATER', 'VEGETATION'],
    landscapeDomains: ['habitat', 'structure'],
    colorHex: '#fbbf24',
    description: 'Laterally compressed discoid swimmers navigating coral columns and mid-water strata.',
  },
  {
    id: 'species:titan_discus',
    rank: 'species',
    parentId: 'order:cichliformes',
    commonName: 'Titan Leviathan',
    scientificName: 'Symphysodon aequifasciatus gigantea',
    trophicGuild: 'pelagic_forager',
    locomotion: 'thunniform',
    nativeBiomes: ['twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER', 'SURFACE'],
    landscapeDomains: ['habitat', 'phenomenon'],
    preferredW: 52,
    aliases: ['Titan Discus', 'titan_discus', 'titan_leviathan'],
    speciesRegistryId: 'titan_discus',
    colorHex: '#fbbf24',
    description: 'Imperial macro-pelagic apex grazer cruising wide high-momentum arcs with amber photophores.',
  },
  {
    id: 'species:azure_discus',
    rank: 'species',
    parentId: 'order:cichliformes',
    commonName: 'Azure Discus',
    scientificName: 'Symphysodon haraldi caeruleus',
    trophicGuild: 'meso_omnivore',
    locomotion: 'subcarangiform',
    nativeBiomes: ['coral_crest'],
    habitats: ['OPEN_WATER', 'VEGETATION'],
    landscapeDomains: ['habitat', 'colony'],
    preferredW: 30,
    aliases: ['Azure Discus', 'azure_discus'],
    speciesRegistryId: 'azure_discus',
    colorHex: '#14b8a6',
    description: 'Mid-column schooling discus weaving between gorgonian fans and coral colonies.',
  },
  {
    id: 'order:myliobatiformes',
    rank: 'order',
    parentId: 'class:chondrichthyes',
    commonName: 'Stingrays & Mantas',
    scientificName: 'Myliobatiformes',
    trophicGuild: 'pelagic_forager',
    locomotion: 'mobuliform',
    nativeBiomes: ['abyssal_trench'],
    habitats: ['OPEN_WATER', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['habitat', 'geomorphology'],
    colorHex: '#2dd4bf',
    description: 'Dorso-ventrally flared gliders with long caudal whips and undulating wing sweeps.',
  },
  {
    id: 'species:celestial_ray',
    rank: 'species',
    parentId: 'order:myliobatiformes',
    commonName: 'Celestial Ray',
    scientificName: 'Potamotrygon astraea',
    trophicGuild: 'pelagic_forager',
    locomotion: 'mobuliform',
    nativeBiomes: ['abyssal_trench', 'twilight_canyon'],
    habitats: ['OPEN_WATER', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['habitat', 'geomorphology'],
    preferredW: 76,
    aliases: ['Celestial Ray', 'celestial_ray'],
    speciesRegistryId: 'celestial_ray',
    colorHex: '#38bdf8',
    description: 'Stately deep glider sweeping rhythmic mobuliform wing waves above benthic canyons.',
  },
  {
    id: 'order:characiformes',
    rank: 'order',
    parentId: 'class:actinopterygii',
    commonName: 'Tetras & Characins',
    scientificName: 'Characiformes',
    trophicGuild: 'meso_omnivore',
    locomotion: 'subcarangiform',
    nativeBiomes: ['sunlit_lagoon'],
    habitats: ['VEGETATION', 'OPEN_WATER'],
    landscapeDomains: ['vegetation', 'habitat'],
    colorHex: '#06b6d4',
    description: 'Hyper-polarized, agile schooling micro-fishes thriving among sunlit macroalgae.',
  },
  {
    id: 'species:neon_tetra',
    rank: 'species',
    parentId: 'order:characiformes',
    commonName: 'Neon Tetra',
    scientificName: 'Paracheirodon innesi',
    trophicGuild: 'meso_omnivore',
    locomotion: 'subcarangiform',
    nativeBiomes: ['sunlit_lagoon'],
    habitats: ['VEGETATION', 'OPEN_WATER'],
    landscapeDomains: ['vegetation', 'habitat'],
    preferredW: 5,
    aliases: ['Neon Tetra', 'neon_tetra'],
    speciesRegistryId: 'neon_tetra',
    colorHex: '#0ea5e9',
    description: 'Cohesive neon-cyan and crimson schooler darting through kelp ribbons and grass meadows.',
  },
  {
    id: 'order:cyprinodontiformes',
    rank: 'order',
    parentId: 'class:actinopterygii',
    commonName: 'Livebearers & Killifish',
    scientificName: 'Cyprinodontiformes',
    trophicGuild: 'meso_omnivore',
    locomotion: 'subcarangiform',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['SURFACE', 'VEGETATION'],
    landscapeDomains: ['habitat', 'vegetation'],
    colorHex: '#f59e0b',
    description: 'Surface-oriented pioneers responding rapidly to acoustic food drops.',
  },
  {
    id: 'species:golden_guppy',
    rank: 'species',
    parentId: 'order:cyprinodontiformes',
    commonName: 'Golden Guppy',
    scientificName: 'Poecilia reticulata aurum',
    trophicGuild: 'meso_omnivore',
    locomotion: 'subcarangiform',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['SURFACE', 'VEGETATION'],
    landscapeDomains: ['habitat', 'vegetation'],
    preferredW: 16,
    aliases: ['Golden Guppy', 'golden_guppy'],
    speciesRegistryId: 'golden_guppy',
    colorHex: '#fbbf24',
    description: 'Sunlit surface-film and upper-canopy grazer with ornate vermilion caudal fan.',
  },
  {
    id: 'order:acanthuriformes',
    rank: 'order',
    parentId: 'class:actinopterygii',
    commonName: 'Surgeonfishes & Tangs',
    scientificName: 'Acanthuriformes',
    trophicGuild: 'herbivore_grazer',
    locomotion: 'subcarangiform',
    nativeBiomes: ['twilight_canyon', 'abyssal_trench'],
    habitats: ['CAVE_SHELTER', 'VEGETATION'],
    landscapeDomains: ['structure', 'habitat'],
    colorHex: '#c084fc',
    description: 'Crepuscular and nocturnal reef grazers utilizing caves and reef overhangs.',
  },
  {
    id: 'species:bioluminescent_tang',
    rank: 'species',
    parentId: 'order:acanthuriformes',
    commonName: 'Bioluminescent Tang',
    scientificName: 'Paracanthurus lucens',
    trophicGuild: 'herbivore_grazer',
    locomotion: 'subcarangiform',
    nativeBiomes: ['twilight_canyon', 'abyssal_trench'],
    habitats: ['CAVE_SHELTER', 'VEGETATION'],
    landscapeDomains: ['structure', 'habitat'],
    preferredW: 72,
    aliases: ['Bioluminescent Tang', 'bioluminescent_tang'],
    speciesRegistryId: 'bioluminescent_tang',
    colorHex: '#d946ef',
    description: 'Ultraviolet-orchid nocturnal reef grazer illuminated in abyssal twilight.',
  },
  {
    id: 'order:syngnathiformes',
    rank: 'order',
    parentId: 'class:actinopterygii',
    commonName: 'Seahorses & Pipefishes',
    scientificName: 'Syngnathiformes',
    trophicGuild: 'ambush_predator',
    locomotion: 'amiiform',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['VEGETATION', 'CAVE_SHELTER'],
    landscapeDomains: ['vegetation', 'colony', 'habitat'],
    aliases: [
      'Order Syngnathiformes',
      'Hippocampus kuda',
      'Hippocampus bargibanti',
      'Hippocampus histrix',
      'Hippocampus reidi',
      'Hippocampus denise',
      'Hippocampus erectus',
      'Golden Reef Seahorse',
      'Pygmy Coral Seahorse',
    ],
    colorHex: '#fbbf24',
    description: 'Upright prehensile-tailed reef ambushers anchored to kelp holdfasts and sea fans.',
  },
  {
    id: 'order:anguilliformes',
    rank: 'order',
    parentId: 'class:actinopterygii',
    commonName: 'Eels & Congers',
    scientificName: 'Anguilliformes',
    trophicGuild: 'suspension_filterer',
    locomotion: 'anguilliform',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['BENTHIC_SUBSTRATE'],
    landscapeDomains: ['substrate', 'habitat'],
    colorHex: '#e2e8f0',
    description: 'Elongate burrow-dwelling teleosts extending from open sand flats to snatch drifting plankton.',
  },
  {
    id: 'species:garden_eel',
    rank: 'species',
    parentId: 'order:anguilliformes',
    commonName: 'Spotted Garden Eel',
    scientificName: 'Heteroconger hassi',
    trophicGuild: 'suspension_filterer',
    locomotion: 'anguilliform',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['BENTHIC_SUBSTRATE'],
    landscapeDomains: ['substrate', 'habitat'],
    aliases: ['Sand Garden Eels', 'garden_eel'],
    colorHex: '#fde68a',
    description: 'Colonial sand-burrow eels undulating into benthic currents and retracting synchronously when startled.',
  },
  {
    id: 'order:salpida',
    rank: 'order',
    parentId: 'class:thaliacea',
    commonName: 'Pelagic Salp Chains',
    scientificName: 'Salpida',
    trophicGuild: 'suspension_filterer',
    locomotion: 'colonial_salp',
    nativeBiomes: ['twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER'],
    landscapeDomains: ['phenomenon', 'habitat'],
    aliases: ['Order Salpida', 'Thetys vagina', 'Pyrosoma atlanticum', 'Salpa maxima'],
    colorHex: '#22d3ee',
    description: 'Colonial gelatinous tunicate ribbons gliding by rhythmic barrel-siphon jetting.',
  },

  // =========================================================================
  // PHYLUM ARTHROPODA (CRABS, SHRIMP, FIREFLY OSTRACODS)
  // =========================================================================
  {
    id: 'phylum:arthropoda',
    rank: 'phylum',
    parentId: 'kingdom:animalia',
    commonName: 'Marine Arthropods',
    scientificName: 'Arthropoda',
    trophicGuild: 'detritivore_scavenger',
    locomotion: 'tripod_scuttle',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['BENTHIC_SUBSTRATE', 'OPEN_WATER', 'CAVE_SHELTER'],
    landscapeDomains: ['substrate', 'structure', 'habitat'],
    colorHex: '#f97316',
    description: 'Exoskeletal crustaceans spanning benthic crabs, cleaner shrimp, and Kuramoto-coupled ostracods.',
  },
  {
    id: 'class:malacostraca',
    rank: 'class',
    parentId: 'phylum:arthropoda',
    commonName: 'Decapod Crustaceans',
    scientificName: 'Malacostraca',
    trophicGuild: 'detritivore_scavenger',
    locomotion: 'tripod_scuttle',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon'],
    habitats: ['BENTHIC_SUBSTRATE', 'CAVE_SHELTER', 'VEGETATION'],
    landscapeDomains: ['substrate', 'structure', 'habitat'],
    colorHex: '#fb923c',
    description: 'Ten-legged benthic crabs and demersal cleaner/scavenger shrimp.',
  },
  {
    id: 'order:decapoda',
    rank: 'order',
    parentId: 'class:malacostraca',
    commonName: 'Crabs & Shrimp',
    scientificName: 'Decapoda',
    trophicGuild: 'detritivore_scavenger',
    locomotion: 'tripod_scuttle',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon'],
    habitats: ['BENTHIC_SUBSTRATE', 'CAVE_SHELTER'],
    landscapeDomains: ['substrate', 'structure', 'habitat'],
    colorHex: '#f97316',
    description: 'Cheliped-bearing benthic scavengers and cleaning station crustaceans.',
  },
  {
    id: 'species:hermit_crab',
    rank: 'species',
    parentId: 'order:decapoda',
    commonName: 'Scarlet Hermit Crab',
    scientificName: 'Pagurus samuelis',
    trophicGuild: 'detritivore_scavenger',
    locomotion: 'tripod_scuttle',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['BENTHIC_SUBSTRATE', 'CAVE_SHELTER'],
    landscapeDomains: ['substrate', 'structure'],
    aliases: ['Hermit Crab', 'hermit_crab'],
    speciesRegistryId: 'hermit_crab',
    colorHex: '#f97316',
    description: 'Asymmetrical anomuran crab inhabiting spiral gastropod shells and sifting organic detritus.',
  },
  {
    id: 'species:shore_crab',
    rank: 'species',
    parentId: 'order:decapoda',
    commonName: 'Striped Shore Crab',
    scientificName: 'Pachygrapsus crassipes',
    trophicGuild: 'detritivore_scavenger',
    locomotion: 'tripod_scuttle',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['BENTHIC_SUBSTRATE', 'CAVE_SHELTER'],
    landscapeDomains: ['substrate', 'structure'],
    aliases: ['Shore Crab', 'shore_crab'],
    speciesRegistryId: 'shore_crab',
    colorHex: '#ea580c',
    description: 'Territorial brachyuran scavenger with lateral tripod gait, meral displays, and sand burrowing.',
  },
  {
    id: 'species:ghost_shrimp',
    rank: 'species',
    parentId: 'order:decapoda',
    commonName: 'Glass Ghost Shrimp',
    scientificName: 'Palaemonetes paludosus',
    trophicGuild: 'detritivore_scavenger',
    locomotion: 'pleopod_dart',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon'],
    habitats: ['BENTHIC_SUBSTRATE', 'VEGETATION'],
    landscapeDomains: ['habitat', 'substrate', 'vegetation'],
    aliases: ['Ghost Shrimp', 'ghost_shrimp'],
    speciesRegistryId: 'ghost_shrimp',
    colorHex: '#5eead4',
    description: 'Translucent demersal shrimp establishing cleaning stations and escaping via rapid caridoid tail flips.',
  },
  {
    id: 'class:ostracoda',
    rank: 'class',
    parentId: 'phylum:arthropoda',
    commonName: 'Seed Shrimps & Ostracods',
    scientificName: 'Ostracoda',
    trophicGuild: 'bioluminescent_planktivore',
    locomotion: 'planktonic_drift',
    nativeBiomes: ['twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER'],
    landscapeDomains: ['phenomenon', 'habitat'],
    colorHex: '#84cc16',
    description: 'Micro-crustaceans synchronized by Kuramoto bioluminescent flash coupling across Tau cycles.',
  },
  {
    id: 'species:firefly_ostracod',
    rank: 'species',
    parentId: 'class:ostracoda',
    commonName: 'Micro-Firefly Ostracods',
    scientificName: 'Vargula chronos',
    trophicGuild: 'bioluminescent_planktivore',
    locomotion: 'planktonic_drift',
    nativeBiomes: ['twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER'],
    landscapeDomains: ['phenomenon', 'ecological'],
    aliases: ['Firefly Ostracod', 'firefly_ostracod'],
    colorHex: '#a3e635',
    description: 'Sub-millimeter bioluminescent swarms pulsing in phase coherence and scattering in fish wakes.',
  },

  // =========================================================================
  // PHYLUM MOLLUSCA (SNAILS, NUDIBRANCHS, GIANT CLAMS, CUTTLEFISH)
  // =========================================================================
  {
    id: 'phylum:mollusca',
    rank: 'phylum',
    parentId: 'kingdom:animalia',
    commonName: 'Marine Mollusks',
    scientificName: 'Mollusca',
    trophicGuild: 'herbivore_grazer',
    locomotion: 'peristaltic_foot',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon'],
    habitats: ['BENTHIC_SUBSTRATE', 'TANK_GLASS', 'OPEN_WATER'],
    landscapeDomains: ['substrate', 'structure', 'colony'],
    colorHex: '#f59e0b',
    description: 'Shelled gastropods, nudibranch sea slugs, photosymbiotic giant clams, and reef cuttlefish.',
  },
  {
    id: 'class:gastropoda',
    rank: 'class',
    parentId: 'phylum:mollusca',
    commonName: 'Gastropods & Sea Slugs',
    scientificName: 'Gastropoda',
    trophicGuild: 'herbivore_grazer',
    locomotion: 'peristaltic_foot',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['BENTHIC_SUBSTRATE', 'TANK_GLASS', 'CAVE_SHELTER'],
    landscapeDomains: ['substrate', 'structure'],
    colorHex: '#f472b6',
    description: 'Epibenthic algae raspers crawling across seabed dunes, rocks, and glass walls.',
  },
  {
    id: 'species:nerite_snail',
    rank: 'species',
    parentId: 'class:gastropoda',
    commonName: 'Zebra Nerite Snail',
    scientificName: 'Neritina natalensis',
    trophicGuild: 'herbivore_grazer',
    locomotion: 'peristaltic_foot',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['BENTHIC_SUBSTRATE', 'TANK_GLASS'],
    landscapeDomains: ['substrate', 'structure'],
    aliases: ['Nerite Snail', 'nerite_snail'],
    speciesRegistryId: 'nerite_snail',
    colorHex: '#f59e0b',
    description: 'Helical-shelled benthic and aquarium-glass biofilm grazer with peristaltic muscular sole.',
  },
  {
    id: 'species:mystery_snail',
    rank: 'species',
    parentId: 'class:gastropoda',
    commonName: 'Golden Mystery Snail',
    scientificName: 'Pomacea bridgesii',
    trophicGuild: 'herbivore_grazer',
    locomotion: 'peristaltic_foot',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['BENTHIC_SUBSTRATE', 'TANK_GLASS', 'VEGETATION'],
    landscapeDomains: ['substrate', 'vegetation'],
    aliases: ['Mystery Snail', 'mystery_snail'],
    speciesRegistryId: 'mystery_snail',
    colorHex: '#eab308',
    description: 'Large golden-shelled gastropod rasping glass periphyton and benthic algae films.',
  },
  {
    id: 'order:nudibranchia',
    rank: 'order',
    parentId: 'class:gastropoda',
    commonName: 'Reef Nudibranchs',
    scientificName: 'Nudibranchia',
    trophicGuild: 'ambush_predator',
    locomotion: 'peristaltic_foot',
    nativeBiomes: ['coral_crest', 'twilight_canyon'],
    habitats: ['BENTHIC_SUBSTRATE', 'CAVE_SHELTER'],
    landscapeDomains: ['colony', 'structure'],
    aliases: [
      'Order Nudibranchia',
      'Chromodoris annae',
      'Flabellina iodinea',
      'Goniobranchus kuniei',
      'Nembrotha kubaryana',
      'Halgerda batangas',
    ],
    colorHex: '#f472b6',
    description: 'Aposematic dorid sea slugs undulating vibrant mantle skirts across coral rubble.',
  },
  {
    id: 'class:bivalvia',
    rank: 'class',
    parentId: 'phylum:mollusca',
    commonName: 'Reef Bivalves',
    scientificName: 'Bivalvia',
    trophicGuild: 'photosymbiont_holobiont',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['BENTHIC_SUBSTRATE'],
    landscapeDomains: ['colony', 'substrate'],
    colorHex: '#38bdf8',
    description: 'Calcified hinged bivalves hosting dense zooxanthellae populations within fluted mantles.',
  },
  {
    id: 'order:cardiida',
    rank: 'order',
    parentId: 'class:bivalvia',
    commonName: 'Giant Fluted Reef Clams',
    scientificName: 'Cardiida',
    trophicGuild: 'photosymbiont_holobiont',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['BENTHIC_SUBSTRATE'],
    landscapeDomains: ['colony', 'structure'],
    aliases: ['Order Cardiida', 'Tridacna crocea', 'Tridacna maxima', 'Tridacna squamosa'],
    colorHex: '#0284c7',
    description: 'Photosynthetic Tridacna clams snapping valves shut upon acoustic shockwaves.',
  },
  {
    id: 'class:cephalopoda',
    rank: 'class',
    parentId: 'phylum:mollusca',
    commonName: 'Cephalopods',
    scientificName: 'Cephalopoda',
    trophicGuild: 'ambush_predator',
    locomotion: 'amiiform',
    nativeBiomes: ['coral_crest', 'twilight_canyon'],
    habitats: ['OPEN_WATER', 'CAVE_SHELTER'],
    landscapeDomains: ['structure', 'habitat'],
    colorHex: '#c084fc',
    description: 'Chromatophore-rippling reef cephalopods hovering via lateral fin skirts with jet escape bursts.',
  },
  {
    id: 'order:sepiida',
    rank: 'order',
    parentId: 'class:cephalopoda',
    commonName: 'Dwarf Reef Cuttlefish',
    scientificName: 'Sepiida',
    trophicGuild: 'ambush_predator',
    locomotion: 'amiiform',
    nativeBiomes: ['coral_crest', 'twilight_canyon'],
    habitats: ['OPEN_WATER', 'CAVE_SHELTER'],
    landscapeDomains: ['structure', 'habitat'],
    aliases: ['Order Sepiida', 'Metasepia pfefferi', 'Sepia bandensis', 'Sepia latimanus'],
    colorHex: '#a855f7',
    description: 'Hovering benthic predators signaling dynamic passing-cloud chromatophore waves.',
  },

  // =========================================================================
  // PHYLUM ECHINODERMATA (SEA STARS, BRITTLE STARS, FEATHER STARS)
  // =========================================================================
  {
    id: 'phylum:echinodermata',
    rank: 'phylum',
    parentId: 'kingdom:animalia',
    commonName: 'Echinoderms',
    scientificName: 'Echinodermata',
    trophicGuild: 'detritivore_scavenger',
    locomotion: 'tube_foot_creep',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon'],
    habitats: ['BENTHIC_SUBSTRATE', 'CAVE_SHELTER'],
    landscapeDomains: ['substrate', 'structure'],
    colorHex: '#fb7185',
    description: 'Pentaradial benthic invertebrates utilizing water-vascular tube feet and pinnate filter arms.',
  },
  {
    id: 'order:valvatida',
    rank: 'order',
    parentId: 'phylum:echinodermata',
    commonName: 'Cushion & Reef Sea Stars',
    scientificName: 'Valvatida',
    trophicGuild: 'detritivore_scavenger',
    locomotion: 'tube_foot_creep',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['BENTHIC_SUBSTRATE'],
    landscapeDomains: ['substrate', 'structure'],
    aliases: [
      'Order Valvatida',
      'Fromia milleporella',
      'Fromia indica',
      'Protoreaster nodosus',
      'Culcita novaeguineae',
      'Linckia laevigata',
      'Linckia multifora',
    ],
    colorHex: '#fb7185',
    description: 'Ossicle-armored five-armed asteroids gliding slowly over reef rubble and sand.',
  },
  {
    id: 'order:ophiurida',
    rank: 'order',
    parentId: 'phylum:echinodermata',
    commonName: 'Crevice Brittle Stars',
    scientificName: 'Ophiurida',
    trophicGuild: 'suspension_filterer',
    locomotion: 'tube_foot_creep',
    nativeBiomes: ['coral_crest', 'twilight_canyon'],
    habitats: ['CAVE_SHELTER', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['structure', 'habitat'],
    aliases: [
      'Order Ophiurida',
      'Ophiolepis superba',
      'Ophiothrix purpurea',
      'Ophiocoma scolopendrina',
      'Ophiomastix annulosa',
    ],
    colorHex: '#f59e0b',
    description: 'Crevice-anchored ophiuroids waving five banded arms into currents to trap detritus.',
  },
  {
    id: 'order:comatulida',
    rank: 'order',
    parentId: 'phylum:echinodermata',
    commonName: 'Feather Stars & Crinoids',
    scientificName: 'Comatulida',
    trophicGuild: 'suspension_filterer',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['coral_crest', 'twilight_canyon'],
    habitats: ['CAVE_SHELTER', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['structure', 'phenomenon'],
    aliases: [
      'Order Comatulida',
      'Himerometra robustipinna',
      'Comanthus bennetti',
      'Oxycomanthus bennetti',
      'Stephanometra indica',
      'Lamprometra palmata',
      'Cenometra bella',
    ],
    colorHex: '#e879f9',
    description: 'Ten-armed crinoid filter fans extending pinnules into current eddies and curling defensively.',
  },

  // =========================================================================
  // PHYLUM CNIDARIA (MEDUSAE, SEA ANEMONES, REEF CORALS)
  // =========================================================================
  {
    id: 'phylum:cnidaria',
    rank: 'phylum',
    parentId: 'kingdom:animalia',
    commonName: 'Cnidarians (Jellies, Anemones, Corals)',
    scientificName: 'Cnidaria',
    trophicGuild: 'photosymbiont_holobiont',
    locomotion: 'jet_medusa',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER', 'BENTHIC_SUBSTRATE', 'CAVE_SHELTER'],
    landscapeDomains: ['colony', 'structure', 'habitat'],
    colorHex: '#38bdf8',
    description: 'Radial nematocyst-bearing fauna spanning free-swimming medusae and reef-building anthozoans.',
  },
  {
    id: 'class:hydrozoa',
    rank: 'class',
    parentId: 'phylum:cnidaria',
    commonName: 'Hydromedusae',
    scientificName: 'Hydrozoa',
    trophicGuild: 'bioluminescent_planktivore',
    locomotion: 'jet_medusa',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['OPEN_WATER'],
    landscapeDomains: ['phenomenon', 'habitat'],
    colorHex: '#38bdf8',
    description: 'Translucent bell-and-velum hydrozoan jellies pulsing via viscoelastic mesoglea waves.',
  },
  {
    id: 'species:hydromedusa',
    rank: 'species',
    parentId: 'class:hydrozoa',
    commonName: 'Crystal Hydromedusa',
    scientificName: 'Craspedacusta sowerbii',
    trophicGuild: 'bioluminescent_planktivore',
    locomotion: 'jet_medusa',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['OPEN_WATER'],
    landscapeDomains: ['phenomenon', 'habitat'],
    aliases: ['Hydromedusa', 'hydromedusa'],
    colorHex: '#38bdf8',
    description: 'Buoyant crystal medusa with four radial gonad sacs, glowing manubrium, and trailing tentacles.',
  },
  {
    id: 'class:scyphozoa',
    rank: 'class',
    parentId: 'phylum:cnidaria',
    commonName: 'True Jellyfishes',
    scientificName: 'Scyphozoa',
    trophicGuild: 'bioluminescent_planktivore',
    locomotion: 'jet_medusa',
    nativeBiomes: ['coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER'],
    landscapeDomains: ['phenomenon', 'habitat'],
    colorHex: '#818cf8',
    description: 'Lappet-rimmed pelagic scyphozoans and deep coronate medusae.',
  },
  {
    id: 'species:moon_jelly',
    rank: 'species',
    parentId: 'class:scyphozoa',
    commonName: 'Moon Jelly',
    scientificName: 'Aurelia aurita',
    trophicGuild: 'bioluminescent_planktivore',
    locomotion: 'jet_medusa',
    nativeBiomes: ['coral_crest', 'twilight_canyon'],
    habitats: ['OPEN_WATER'],
    landscapeDomains: ['phenomenon', 'habitat'],
    aliases: ['Moon Jelly', 'moon_jelly'],
    colorHex: '#bae6fd',
    description: 'Saucer-bell scyphozoan with eight scalloped lappets and four horseshoe gonads.',
  },
  {
    id: 'species:sea_nettle',
    rank: 'species',
    parentId: 'class:scyphozoa',
    commonName: 'Pacific Sea Nettle',
    scientificName: 'Chrysaora fuscescens',
    trophicGuild: 'ambush_predator',
    locomotion: 'jet_medusa',
    nativeBiomes: ['twilight_canyon', 'coral_crest'],
    habitats: ['OPEN_WATER'],
    landscapeDomains: ['phenomenon', 'habitat'],
    aliases: ['Sea Nettle', 'sea_nettle'],
    colorHex: '#f59e0b',
    description: 'Deep-bell parachute medusa trailing spiraling frilled oral-arm curtains.',
  },
  {
    id: 'species:crown_jelly',
    rank: 'species',
    parentId: 'class:scyphozoa',
    commonName: 'Atolla Crown Jelly',
    scientificName: 'Atolla wyvillei',
    trophicGuild: 'bioluminescent_planktivore',
    locomotion: 'jet_medusa',
    nativeBiomes: ['abyssal_trench'],
    habitats: ['OPEN_WATER'],
    landscapeDomains: ['phenomenon', 'habitat'],
    aliases: ['Crown Jelly', 'crown_jelly'],
    colorHex: '#e879f9',
    description: 'Mesopelagic coronate medusa radiating burglar-alarm rim bioluminescence.',
  },
  {
    id: 'class:anthozoa',
    rank: 'class',
    parentId: 'phylum:cnidaria',
    commonName: 'Corals & Sea Anemones',
    scientificName: 'Anthozoa',
    trophicGuild: 'photosymbiont_holobiont',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['BENTHIC_SUBSTRATE', 'CAVE_SHELTER'],
    landscapeDomains: ['colony', 'structure', 'habitat'],
    colorHex: '#f43f5e',
    description: 'Calcareous reef builders and soft-bodied anemone hosts anchoring across rock and rubble.',
  },
  {
    id: 'order:actiniaria',
    rank: 'order',
    parentId: 'class:anthozoa',
    commonName: 'Sea Anemone Guild',
    scientificName: 'Actiniaria',
    trophicGuild: 'photosymbiont_holobiont',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['BENTHIC_SUBSTRATE', 'CAVE_SHELTER'],
    landscapeDomains: ['colony', 'structure', 'habitat'],
    aliases: [
      'bubble_tip',
      'magnificent_crown',
      'cerianthid_tube',
      'carpet_skirt',
      'corkscrew_curlicue',
      'abyssal_pompom',
      'Entacmaea quadricolor',
      'Entacmaea quadricolor var. aurora',
      'Entacmaea quadricolor var. viridis',
      'Entacmaea quadricolor var. rubra',
      'Entacmaea quadricolor var. rosea',
      'Heteractis magnifica',
      'Heteractis magnifica var. ritteri',
      'Heteractis crispa',
      'Heteractis aurora',
      'Heteractis malu',
      'Cerianthus membranaceus',
      'Cerianthus filiformis',
      'Cerianthus lloydii',
      'Pachycerianthus fimbriatus',
      'Arachnanthus nocturnus',
      'Stichodactyla haddoni',
      'Stichodactyla tapetum',
      'Stichodactyla gigantea',
      'Stichodactyla mertensii',
      'Cryptodendrum adhaesivum',
      'Bartholomea annulata',
      'Macrodactyla doreensis',
      'Bartholomea lucida',
      'Macrodactyla aspera',
      'Bartholomea viridiana',
      'Actinoscyphia aurelia',
      'Bolocera tuediae',
      'Relicanthus daphneae',
      'Liponema brevicorne',
      'Actinoscyphia plebeia',
    ],
    colorHex: '#fb7185',
    description: 'Six distinct anemone phenotypes across reef domes, sand basins, and trench flanks.',
  },
  {
    id: 'order:scleractinia',
    rank: 'order',
    parentId: 'class:anthozoa',
    commonName: 'Stony & Gorgonian Corals',
    scientificName: 'Scleractinia & Alcyonacea',
    trophicGuild: 'photosymbiont_holobiont',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['BENTHIC_SUBSTRATE', 'CAVE_SHELTER'],
    landscapeDomains: ['colony', 'structure', 'habitat'],
    aliases: [
      'staghorn_cluster',
      'table_plate',
      'pillar_finger',
      'scroll_chalice',
      'organ_pipe',
      'brain_boulder',
      'lacy_sea_fan',
      'Acropora hyacinthus',
      'Acropora cervicornis',
      'Acropora formosa',
      'Acropora clathrata',
      'Acropora florida',
      'Dendrogyra cylindrus',
      'Montipora capricornis',
      'Montipora foliosa',
      'Tubipora musica',
      'Symphyllia agaricia',
      'Gorgonia ventalina',
      'Echinophyllia aspera',
      'Porites compressa',
      'Clavularia viridis',
      'Diploria labyrinthiformis',
      'Melithaea ochracea',
      'Turbinaria mesenterina',
      'Stylophora pistillata',
    ],
    colorHex: '#f97316',
    description: 'Seven reef-forming growth morphologies generating structural boid shelter and nocturnal fluorescence.',
  },

  // =========================================================================
  // PHYLUM CTENOPHORA & ANNELIDA (COMB JELLIES & RIFT TUBE WORMS)
  // =========================================================================
  {
    id: 'phylum:ctenophora',
    rank: 'phylum',
    parentId: 'kingdom:animalia',
    commonName: 'Rainbow Comb Jellies',
    scientificName: 'Ctenophora',
    trophicGuild: 'bioluminescent_planktivore',
    locomotion: 'ciliary_ctenophore',
    nativeBiomes: ['twilight_canyon', 'abyssal_trench'],
    habitats: ['OPEN_WATER'],
    landscapeDomains: ['phenomenon', 'habitat'],
    aliases: ['Comb Jelly', 'comb_jelly', 'Mnemiopsis iridescens'],
    colorHex: '#818cf8',
    description: 'Translucent ctenophores propelled by eight iridescent ciliary comb rows refracting light.',
  },
  {
    id: 'phylum:annelida',
    rank: 'phylum',
    parentId: 'kingdom:animalia',
    commonName: 'Hydrothermal Rift Tube Worms',
    scientificName: 'Annelida (Siboglinidae)',
    trophicGuild: 'chemosymbiont',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['twilight_canyon', 'abyssal_trench'],
    habitats: ['HYDROTHERMAL_VENT'],
    landscapeDomains: ['phenomenon', 'geology', 'colony'],
    aliases: ['Rift Tube Worms', 'rift_tube_worm', 'Riftia pachyptila'],
    colorHex: '#ef4444',
    description: 'Chitinous plume worms clustering around hydrothermal vents and oxidizing dissolved sulfides via endosymbionts.',
  },

  // =========================================================================
  // BOTANICAL, ALGAL, & XENOBOTANICAL TAXA
  // =========================================================================
  {
    id: 'phylum:ochrophyta',
    rank: 'phylum',
    parentId: 'kingdom:chromista',
    commonName: 'Kelps & Brown Wracks',
    scientificName: 'Ochrophyta (Phaeophyceae)',
    trophicGuild: 'primary_producer',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon'],
    habitats: ['VEGETATION', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['vegetation', 'habitat'],
    aliases: ['bull_kelp', 'bladderwrack', 'Nereocystis luetkeana', 'Fucus vesiculosus', 'Laminaria digitata', 'Macrocystis integrifolia', 'Ascophyllum nodosum', 'Fucus serratus'],
    colorHex: '#65a30d',
    description: 'Canopy-forming giant bull kelps and dichotomous bladderwracks buoyed by gas pneumatocysts.',
  },
  {
    id: 'phylum:chlorophyta',
    rank: 'phylum',
    parentId: 'kingdom:plantae',
    commonName: 'Green Macroalgae & Sea Moss',
    scientificName: 'Chlorophyta',
    trophicGuild: 'primary_producer',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['VEGETATION', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['vegetation', 'substrate'],
    aliases: [
      'sea_lettuce',
      'feather_caulerpa',
      'sea_moss',
      'Ulva lactuca',
      'Ulva fasciata',
      'Ulvaria obscura',
      'Ulva rigida',
      'Caulerpa sertularioides',
      'Bryopsis plumosa',
      'Caulerpa taxifolia',
      'Aegagropila linnaei',
      'Codium fragile',
      'Cladophora prolifera',
    ],
    colorHex: '#22c55e',
    description: 'Translucent ulvoid sheets, pinnate caulerpa runners, and velvet marimo turf cushions.',
  },
  {
    id: 'phylum:rhodophyta',
    rank: 'phylum',
    parentId: 'kingdom:plantae',
    commonName: 'Crimson Red Macroalgae',
    scientificName: 'Rhodophyta',
    trophicGuild: 'primary_producer',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['VEGETATION', 'CAVE_SHELTER'],
    landscapeDomains: ['vegetation', 'structure'],
    aliases: ['crimson_dulse', 'Palmaria palmata', 'Pyropia umbilicalis', 'Chondrus crispus', 'Hypnea musciformis', 'Eucheuma cottonii'],
    colorHex: '#e11d48',
    description: 'Phycoerythrin-pigmented red algae thriving in deeper twilight light spectra.',
  },
  {
    id: 'phylum:tracheophyta',
    rank: 'phylum',
    parentId: 'kingdom:plantae',
    commonName: 'Vascular Marine Seagrasses',
    scientificName: 'Tracheophyta (Alismatales)',
    trophicGuild: 'primary_producer',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest'],
    habitats: ['VEGETATION', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['vegetation', 'substrate', 'habitat'],
    aliases: [
      'ribbon_eelgrass',
      'Zostera marina',
      'Zostera japonica',
      'Thalassia testudinum',
      'Thalassia hemprichii',
      'Posidonia oceanica',
      'Vallisneria spiralis',
      'Halodule wrightii',
      'Syringodium filiforme',
      'Ruppia maritima',
    ],
    colorHex: '#10b981',
    description: 'True flowering marine grasses stabilizing sand basins and sheltering juvenile fish.',
  },
  {
    id: 'order:plant_genomes',
    rank: 'lineage',
    parentId: 'kingdom:xenobiota',
    commonName: '4D Procedural Genome Lineages',
    scientificName: 'Morphogenia botanica',
    trophicGuild: 'primary_producer',
    locomotion: 'sessile_anchored',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['VEGETATION', 'CAVE_SHELTER'],
    landscapeDomains: ['vegetation', 'colony', 'phenomenon'],
    aliases: ['reef_branch', 'kelp_ribbon', 'lace_rosette', 'gorgonian_fan', 'helical_spire', 'bladder_tower', 'mycelial_coral'],
    colorHex: '#a855f7',
    description: 'Seven generative L-system botanical clades spanning terrestrial algae to abyssal helical spires.',
  },

  // =========================================================================
  // MICROBIAL BIOFILM TAXON
  // =========================================================================
  {
    id: 'species:biofilm_periphyton',
    rank: 'species',
    parentId: 'kingdom:cyanobacteria',
    commonName: 'Benthic & Glass Biofilm Matrix',
    scientificName: 'Synechococcus periphytica',
    trophicGuild: 'primary_producer',
    locomotion: 'non_motile',
    nativeBiomes: ['sunlit_lagoon', 'coral_crest', 'twilight_canyon', 'abyssal_trench'],
    habitats: ['TANK_GLASS', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['substrate', 'ecological'],
    aliases: ['biofilm_periphyton', 'biofilm_patch', 'algae_bed', 'biofilm'],
    colorHex: '#84cc16',
    description: 'Microalgal and cyanobacterial film colonizing glass and rock surfaces, grazed by snails and tangs.',
  },
  {
    id: 'phenomenon:submarine_lava_flow',
    rank: 'abiotic_domain',
    parentId: 'domain:geosphere',
    commonName: 'Submarine Lava Flow',
    scientificName: 'Basaltum effusivum subaquaticum',
    trophicGuild: 'abiotic_substrate',
    locomotion: 'non_motile',
    nativeBiomes: ['twilight_canyon', 'abyssal_trench'],
    habitats: ['HYDROTHERMAL_VENT', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['geology', 'phenomenon', 'geomorphology', 'substrate'],
    preferredW: 50,
    aliases: [
      'VOLCANO_CALDERA_01',
      'GPU_LAVA_FLOW_FIELD_01',
      'Pillow Basalt Apron',
      'Submarine Lava Flow',
    ],
    colorHex: '#f97316',
    description: 'GPU virtual-pipe Bingham plastic basalt lava effusing from VOLCANO_CALDERA_01 and quenching via Stefan-Boltzmann cooling into pillow basalt.',
  },

  // =========================================================================
  // 4D BIOME NODES (W-AXIS REGIMES)
  // =========================================================================
  {
    id: 'biome:sunlit_lagoon',
    rank: 'biome',
    parentId: 'domain:geosphere',
    commonName: 'Sunlit Kelp Shallows',
    scientificName: 'Zona photica (w = 0)',
    trophicGuild: 'abiotic_substrate',
    locomotion: 'non_motile',
    nativeBiomes: ['sunlit_lagoon'],
    habitats: ['SURFACE', 'VEGETATION', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['geomorphology', 'substrate', 'vegetation'],
    preferredW: 0,
    colorHex: '#22d3ee',
    description: 'Crisp turquoise photic shallows supporting seagrass meadows, nerite grazers, and neon tetra schools.',
  },
  {
    id: 'biome:coral_crest',
    rank: 'biome',
    parentId: 'domain:geosphere',
    commonName: 'Tropical Reef Crest',
    scientificName: 'Zona corallina (w = 25)',
    trophicGuild: 'abiotic_substrate',
    locomotion: 'non_motile',
    nativeBiomes: ['coral_crest'],
    habitats: ['OPEN_WATER', 'CAVE_SHELTER', 'BENTHIC_SUBSTRATE'],
    landscapeDomains: ['structure', 'colony', 'habitat'],
    preferredW: 25,
    colorHex: '#fb7185',
    description: 'High-biodiversity carbonate reef shelf hosting scleractinian corals, host anemones, and reef orders.',
  },
  {
    id: 'biome:twilight_canyon',
    rank: 'biome',
    parentId: 'domain:geosphere',
    commonName: 'Twilight Mineral Basin',
    scientificName: 'Zona mesopelagica (w = 50)',
    trophicGuild: 'abiotic_substrate',
    locomotion: 'non_motile',
    nativeBiomes: ['twilight_canyon'],
    habitats: ['OPEN_WATER', 'HYDROTHERMAL_VENT', 'CAVE_SHELTER'],
    landscapeDomains: ['geology', 'phenomenon', 'colony'],
    preferredW: 50,
    colorHex: '#f59e0b',
    description: 'Mineral thermal plumes and turbid canyon shelves bridged by Titan Leviathans, vent worms, and sea fans.',
  },
  {
    id: 'biome:abyssal_trench',
    rank: 'biome',
    parentId: 'domain:geosphere',
    commonName: 'Abyssal Xenobotanical Glow',
    scientificName: 'Zona bathypelagica (w = 75)',
    trophicGuild: 'abiotic_substrate',
    locomotion: 'non_motile',
    nativeBiomes: ['abyssal_trench'],
    habitats: ['OPEN_WATER', 'BENTHIC_SUBSTRATE', 'HYDROTHERMAL_VENT'],
    landscapeDomains: ['geology', 'phenomenon', 'vegetation'],
    preferredW: 75,
    colorHex: '#a855f7',
    description: 'Midnight indigo depth dominated by Celestial Rays, Crown Jellies, Kuramoto ostracods, and helical spires.',
  },
];

const RELATIONS: OntologyRelation[] = [
  // Trophic grazing & predation
  { sourceId: 'species:nerite_snail', targetId: 'species:biofilm_periphyton', type: 'grazes-on', weight: 0.95, note: 'Radula rasping on tank glass & rock' },
  { sourceId: 'species:mystery_snail', targetId: 'species:biofilm_periphyton', type: 'grazes-on', weight: 0.90, note: 'Periphyton & soft algal film clearance' },
  { sourceId: 'species:bioluminescent_tang', targetId: 'phylum:chlorophyta', type: 'grazes-on', weight: 0.80, note: 'Crepuscular macroalgae browsing' },
  { sourceId: 'species:golden_guppy', targetId: 'species:biofilm_periphyton', type: 'grazes-on', weight: 0.55, note: 'Upper water column nibble grazing' },
  { sourceId: 'species:titan_discus', targetId: 'species:firefly_ostracod', type: 'preys-on', weight: 0.70, note: 'Pelagic micro-plankton uptake' },
  { sourceId: 'species:azure_discus', targetId: 'species:ghost_shrimp', type: 'preys-on', weight: 0.35, note: 'Opportunistic benthic probe' },
  { sourceId: 'species:sea_nettle', targetId: 'species:firefly_ostracod', type: 'preys-on', weight: 0.85, note: 'Nematocyst curtain capture' },
  { sourceId: 'order:sepiida', targetId: 'species:ghost_shrimp', type: 'preys-on', weight: 0.85, note: 'Chromatophore stalk & strike' },
  { sourceId: 'order:syngnathiformes', targetId: 'species:firefly_ostracod', type: 'preys-on', weight: 0.80, note: 'Pivot-suction ambush' },
  { sourceId: 'order:nudibranchia', targetId: 'order:scleractinia', type: 'grazes-on', weight: 0.45, note: 'Specialized polyp grazing' },

  // Suspension & detritus guilds
  { sourceId: 'order:comatulida', targetId: 'species:firefly_ostracod', type: 'filter-feeds-on', weight: 0.65, note: 'Pinnate feather fan suspension capture' },
  { sourceId: 'order:ophiurida', targetId: 'species:firefly_ostracod', type: 'filter-feeds-on', weight: 0.60, note: 'Crevice arm-sweep capture' },
  { sourceId: 'order:salpida', targetId: 'species:biofilm_periphyton', type: 'filter-feeds-on', weight: 0.75, note: 'Gelatinous mucous-net filtration' },
  { sourceId: 'species:garden_eel', targetId: 'species:firefly_ostracod', type: 'filter-feeds-on', weight: 0.75, note: 'Current-borne zooplankton snapping' },
  { sourceId: 'species:hermit_crab', targetId: 'species:biofilm_periphyton', type: 'scavenges-on', weight: 0.85, note: 'Benthic deposit sifting' },
  { sourceId: 'species:shore_crab', targetId: 'species:biofilm_periphyton', type: 'scavenges-on', weight: 0.80, note: 'Omnivorous benthic scavenging' },
  { sourceId: 'order:valvatida', targetId: 'species:biofilm_periphyton', type: 'scavenges-on', weight: 0.70, note: 'Extrusive stomach biofilm digestion' },

  // Symbioses, cleaning mutualisms & anchoring
  { sourceId: 'order:scleractinia', targetId: 'kingdom:cyanobacteria', type: 'hosts-symbiont', weight: 0.95, note: 'Calcifying zooxanthellae holobiont' },
  { sourceId: 'order:cardiida', targetId: 'kingdom:cyanobacteria', type: 'hosts-symbiont', weight: 0.95, note: 'Mantle-iridophore photosymbiosis' },
  { sourceId: 'order:actiniaria', targetId: 'kingdom:cyanobacteria', type: 'hosts-symbiont', weight: 0.85, note: 'Endosymbiotic dinoflagellate/microbial matrix' },
  { sourceId: 'phylum:annelida', targetId: 'kingdom:cyanobacteria', type: 'chemosynthesizes-from', weight: 0.95, note: 'Hydrothermal sulfide oxidation via trophosome bacteria' },
  { sourceId: 'species:ghost_shrimp', targetId: 'species:titan_discus', type: 'cleans', weight: 0.75, note: 'Cleaning station ectoparasite removal' },
  { sourceId: 'species:ghost_shrimp', targetId: 'species:celestial_ray', type: 'cleans', weight: 0.70, note: 'Ventral cleaning station mutualism' },
  { sourceId: 'species:neon_tetra', targetId: 'phylum:tracheophyta', type: 'shelters-in', weight: 0.85, note: 'School refuge inside seagrass canopies' },
  { sourceId: 'species:bioluminescent_tang', targetId: 'order:scleractinia', type: 'shelters-in', weight: 0.85, note: 'Nocturnal reef crevice sheltering' },
  { sourceId: 'order:syngnathiformes', targetId: 'phylum:ochrophyta', type: 'anchors-on', weight: 0.90, note: 'Prehensile tail anchoring on kelp stipes & sea fans' },
  { sourceId: 'order:actiniaria', targetId: 'order:scleractinia', type: 'anchors-on', weight: 0.80, note: 'Pedal disc anchoring on carbonate domes' },
  { sourceId: 'species:hermit_crab', targetId: 'class:gastropoda', type: 'shelters-in', weight: 0.90, note: 'Occupies discarded helicospiral gastropod shells' },

  // Biome couplings
  { sourceId: 'species:neon_tetra', targetId: 'biome:sunlit_lagoon', type: 'inhabits-biome', weight: 1.0 },
  { sourceId: 'species:golden_guppy', targetId: 'biome:sunlit_lagoon', type: 'inhabits-biome', weight: 0.9 },
  { sourceId: 'phylum:tracheophyta', targetId: 'biome:sunlit_lagoon', type: 'inhabits-biome', weight: 0.95 },
  { sourceId: 'species:azure_discus', targetId: 'biome:coral_crest', type: 'inhabits-biome', weight: 1.0 },
  { sourceId: 'order:scleractinia', targetId: 'biome:coral_crest', type: 'inhabits-biome', weight: 0.95 },
  { sourceId: 'order:cardiida', targetId: 'biome:coral_crest', type: 'inhabits-biome', weight: 0.95 },
  { sourceId: 'species:titan_discus', targetId: 'biome:twilight_canyon', type: 'inhabits-biome', weight: 1.0 },
  { sourceId: 'phylum:annelida', targetId: 'biome:twilight_canyon', type: 'inhabits-biome', weight: 0.95 },
  { sourceId: 'species:celestial_ray', targetId: 'biome:abyssal_trench', type: 'inhabits-biome', weight: 1.0 },
  { sourceId: 'species:bioluminescent_tang', targetId: 'biome:abyssal_trench', type: 'inhabits-biome', weight: 0.9 },
  { sourceId: 'species:crown_jelly', targetId: 'biome:abyssal_trench', type: 'inhabits-biome', weight: 1.0 },
  { sourceId: 'species:firefly_ostracod', targetId: 'biome:abyssal_trench', type: 'inhabits-biome', weight: 0.9 },
  { sourceId: 'order:plant_genomes', targetId: 'biome:abyssal_trench', type: 'inhabits-biome', weight: 0.9 },
  { sourceId: 'phenomenon:submarine_lava_flow', targetId: 'biome:twilight_canyon', type: 'couples-to-landscape', weight: 0.95, note: 'Volcanic caldera magmatic outflow apron & sulfide vent heating' },
  { sourceId: 'phenomenon:submarine_lava_flow', targetId: 'biome:abyssal_trench', type: 'couples-to-landscape', weight: 0.85, note: 'Deep basaltic pillow crust accretion & abyssal thermal radiation' },
  { sourceId: 'phenomenon:submarine_lava_flow', targetId: 'phylum:annelida', type: 'couples-to-landscape', weight: 0.78, note: 'Thermal fissure plumes sustaining Riftia chemosynthetic colonies' },
];

export class AquariumOntologyService {
  private readonly nodesById = new Map<string, OntologyNode>();
  private readonly childrenByParentId = new Map<string, OntologyNode[]>();
  private readonly aliasIndex = new Map<string, OntologyNode>();

  constructor(
    private readonly nodes: readonly OntologyNode[],
    private readonly relations: readonly OntologyRelation[]
  ) {
    for (const node of nodes) {
      this.nodesById.set(node.id, node);
      if (node.parentId) {
        const list = this.childrenByParentId.get(node.parentId) ?? [];
        list.push(node);
        this.childrenByParentId.set(node.parentId, list);
      }
      this.indexAlias(node.id, node);
      this.indexAlias(node.commonName, node);
      this.indexAlias(node.scientificName, node);
      if (node.speciesRegistryId) {
        this.indexAlias(node.speciesRegistryId, node);
      }
      if (node.aliases) {
        for (const alias of node.aliases) {
          this.indexAlias(alias, node);
        }
      }
    }
  }

  private indexAlias(key: string, node: OntologyNode): void {
    const normalized = key.trim().toLowerCase();
    if (normalized && !this.aliasIndex.has(normalized)) {
      this.aliasIndex.set(normalized, node);
    }
  }

  public getAllNodes(): OntologyNode[] {
    return [...this.nodes];
  }

  public getAllRelations(): OntologyRelation[] {
    return [...this.relations];
  }

  public getNode(id: string): OntologyNode | undefined {
    return this.nodesById.get(id);
  }

  public resolveNode(key: string): OntologyNode | undefined {
    if (!key) return undefined;
    return this.nodesById.get(key) ?? this.aliasIndex.get(key.trim().toLowerCase());
  }

  public getChildren(parentId: string): OntologyNode[] {
    return [...(this.childrenByParentId.get(parentId) ?? [])];
  }

  public getAncestors(id: string): OntologyNode[] {
    const result: OntologyNode[] = [];
    const visited = new Set<string>();
    let current = this.nodesById.get(id);
    while (current && current.parentId && !visited.has(current.parentId)) {
      visited.add(current.parentId);
      const parent = this.nodesById.get(current.parentId);
      if (!parent) break;
      result.unshift(parent);
      current = parent;
    }
    return result;
  }

  public getLineageSummary(key: string): TaxonomicLineageSummary | undefined {
    const node = this.resolveNode(key);
    if (!node) return undefined;
    const ancestors = this.getAncestors(node.id);
    const chain = [...ancestors, node];
    return {
      node,
      ancestors,
      domain: chain.find((n) => n.rank === 'domain' || n.rank === 'abiotic_domain'),
      kingdom: chain.find((n) => n.rank === 'kingdom'),
      phylum: chain.find((n) => n.rank === 'phylum'),
      taxonomicClass: chain.find((n) => n.rank === 'class'),
      order: chain.find((n) => n.rank === 'order'),
      family: chain.find((n) => n.rank === 'family'),
    };
  }

  public getOutgoingRelations(id: string, type?: OntologyRelationType): OntologyRelation[] {
    const node = this.resolveNode(id);
    const resolvedId = node ? node.id : id;
    return this.relations.filter(
      (r) => r.sourceId === resolvedId && (type === undefined || r.type === type)
    );
  }

  public getIncomingRelations(id: string, type?: OntologyRelationType): OntologyRelation[] {
    const node = this.resolveNode(id);
    const resolvedId = node ? node.id : id;
    return this.relations.filter(
      (r) => r.targetId === resolvedId && (type === undefined || r.type === type)
    );
  }

  public getTaxaByBiome(biomeId: BiomeId): OntologyNode[] {
    return this.nodes.filter(
      (n) =>
        n.rank !== 'root' &&
        n.rank !== 'biome' &&
        n.rank !== 'abiotic_domain' &&
        n.nativeBiomes.includes(biomeId)
    );
  }

  public getTaxaByTrophicGuild(guild: TrophicGuild): OntologyNode[] {
    return this.nodes.filter((n) => n.trophicGuild === guild);
  }

  public getTaxaByLandscapeDomain(domain: FeatureDomain): OntologyNode[] {
    return this.nodes.filter(
      (n) => n.rank !== 'root' && n.landscapeDomains.includes(domain)
    );
  }

  public getScientificName(key: string, fallback = 'Aquatica spec.'): string {
    return this.resolveNode(key)?.scientificName ?? fallback;
  }

  public getTrophicGuildLabel(guild: TrophicGuild): string {
    return TROPHIC_GUILD_LABELS[guild];
  }

  public getRelationLabel(type: OntologyRelationType): string {
    return RELATION_LABELS[type];
  }

  public validate(): OntologyValidationReport {
    const danglingParents: string[] = [];
    const danglingRelations: string[] = [];
    const cycles: string[] = [];

    for (const node of this.nodes) {
      if (node.parentId && !this.nodesById.has(node.parentId)) {
        danglingParents.push(`${node.id} -> ${node.parentId}`);
      }
      // Cycle detection in taxonomy tree
      const seen = new Set<string>([node.id]);
      let cur: OntologyNode | undefined = node;
      while (cur && cur.parentId) {
        if (seen.has(cur.parentId)) {
          cycles.push(node.id);
          break;
        }
        seen.add(cur.parentId);
        cur = this.nodesById.get(cur.parentId);
      }
    }

    for (const rel of this.relations) {
      if (!this.nodesById.has(rel.sourceId) || !this.nodesById.has(rel.targetId)) {
        danglingRelations.push(`${rel.sourceId} -[${rel.type}]-> ${rel.targetId}`);
      }
    }

    return {
      valid: danglingParents.length === 0 && danglingRelations.length === 0 && cycles.length === 0,
      nodeCount: this.nodes.length,
      relationCount: this.relations.length,
      danglingParents,
      danglingRelations,
      cycles,
    };
  }
}

export const AquariumOntology = new AquariumOntologyService(NODES, RELATIONS);
