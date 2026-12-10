/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SliceBandRole, SliceProjectionMode } from './space/Projection4D';
import type { OrganismInspectionTelemetry } from './inspection/TrajectoryInspector';

export type SpeciesType =
  | 'titan_discus'
  | 'celestial_ray'
  | 'neon_tetra'
  | 'golden_guppy'
  | 'azure_discus'
  | 'bioluminescent_tang';

export type BoidScaleRegime = 'macro_pelagic' | 'meso_schooling' | 'micro_firefly';

export type ProcessRegimePreset = 'balanced' | 'firefly_bloom' | 'leviathan_abyss' | 'schooling_frenzy';

export interface BoidSpeciesConfig {
  name: string;
  regime: BoidScaleRegime;
  bodyColor: [number, number, number]; // RGB 0-1
  stripeColor: [number, number, number];
  finColor: [number, number, number];
  bioluminescentColor: [number, number, number];
  baseScale: number;
  maxSpeed: number;
  tailWagFrequency: number;
  /** Body density relative to ambient water; 1 is neutrally buoyant. */
  relativeDensity?: number;
  description?: string;
}

export interface Boid4D {
  // Stable execution-local identity (Task 006)
  id?: string;

  // 4D Position
  x: number;
  y: number;
  z: number;
  w: number; // 4th dimension (temporal coordinate)

  // 4D Velocity
  vx: number;
  vy: number;
  vz: number;
  vw: number;

  // Species & visual state
  speciesIndex: number;
  regime: BoidScaleRegime;
  scale: number;
  swimPhase: number;
  speed: number;
  temporalAlpha: number; // Visibility fade based on |w - currentTime|
  bioluminescence: number; // 0-1 pulse
  mass: number; // Inertial mass for multi-scalar momentum dynamics

  // Subtle Kinematic & Biological Behaviors
  burstPhase?: number; // Burst-and-coast propulsion cycle (0-1)
  burstIntensity?: number; // Smooth continuous muscular stroke envelope [0..1]
  isBursting?: boolean; // Currently flapping caudal fin vs low-drag coasting
  curiosityTimer?: number; // Duration remaining investigating reef/substrate/cursor
  curiosityTarget?: { x: number; y: number; z: number };
  headingX?: number; // Smoothed visual forward axis X
  headingY?: number; // Smoothed visual forward axis Y
  headingZ?: number; // Smoothed visual forward axis Z
  smoothBank?: number; // Smoothed hydrodynamic banking angle (radians)
  cleaningTimer?: number; // Brief gentle hover while cleaned at a cleaner-shrimp station

  // Ecological Agent Linkage (Task 006 Priority 3)
  ecologicalAgentId?: string; // Linked EcologicalAgent ID
  behaviourType?: string; // Active behaviour mode (wander, school, flee, feed, rest, etc.)
  hungerDrive?: number; // Normalized drive [0, 1]
  fearDrive?: number; // Normalized drive [0, 1]
  energyLevel?: number; // Metabolic energy [0, 100]

  // Bidirectional Morphological Hydrodynamics (Option 3 & Bergmann-Iollo 2010)
  hydroDragCoeff?: number; // Frontal & form drag coefficient Cd [0.12..0.42]
  turnAuthority?: number; // Lateral maneuverability multiplier [0.70..1.40]
  glideEfficiency?: number; // Coasting low-drag multiplier [0.65..1.45]
  wakeDraftFactor?: number; // [0..1] upstream vortex-wake drafting & phase-locking factor
  turnCurvature?: number; // Signed Eq. 24 vision-angle spine curvature kappa(theta_f)
  targetSpeedRatio?: number; // Normalized cruise/burst velocity ratio U / U_max
  internalWaveTroughBias?: number; // [0..1] reactive attraction to internal-wave prey slicks (Kingsford & Choat 1986)

  // Non-authoritative slice & projection inspection metadata (Sprint M2.1)
  physicalSliceAlpha?: number;
  projectionBand?: SliceBandRole;
  projectionCue?: number;
}

export type PlanktonGuild = 'passive' | 'depth_keeping';

export interface FireflyBoid4D {
  id: number;
  x: number;
  y: number;
  z: number;
  w: number;
  vx: number;
  vy: number;
  vz: number;
  vw: number;
  flashPhase: number; // Kuramoto oscillator phase [0, 2*PI)
  naturalFrequency: number; // Intrinsic flash cycle speed
  flashIntensity: number; // Instantaneous brightness 0-1
  scale: number; // Micro-scale 0.12 - 0.24
  colorType: number; // 0: lime green, 1: electric cyan, 2: warm amber
  temporalAlpha: number;
  /** Garwood et al. (2020) Figure 1 biological guild: passive vs. vertically depth-keeping */
  planktonGuild?: PlanktonGuild;
  /** Preferred equilibrium depth Y maintained by depth-keeping swimmers */
  targetDepthY?: number;
  /** Normalized depth-stationary solar irradiance Q_I(y) experienced (Box 2 Eq. 6) */
  exposedIrradiance?: number;
  /** Along-isopycnal temperature anomaly deg C relative to equilibrium depth (Box 2 Eq. 7) */
  exposedTempDelta?: number;
  /** Cumulative horizontal Stokes drift excursion along wave propagation axis */
  stokesDriftAccumX?: number;
  projectionBand?: SliceBandRole;
  projectionCue?: number;
}

export interface FoodPellet {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  nutrition: number;
  createdAt: number;
  /** Elapsed simulation seconds since pellet dropped (decouples expiry from wall clock) */
  ageSeconds?: number;
}

export type LightingPreset = 'daylight' | 'sunset' | 'bioluminescent' | 'midnight';

export interface LightingConfig {
  preset: LightingPreset;
  deskLampOn: boolean;
  waterTurbidity: number; // 0-1 light scattering turbidity
  causticIntensity: number; // 0-1
  godRayIntensity: number; // 0-1
  bioluminescenceStrength: number; // 0-1
  ambientIntensity: number;
}

export interface TankBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  minW: number; // Temporal loop minimum
  maxW: number; // Temporal loop maximum
}

export type InteractionTool = 'inspect' | 'feed' | 'clean_glass' | 'stir_water' | 'wafer' | 'chrono_lens';

export interface ChronoLensState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  radius: number;
  offsetW: number;
}

export interface FluidVortex {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  strength: number;
  age: number;
  maxAge: number;
}

export interface DayNightCycleConfig {
  enabled: boolean;
  periodSeconds: number; // Duration of full 24h cycle in seconds
  currentPhase: number; // 0.0 to 1.0 (0=Dawn, 0.25=Noon, 0.5=Sunset, 0.72=Twilight, 0.88=Midnight)
}

export interface FireflyCycleConfig {
  enabled: boolean;
  periodSeconds: number; // Duration of firefly population ebb and flow
  currentPhase: number; // 0.0 to 2*PI
  minCount: number; // Minimum fireflies at cycle trough
  maxCount: number; // Maximum fireflies at cycle bloom peak
}

export type MicroFaunaCategory = 'crab' | 'snail' | 'shrimp' | 'medusa';

export type MicroFaunaSpecies =
  | 'hermit_crab'
  | 'shore_crab'
  | 'nerite_snail'
  | 'mystery_snail'
  | 'ghost_shrimp'
  | 'hydromedusa'
  | 'moon_jelly'
  | 'sea_nettle'
  | 'crown_jelly';

export type MicroFaunaState =
  | 'foraging'
  | 'seeking_food'
  | 'eating'
  | 'defensive'
  | 'resting'
  | 'gliding'
  | 'grazing'
  | 'retracted'
  | 'perched'
  | 'hovering'
  | 'escape_dart'
  | 'contracting'
  | 'relaxing'
  | 'drifting'
  | 'cleaning'
  | 'burrowing'
  | 'buried'
  | 'sparring'
  | 'retreating'
  | 'sifting'
  | 'grooming'
  | 'shell_inspection'
  | 'claw_waving'
  | 'courtship_dance'
  | 'scavenging';

export interface MicroFaunaEntity {
  id: string;
  category: MicroFaunaCategory;
  species: MicroFaunaSpecies;
  name: string;

  // 3D coordinates & motion
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotationY: number;
  pitch: number;
  roll: number;

  // Navigation targets
  targetX: number;
  targetY: number;
  targetZ: number;

  // Behavior state machine
  state: MicroFaunaState;
  stateTimer: number; // Duration remaining in state
  energy: number; // 0-100%
  sizeScale: number;

  // Surface attachment (for snails & perching shrimp)
  attachedSurface: 'sand' | 'front_glass' | 'back_glass' | 'left_glass' | 'right_glass' | 'rock' | 'free_water';

  // Animation cycle clocks
  animCycle: number;
  secondaryCycle: number;
  alertness: number; // 0 (calm) to 1 (alert / threatened)

  // Jellyfish soft-body dynamics
  constriction?: number; // -0.45 (flared) to 1.8 (constricted)
  constrictionVel?: number; // Radial contraction velocity (for viscoelastic ODE & travelling wave)
  bellTarget?: number; // Muscular contraction drive target
  bellStrain?: number; // Secondary mesoglea elastic rim flutter displacement
  bellStrainVel?: number; // Secondary rim flutter velocity
  jetWakeStrength?: number; // Trailing vortex ring wake intensity
  swimHeadingX?: number; // Normalized 3D thrust axis X
  swimHeadingY?: number; // Normalized 3D thrust axis Y
  swimHeadingZ?: number; // Normalized 3D thrust axis Z
  strokePhase?: number; // 0 to 1
  pulseIntensity?: number; // 1.0 normal, 1.8 escape
  escapePulsesRemaining?: number;

  // Species-specific behavioral articulators
  eyestalkFlick?: number; // Crab eyestalk blinking/retraction timer
  crabMoveDirSign?: number; // +1 (right-leading) or -1 (left-leading) lateral scuttle preference
  crabBurrowDepth?: number; // 0 (surface) to 1 (buried beneath sand with eyes/antennules above)
  crabCrouch?: number; // 0 (normal stance) to 1 (flattened defensive/current crouch)
  crabRivalId?: string | null; // ID of territorial sparring partner or threat
  crabThreatX?: number; // World X of active threat/rival/food stimulus
  crabThreatZ?: number; // World Z of active threat/rival/food stimulus
  crabDominance?: number; // Persistent individual boldness/dominance factor (0.6 - 1.35)
  crabGaitPhase?: number; // Distance-coupled walking leg cycle phase (prevents foot sliding)
  crabSiftPhase?: number; // Deposit-feeding / grooming cheliped articulation phase
  crabPosePitch?: number; // Expressive pitch offset (threat rear-up vs foraging dip)
  crabDetourSign?: number; // Committed tangent detour direction (+1 CCW / -1 CW) for obstacle hysteresis
  crabDetourTimer?: number; // Dwell timer preventing frame-to-frame detour sign oscillation
  crabDetourObsIndex?: number; // Active obstacle index being skirted (-1 when none)
  crabSteerDirX?: number; // Smoothed horizontal steering unit vector X
  crabSteerDirZ?: number; // Smoothed horizontal steering unit vector Z
  crabProgressX?: number; // Anchor X for periodic stuck-progress checks
  crabProgressZ?: number; // Anchor Z for periodic stuck-progress checks
  crabProgressTimer?: number; // Elapsed time in current progress check window
  crabStuckTimer?: number; // Accumulated time stalled against obstacles/pockets
  crabSeekBypassTimer?: number; // Brief chemoreception bypass while routing around blocking rock
  crabBypassMemoryX?: number; // Centre X of the most recently cleared obstacle
  crabBypassMemoryZ?: number; // Centre Z of the most recently cleared obstacle
  crabBypassMemorySign?: number; // Successful tangent side for a later encounter
  crabBypassMemoryTimer?: number; // Decaying spatial route memory in seconds
  radulaPhase?: number; // Snail mouth grazing & rasping cycle (0-1)
  pleopodPhase?: number; // Shrimp swimmeret flutter cycle
  abdomenFlex?: number; // Shrimp tail curl angle (0 = flat, >1 = curled/dart)
}

export interface MicroFaunaPopulationConfig {
  crabs: number;
  snails: number;
  shrimp: number;
  medusae: number;
}

export type UnderwaterWeatherType =
  | 'calm'
  | 'tidal_surge'
  | 'surface_storm'
  | 'marine_snow'
  | 'silt_squall'
  | 'biolum_bloom';

export interface SimulationStats {
  fps: number;
  totalBoids: number;
  visibleBoids: number;
  macroCount: number;
  mesoCount: number;
  microCount: number;
  currentTimeW: number;
  timeDirection: number; // 1 = forward, -1 = reverse, 0 = paused
  timeSpeed: number;
  algaeCoverage: number; // 0-100%
  foodCount: number;
  kuramotoSync: number; // Flash phase coherence [0, 1]
  dayNightPhase: number;
  dayNightPeriod: number;
  dayNightEnabled: boolean;
  fireflyCyclePhase: number;
  fireflyCyclePeriod: number;
  fireflyCycleEnabled: boolean;
  fireflyMinCount: number;
  fireflyMaxCount: number;
  crabCount: number;
  snailCount: number;
  shrimpCount: number;
  medusaCount: number;
  totalMicroFauna: number;
  weatherType: UnderwaterWeatherType;
  weatherLabel: string;
  weatherIntensity: number;
  weatherAutoCycle: boolean;
  projectionMode?: SliceProjectionMode;
  sliceThicknessW?: number;
}

export interface InspectedOrganism {
  id: string;
  type: 'boid' | 'microfauna' | 'anemone' | 'coral' | 'seaweed' | 'order';
  name: string;
  scientificName: string;
  category: string;
  speciesIndex?: number;
  ontologyTaxonId?: string;
  description?: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  w?: number;
  temporalAlpha?: number;
  projectionBand?: SliceBandRole;
  sliceDeltaW?: number;
  scale: number;
  state: string;
  energy: number; // 0 - 100
  alertness?: number; // 0 - 1
  colorHex?: string;
  perceivedAcousticDb?: number;
  acousticSensorySummary?: string;
  isAcousticallyStartled?: boolean;
  telemetry?: OrganismInspectionTelemetry;
  morphology?: {
    aspect: number;
    bodyDepth: number;
    taper: number;
    massDistribution: number;
    flexibility: number;
    asymmetryBias: number;
    curvature: number;
    compression: number;
    propulsionTension: number;
    bauplan?: string;
    gait?: string;
    eidonomyPattern?: string;
    strouhalNumber?: number;
    dragCoefficient?: number;
    chromatophoreState?: string;
    ecoPlasticity?: number;
  };
  anemonePhenotype?: {
    morphology: string;
    morphologyLabel: string;
    patternMode: string;
    substrate: string;
    tentacleCount: number;
    bulbStrength: number;
    spiralTurns: number;
    bioluminescence: number;
    iridescence: number;
    expansionPct: number;
    retractionPct: number;
    baseColorHex: string;
    discColorHex: string;
    tipColorHex: string;
  };
  coralMorphology?: {
    growthForm: string;
    morphologyLabel: string;
    substrate: string;
    polypExtensionPct: number;
    fluorescence: number;
    calcification: number;
    skeletonColorHex: string;
    coralliteColorHex: string;
    polypTipColorHex: string;
  };
  seaweedBiology?: {
    growthForm: string;
    morphologyLabel: string;
    substrate: string;
    bladeCount: number;
    canopyHeightM: number;
    chlorophyllPct: number;
    buoyancyBladders: boolean;
    baseColorHex: string;
    bladeColorHex: string;
    tipColorHex: string;
  };
}
