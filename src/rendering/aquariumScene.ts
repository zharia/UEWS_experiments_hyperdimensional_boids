/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { BoidSimulation4D, Obstacle3D } from '../simulation/boids4D';
import { ProceduralFloraSimulation } from '../simulation/flora';
import {
  Boid4D,
  DayNightCycleConfig,
  InspectedOrganism,
  LightingConfig,
  LightingPreset,
  UnderwaterWeatherType,
} from '../types';
import { UnderwaterWeatherSystem } from '../ecology/environment/UnderwaterWeatherSystem';
import { CoralSceneObjects, createCoralReef } from './coralGeometries';
import { createFishGeometry, createFishShaderMaterial, createFishShadowDepthMaterial } from './fishShaders';
import { createFireflyMesh, FireflyMeshSystem } from './fireflyShaders';
import { getSandBedHeight, MicroFaunaSimulation } from '../simulation/microFauna';
import { MicroFaunaRenderer } from './microFaunaRender';
import { aquariumAudio } from '../audio/aquariumAudio';
import { benchmarkEngine } from '../utils/performanceBenchmark';
import {
  ScreenSpaceDisplacementPass,
  computeHalfResSize,
  stepAdaptiveRenderScale,
} from './screenSpaceDisplacement';
import { SPECIES_CONFIGS } from '../simulation/species';
import { createWaterVolumeBackingMaterial } from './waterVolumeAtmosphere';
import { SuspendedParticleSystem } from './suspendedParticles';
import { SedimentPlumeSystem } from './sedimentPlume';
import { EcologySimulation } from '../simulation/EcologySimulation';
import { EcologicalAgent } from '../agents/agent/EcologicalAgent';
import { Vector3D } from '../space/physical/Vector3D';
import { BoidMorphologyManager } from '../morphology/BoidMorphologyManager';
import { LandscapeEvolutionSystem } from '../landscape/LandscapeEvolutionSystem';
import { LandscapeProjection } from '../landscape/LandscapeProjection';
import { LandscapeDiagnostics, LandscapeState } from '../landscape/types';
import { BiomeSample, createEmptyBiomeSample, sampleBiomeAt } from '../biome/BiomeField4D';
import {
  ErosionCrestSample,
  VolumetricEcologyField,
} from '../space/fields/VolumetricEcologyField';
import {
  InternalWaveSample,
  createEmptyInternalWaveSample,
} from '../space/fields/InternalWaveField';
import {
  GeologicalFormationManager,
  ThermalVentTelemetry,
} from './geologicalFormations';
import { BenthicAndPelagicNoveltiesManager } from './benthicNovelties';
import { TaxonomicOrdersManager } from './taxonomicOrders';
import { AquariumOntology } from '../ontology';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  applyTextureAnisotropy,
  createBrushedMetalTextures,
  createWoodGrainTextures,
} from './surfaceMaps';
import {
  createWaterSurfaceShaderMaterial,
  MAX_WATER_RIPPLES,
} from './waterSurfaceShader';
import { ContactShadowManager } from './contactShadows';
import { configureAquariumShadowPipeline } from './shadowConfiguration';
import { SandMemoryTraceTracker } from './sandTexture';
import {
  MAX_TRAJECTORY_CAPACITY,
  TrajectoryInspector,
} from '../inspection/TrajectoryInspector';
import {
  AgentInteractionGraphSnapshot,
  buildAgentInteractionGraph,
} from '../inspection/InteractionGraph';
import { toroidalDistanceW } from '../space/Metric4D';
import { SliceProjectionMode } from '../space/Projection4D';
import { BioluminescentSparkWakeSystem } from './biolumSparkWakes';
import {
  createVolumetricSunbeams,
  VolumetricSunbeamsHandle,
} from './volumetricGodRays';
import { PhaseShiftEffectsManager } from './phaseShiftEffects';
import { TankCloseUpTourDirector, stepAutoFocusVignette } from './tankTourDirector';
import { SimulationFrameClock } from '../core/clock/SimulationFrameClock';
import { FixedStepAccumulator } from '../core/clock/FixedStepAccumulator';
import { interpolatePositionInto } from './positionInterpolation';
import {
  FieldDiagnosticOverlay,
  FieldOverlayConfig,
} from './fieldDiagnosticOverlay';
import {
  composeFirstPersonCameraQuaternion,
  setFirstPersonCameraPosition,
  FIRST_PERSON_CAMERA_LIMITS,
} from './firstPersonCamera';
import { FloraColliderSelector, createEmptyFloraColliderUniforms } from './analyticColliders';
import {
  FloraRodPool,
  type FloraRodSpec,
  type FloraRodStepInput,
} from '../core/physics/FloraRodSolver';
import {
  FloraAnticsController,
  type FloraAnticPlantInput,
} from '../core/flora/FloraAnticsController';
import {
  FloraBloomEffects,
  type FloraBloomPlantInfo,
} from './floraBloomEffects';
import { InterSpeciesAnticsEngine } from '../core/ecology/InterSpeciesAntics';

interface CircadianKeyframe {
  phase: number;
  ambientColor: number;
  ambientIntensity: number;
  topColor: number;
  topIntensity: number;
  clusterColor: number;
  clusterIntensity: number;
  rayWaterColor: number;
  rayIntensity: number;
  causticStrength: number;
  backColor: number;
}

const CIRCADIAN_KEYFRAMES: CircadianKeyframe[] = [
  {
    phase: 0.05, // Dawn (06:00)
    ambientColor: 0x2e3a52,
    ambientIntensity: 1.5,
    topColor: 0xffe0bc,
    topIntensity: 2.25,
    clusterColor: 0x38bdf8,
    clusterIntensity: 1.8,
    rayWaterColor: 0x38bdf8,
    rayIntensity: 1.0,
    causticStrength: 0.75,
    backColor: 0x0c1926,
  },
  {
    phase: 0.25, // Midday Daylight (12:00)
    ambientColor: 0x2a5c7e,
    ambientIntensity: 1.85,
    topColor: 0xd4f6ff,
    topIntensity: 2.8,
    clusterColor: 0x00ffea,
    clusterIntensity: 2.0,
    rayWaterColor: 0x38bdf8,
    rayIntensity: 1.2,
    causticStrength: 0.88,
    backColor: 0x05131f,
  },
  {
    phase: 0.50, // Golden Sunset (18:00)
    ambientColor: 0x543644,
    ambientIntensity: 1.6,
    topColor: 0xffa454,
    topIntensity: 2.35,
    clusterColor: 0xff77aa,
    clusterIntensity: 2.2,
    rayWaterColor: 0xf97316,
    rayIntensity: 1.25,
    causticStrength: 0.72,
    backColor: 0x1c0d16,
  },
  {
    phase: 0.72, // Bioluminescent Twilight (21:00)
    ambientColor: 0x182e4a,
    ambientIntensity: 1.3,
    topColor: 0x356e94,
    topIntensity: 1.35,
    clusterColor: 0x00ffcc,
    clusterIntensity: 4.2,
    rayWaterColor: 0x06b6d4,
    rayIntensity: 1.35,
    causticStrength: 0.95,
    backColor: 0x040b17,
  },
  {
    phase: 0.88, // Abyssal Midnight (00:00)
    ambientColor: 0x142238,
    ambientIntensity: 1.1,
    topColor: 0x254668,
    topIntensity: 0.95,
    clusterColor: 0xa855f7,
    clusterIntensity: 3.5,
    rayWaterColor: 0x818cf8,
    rayIntensity: 0.75,
    causticStrength: 0.5,
    backColor: 0x020409,
  },
];

export type CameraPreset = 'front' | 'benthic' | 'corner' | 'canopy';

export interface CameraPresetConfig {
  id: CameraPreset;
  name: string;
  description: string;
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
}

export const CAMERA_PRESETS: Record<CameraPreset, CameraPresetConfig> = {
  front: {
    id: 'front',
    name: 'Frontal Showcase',
    description: 'Classic framed desk view with balanced volumetric depth',
    position: new THREE.Vector3(0, 1.8, 26.5),
    lookAt: new THREE.Vector3(0, -0.2, 0),
  },
  benthic: {
    id: 'benthic',
    name: 'Benthic Macro',
    description: 'Low seafloor angle looking up through dancing caustics & god rays',
    position: new THREE.Vector3(-6.5, -4.2, 17.5),
    lookAt: new THREE.Vector3(1.2, -2.8, -1.0),
  },
  corner: {
    id: 'corner',
    name: 'Corner Depth',
    description: 'Angled perspective highlighting the seamless 3-sided enclosure',
    position: new THREE.Vector3(15.5, 3.2, 21.0),
    lookAt: new THREE.Vector3(-2.0, -0.6, -1.5),
  },
  canopy: {
    id: 'canopy',
    name: 'Surface Canopy',
    description: 'Overhead perspective overlooking active surface ripples & plant tops',
    position: new THREE.Vector3(0, 11.5, 17.0),
    lookAt: new THREE.Vector3(0, -1.8, 0),
  },
};

export interface WaterSurfaceRipple {
  x: number;
  z: number;
  radius: number;
  maxRadius: number;
  amplitude: number;
  speed: number;
  decay: number;
}

export interface IdentityBridgeStats {
  matchedCount: number;
  unmatchedBoidCount: number;
  unmatchedAgentCount: number;
  unmatchedBoidIds: string[];
  unmatchedAgentIds: string[];
}

const warnedMissingBoidIds = new Set<string>();
const _cachedAgentsById = new Map<string, EcologicalAgent>();

/**
 * Authoritative, identity-driven bridge propagating EcologicalAgent states into physical Boid4D representations.
 * Explicitly rejects array position and modulo arithmetic in favor of strict organism identifier matching (Task 006A).
 */
export function bridgeEcologicalStateToBoids(
  agents: EcologicalAgent[],
  boids: Boid4D[],
  options?: { logMissing?: boolean }
): IdentityBridgeStats {
  _cachedAgentsById.clear();
  for (let i = 0; i < agents.length; i++) {
    const agent = agents[i];
    _cachedAgentsById.set(agent.id, agent);
  }

  let matchedCount = 0;
  const unmatchedBoidIds: string[] = [];
  const referencedAgentIds = new Set<string>();

  for (let i = 0; i < boids.length; i++) {
    const b = boids[i];
    if (!b.id) {
      b.ecologicalAgentId = undefined;
      continue;
    }

    const linkedAgent = _cachedAgentsById.get(b.id);
    if (!linkedAgent) {
      // Explicit unassociated handling: do NOT perform positional/modulo fallback
      b.ecologicalAgentId = undefined;
      unmatchedBoidIds.push(b.id);
      if (options?.logMissing && !warnedMissingBoidIds.has(b.id)) {
        warnedMissingBoidIds.add(b.id);
        console.warn(`[IdentityBridge] Boid '${b.id}' has no corresponding EcologicalAgent; remaining unassociated.`);
      }
      continue;
    }

    referencedAgentIds.add(linkedAgent.id);
    matchedCount++;

    b.ecologicalAgentId = linkedAgent.id;
    const activeBeh = linkedAgent.behaviour?.currentBehaviour?.type;
    b.behaviourType = activeBeh;
    b.energyLevel = linkedAgent.energy;
    b.hungerDrive = linkedAgent.drives?.get('hunger') ?? 0.3;
    b.fearDrive = linkedAgent.drives?.get('fear') ?? 0.1;

    // Propagate urgent states (fleeing, startled, feeding, resting)
    if (activeBeh === 'flee' || linkedAgent.startleCooldown > 0) {
      b.isBursting = true;
    } else if (activeBeh === 'rest') {
      b.isBursting = false;
    } else if (activeBeh === 'investigate') {
      b.curiosityTimer = Math.max(b.curiosityTimer || 0, 1.5);
    }
  }

  const unmatchedAgentIds: string[] = [];
  for (const agent of agents) {
    if (!referencedAgentIds.has(agent.id)) {
      unmatchedAgentIds.push(agent.id);
    }
  }

  return {
    matchedCount,
    unmatchedBoidCount: unmatchedBoidIds.length,
    unmatchedAgentCount: unmatchedAgentIds.length,
    unmatchedBoidIds,
    unmatchedAgentIds,
  };
}

export class AquariumSceneManager {
  public container: HTMLElement;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public renderer: THREE.WebGLRenderer;

  public boidSim: BoidSimulation4D;
  public floraSim: ProceduralFloraSimulation;
  public ecologySim?: EcologySimulation;

  // Circadian Day-Night Cycle
  public dayNightCycle: DayNightCycleConfig = {
    enabled: true,
    periodSeconds: 60.0, // 60 seconds per complete cycle
    currentPhase: 0.25, // Start at midday
  };
  public waterAtmosphereMat!: THREE.ShaderMaterial;
  public backdropOpacity: number = 0.82;
  private backMat?: THREE.MeshBasicMaterial;
  private tmpColorB = new THREE.Color();
  private circadianAmbientColor = new THREE.Color(0x2a5c7e);
  private circadianAmbientIntensity: number = 1.4;
  private circadianTopColor = new THREE.Color(0xd4f6ff);
  private circadianTopIntensity: number = 2.2;
  private circadianRayColor = new THREE.Color(0x38bdf8);
  private circadianRayIntensity: number = 1.2;
  private circadianBackColor = new THREE.Color(0x05131f);
  private currentBiomeSample: BiomeSample = createEmptyBiomeSample();
  private tmpBiomeFlow: Vector3D = new Vector3D(0, 0, 0);
  private tmpWeatherBoidFlow = { x: 0, y: 0, z: 0 };
  private tmpBiomeColor: THREE.Color = new THREE.Color();
  private tmpBenthicAnchor = { x: 0, y: 0, z: 0 };
  private readonly floraColliderSelector = new FloraColliderSelector();
  private readonly floraRodPool = new FloraRodPool();
  private readonly tmpRodColliders = createEmptyFloraColliderUniforms();
  private readonly tmpRodSpec: FloraRodSpec = {
    rootX: 0,
    rootY: 0,
    rootZ: 0,
    minY: 0,
    maxY: 1,
    swayStrength: 0.35,
    growthScale: 1.0,
  };
  private readonly tmpRodStepInput: FloraRodStepInput = {
    dt: 0,
    elapsedTime: 0,
    flowX: 0,
    flowY: 0,
    flowZ: 0,
    turbulence: 0,
    internalWaveTime: 0,
    colliderCount: 0,
  };
  private readonly floraAntics = new FloraAnticsController(7331);
  private readonly interSpeciesAntics = new InterSpeciesAnticsEngine(9001);
  private floraBloomEffects?: FloraBloomEffects;
  private readonly tmpAnticInputs: FloraAnticPlantInput[] = [];
  private readonly tmpBloomInfos: FloraBloomPlantInfo[] = [];
  private readonly lastVolcanoShock = { x: 0, y: 0, z: 0, strength: 0 };

  // Dynamic Underwater Weather System
  public weatherSystem: UnderwaterWeatherSystem = new UnderwaterWeatherSystem('calm', true);
  private rainRippleAccumulator: number = 0;
  private weatherSiltAccumulator: number = 0;

  // 2.5D optical parallax offset
  private targetCameraOffset: THREE.Vector2 = new THREE.Vector2(0, 0);

  // Camera Viewport Presets
  public activeCameraPreset: CameraPreset = 'front';
  public onCameraPresetChange?: (preset: CameraPreset) => void;

  // Interactive Water Surface Ripples
  private activeSurfaceRipples: WaterSurfaceRipple[] = [];
  private waterSurfaceMat?: ReturnType<typeof createWaterSurfaceShaderMaterial>;
  private bubbleRippleCooldown: number = 0.25;
  private fishBreachRippleCooldown: number = 0.5;

  // Scene elements
  public coralObjects!: CoralSceneObjects;
  private fishMesh!: THREE.InstancedMesh;
  private fireflySystem!: FireflyMeshSystem;
  private fishMaterial!: THREE.ShaderMaterial;
  private floraTexture!: THREE.CanvasTexture;
  private frontGlassMesh!: THREE.Mesh;
  private frontGlassUniforms?: {
    uGlassTime: { value: number };
    uDeskLampGlow: { value: number };
    uGlassLightColor: { value: THREE.Color };
  };
  private waterSurfaceMesh!: THREE.Mesh;
  private foodMeshGroup: THREE.Group = new THREE.Group();
  private ownedGlassGeos: THREE.BufferGeometry[] = [];
  private ownedGlassMats: THREE.Material[] = [];

  // Dynamic Lighting System & Volumetric Light Scattering
  private ambientLight!: THREE.AmbientLight;
  private topAquariumLight!: THREE.DirectionalLight;
  private deskLampLight!: THREE.SpotLight;
  private deskLampBulbMat!: THREE.MeshBasicMaterial;
  private deskLampBeamMesh?: THREE.Mesh;
  private boidClusterLight!: THREE.PointLight;
  private substrateFillLight!: THREE.DirectionalLight;
  private volumetricGodRaysMesh!: THREE.Mesh;
  private godRaysMaterial!: THREE.ShaderMaterial;
  private causticsProjectorMat!: THREE.ShaderMaterial;
  private deskMesh!: THREE.Mesh;

  // Animation & state
  private clock: THREE.Clock = new THREE.Clock();
  private animFrameId: number = 0;
  private isDestroyed: boolean = false;
  private isTabHidden: boolean = typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false;
  private readonly simulationFrameClock = new SimulationFrameClock();
  private readonly aquariumStepAccumulator = new FixedStepAccumulator(1 / 60, 16);
  private weatherSimulationTime = 0;
  private boidRenderPrevious = new WeakMap<Boid4D, Float32Array>();
  private boidRenderOrientation = new WeakMap<Boid4D, THREE.Quaternion>();
  private boidInterpolationAlpha = 1;
  private wasSimulationPaused = false;
  private ecologyDisturbanceStrength: number = 0;
  private currentPreset: LightingPreset = 'daylight';
  private deskLampEnabled: boolean = true;
  public currentFps: number = 60;
  private frameCount: number = 0;
  private totalRenderFrames: number = 0;
  private lastSandRefitFrame: number = -100;
  private lastFpsTime: number = performance.now();

  public get elapsedSimulationTime(): number {
    return this.simulationFrameClock.elapsedTime;
  }

  public setEcologyDisturbance(strength: number): void {
    this.ecologyDisturbanceStrength = Number.isFinite(strength)
      ? Math.max(0, Math.min(1, strength))
      : 0;
  }

  private readonly onVisibilityChange = () => {
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    this.isTabHidden = hidden;
    // Discard accumulated background-tab delta so returning to focus never triggers catch-up spikes
    this.clock.getDelta();
    this.frameCount = 0;
    this.lastFpsTime = performance.now();

    if (hidden) {
      this.ecologySim?.observer.recordBlur();
    } else {
      this.ecologySim?.observer.recordFocus();
      this.ecologySim?.clock.resetWallAnchor();
    }
  };

  // Organism Inspection & Cinematic Camera Modes
  public isZenTour: boolean = false;
  public isPassiveMode: boolean = false;
  public autoFocusVignette: number = 0;
  private passiveBlend: number = 0;
  private tourDirector: TankCloseUpTourDirector = new TankCloseUpTourDirector();
  private tourCamOut: THREE.Vector3 = new THREE.Vector3();
  private tourLookOut: THREE.Vector3 = new THREE.Vector3();
  private passiveEddyCooldown: number = 16.0;
  public trackedOrganism: InspectedOrganism | null = null;
  public isTrackingCamera: boolean = true;
  public isFirstPersonCamera: boolean = false;
  private firstPersonTargetYaw = 0;
  private firstPersonTargetPitch = 0;
  private firstPersonYaw = 0;
  private firstPersonPitch = 0;
  private firstPersonRenderTransformValid = false;
  private firstPersonRenderPosition = new THREE.Vector3();
  private firstPersonRenderOrientation = new THREE.Quaternion();
  private firstPersonRenderScale = 1;
  private firstPersonCameraPosition = new THREE.Vector3();
  private firstPersonCameraQuaternion = new THREE.Quaternion();
  private firstPersonTransitionStartPosition = new THREE.Vector3();
  private firstPersonTransitionStartOrientation = new THREE.Quaternion();
  private firstPersonTransitionDirection = new THREE.Vector3();
  private firstPersonTransitionBlend = 1;
  public onOrganismSelect?: (organism: InspectedOrganism | null) => void;
  private currentLookAt: THREE.Vector3 = new THREE.Vector3(0, -0.2, 0);
  private targetLookAt: THREE.Vector3 = new THREE.Vector3(0, -0.2, 0);

  // Screen Space Displacement (SSD) Post-Processing Pipeline
  public ssdPass!: ScreenSpaceDisplacementPass;
  private tmpSchoolVec: THREE.Vector3 = new THREE.Vector3();
  private schoolScreenUv: THREE.Vector2 = new THREE.Vector2(0.5, 0.5);
  private tmpBubbleVec: THREE.Vector3 = new THREE.Vector3();
  private bubbleScreenUv: THREE.Vector2 = new THREE.Vector2(0.3, 0.2);

  // Temporary vectors for matrix computation (reused to eliminate per-frame GC allocations)
  private dummyObj: THREE.Object3D = new THREE.Object3D();
  private targetQuat: THREE.Quaternion = new THREE.Quaternion();
  private tmpHeading: THREE.Vector3 = new THREE.Vector3();
  private xAxis: THREE.Vector3 = new THREE.Vector3(1, 0, 0);
  private tmpBankQuat: THREE.Quaternion = new THREE.Quaternion();
  private upVec: THREE.Vector3 = new THREE.Vector3(0, 1, 0);
  private tmpRight: THREE.Vector3 = new THREE.Vector3();
  private tmpLookUp: THREE.Vector3 = new THREE.Vector3();
  private tmpAltUp: THREE.Vector3 = new THREE.Vector3(0, 0, 1);
  private tmpRotMat: THREE.Matrix4 = new THREE.Matrix4();

  // Instanced buffer attributes for GPU fish shader (packed to stay <= 15 WebGL slots)
  private attrBoidState!: THREE.InstancedBufferAttribute; // vec4: projectionCue, temporalAlpha, speciesIndex, bioluminescence

  // Pre-allocated diagnostic proximity pair overlay (zero-GC)
  private diagnosticPrimaryRing!: THREE.Mesh;
  private diagnosticPartnerRing!: THREE.Mesh;
  private diagnosticConnectorLine!: THREE.Line;
  private diagnosticLinePositions: Float32Array = new Float32Array(6);
  private diagnosticPairIds: { idA: string; idB: string } | null = null;

  // Bounded trajectory inspector & pre-allocated 3D trail ribbon (Sprint M2.2, zero-GC)
  public readonly trajectoryInspector: TrajectoryInspector = new TrajectoryInspector();
  public showTrajectoryTrail: boolean = true;
  private trajectoryLine!: THREE.Line;
  private trajectoryLinePositions: Float32Array = new Float32Array(MAX_TRAJECTORY_CAPACITY * 3);

  // Pre-allocated 3D perception & ecological link overlay for tracked organism (Sprint M2.3, zero-GC)
  public showPerceptionLinks: boolean = true;
  private static readonly MAX_PERCEPTION_LINKS = 24;
  private perceptionLinksLine!: THREE.LineSegments;
  private perceptionLinkPositions: Float32Array = new Float32Array(24 * 2 * 3);
  private perceptionLinkColors: Float32Array = new Float32Array(24 * 2 * 3);
  private perceptionLinkLastEvalTime: number = -1;
  private perceptionLinkLastAgentId: string | null = null;

  // Toggleable 3D spatial field diagnostic slice overlay (Sprint M2.4, zero disabled overhead)
  private fieldOverlay!: FieldDiagnosticOverlay;

  // Procedural Morphological & Posture Manager (Task 005 + Option 3)
  public morphologyManager: BoidMorphologyManager = new BoidMorphologyManager(1000);
  private attrMorphology!: THREE.InstancedBufferAttribute;
  private attrSignature!: THREE.InstancedBufferAttribute;
  private attrPosture!: THREE.InstancedBufferAttribute;
  private attrWavePhase!: THREE.InstancedBufferAttribute;
  private attrBauplan!: THREE.InstancedBufferAttribute;
  private attrGielis!: THREE.InstancedBufferAttribute;
  private attrEidonomy!: THREE.InstancedBufferAttribute;
  private attrPigment!: THREE.InstancedBufferAttribute;

  // Cached food flake geometry, material, and zero-allocation object pool
  private foodGeo: THREE.DodecahedronGeometry = new THREE.DodecahedronGeometry(0.22, 1);
  private foodMat: THREE.MeshStandardMaterial = new THREE.MeshStandardMaterial({
    color: 0xd97706, // Amber gold food flake
    roughness: 0.8,
    metalness: 0.1,
  });
  private foodMeshPool: THREE.Mesh[] = [];
  private readonly maxFoodPellets: number = 32;

  // Micro-fauna simulation and 3D procedural rig renderer
  public microFaunaSim: MicroFaunaSimulation;
  public microFaunaRenderer: MicroFaunaRenderer;

  // Environmental World Systems (Program Increment v0.0.1 - Task 003)
  public particleSystem!: SuspendedParticleSystem;
  public sedimentSystem!: SedimentPlumeSystem;
  private volumetricSunbeams?: VolumetricSunbeamsHandle;
  private sparkWakeSystem?: BioluminescentSparkWakeSystem;
  private phaseShiftEffects?: PhaseShiftEffectsManager;
  private sandMemoryTracker: SandMemoryTraceTracker = new SandMemoryTraceTracker();
  private processedAcousticEventIds: Set<string> = new Set();

  // Dynamic 4D Landscape Evolution System (Program Increment v0.0.2 - Task 007)
  public landscapeSim: LandscapeEvolutionSystem;
  public landscapeProjection: LandscapeProjection;

  // Coupled 3D Bio-Geomorphological Volumetric Ecology Field (Option 3)
  public volumetricField!: VolumetricEcologyField;
  private volumeTexture3D!: THREE.Data3DTexture;
  private columnTexture2D!: THREE.DataTexture;
  private tmpWaterTopColor: THREE.Color = new THREE.Color(0x145874);
  private tmpWaterDeepColor: THREE.Color = new THREE.Color(0x031424);
  private deskLampColor: THREE.Color = new THREE.Color(0xffecd0);
  private erosionCrestPool: ErosionCrestSample[] = Array.from({ length: 8 }, () => ({
    x: 0,
    y: -6.5,
    z: 0,
    flowX: 0,
    flowZ: 0,
    shear: 0,
  }));
  private erosionEmitAccumulator: number = 0;
  private volumetricAccumDt: number = 0;
  private lastLandscapeSyncW: number = -999999;
  private landscapeSyncFrameCounter: number = 0;

  // Geological formations & hydrothermal vents (Option 3)
  public geologicalFormations!: GeologicalFormationManager;
  private magmaBloomPass: UnrealBloomPass | null = null;
  private environmentRenderTarget: THREE.WebGLRenderTarget | null = null;
  private ownedSurfaceTextures: THREE.Texture[] = [];
  private ownedEnvironmentGeos: THREE.BufferGeometry[] = [];
  private ownedEnvironmentMats: THREE.Material[] = [];
  private ventTelemetryPool: ThermalVentTelemetry[] = [
    {
      id: 'THERMAL_VENT_BLACK_01',
      kind: 'black_smoker',
      x: 4.75,
      y: -3.55,
      z: -2.75,
      intensity: 0.85,
      heat: 0.85,
      updraftVy: 1.55,
      plumeRadius: 1.85,
      glowColor: [1.0, 0.38, 0.08],
    },
    {
      id: 'THERMAL_VENT_WHITE_01',
      kind: 'white_smoker',
      x: -5.8,
      y: -4.5,
      z: -4.0,
      intensity: 0.4,
      heat: 0.4,
      updraftVy: 1.15,
      plumeRadius: 1.35,
      glowColor: [0.22, 0.84, 0.95],
    },
  ];
  private ventEmitAccumulator: number = 0;
  private tmpVolcanoOrigin = { x: 4.75, y: -3.5, z: -2.75 };

  // Low-cost biodiversity & optical novelties (tube worms, garden eels, comb jellies, Chrono-Lens, bubble rings)
  public noveltiesManager!: BenthicAndPelagicNoveltiesManager;
  public ordersManager!: TaxonomicOrdersManager;
  public contactShadowManager!: ContactShadowManager;
  private raindropCooldown: number = 1.8;
  private vortexAudioCooldown: number = 0;
  private readonly interactionRaycaster: THREE.Raycaster = new THREE.Raycaster();
  private readonly interactionPlane: THREE.Plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly interactionTarget: THREE.Vector3 = new THREE.Vector3();
  private readonly interactionNdc: THREE.Vector2 = new THREE.Vector2();
  private readonly raycastTmpPt: THREE.Vector3 = new THREE.Vector3();
  private readonly resolveLocalChronoW = (x: number, y: number, z: number): number =>
    this.boidSim.evaluateLocalTimeW(x, y, z, 100.0);
  private readonly isSoftwareGl: boolean = false;
  private readonly baseRoomBgColor: THREE.Color = new THREE.Color(0x070b12);
  private readonly tmpBenthicFlow: THREE.Vector3 = new THREE.Vector3();
  private readonly benthicIwSample: InternalWaveSample = createEmptyInternalWaveSample();

  constructor(
    container: HTMLElement,
    boidSim: BoidSimulation4D,
    floraSim: ProceduralFloraSimulation,
    ecologySim?: EcologySimulation
  ) {
    this.container = container;
    this.boidSim = boidSim;
    this.floraSim = floraSim;
    this.ecologySim = ecologySim;

    // 1. Scene & Renderer
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b12);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    // 2. Camera setup for 2.5D desk perspective
    // Positioned slightly above desk level looking at the aquarium with beautiful depth
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 150);
    this.camera.position.set(0, 1.8, 26.5);
    this.camera.lookAt(0, -0.2, 0);

    let softwareGl = false;
    if (typeof document !== 'undefined') {
      try {
        const probeCanvas = document.createElement('canvas');
        const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
        if (probeGl) {
          const glRenderer = String(probeGl.getParameter(probeGl.RENDERER) || '');
          softwareGl = /swiftshader|llvmpipe|software/i.test(glRenderer);
        }
      } catch {
        softwareGl = false;
      }
    }
    this.isSoftwareGl = softwareGl;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !softwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setSize(width, height);
    const pixelRatio = softwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.25);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    // Initialize Screen Space Displacement Pass
    this.ssdPass = new ScreenSpaceDisplacementPass(width, height, pixelRatio);

    // Subtle high-threshold HDR bloom pass (0.96) so only hot magma fissures softly glow without blowing out fish
    if (!softwareGl) {
      const bloomSize = computeHalfResSize(
        Math.max(1, Math.round(width * pixelRatio)),
        Math.max(1, Math.round(height * pixelRatio))
      );
      this.magmaBloomPass = new UnrealBloomPass(
        new THREE.Vector2(bloomSize.width, bloomSize.height),
        0.26,
        0.42,
        0.96
      );
      this.magmaBloomPass.renderToScreen = false;
      this.magmaBloomPass.materialHighPassFilter.fragmentShader = /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec3 defaultColor;
        uniform float defaultOpacity;
        uniform float luminosityThreshold;
        uniform float smoothWidth;
        varying vec2 vUv;

        void main() {
          vec4 texel = texture2D(tDiffuse, vUv);
          vec3 safeRgb = vec3(
            (texel.r >= 0.0 && texel.r <= 32.0) ? texel.r : 0.0,
            (texel.g >= 0.0 && texel.g <= 32.0) ? texel.g : 0.0,
            (texel.b >= 0.0 && texel.b <= 32.0) ? texel.b : 0.0
          );
          float v = dot(safeRgb, vec3(0.299, 0.587, 0.114));
          vec4 outputColor = vec4(defaultColor.rgb, defaultOpacity);
          float alpha = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, v);
          gl_FragColor = mix(outputColor, vec4(safeRgb, texel.a), alpha);
        }
      `;
      this.magmaBloomPass.materialHighPassFilter.needsUpdate = true;
    }

    // Subtle physical IBL reflections via PMREM RoomEnvironment so tangent-space normal maps & metals catch grazing speculars
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    pmremGenerator.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    this.environmentRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.environmentRenderTarget.texture;
    this.scene.environmentIntensity = 0.22;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // 3. Build scene components
    this.initDeskAndEnvironment();
    this.initAquariumGlass();
    this.coralObjects = createCoralReef(this.scene);
    this.floraBloomEffects = new FloraBloomEffects(this.scene);

    // Apply max GPU anisotropy across floor, reef, flora, and desk normal/albedo maps
    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const sandMat = this.coralObjects.sandMesh?.material as THREE.MeshStandardMaterial | undefined;
    applyTextureAnisotropy(
      [
        this.coralObjects.rockTexture,
        this.coralObjects.rockNormalTexture,
        this.coralObjects.rockRoughnessTexture,
        this.coralObjects.coralNormalTexture,
        sandMat?.map,
        sandMat?.normalMap,
        sandMat?.roughnessMap,
        this.floraTexture,
        ...(this.coralObjects.seaweedEcosystem?.getMicroTextures() ?? []),
        ...this.ownedSurfaceTextures,
      ],
      maxAnisotropy
    );

    // Initialize Dynamic 4D Landscape Evolution System (Task 007 & Task 007A)
    this.landscapeSim = new LandscapeEvolutionSystem(1337);
    this.landscapeProjection = new LandscapeProjection(this.landscapeSim);

    // Initialize Procedural 4D Geological Formations (Volcano, Vents, Arch, Cavern, Basalt, Brine, Crystal)
    this.geologicalFormations = new GeologicalFormationManager(
      this.scene,
      this.coralObjects.rockTexture,
      this.coralObjects.rockBumpTexture,
      this.coralObjects.benthicCausticUniforms,
      this.coralObjects.rockNormalTexture,
      this.coralObjects.rockRoughnessTexture,
      this.renderer,
      this.isSoftwareGl
    );
    this.geologicalFormations.getActiveVents(this.ventTelemetryPool);
    const combinedExtraObstacles = [
      ...this.geologicalFormations.getObstacleHulls(),
      ...(this.coralObjects?.coralEcosystem ? this.coralObjects.coralEcosystem.getObstacleHulls() : []),
      this.centralReefObstacle,
    ];
    this.boidSim.setGeologicalFeatures(
      combinedExtraObstacles,
      this.geologicalFormations.getArchPortals(),
      this.geologicalFormations.getShelterZones(),
      this.ventTelemetryPool
    );
    if (this.coralObjects.plantLifecycleSim) {
      this.coralObjects.plantLifecycleSim.colonizationExclusionZones = [
        ...this.geologicalFormations.getExclusionZones(),
        ...(this.coralObjects.coralEcosystem?.getExclusionZones() ?? []),
        ...(this.coralObjects.seaweedEcosystem?.getExclusionZones() ?? []),
      ];
    }

    // Initialize Coupled 3D Bio-Geomorphological Volumetric Field & GPU Textures (Option 3)
    this.volumetricField = new VolumetricEcologyField([
      ...this.boidSim.obstacles,
      ...this.geologicalFormations.getPersistentObstacleHulls(),
    ]);
    this.landscapeProjection.attachVolumetricField(this.volumetricField);

    this.volumeTexture3D = new THREE.Data3DTexture(
      this.volumetricField.volumeBytes,
      this.volumetricField.nx,
      this.volumetricField.ny,
      this.volumetricField.nz
    );
    this.volumeTexture3D.format = THREE.RGBAFormat;
    this.volumeTexture3D.type = THREE.UnsignedByteType;
    this.volumeTexture3D.minFilter = THREE.LinearFilter;
    this.volumeTexture3D.magFilter = THREE.LinearFilter;
    this.volumeTexture3D.wrapS = THREE.ClampToEdgeWrapping;
    this.volumeTexture3D.wrapT = THREE.ClampToEdgeWrapping;
    this.volumeTexture3D.wrapR = THREE.ClampToEdgeWrapping;
    this.volumeTexture3D.generateMipmaps = false;
    this.volumeTexture3D.needsUpdate = true;

    this.columnTexture2D = new THREE.DataTexture(
      this.volumetricField.columnBytes,
      this.volumetricField.nx,
      this.volumetricField.nz,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.columnTexture2D.minFilter = THREE.LinearFilter;
    this.columnTexture2D.magFilter = THREE.LinearFilter;
    this.columnTexture2D.wrapS = THREE.ClampToEdgeWrapping;
    this.columnTexture2D.wrapT = THREE.ClampToEdgeWrapping;
    this.columnTexture2D.generateMipmaps = false;
    this.columnTexture2D.needsUpdate = true;

    if (this.coralObjects) {
      if (this.coralObjects.benthicCausticUniforms?.uColumnFieldTex) {
        this.coralObjects.benthicCausticUniforms.uColumnFieldTex.value = this.columnTexture2D;
      }
      if (this.coralObjects.plantMaterials) {
        for (let i = 0; i < this.coralObjects.plantMaterials.length; i++) {
          const pm = this.coralObjects.plantMaterials[i];
          if (pm.uniforms.uColumnFieldTex) {
            pm.uniforms.uColumnFieldTex.value = this.columnTexture2D;
          }
        }
      }
      if (this.coralObjects.sandMesh) {
        this.landscapeProjection.projectOntoMesh(this.coralObjects.sandMesh);
        this.clampSandToTankInterior(this.coralObjects.sandMesh);
      }
      if (this.coralObjects.rockMap) {
        this.landscapeProjection.projectRocks(this.coralObjects.rockMap);
      }
      if (this.coralObjects.reefMap) {
        this.landscapeProjection.projectReefStructures(this.coralObjects.reefMap);
      }
      this.syncBoidObstaclesFromScene();
      if (this.coralObjects.plantLifecycleSim?.plants) {
        this.landscapeProjection.projectFloraAnchors(this.coralObjects.plantLifecycleSim.plants);
      }
      if (this.coralObjects.tubeSponges) {
        this.landscapeProjection.projectTubeSponges(this.coralObjects.tubeSponges);
      }
      if (this.coralObjects.anemoneEcosystem) {
        this.coralObjects.anemoneEcosystem.update(
          0,
          0,
          this.landscapeProjection,
          this.coralObjects.reefMap,
          this.coralObjects.rockMap,
          this.boidSim
        );
      }
      if (this.coralObjects.coralEcosystem) {
        this.coralObjects.coralEcosystem.update(
          0,
          0,
          this.landscapeProjection,
          this.boidSim,
          0.2,
          this.resolveLocalChronoW
        );
      }
      if (this.coralObjects.seaweedEcosystem) {
        this.coralObjects.seaweedEcosystem.update(
          0,
          0,
          this.landscapeProjection,
          this.boidSim,
          0.2,
          this.resolveLocalChronoW
        );
      }
    }

    this.initFishInstancing();
    this.initFireflyInstancing();
    this.initDynamicLighting();
    this.initVolumetricScattering();

    // Initialize Environmental World Systems
    this.particleSystem = new SuspendedParticleSystem(this.scene, 520);
    this.sedimentSystem = new SedimentPlumeSystem(this.scene, 140);
    this.sparkWakeSystem = new BioluminescentSparkWakeSystem(this.scene, 220);
    this.phaseShiftEffects = new PhaseShiftEffectsManager(this.scene);

    // Initialize micro-fauna system (crabs, snails, ghost shrimp, hydromedusae)
    this.microFaunaSim = new MicroFaunaSimulation(this.boidSim, this.floraSim);
    this.microFaunaSim.surfaceHeightResolver = (x, z, sandY) =>
      this.geologicalFormations.getSurfaceElevationOverride(x, z, sandY);
    this.microFaunaSim.onSpawnBubble = (x, y, z) => {
      this.spawnMicroBubblesAt(x, y, z);
    };
    this.microFaunaSim.onCleanerStationEvent = (x, y, z) => {
      this.sparkWakeSystem?.emitBurst(x, y, z, 7, 2, 0.55);
    };
    this.microFaunaSim.onSedimentPuff = (x, z, strength = 0.35) => {
      this.sedimentSystem?.spawnPuff(x, z, strength);
    };
    this.boidSim.deskLampState.active = this.deskLampEnabled;
    this.microFaunaSim.deskLampState.active = this.deskLampEnabled;
    this.microFaunaRenderer = new MicroFaunaRenderer(this.scene, this.microFaunaSim);
    if (this.coralObjects.sandMesh) {
      this.microFaunaRenderer.registerWalkableSurface(this.coralObjects.sandMesh);
    }
    // Only curated, low travertine stone bodies are eligible rock footholds.
    // Decorative geological meshes, rims and animated mineral pools remain
    // excluded; their visual presence is not evidence of load-bearing support.
    for (const surface of this.geologicalFormations.getCrabWalkableSurfaces()) {
      this.microFaunaRenderer.registerWalkableSurface(surface);
    }
    this.noveltiesManager = new BenthicAndPelagicNoveltiesManager(this.scene, this.landscapeProjection);
    this.boidSim.onBubbleRingPlay = (x, y, z, idx) => {
      this.noveltiesManager?.triggerRingPlayImpulse(idx);
      this.sparkWakeSystem?.emitBurst(x, y, z, 8, 2, 0.85);
      this.spawnMicroBubblesAt(x, y, z);
    };
    const seahorseAnchors = this.coralObjects?.seaweedEcosystem?.clumps
      ?.slice(0, 6)
      .map((c) => ({ x: c.spec.anchorX, z: c.spec.anchorZ }));
    this.ordersManager = new TaxonomicOrdersManager(
      this.scene,
      this.landscapeProjection,
      seahorseAnchors
    );
    this.contactShadowManager = new ContactShadowManager(this.scene);

    // Initialize food mesh pool
    for (let i = 0; i < this.maxFoodPellets; i++) {
      const pMesh = new THREE.Mesh(this.foodGeo, this.foodMat);
      pMesh.visible = false;
      this.foodMeshPool.push(pMesh);
      this.foodMeshGroup.add(pMesh);
    }
    this.scene.add(this.foodMeshGroup);

    // 4. Hook food eaten event to audio and micro-bubble generation
    this.boidSim.onFoodEaten = (x: number, y: number, z: number) => {
      aquariumAudio.playNibble();
      this.spawnMicroBubblesAt(x, y, z);
    };

    // 5. Event listeners for 2.5D optical parallax, resize, and tab visibility gating
    window.addEventListener('resize', this.onResize);
    window.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.onFirstPersonPointerLeave);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }

    // 6. Start render loop
    this.render = this.render.bind(this);
    this.render();
  }

  private initDeskAndEnvironment() {
    // 1. Warm walnut wood grain desk surface with procedural tangent-space normal & roughness relief
    const walnutWood = createWoodGrainTextures('walnut_desk', 256);
    walnutWood.map.repeat.set(3, 3);
    walnutWood.normalMap.repeat.set(3, 3);
    walnutWood.roughnessMap.repeat.set(3, 3);
    this.ownedSurfaceTextures.push(
      walnutWood.map,
      walnutWood.normalMap,
      walnutWood.roughnessMap,
      walnutWood.bumpMap
    );

    const deskMat = new THREE.MeshStandardMaterial({
      color: 0xd4a98a, // Warm walnut multiplier over procedural wood grain albedo
      map: walnutWood.map,
      normalMap: walnutWood.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: walnutWood.roughnessMap,
      roughness: 0.62,
      metalness: 0.06,
      emissive: 0x120a05,
      emissiveIntensity: 0.35,
    });
    this.deskMesh = new THREE.Group() as unknown as THREE.Mesh;
    this.ownedEnvironmentMats.push(deskMat);

    // Left desk wing (hosts the brass desk lamp)
    const leftDeskGeo = new THREE.BoxGeometry(9.8, 1.8, 28);
    const leftDesk = new THREE.Mesh(leftDeskGeo, deskMat);
    leftDesk.position.set(-19.1, -7.9, 0);
    leftDesk.receiveShadow = true;
    this.deskMesh.add(leftDesk);

    // Right desk wing (hosts the vintage marine biology books)
    const rightDeskGeo = new THREE.BoxGeometry(9.8, 1.8, 28);
    const rightDesk = new THREE.Mesh(rightDeskGeo, deskMat);
    rightDesk.position.set(19.1, -7.9, 0);
    rightDesk.receiveShadow = true;
    this.deskMesh.add(rightDesk);

    // Front desk ledge
    const frontDeskGeo = new THREE.BoxGeometry(28.4, 1.8, 7.8);
    const frontDesk = new THREE.Mesh(frontDeskGeo, deskMat);
    frontDesk.position.set(0, -7.9, 10.1);
    frontDesk.receiveShadow = true;
    this.deskMesh.add(frontDesk);

    // Rear desk ledge
    const rearDeskGeo = new THREE.BoxGeometry(28.4, 1.8, 7.8);
    const rearDesk = new THREE.Mesh(rearDeskGeo, deskMat);
    rearDesk.position.set(0, -7.9, -10.1);
    rearDesk.receiveShadow = true;
    this.deskMesh.add(rearDesk);

    // Recessed tank support base safely underneath the deepest seabed dunes (y = -8.10)
    const underTankGeo = new THREE.BoxGeometry(28.4, 1.0, 12.4);
    const underTankBase = new THREE.Mesh(underTankGeo, deskMat);
    underTankBase.position.set(0, -8.6, 0);
    underTankBase.receiveShadow = true;
    this.deskMesh.add(underTankBase);

    this.ownedEnvironmentGeos.push(leftDeskGeo, rightDeskGeo, frontDeskGeo, rearDeskGeo, underTankGeo);
    this.scene.add(this.deskMesh);

    // 2. Desk Lamp structure positioned comfortably outside the tank on the left desk surface
    // (Tank left glass is at X = -14.2; base is set back at X = -19.2, Z = 1.8)
    const lampGroup = new THREE.Group();
    lampGroup.position.set(-19.2, -6.8, 1.8);

    // Lamp base
    const baseGeo = new THREE.CylinderGeometry(1.5, 1.7, 0.4, 24);
    const brassMaps = createBrushedMetalTextures(256);
    this.ownedSurfaceTextures.push(brassMaps.normalMap, brassMaps.roughnessMap);
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc8a463, // Brushed warm brass
      metalness: 0.85,
      roughness: 0.34,
      roughnessMap: brassMaps.roughnessMap,
      normalMap: brassMaps.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      side: THREE.DoubleSide,
    });
    const baseMesh = new THREE.Mesh(baseGeo, brassMat);
    lampGroup.add(baseMesh);

    // Articulated lamp neck / stem (gentle tilt, staying well clear of tank)
    const stemGeo = new THREE.CylinderGeometry(0.13, 0.13, 10.0, 12);
    const stemMesh = new THREE.Mesh(stemGeo, brassMat);
    stemMesh.position.set(0.3, 4.9, 0);
    stemMesh.rotation.z = -0.06;
    lampGroup.add(stemMesh);

    // Swivel knuckle joint at the top of the neck
    const jointGeo = new THREE.SphereGeometry(0.34, 16, 16);
    const jointMesh = new THREE.Mesh(jointGeo, brassMat);
    jointMesh.position.set(0.68, 9.85, 0);
    lampGroup.add(jointMesh);

    // Angled arm connecting knuckle joint to the lamp head socket
    const armGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.95, 12);
    const armMesh = new THREE.Mesh(armGeo, brassMat);
    armMesh.position.set(1.02, 9.72, -0.08);
    armMesh.rotation.z = -Math.PI * 0.32;
    armMesh.rotation.y = 0.18;
    lampGroup.add(armMesh);

    // Lamp Head Group:
    // Anchored at socket (1.35, 9.6, -0.15) -> world position (-17.85, 2.8, 1.65)
    // Perfectly positioned outside the aquarium glass with wide diffuse aim
    const lampHeadGroup = new THREE.Group();
    lampHeadGroup.position.set(1.35, 9.6, -0.15);
    // Local target inside lampGroup (corresponds to world position -6.0, -1.5, 0.5)
    lampHeadGroup.lookAt(new THREE.Vector3(13.2, 5.3, -1.3));

    // Socket collar (attaches shade to the lamp arm)
    const socketGeo = new THREE.CylinderGeometry(0.38, 0.44, 0.5, 20);
    socketGeo.rotateX(Math.PI * 0.5);
    socketGeo.translate(0, 0, -0.12);
    const socketMesh = new THREE.Mesh(socketGeo, brassMat);
    lampHeadGroup.add(socketMesh);

    // Conical Lamp Shade:
    // Narrow apex at socket (z=0, radius 0.44), smoothly widening to flared opening (z=1.8, radius 1.45)
    // Shade rim ends at world X ≈ -16.18, leaving a clear gap of ~2.0 units from the aquarium glass!
    const shadeGeo = new THREE.CylinderGeometry(0.44, 1.45, 1.8, 28, 1, true);
    shadeGeo.rotateX(-Math.PI * 0.5);
    shadeGeo.translate(0, 0, 0.9);
    const shadeMesh = new THREE.Mesh(shadeGeo, brassMat);
    lampHeadGroup.add(shadeMesh);

    // Frosted lens diffuser at the rim of the shade (softens and diffuses outgoing light)
    const diffuserGeo = new THREE.CircleGeometry(1.4, 24);
    const diffuserMat = new THREE.MeshBasicMaterial({
      color: 0xfff4dc,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    const diffuserMesh = new THREE.Mesh(diffuserGeo, diffuserMat);
    diffuserMesh.position.set(0, 0, 1.78);
    lampHeadGroup.add(diffuserMesh);

    // Glowing warm bulb positioned inside the shade near the socket
    const bulbGeo = new THREE.SphereGeometry(0.32, 16, 16);
    this.deskLampBulbMat = new THREE.MeshBasicMaterial({ color: 0xffedd5 });
    const bulbMesh = new THREE.Mesh(bulbGeo, this.deskLampBulbMat);
    bulbMesh.position.set(0, 0, 0.65);
    lampHeadGroup.add(bulbMesh);

    // Soft, subtle atmospheric air haze emanating from the shade opening (dissolves gently in air outside glass)
    const beamGeo = new THREE.CylinderGeometry(1.42, 3.2, 3.2, 24, 1, true);
    beamGeo.rotateX(-Math.PI * 0.5);
    beamGeo.translate(0, 0, 1.8 + 1.6); // Extends only 3.2 units through air, stopping outside the tank
    const beamMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xffecd0) },
        uIntensity: { value: 1.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform vec3 uColor;
        uniform float uIntensity;
        void main() {
          // Soft feathered radial and longitudinal air haze
          float longitudinalFade = pow(1.0 - vUv.y, 1.8);
          float radialEdge = abs(vUv.x - 0.5) * 2.0;
          float radialFade = smoothstep(1.0, 0.15, radialEdge);
          float alpha = longitudinalFade * radialFade * 0.07 * uIntensity;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.deskLampBeamMesh = new THREE.Mesh(beamGeo, beamMat);
    lampHeadGroup.add(this.deskLampBeamMesh);

    lampGroup.add(lampHeadGroup);
    this.scene.add(lampGroup);

    // 4. Desk accessory: Aquarium field guide / notepad on desk right
    const bookGeo = new THREE.BoxGeometry(4.2, 0.35, 3.2);
    const bookMat = new THREE.MeshStandardMaterial({
      color: 0x213a48,
      roughness: 0.6,
    });
    const book = new THREE.Mesh(bookGeo, bookMat);
    book.position.set(17.2, -6.8, 2.5);
    book.rotation.y = -0.22;
    book.receiveShadow = true;
    this.scene.add(book);

    // 5. Ambient Room Backdrop Wall behind the desk (softly visible through translucent backdrops)
    const wallGeo = new THREE.PlaneGeometry(68, 36);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x141b24, // Deep slate-charcoal architectural study wall
      roughness: 0.92,
      metalness: 0.04,
    });
    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    wallMesh.position.set(0, 5.0, -14.2);
    wallMesh.receiveShadow = true;
    this.scene.add(wallMesh);

    this.ownedEnvironmentGeos.push(
      baseGeo,
      stemGeo,
      jointGeo,
      armGeo,
      socketGeo,
      shadeGeo,
      diffuserGeo,
      bulbGeo,
      bookGeo,
      wallGeo
    );
    this.ownedEnvironmentMats.push(brassMat, diffuserMat, this.deskLampBulbMat, bookMat, wallMat);
  }

  private initAquariumGlass() {
    const tankWidth = 28.4;
    const tankHeight = 14.4;
    const tankDepth = 12.4;

    // 1. Tank Glass Frame / Beveled Rim (Perimeter trim with hollow floor footprint)
    const rimMaps = createBrushedMetalTextures(256);
    this.ownedSurfaceTextures.push(rimMaps.normalMap, rimMaps.roughnessMap);
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x1a242f, // Matte anodized aluminum trim with brushed micro-grain
      roughness: 0.36,
      roughnessMap: rimMaps.roughnessMap,
      normalMap: rimMaps.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      metalness: 0.8,
    });
    this.ownedGlassMats.push(rimMat);

    // Merge the 4 hollow bottom perimeter rails into 1 InstancedMesh draw call.
    const unitRailGeo = new THREE.BoxGeometry(1, 1, 1);
    this.ownedGlassGeos.push(unitRailGeo);
    const bottomRimInstanced = new THREE.InstancedMesh(unitRailGeo, rimMat, 4);
    bottomRimInstanced.name = 'tank_bottom_rim';
    const railDummy = new THREE.Object3D();
    const bottomRailSpecs: Array<[number, number, number, number, number, number]> = [
      [0, -7.0, (tankDepth + 0.35) * 0.5, tankWidth + 0.6, 0.4, 0.35],
      [0, -7.0, -(tankDepth + 0.35) * 0.5, tankWidth + 0.6, 0.4, 0.35],
      [-(tankWidth + 0.35) * 0.5, -7.0, 0, 0.35, 0.4, tankDepth],
      [(tankWidth + 0.35) * 0.5, -7.0, 0, 0.35, 0.4, tankDepth],
    ];
    for (let r = 0; r < bottomRailSpecs.length; r++) {
      const [px, py, pz, sx, sy, sz] = bottomRailSpecs[r]!;
      railDummy.position.set(px, py, pz);
      railDummy.scale.set(sx, sy, sz);
      railDummy.updateMatrix();
      bottomRimInstanced.setMatrixAt(r, railDummy.matrix);
    }
    bottomRimInstanced.instanceMatrix.needsUpdate = true;
    this.scene.add(bottomRimInstanced);

    // Hollow outer top perimeter rim frame (open overhead so water surface & ripples never clip into a solid roof)
    const topRimGroup = new THREE.Group();
    topRimGroup.name = 'tank_top_rim';
    const topFrontBackRailGeo = new THREE.BoxGeometry(tankWidth + 0.6, 0.42, 0.40);
    const topSideRailGeo = new THREE.BoxGeometry(0.40, 0.42, tankDepth + 0.12);
    this.ownedGlassGeos.push(topFrontBackRailGeo, topSideRailGeo);

    const topFrontRail = new THREE.Mesh(topFrontBackRailGeo, rimMat);
    topFrontRail.position.set(0, 7.22, tankDepth * 0.5 + 0.16);
    topRimGroup.add(topFrontRail);

    const topBackRail = new THREE.Mesh(topFrontBackRailGeo, rimMat);
    topBackRail.position.set(0, 7.22, -(tankDepth * 0.5 + 0.16));
    topRimGroup.add(topBackRail);

    const topLeftRail = new THREE.Mesh(topSideRailGeo, rimMat);
    topLeftRail.position.set(-(tankWidth * 0.5 + 0.16), 7.22, 0);
    topRimGroup.add(topLeftRail);

    const topRightRail = new THREE.Mesh(topSideRailGeo, rimMat);
    topRightRail.position.set(tankWidth * 0.5 + 0.16, 7.22, 0);
    topRimGroup.add(topRightRail);

    this.scene.add(topRimGroup);

    // 1b. Vertical Corner Silicone Seams & Chamfered Green-Glass Edge Bevels (2 InstancedMeshes total)
    const seamHeight = tankHeight - 0.36;
    const cornerOffsets: [number, number][] = [
      [-tankWidth * 0.5, tankDepth * 0.5],
      [tankWidth * 0.5, tankDepth * 0.5],
      [-tankWidth * 0.5, -tankDepth * 0.5],
      [tankWidth * 0.5, -tankDepth * 0.5],
    ];

    const siliconeGeo = new THREE.BoxGeometry(0.055, seamHeight, 0.055);
    const siliconeMat = new THREE.MeshStandardMaterial({
      color: 0x0b1218,
      roughness: 0.58,
      metalness: 0.08,
    });
    const siliconeMesh = new THREE.InstancedMesh(siliconeGeo, siliconeMat, 4);
    siliconeMesh.name = 'tank_corner_silicone';

    const bevelGeo = new THREE.BoxGeometry(0.11, seamHeight, 0.11);
    const bevelMat = new THREE.MeshStandardMaterial({
      color: 0x6ce2d6,
      emissive: 0x0c2e33,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.24,
      roughness: 0.1,
      metalness: 0.18,
      depthWrite: false,
    });
    const bevelMesh = new THREE.InstancedMesh(bevelGeo, bevelMat, 4);
    bevelMesh.name = 'tank_corner_glass_bevel';
    bevelMesh.renderOrder = 2;

    const seamMat4 = new THREE.Matrix4();
    for (let c = 0; c < cornerOffsets.length; c++) {
      const [cx, cz] = cornerOffsets[c];
      seamMat4.makeTranslation(cx, 0.0, cz);
      siliconeMesh.setMatrixAt(c, seamMat4);
      bevelMesh.setMatrixAt(c, seamMat4);
    }
    siliconeMesh.instanceMatrix.needsUpdate = true;
    bevelMesh.instanceMatrix.needsUpdate = true;
    this.ownedGlassGeos.push(siliconeGeo, bevelGeo);
    this.ownedGlassMats.push(siliconeMat, bevelMat);
    this.scene.add(siliconeMesh);
    this.scene.add(bevelMesh);

    // 2. Volumetric Water Atmosphere Backing applied to all three non-camera sides of the tank:
    // (Rear back wall, Left side wall, and Right side wall)
    this.waterAtmosphereMat = createWaterVolumeBackingMaterial();

    // A. Rear Backing Wall (Translucent volumetric water atmosphere, extending below deepest sand troughs)
    const backdropHeight = tankHeight + 0.8;
    const backGeo = new THREE.PlaneGeometry(tankWidth, backdropHeight);
    this.ownedGlassGeos.push(backGeo);
    const backMesh = new THREE.Mesh(backGeo, this.waterAtmosphereMat);
    backMesh.position.y = -0.4;
    backMesh.position.z = -tankDepth * 0.5;
    backMesh.renderOrder = -1;
    this.scene.add(backMesh);

    // B. Left and Right Side Walls (Enclosing the water volume with matching translucency)
    const sideGeo = new THREE.PlaneGeometry(tankDepth, backdropHeight);
    this.ownedGlassGeos.push(sideGeo);

    const leftSide = new THREE.Mesh(sideGeo, this.waterAtmosphereMat);
    leftSide.rotation.y = Math.PI / 2;
    leftSide.position.x = -tankWidth * 0.5;
    leftSide.position.y = -0.4;
    leftSide.renderOrder = -1;
    this.scene.add(leftSide);

    const rightSide = new THREE.Mesh(sideGeo, this.waterAtmosphereMat);
    rightSide.rotation.y = -Math.PI / 2;
    rightSide.position.x = tankWidth * 0.5;
    rightSide.position.y = -0.4;
    rightSide.renderOrder = -1;
    this.scene.add(rightSide);

    // 4. Front Glass Pane (Hosts the procedural micro-flora canvas texture + subtle glass edge bevel & Fresnel glint)
    this.floraTexture = new THREE.CanvasTexture(this.floraSim.canvas);
    this.floraTexture.minFilter = THREE.LinearFilter;
    this.floraTexture.magFilter = THREE.LinearFilter;

    this.frontGlassUniforms = {
      uGlassTime: { value: 0 },
      uDeskLampGlow: { value: this.deskLampEnabled ? 1.0 : 0.0 },
      uGlassLightColor: { value: new THREE.Color(0xd4f6ff) },
    };

    const frontGeo = new THREE.PlaneGeometry(tankWidth, tankHeight);
    const frontMat = new THREE.MeshStandardMaterial({
      map: this.floraTexture,
      transparent: true,
      opacity: 0.95,
      roughness: 0.14,
      metalness: 0.06,
      depthWrite: false,
    });
    const glassUniforms = this.frontGlassUniforms;
    frontMat.customProgramCacheKey = () => 'chronos-front-glass-bevel-v1';
    frontMat.onBeforeCompile = (shader) => {
      shader.uniforms.uGlassTime = glassUniforms.uGlassTime;
      shader.uniforms.uDeskLampGlow = glassUniforms.uDeskLampGlow;
      shader.uniforms.uGlassLightColor = glassUniforms.uGlassLightColor;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec2 vGlassUv;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vGlassUv = uv;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uGlassTime;
uniform float uDeskLampGlow;
uniform vec3 uGlassLightColor;
varying vec2 vGlassUv;`
        )
        .replace(
          '#include <dithering_fragment>',
          `
// Subtle green-glass perimeter bevel refraction & grazing Fresnel reflection
float edgeDist = min(min(vGlassUv.x, 1.0 - vGlassUv.x), min(vGlassUv.y, 1.0 - vGlassUv.y));
float edgeBevel = smoothstep(0.022, 0.0, edgeDist);
float viewGrazing = pow(1.0 - clamp(abs(normal.z), 0.0, 1.0), 3.0);
// Off-axis diagonal warm desk-lamp reflection sweep across left glass quadrant
float lampCoord = (vGlassUv.x * 1.15 - vGlassUv.y * 0.55);
float lampStreak = smoothstep(0.32, 0.02, abs(lampCoord + 0.18)) * smoothstep(0.95, 0.25, vGlassUv.x);
float glassGlintAlpha = edgeBevel * 0.14 + viewGrazing * 0.055 + lampStreak * 0.032 * uDeskLampGlow;
vec3 glassEdgeTint = mix(vec3(0.26, 0.78, 0.72), uGlassLightColor, 0.35);
vec3 lampTint = vec3(1.0, 0.91, 0.76) * (lampStreak * 0.26 * uDeskLampGlow);
gl_FragColor.rgb += glassEdgeTint * (edgeBevel * 0.34) + uGlassLightColor * (viewGrazing * 0.22) + lampTint;
gl_FragColor.a = clamp(max(gl_FragColor.a, glassGlintAlpha), 0.0, 0.96);
#include <dithering_fragment>`
        );
    };
    this.ownedGlassGeos.push(frontGeo);
    this.ownedGlassMats.push(frontMat);

    this.frontGlassMesh = new THREE.Mesh(frontGeo, frontMat);
    this.frontGlassMesh.position.z = tankDepth * 0.5 + 0.05;
    this.frontGlassMesh.renderOrder = 4;
    this.scene.add(this.frontGlassMesh);

    // 5. GPU Water Surface Meniscus with Snell's Window, TIR & Analytical Wave Ripples
    // Inset slightly inside tank wall planes to prevent perimeter Z-fighting, and leave clear headroom below top rim
    const waterGeo = new THREE.PlaneGeometry(tankWidth - 0.12, tankDepth - 0.12, 64, 32);
    this.waterSurfaceMat = createWaterSurfaceShaderMaterial();
    this.ownedGlassGeos.push(waterGeo);
    this.ownedGlassMats.push(this.waterSurfaceMat);
    this.waterSurfaceMesh = new THREE.Mesh(waterGeo, this.waterSurfaceMat);
    this.waterSurfaceMesh.name = 'water_surface';
    this.waterSurfaceMesh.rotation.x = -Math.PI / 2;
    this.waterSurfaceMesh.position.y = 6.68;
    this.waterSurfaceMesh.renderOrder = 3;
    this.scene.add(this.waterSurfaceMesh);
  }

  private initFishInstancing() {
    const maxBoids = 1000;
    const fishGeo = createFishGeometry();
    this.fishMaterial = createFishShaderMaterial();

    this.fishMesh = new THREE.InstancedMesh(fishGeo, this.fishMaterial, maxBoids);
    this.fishMesh.customDepthMaterial = createFishShadowDepthMaterial(this.fishMaterial);
    this.fishMesh.castShadow = true;
    this.fishMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    // Packed Boid state attribute: speed, temporalAlpha, speciesIndex, bioluminescence
    const boidStateArr = new Float32Array(maxBoids * 4);
    this.attrBoidState = new THREE.InstancedBufferAttribute(boidStateArr, 4);

    // Procedural Morphological Grammar & Option 3 Eidonomy Attributes
    this.attrMorphology = new THREE.InstancedBufferAttribute(this.morphologyManager.attrMorphology, 4);
    this.attrSignature = new THREE.InstancedBufferAttribute(this.morphologyManager.attrSignature, 4);
    this.attrPosture = new THREE.InstancedBufferAttribute(this.morphologyManager.attrPosture, 4);
    this.attrWavePhase = new THREE.InstancedBufferAttribute(this.morphologyManager.attrWavePhase, 1);
    this.attrBauplan = new THREE.InstancedBufferAttribute(this.morphologyManager.attrBauplan, 4);
    this.attrGielis = new THREE.InstancedBufferAttribute(this.morphologyManager.attrGielis, 4);
    this.attrEidonomy = new THREE.InstancedBufferAttribute(this.morphologyManager.attrEidonomy, 4);
    this.attrPigment = new THREE.InstancedBufferAttribute(this.morphologyManager.attrPigment, 3);

    fishGeo.setAttribute('aBoidState', this.attrBoidState);
    fishGeo.setAttribute('aMorphology', this.attrMorphology);
    fishGeo.setAttribute('aSignature', this.attrSignature);
    fishGeo.setAttribute('aPosture', this.attrPosture);
    fishGeo.setAttribute('aWavePhase', this.attrWavePhase);
    fishGeo.setAttribute('aBauplan', this.attrBauplan);
    fishGeo.setAttribute('aGielis', this.attrGielis);
    fishGeo.setAttribute('aEidonomy', this.attrEidonomy);
    fishGeo.setAttribute('aPigment', this.attrPigment);

    this.fishMesh.count = this.boidSim.boids.length;
    this.scene.add(this.fishMesh);
    this.initDiagnosticPairOverlay();
  }

  private initDiagnosticPairOverlay() {
    const primaryGeo = new THREE.RingGeometry(0.95, 1.16, 32);
    const primaryMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    this.diagnosticPrimaryRing = new THREE.Mesh(primaryGeo, primaryMat);
    this.diagnosticPrimaryRing.visible = false;
    this.diagnosticPrimaryRing.renderOrder = 22;
    this.scene.add(this.diagnosticPrimaryRing);

    const partnerGeo = new THREE.RingGeometry(0.95, 1.16, 32);
    const partnerMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    this.diagnosticPartnerRing = new THREE.Mesh(partnerGeo, partnerMat);
    this.diagnosticPartnerRing.visible = false;
    this.diagnosticPartnerRing.renderOrder = 22;
    this.scene.add(this.diagnosticPartnerRing);

    const lineGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.diagnosticLinePositions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    lineGeo.setAttribute('position', posAttr);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    });
    this.diagnosticConnectorLine = new THREE.Line(lineGeo, lineMat);
    this.diagnosticConnectorLine.visible = false;
    this.diagnosticConnectorLine.renderOrder = 21;
    this.diagnosticConnectorLine.frustumCulled = false;
    this.scene.add(this.diagnosticConnectorLine);

    const trailGeo = new THREE.BufferGeometry();
    const trailPosAttr = new THREE.BufferAttribute(this.trajectoryLinePositions, 3);
    trailPosAttr.setUsage(THREE.DynamicDrawUsage);
    trailGeo.setAttribute('position', trailPosAttr);
    trailGeo.setDrawRange(0, 0);
    const trailMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.82,
      depthTest: false,
    });
    this.trajectoryLine = new THREE.Line(trailGeo, trailMat);
    this.trajectoryLine.visible = false;
    this.trajectoryLine.renderOrder = 20;
    this.trajectoryLine.frustumCulled = false;
    this.scene.add(this.trajectoryLine);

    const percGeo = new THREE.BufferGeometry();
    const percPosAttr = new THREE.BufferAttribute(this.perceptionLinkPositions, 3);
    percPosAttr.setUsage(THREE.DynamicDrawUsage);
    const percColAttr = new THREE.BufferAttribute(this.perceptionLinkColors, 3);
    percColAttr.setUsage(THREE.DynamicDrawUsage);
    percGeo.setAttribute('position', percPosAttr);
    percGeo.setAttribute('color', percColAttr);
    percGeo.setDrawRange(0, 0);
    const percMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthTest: false,
    });
    this.perceptionLinksLine = new THREE.LineSegments(percGeo, percMat);
    this.perceptionLinksLine.visible = false;
    this.perceptionLinksLine.renderOrder = 19;
    this.perceptionLinksLine.frustumCulled = false;
    this.scene.add(this.perceptionLinksLine);

    this.fieldOverlay = new FieldDiagnosticOverlay(this.scene);
  }

  private projectionModeToUniform(mode: SliceProjectionMode): number {
    if (mode === 'adjacent_slices') return 1.0;
    if (mode === 'multi_slice_comparison') return 2.0;
    if (mode === 'diagnostic_w') return 3.0;
    return 0.0;
  }

  private initFireflyInstancing() {
    this.fireflySystem = createFireflyMesh(650);
    this.fireflySystem.mesh.count = this.boidSim.fireflies.length;
    this.scene.add(this.fireflySystem.mesh);
  }

  private initDynamicLighting() {
    // 1. Ambient water glow
    this.ambientLight = new THREE.AmbientLight(0x184259, 1.4);
    this.scene.add(this.ambientLight);

    // 2. Overhead Aquarium Canopy LED Light (Broad, natural diffuse illumination across tank)
    this.topAquariumLight = new THREE.DirectionalLight(0xbbf0ff, 2.2);
    this.topAquariumLight.position.set(2.0, 16.0, 2.0);
    configureAquariumShadowPipeline(this.renderer, this.topAquariumLight);
    this.scene.add(this.topAquariumLight);

    // 3. Warm Desk Lamp Spotlight (Shines warm, soft diffuse light from outside the tank on the left)
    this.deskLampLight = new THREE.SpotLight(0xffecd0, 1.5, 40, Math.PI * 0.42, 0.92, 1.6);
    this.deskLampLight.position.set(-17.85, 2.8, 1.65);
    this.deskLampLight.target.position.set(-6.0, -1.5, 0.5);
    this.deskLampLight.castShadow = false;
    this.scene.add(this.deskLampLight);
    this.scene.add(this.deskLampLight.target);

    // 4. Dynamic Bioluminescent Cluster Light (Tracks the center of the fish flock!)
    this.boidClusterLight = new THREE.PointLight(0x00ffea, 2.4, 18, 1.8);
    this.boidClusterLight.position.set(0, 0, 0);
    this.scene.add(this.boidClusterLight);

    // 5. Reef Substrate & Rock Fill Light (Ensures rocks, corals, and substrate features are clearly visible)
    this.substrateFillLight = new THREE.DirectionalLight(0x90d4ed, 1.35);
    this.substrateFillLight.position.set(0, -1.5, 12.0);
    this.substrateFillLight.target.position.set(0, -6.0, 0);
    this.scene.add(this.substrateFillLight);
    this.scene.add(this.substrateFillLight.target);
  }

  private initVolumetricScattering() {
    this.volumetricSunbeams = createVolumetricSunbeams(this.scene);
    this.volumetricGodRaysMesh = this.volumetricSunbeams.mesh;
    this.godRaysMaterial = this.volumetricSunbeams.material;
    this.godRaysMaterial.uniforms.uDeskLampGlow.value = this.deskLampEnabled ? 1.0 : 0.0;
  }

  public applyCircadianLighting(rawPhase: number) {
    const p = ((rawPhase % 1.0) + 1.0) % 1.0;
    const kfs = CIRCADIAN_KEYFRAMES;
    const n = kfs.length;

    let kfA = kfs[n - 1];
    let kfB = kfs[0];
    let span = 1.0 - kfA.phase + kfB.phase;
    let t = 0;

    if (p < kfs[0].phase) {
      // Between last keyframe (0.88) and first keyframe (0.05)
      kfA = kfs[n - 1];
      kfB = kfs[0];
      span = 1.0 - kfA.phase + kfB.phase;
      t = (p + (1.0 - kfA.phase)) / span;
    } else if (p >= kfs[n - 1].phase) {
      // Between last keyframe (0.88) and first keyframe (1.05 wrapped)
      kfA = kfs[n - 1];
      kfB = kfs[0];
      span = 1.0 - kfA.phase + kfB.phase;
      t = (p - kfA.phase) / span;
    } else {
      for (let i = 0; i < n - 1; i++) {
        if (p >= kfs[i].phase && p < kfs[i + 1].phase) {
          kfA = kfs[i];
          kfB = kfs[i + 1];
          span = kfs[i + 1].phase - kfs[i].phase;
          t = (p - kfs[i].phase) / span;
          break;
        }
      }
    }

    t = Math.max(0, Math.min(1, t));
    // Smooth Hermite ease (smoothstep)
    const s = t * t * (3.0 - 2.0 * t);

    // 1. Ambient Light
    if (this.ambientLight) {
      this.ambientLight.color.setHex(kfA.ambientColor).lerp(this.tmpColorB.setHex(kfB.ambientColor), s);
      this.circadianAmbientColor.copy(this.ambientLight.color);
      this.circadianAmbientIntensity = kfA.ambientIntensity + (kfB.ambientIntensity - kfA.ambientIntensity) * s;
      this.ambientLight.intensity = this.circadianAmbientIntensity;
    }

    // 2. Top Aquarium Light
    if (this.topAquariumLight) {
      this.topAquariumLight.color.setHex(kfA.topColor).lerp(this.tmpColorB.setHex(kfB.topColor), s);
      this.circadianTopColor.copy(this.topAquariumLight.color);
      this.circadianTopIntensity = kfA.topIntensity + (kfB.topIntensity - kfA.topIntensity) * s;
      this.topAquariumLight.intensity = this.circadianTopIntensity;
    }

    // 3. Dynamic Boid Cluster Light
    if (this.boidClusterLight) {
      this.boidClusterLight.color.setHex(kfA.clusterColor).lerp(this.tmpColorB.setHex(kfB.clusterColor), s);
      this.boidClusterLight.intensity = kfA.clusterIntensity + (kfB.clusterIntensity - kfA.clusterIntensity) * s;
    }

    // Substrate & Rock Fill Light
    if (this.substrateFillLight) {
      const ambientMix = kfA.ambientIntensity + (kfB.ambientIntensity - kfA.ambientIntensity) * s;
      this.substrateFillLight.intensity = Math.max(0.85, ambientMix * 0.85);
    }

    // 4. Volumetric God Rays
    if (this.godRaysMaterial?.uniforms) {
      this.godRaysMaterial.uniforms.uWaterColor.value
        .setHex(kfA.rayWaterColor)
        .lerp(this.tmpColorB.setHex(kfB.rayWaterColor), s);
      this.circadianRayColor.copy(this.godRaysMaterial.uniforms.uWaterColor.value);
      this.circadianRayIntensity = kfA.rayIntensity + (kfB.rayIntensity - kfA.rayIntensity) * s;
      this.godRaysMaterial.uniforms.uRayIntensity.value = this.circadianRayIntensity;
    }

    // 5. Caustics
    if (this.fishMaterial?.uniforms) {
      this.fishMaterial.uniforms.uCausticStrength.value =
        kfA.causticStrength + (kfB.causticStrength - kfA.causticStrength) * s;
    }

    // 6. Rear frosted glass
    if (this.backMat) {
      this.backMat.color.setHex(kfA.backColor).lerp(this.tmpColorB.setHex(kfB.backColor), s);
      this.circadianBackColor.copy(this.backMat.color);
    }
  }

  public setDayNightPhase(phase: number) {
    this.dayNightCycle.currentPhase = ((phase % 1.0) + 1.0) % 1.0;
    this.applyCircadianLighting(this.dayNightCycle.currentPhase);
    this.renderer.shadowMap.needsUpdate = true;
  }

  public setDayNightCycleEnabled(enabled: boolean) {
    this.dayNightCycle.enabled = enabled;
  }

  public setDayNightCyclePeriod(periodSeconds: number) {
    this.dayNightCycle.periodSeconds = Math.max(10.0, Math.min(periodSeconds, 600.0));
  }

  public setWeatherType(weather: UnderwaterWeatherType, disableAutoCycle: boolean = true) {
    this.weatherSystem.setWeather(weather, disableAutoCycle);
  }

  public setWeatherAutoCycle(enabled: boolean) {
    this.weatherSystem.setAutoCycle(enabled);
  }

  public setWeatherIntensity(scale: number) {
    this.weatherSystem.setIntensityScale(scale);
  }

  public setWeatherCyclePeriod(seconds: number) {
    this.weatherSystem.setCyclePeriod(seconds);
  }

  public setLightingPreset(preset: LightingPreset) {
    this.currentPreset = preset;
    this.renderer.shadowMap.needsUpdate = true;
    switch (preset) {
      case 'daylight':
        this.setDayNightPhase(0.25);
        break;
      case 'sunset':
        this.setDayNightPhase(0.50);
        break;
      case 'bioluminescent':
        this.setDayNightPhase(0.72);
        break;
      case 'midnight':
        this.setDayNightPhase(0.88);
        break;
    }
  }

  public toggleDeskLamp(): boolean {
    this.deskLampEnabled = !this.deskLampEnabled;
    this.deskLampLight.intensity = this.deskLampEnabled ? 1.5 : 0.0;
    this.fishMaterial.uniforms.uDeskLampIntensity.value = this.deskLampEnabled ? 0.5 : 0.0;
    if (this.deskLampBulbMat) {
      this.deskLampBulbMat.color.setHex(this.deskLampEnabled ? 0xffedd5 : 0x241d18);
    }
    if (this.deskLampBeamMesh) {
      this.deskLampBeamMesh.visible = this.deskLampEnabled;
    }
    if (this.frontGlassUniforms) {
      this.frontGlassUniforms.uDeskLampGlow.value = this.deskLampEnabled ? 1.0 : 0.0;
    }
    if (this.godRaysMaterial?.uniforms?.uDeskLampGlow) {
      this.godRaysMaterial.uniforms.uDeskLampGlow.value = this.deskLampEnabled ? 1.0 : 0.0;
    }
    this.boidSim.deskLampState.active = this.deskLampEnabled;
    if (this.microFaunaSim) {
      this.microFaunaSim.deskLampState.active = this.deskLampEnabled;
    }
    this.renderer.shadowMap.needsUpdate = true;
    if (this.deskLampEnabled) {
      this.boidSim.lightTarget = { x: -11.0, y: 1.5, z: 1.5, intensity: 1.1 };
    } else {
      this.boidSim.lightTarget = { x: 0, y: 5.5, z: 0, intensity: 0.9 };
    }
    return this.deskLampEnabled;
  }

  public render() {
    if (this.isDestroyed) return;
    this.animFrameId = requestAnimationFrame(this.render);

    if (this.isTabHidden) {
      this.clock.getDelta();
      return;
    }

    try {
      benchmarkEngine.beginFrame();
      const sharedTimeScale = this.ecologySim?.clock.timeScale ?? 1;
      const isSimPaused = this.boidSim.isPaused || (this.ecologySim?.clock.isPaused ?? false) || sharedTimeScale <= 0;
      if (this.wasSimulationPaused && !isSimPaused) {
        // Re-anchor render history on resume so the frozen presentation cannot jump backwards.
        for (const boid of this.boidSim.boids) {
          let previous = this.boidRenderPrevious.get(boid);
          if (!previous) {
            previous = new Float32Array(3);
            this.boidRenderPrevious.set(boid, previous);
          }
          previous[0] = boid.x;
          previous[1] = boid.y;
          previous[2] = boid.z;
        }
      }
      this.wasSimulationPaused = isSimPaused;
      const frameStep = this.simulationFrameClock.advance(this.clock.getDelta(), isSimPaused, sharedTimeScale);
      const dt = frameStep.frameDt;
      const simDt = frameStep.simDt;
      const elapsedTime = frameStep.elapsedTime;

      // 1. Camera Viewport Motion (Parallax, Zen/Passive Close-Up Tour, or Organism Tracking)
      const targetPassive = this.isPassiveMode ? 1.0 : 0.0;
      this.passiveBlend += (targetPassive - this.passiveBlend) * (1.0 - Math.exp(-1.5 * dt));

      if (this.isPassiveMode) {
        this.targetCameraOffset.multiplyScalar(Math.exp(-2.2 * dt));
      }

      const tourActive = this.isZenTour || (this.isPassiveMode && !this.trackedOrganism);
      let targetFov = 42.0;
      let shotFocusEnvelope = 1.0;

      if (tourActive) {
        const shot = this.tourDirector.step(
          dt,
          elapsedTime,
          this.boidSim,
          this.microFaunaSim,
          this.deskLampEnabled,
          this.ventTelemetryPool,
          this.tourCamOut,
          this.tourLookOut
        );
        const tourCamAlpha = 1.0 - Math.exp(-2.4 * dt);
        this.camera.position.lerp(shot.position, tourCamAlpha);
        this.targetLookAt.copy(shot.lookAt);
        targetFov = shot.targetFov;
        shotFocusEnvelope = shot.focusEnvelope;
      } else if (this.trackedOrganism && this.isTrackingCamera) {
        // Track live coordinates of inspected creature
        const live = this.getInspectedOrganismLiveData(this.trackedOrganism.id);
        if (live) {
          this.trackedOrganism = live;
          const targetCamX = THREE.MathUtils.clamp(live.x * 0.65, -9, 9) + this.targetCameraOffset.x;
          const targetCamY = THREE.MathUtils.clamp(live.y * 0.65 + 1.8, -2, 5) + this.targetCameraOffset.y;
          const targetCamZ = 24.5;
          const trackAlpha = 1.0 - Math.exp(-3.0 * dt);
          this.camera.position.x += (targetCamX - this.camera.position.x) * trackAlpha;
          this.camera.position.y += (targetCamY - this.camera.position.y) * trackAlpha;
          this.camera.position.z += (targetCamZ - this.camera.position.z) * trackAlpha;
          this.targetLookAt.set(live.x, live.y, live.z);
        } else {
          this.targetLookAt.set(0, -0.2, 0);
        }
      } else {
        // Camera Viewport Preset with smooth optical parallax
        const preset = CAMERA_PRESETS[this.activeCameraPreset] || CAMERA_PRESETS.front;
        const targetCamX = preset.position.x + this.targetCameraOffset.x;
        const targetCamY = preset.position.y + this.targetCameraOffset.y;
        const targetCamZ = preset.position.z;

        const returnAlpha = 1.0 - Math.exp(-2.6 * dt);
        this.camera.position.x += (targetCamX - this.camera.position.x) * returnAlpha;
        this.camera.position.y += (targetCamY - this.camera.position.y) * returnAlpha;
        this.camera.position.z += (targetCamZ - this.camera.position.z) * returnAlpha;
        this.targetLookAt.copy(preset.lookAt);
      }

      const lookDamp = tourActive ? 1.0 - Math.exp(-2.8 * dt) : 1.0 - Math.exp(-3.2 * dt);
      this.currentLookAt.lerp(this.targetLookAt, lookDamp);
      this.camera.lookAt(this.currentLookAt);

      const fovAlpha = 1.0 - Math.exp(-1.8 * dt);
      const nextFov = this.camera.fov + (targetFov - this.camera.fov) * fovAlpha;
      if (Math.abs(nextFov - this.camera.fov) > 0.01) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }

      this.autoFocusVignette = stepAutoFocusVignette(
        this.autoFocusVignette,
        tourActive,
        this.camera.fov,
        this.camera.position.z,
        shotFocusEnvelope,
        dt
      );

      // Gentle passive-mode ambient vitality pulse so unattended tank stays dynamic & graceful
      if (this.isPassiveMode && simDt > 0) {
        this.passiveEddyCooldown -= simDt;
        if (this.passiveEddyCooldown <= 0) {
          this.passiveEddyCooldown = 22.0;
          const ex = Math.sin(elapsedTime * 0.37) * 7.5;
          const ey = -1.2 + Math.cos(elapsedTime * 0.29) * 2.2;
          const ez = Math.sin(elapsedTime * 0.51) * 2.5;
          this.boidSim.addFluidVortex(ex, ey, ez, 0.55, 0.25, -0.35, 0.95, 3.8, 3.2);
          this.addWaterRipple(ex * 0.85, ez, 0.28);
        }
      }

      // 1a. Observer idle tracking is presentation/wall-clock work; authoritative
      // ecology advancement occurs beside fish physics in the shared fixed-step loop.
      if (this.ecologySim) {
        this.ecologySim.observer.update();
      }

      // Weather is authoritative simulation state: retain its last committed
      // snapshot while paused or while the fixed-step accumulator has no quantum.
      const weather = this.weatherSystem.snapshot;
      const iwField = this.boidSim.internalWaveField;
      const envFlow = this.ecologySim?.environment?.water?.flow;

      // These systems own simulation state and therefore enter the same
      // canonical 60 Hz schedule as fish and cognitive ecology.
      this.floraSim.setPaused(isSimPaused);
      this.microFaunaSim.setPaused(isSimPaused);
      this.coralObjects?.plantLifecycleSim?.setPaused(isSimPaused);
      let floraTextureChanged = false;

      if (simDt > 0) {
        const fixedAdvance = this.aquariumStepAccumulator.advance(simDt, (fixedDt) => {
          // Stable authoritative order: weather, cognitive ecology, fish, benthic fauna,
          // then glass flora. Snail grazing can clean the flora before its
          // texture is regenerated for this committed simulation quantum.
          // Weather smoothing, regime cycling, thunder RNG and surge phase advance
          // on the same committed quantum as the organisms they influence.
          this.weatherSimulationTime += fixedDt;
          const weatherStep = this.weatherSystem.update(fixedDt, this.weatherSimulationTime);
          if (weatherStep.thunderJustTriggered) {
            aquariumAudio.playDistantThunder(weatherStep.intensityScale);
          }

          if (weatherStep.activeWeather === 'tidal_surge') {
            iwField.mode = 'weakly_nonlinear';
            iwField.nonlinearity = 0.82;
            iwField.amplitude = 1.65 * (0.7 + 0.3 * weatherStep.intensityScale);
            iwField.waveSpeed = 0.72;
          } else if (weatherStep.activeWeather === 'biolum_bloom') {
            iwField.mode = 'soliton';
            iwField.nonlinearity = 0.92;
            iwField.amplitude = 1.45 * (0.7 + 0.3 * weatherStep.intensityScale);
            iwField.waveSpeed = 0.62;
          } else if (weatherStep.activeWeather === 'surface_storm' || weatherStep.activeWeather === 'silt_squall') {
            iwField.mode = 'linear';
            iwField.nonlinearity = 0.15;
            iwField.amplitude = 1.35 * (0.75 + 0.25 * weatherStep.intensityScale);
            iwField.waveSpeed = 0.68;
          } else {
            iwField.mode = 'weakly_nonlinear';
            iwField.nonlinearity = 0.58;
            iwField.amplitude = 1.05;
            iwField.waveSpeed = 0.52;
          }

          this.tmpWeatherBoidFlow.x = (envFlow ? envFlow.x : 0) + weatherStep.surgeFlowX;
          this.tmpWeatherBoidFlow.y = (envFlow ? envFlow.y : 0) + weatherStep.surgeFlowY;
          this.tmpWeatherBoidFlow.z = (envFlow ? envFlow.z : 0) + weatherStep.surgeFlowZ;

          if (this.ecologySim) {
            this.ecologySim.stepFixed(
              fixedDt,
              this.floraSim.coverage,
              this.ecologyDisturbanceStrength
            );
          }

          // Capture authoritative fish state immediately before each fixed step.
          // These snapshots are presentation history only, never physics inputs.
          for (const boid of this.boidSim.boids) {
            let previous = this.boidRenderPrevious.get(boid);
            if (!previous) {
              previous = new Float32Array(3);
              this.boidRenderPrevious.set(boid, previous);
            }
            previous[0] = boid.x;
            previous[1] = boid.y;
            previous[2] = boid.z;
          }
          this.boidSim.update(fixedDt, this.tmpWeatherBoidFlow);
          this.microFaunaSim.update(fixedDt, this.dayNightCycle.currentPhase);
          const interRes = this.interSpeciesAntics.step(
            fixedDt,
            this.boidSim.boids,
            this.microFaunaSim.entities
          );
          if (interRes.eventCount > 0) {
            for (let ei = 0; ei < interRes.eventCount; ei++) {
              const ev = interRes.events[ei];
              if (ev.kind === 'jelly_sting_zap') {
                this.sparkWakeSystem?.emitBurst(ev.x, ev.y, ev.z, 8, 1, 0.78 * ev.intensity);
                this.floraAntics.triggerBioCascade(ev.x, ev.z, 6.5);
              } else if (ev.kind === 'jelly_boop') {
                this.sparkWakeSystem?.emitBurst(ev.x, ev.y, ev.z, 7, 2, 0.72 * ev.intensity);
                this.spawnMicroBubblesAt(ev.x, ev.y, ev.z);
                this.boidSim.addFluidVortex(ev.x, ev.y, ev.z, 0, -0.45, 0, 0.9 * ev.intensity, 2.4, 1.9);
                aquariumAudio.playMedusaPulse();
              } else if (ev.kind === 'jelly_pulse_chain') {
                this.sparkWakeSystem?.emitBurst(ev.x, ev.y, ev.z, 6, 1, 0.65 * ev.intensity);
                this.floraAntics.triggerBioCascade(ev.x, ev.z, 7.5);
              } else if (ev.kind === 'crab_bluff_scatter') {
                this.spawnMicroBubblesAt(ev.x, ev.y, ev.z);
              } else if (ev.kind === 'snail_shell_tap') {
                this.sparkWakeSystem?.emitBurst(ev.x, ev.y, ev.z, 3, 2, 0.40);
              } else if (ev.kind === 'macro_wake_scatter') {
                this.spawnMicroBubblesAt(ev.x, ev.y, ev.z);
              }
            }
          }
          floraTextureChanged = this.floraSim.update(fixedDt) || floraTextureChanged;

          // Botanical growth, senescence, spore dispersal and detritus now share
          // the same committed quantum as fish and micro-fauna. The renderer still
          // owns only material uniforms, projection and GPU uploads.
          if (this.coralObjects?.plantLifecycleSim) {
            const plantBiome = sampleBiomeAt(this.boidSim.currentTimeW, this.currentBiomeSample);
            this.coralObjects.plantLifecycleSim.activeBiomeContext = {
              w: plantBiome.w,
              aliennessBias: plantBiome.aliennessBias,
              preferredLineages: plantBiome.preferredLineages,
            };
            this.coralObjects.plantLifecycleSim.update(
              fixedDt,
              1.0,
              this.tmpWeatherBoidFlow,
              this.boidSim.currentTimeW
            );
          }
        });
        this.boidInterpolationAlpha = fixedAdvance.interpolationAlpha;
      } else {
        // While paused, display the exact authoritative state rather than an older interpolant.
        this.boidInterpolationAlpha = 1;
      }

      // 2b. Advance Gentle Circadian Day-Night Cycle if auto-cycle is enabled
      if (simDt > 0 && this.dayNightCycle.enabled && this.dayNightCycle.periodSeconds > 0) {
        this.dayNightCycle.currentPhase =
          (this.dayNightCycle.currentPhase + simDt / this.dayNightCycle.periodSeconds) % 1.0;
        this.applyCircadianLighting(this.dayNightCycle.currentPhase);
      }
      benchmarkEngine.markStage('boidsPhysics');

      // 3. Upload only when a fixed simulation step redrew the flora canvas.
      if (floraTextureChanged && this.floraTexture) {
        this.floraTexture.needsUpdate = true;
      }
      benchmarkEngine.markStage('floraSim');

      // 3b. Synchronize Dynamic 4D Landscape Evolution with authoritative boidSim.currentTimeW (Task 007 & BiomeField4D)
      const landscapeWChanged =
        this.lastLandscapeSyncW === -999999 ||
        Math.abs(this.boidSim.currentTimeW - this.lastLandscapeSyncW) >= 0.025;
      this.landscapeSyncFrameCounter++;

      if (landscapeWChanged) {
        this.landscapeSim.setRenderTime4D(
          this.boidSim.currentTimeW,
          this.landscapeSyncFrameCounter % 16 === 0
        );
        this.lastLandscapeSyncW = this.boidSim.currentTimeW;
      }

      if (this.coralObjects) {
        if (
          this.coralObjects.sandMesh &&
          (landscapeWChanged || this.landscapeSyncFrameCounter - this.lastSandRefitFrame >= 4)
        ) {
          // Project sand vertices & refit BVH when W meaningfully advances or at ~15 Hz cadence
          this.landscapeProjection.projectOntoMesh(this.coralObjects.sandMesh);
          this.microFaunaRenderer.refitWalkableSurface(this.coralObjects.sandMesh);
          this.lastSandRefitFrame = this.landscapeSyncFrameCounter;
        }
        const anchorDamp = 1.0 - Math.exp(-18.0 * Math.max(0.001, dt));
        if (this.coralObjects.rockMap) {
          this.landscapeProjection.projectRocks(this.coralObjects.rockMap, anchorDamp);
        }
        if (this.coralObjects.reefMap) {
          this.landscapeProjection.projectReefStructures(this.coralObjects.reefMap, anchorDamp);
        }
        if (landscapeWChanged) {
          this.syncBoidObstaclesFromScene();
        }
        if (this.coralObjects.tubeSponges) {
          this.landscapeProjection.projectTubeSponges(this.coralObjects.tubeSponges, anchorDamp);
        }
        if (this.coralObjects.plantLifecycleSim?.plants) {
          this.landscapeProjection.projectFloraAnchors(this.coralObjects.plantLifecycleSim.plants, anchorDamp);
        }
      }
      benchmarkEngine.markStage('landscapeEvolution');

    // 4. Update Fish Instanced Attributes & Transforms
    const boids = this.boidSim.boids;
    const boidCount = boids.length;
    this.fishMesh.count = boidCount;

    // Bridge Ecological Agent state into physical boids using authoritative organism identity (Task 006A)
    if (this.ecologySim?.agents && this.ecologySim.agents.length > 0) {
      bridgeEcologicalStateToBoids(this.ecologySim.agents, boids);
    }

    // Evaluate continuous 4D Biome Field first so eco-plasticity & lighting stay synchronized
    const biome = sampleBiomeAt(this.boidSim.currentTimeW, this.currentBiomeSample);
    this.boidSim.biomeFireflyMultiplier = biome.fireflyScale;

    // Update procedural morphological posture dynamics with multi-scalar hysteresis & biome eco-plasticity
    const flowVec = this.ecologySim?.environment?.water?.flow;
    this.morphologyManager.update(boids, simDt, flowVec, biome.abyssalGlow);

    const stateArr = this.attrBoidState.array as Float32Array;
    const inspectedBoidId = this.trackedOrganism?.type === 'boid' ? this.trackedOrganism.id : null;
    this.firstPersonRenderTransformValid = false;
    const clampedOrientDt = Math.max(0.001, Math.min(0.05, simDt));
    const mesoHeadingAlpha = 1.0 - Math.exp(-6.8 * clampedOrientDt);
    const macroHeadingAlpha = 1.0 - Math.exp(-4.2 * clampedOrientDt);

    for (let i = 0; i < boidCount; i++) {
      const b = boids[i];

      // Presentation-only interpolation; the helper never mutates Boid4D state.
      interpolatePositionInto(
        this.boidRenderPrevious.get(b),
        b.x,
        b.y,
        b.z,
        this.boidInterpolationAlpha,
        this.dummyObj.position
      );

      // Exponentially smoothed visual heading vector aligned with velocity.
      // At low speed, retain the last valid rendered orientation instead of snapping to identity.
      const vSq = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
      let orientationUpdated = false;
      if (vSq > 0.0001) {
        const invV = 1.0 / Math.sqrt(vSq);
        const dirX = b.vx * invV;
        const dirY = b.vy * invV;
        const dirZ = b.vz * invV;

        if (b.headingX === undefined || b.headingY === undefined || b.headingZ === undefined) {
          b.headingX = dirX;
          b.headingY = dirY;
          b.headingZ = dirZ;
        } else {
          const alpha = b.regime === 'macro_pelagic' ? macroHeadingAlpha : mesoHeadingAlpha;
          b.headingX += (dirX - b.headingX) * alpha;
          b.headingY += (dirY - b.headingY) * alpha;
          b.headingZ += (dirZ - b.headingZ) * alpha;
        }

        this.tmpHeading.set(b.headingX, b.headingY, b.headingZ);
        if (this.tmpHeading.lengthSq() > 0.0001) {
          this.tmpHeading.normalize();
          b.headingX = this.tmpHeading.x;
          b.headingY = this.tmpHeading.y;
          b.headingZ = this.tmpHeading.z;

          // Up-stabilized orthonormal look basis (+X = forward, +Y = dorsal up, +Z = lateral right).
          const refUp = Math.abs(this.tmpHeading.y) < 0.985 ? this.upVec : this.tmpAltUp;
          this.tmpRight.crossVectors(this.tmpHeading, refUp).normalize();
          this.tmpLookUp.crossVectors(this.tmpRight, this.tmpHeading).normalize();
          this.tmpRotMat.makeBasis(this.tmpHeading, this.tmpLookUp, this.tmpRight);
          this.targetQuat.setFromRotationMatrix(this.tmpRotMat);

          // Centripetal hydrodynamic turn banking into the turn around local forward (+X) axis.
          const bank = Math.max(-0.68, Math.min(0.68, -(b.smoothBank ?? 0) * 0.85));
          if (Math.abs(bank) > 0.0005) {
            this.tmpBankQuat.setFromAxisAngle(this.xAxis, bank);
            this.targetQuat.multiply(this.tmpBankQuat);
          }
          orientationUpdated = true;
        }
      }

      let retainedOrientation = this.boidRenderOrientation.get(b);
      if (orientationUpdated) {
        if (!retainedOrientation) {
          retainedOrientation = new THREE.Quaternion();
          this.boidRenderOrientation.set(b, retainedOrientation);
        }
        retainedOrientation.copy(this.targetQuat);
      } else if (retainedOrientation) {
        this.targetQuat.copy(retainedOrientation);
      } else {
        this.targetQuat.identity();
      }

      this.dummyObj.quaternion.copy(this.targetQuat);
      this.dummyObj.scale.set(b.scale, b.scale, b.scale);
      this.dummyObj.updateMatrix();

      this.fishMesh.setMatrixAt(i, this.dummyObj.matrix);

      if (
        inspectedBoidId &&
        (b.id === inspectedBoidId || (!b.id && inspectedBoidId === `boid_${i}`))
      ) {
        this.firstPersonRenderPosition.copy(this.dummyObj.position);
        this.firstPersonRenderOrientation.copy(this.dummyObj.quaternion);
        this.firstPersonRenderScale = b.scale;
        this.firstPersonRenderTransformValid = true;
      }

      // Packed attributes for GPU shader
      const i4 = i * 4;
      stateArr[i4 + 0] = b.projectionCue ?? 0.0;
      stateArr[i4 + 1] = b.temporalAlpha;
      stateArr[i4 + 2] = b.speciesIndex;
      stateArr[i4 + 3] = b.bioluminescence;
    }

    const projModeUniform = this.projectionModeToUniform(this.boidSim.projectionConfig.mode);
    this.fishMaterial.uniforms.uProjectionMode.value = projModeUniform;

    if (boidCount > 0) {
      this.fishMesh.instanceMatrix.clearUpdateRanges();
      this.fishMesh.instanceMatrix.addUpdateRange(0, boidCount * 16);
      this.fishMesh.instanceMatrix.needsUpdate = true;

      this.attrBoidState.clearUpdateRanges();
      this.attrBoidState.addUpdateRange(0, boidCount * 4);
      this.attrBoidState.needsUpdate = true;
    }

    // Consume the exact interpolated position and banked quaternion used by the fish instance.
    // Mouse-look remains strictly in the presentation layer and never mutates Boid4D state.
    if (this.isFirstPersonCamera && this.firstPersonRenderTransformValid) {
      const lookAlpha = 1.0 - Math.exp(-12.0 * dt);
      this.firstPersonYaw += (this.firstPersonTargetYaw - this.firstPersonYaw) * lookAlpha;
      this.firstPersonPitch += (this.firstPersonTargetPitch - this.firstPersonPitch) * lookAlpha;
      setFirstPersonCameraPosition(
        this.firstPersonRenderPosition,
        this.firstPersonRenderOrientation,
        this.firstPersonRenderScale,
        this.firstPersonCameraPosition
      );
      composeFirstPersonCameraQuaternion(
        this.firstPersonRenderOrientation,
        this.firstPersonYaw,
        this.firstPersonPitch,
        this.firstPersonCameraQuaternion
      );
      if (this.firstPersonTransitionBlend < 1) {
        this.firstPersonTransitionBlend = Math.min(1, this.firstPersonTransitionBlend + dt / 0.65);
        const blend = this.firstPersonTransitionBlend * this.firstPersonTransitionBlend * (3 - 2 * this.firstPersonTransitionBlend);
        this.camera.position.copy(this.firstPersonTransitionStartPosition).lerp(this.firstPersonCameraPosition, blend);
        this.camera.quaternion.copy(this.firstPersonTransitionStartOrientation).slerp(this.firstPersonCameraQuaternion, blend);
      } else {
        this.camera.position.copy(this.firstPersonCameraPosition);
        this.camera.quaternion.copy(this.firstPersonCameraQuaternion);
      }
      this.camera.updateMatrixWorld();
    } else if (this.isFirstPersonCamera) {
      this.setFirstPersonCamera(false);
    }

    // Morphological & Option 3 attributes update (upload active slice only; static genome buffers only when dirty)
    const activeMorphCount = Math.min(boidCount, this.morphologyManager.maxCount);
    if (activeMorphCount > 0) {
      if (this.morphologyManager.consumeStaticAttributesDirty()) {
        this.attrMorphology.clearUpdateRanges();
        this.attrMorphology.addUpdateRange(0, activeMorphCount * 4);
        this.attrMorphology.needsUpdate = true;

        this.attrSignature.clearUpdateRanges();
        this.attrSignature.addUpdateRange(0, activeMorphCount * 4);
        this.attrSignature.needsUpdate = true;

        this.attrGielis.clearUpdateRanges();
        this.attrGielis.addUpdateRange(0, activeMorphCount * 4);
        this.attrGielis.needsUpdate = true;
      }

      this.attrPosture.clearUpdateRanges();
      this.attrPosture.addUpdateRange(0, activeMorphCount * 4);
      this.attrPosture.needsUpdate = true;

      this.attrWavePhase.clearUpdateRanges();
      this.attrWavePhase.addUpdateRange(0, activeMorphCount);
      this.attrWavePhase.needsUpdate = true;

      this.attrBauplan.clearUpdateRanges();
      this.attrBauplan.addUpdateRange(0, activeMorphCount * 4);
      this.attrBauplan.needsUpdate = true;

      this.attrEidonomy.clearUpdateRanges();
      this.attrEidonomy.addUpdateRange(0, activeMorphCount * 4);
      this.attrEidonomy.needsUpdate = true;

      this.attrPigment.clearUpdateRanges();
      this.attrPigment.addUpdateRange(0, activeMorphCount * 3);
      this.attrPigment.needsUpdate = true;
    }
    benchmarkEngine.markStage('instancedFish');

    // 3b. Update Micro-Firefly Swarm (Bioluminescent plankton instances)
    const fireflies = this.boidSim.fireflies;
    const ffCount = Math.min(fireflies.length, 650);
    this.fireflySystem.mesh.count = ffCount;

    const ffFlashArr = this.fireflySystem.attrFlashIntensity.array as Float32Array;
    const ffAlphaArr = this.fireflySystem.attrTemporalAlpha.array as Float32Array;
    const ffColorArr = this.fireflySystem.attrColorType.array as Float32Array;
    const ffCueArr = this.fireflySystem.attrProjectionCue.array as Float32Array;

    for (let i = 0; i < ffCount; i++) {
      const ff = fireflies[i];
      this.dummyObj.position.set(ff.x, ff.y, ff.z);
      this.dummyObj.quaternion.identity();
      this.dummyObj.scale.set(ff.scale, ff.scale, ff.scale);
      this.dummyObj.updateMatrix();

      this.fireflySystem.mesh.setMatrixAt(i, this.dummyObj.matrix);
      ffFlashArr[i] = ff.flashIntensity;
      ffAlphaArr[i] = ff.temporalAlpha;
      ffColorArr[i] = ff.colorType;
      ffCueArr[i] = ff.projectionCue ?? 0.0;
    }

    this.fireflySystem.mesh.instanceMatrix.needsUpdate = true;
    this.fireflySystem.attrFlashIntensity.needsUpdate = true;
    this.fireflySystem.attrTemporalAlpha.needsUpdate = true;
    this.fireflySystem.attrColorType.needsUpdate = true;
    this.fireflySystem.attrProjectionCue.needsUpdate = true;
    this.fireflySystem.material.uniforms.uTime.value = elapsedTime;
    this.fireflySystem.material.uniforms.uProjectionMode.value = projModeUniform;
    benchmarkEngine.markStage('instancedFireflies');

    this.updateDiagnosticPairOverlay();
    this.updateTrackedOrganismTrajectory();
    this.updateTrackedOrganismPerceptionLinks();

    // 4. Update Dynamic Lighting responding to boid flocking movement
    const sc = this.boidSim.schoolCenter;
    this.boidClusterLight.position.set(sc.x, sc.y, sc.z);
    this.fishMaterial.uniforms.uTime.value = elapsedTime;
    this.fishMaterial.uniforms.uSchoolCenter.value.set(sc.x, sc.y, sc.z);

    // Update Volumetric God Rays scattering responding to school position & kinetic activity
    this.godRaysMaterial.uniforms.uTime.value = elapsedTime;
    this.godRaysMaterial.uniforms.uSchoolCenter.value.set(sc.x, sc.y, sc.z);
    this.godRaysMaterial.uniforms.uSchoolActivity.value = this.boidSim.schoolActivity;

    // 5. Blend continuous 4D Biome Field with Ecology projection
    const proj = this.ecologySim
      ? this.ecologySim.environment.getVisualProjection(this.ecologySim.observer.state)
      : null;

    // Modulate scene lighting & subtle IBL reflections gently with biome palette & underwater weather while preserving circadian cycle
    const envDaylight = THREE.MathUtils.clamp((this.circadianTopIntensity - 0.95) / 1.85, 0.08, 1.0);
    this.scene.environmentIntensity =
      (0.08 + 0.18 * envDaylight * (1.0 - Math.min(0.65, biome.abyssalGlow * 0.65))) *
        (0.75 + 0.25 * weather.cloudFlicker) +
      weather.thunderFlash * 0.22;

    if (this.ambientLight) {
      this.tmpBiomeColor.setRGB(biome.ambientColor[0] * 1.4, biome.ambientColor[1] * 1.4, biome.ambientColor[2] * 1.4);
      this.ambientLight.color.copy(this.circadianAmbientColor).lerp(this.tmpBiomeColor, 0.45);
      this.ambientLight.intensity =
        this.circadianAmbientIntensity * (0.85 + 0.15 * weather.cloudFlicker) + weather.thunderFlash * 0.65;
    }
    if (this.topAquariumLight) {
      this.tmpBiomeColor.setRGB(biome.lightColor[0], biome.lightColor[1], biome.lightColor[2]);
      this.topAquariumLight.color.copy(this.circadianTopColor).lerp(this.tmpBiomeColor, 0.35);
      if (weather.thunderFlash > 0.01) {
        this.tmpBiomeColor.setRGB(0.82, 0.94, 1.0);
        this.topAquariumLight.color.lerp(this.tmpBiomeColor, Math.min(0.65, weather.thunderFlash * 0.7));
      }
      this.topAquariumLight.intensity =
        this.circadianTopIntensity * weather.cloudFlicker + weather.thunderFlash * 1.85;
    }
    if (this.substrateFillLight) {
      this.substrateFillLight.color.setRGB(biome.lightColor[0], biome.lightColor[1], biome.lightColor[2]);
    }
    if (this.backMat) {
      this.tmpBiomeColor.setRGB(biome.deepWaterColor[0] * 1.6, biome.deepWaterColor[1] * 1.6, biome.deepWaterColor[2] * 1.6);
      this.backMat.color.copy(this.circadianBackColor).lerp(this.tmpBiomeColor, 0.55);
    }
    if (this.godRaysMaterial?.uniforms) {
      this.tmpBiomeColor.setRGB(biome.topWaterColor[0] * 1.4, biome.topWaterColor[1] * 1.4, biome.topWaterColor[2] * 1.4);
      this.godRaysMaterial.uniforms.uWaterColor.value
        .copy(this.circadianRayColor)
        .lerp(this.tmpBiomeColor, 0.55);
      this.godRaysMaterial.uniforms.uRayIntensity.value =
        (this.circadianRayIntensity *
          (0.45 + 0.55 * biome.godRayIntensity) *
          weather.cloudFlicker *
          (0.45 + 0.55 * weather.causticModulation) +
          weather.thunderFlash * 0.85) *
        (1.0 + 0.14 * this.passiveBlend);
      if (this.topAquariumLight && this.godRaysMaterial.uniforms.uTopLightColor) {
        this.godRaysMaterial.uniforms.uTopLightColor.value.copy(this.topAquariumLight.color);
      }
      if (this.godRaysMaterial.uniforms.uChop) {
        this.godRaysMaterial.uniforms.uChop.value = weather.surfaceChop;
      }
    }

    // Harmonize room background subtly with diurnal lighting
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.baseRoomBgColor).lerp(this.circadianBackColor, 0.28);
    }

    // Update Volumetric Water Atmosphere shader (blending BiomeField4D, Ecology projection & Circadian illumination)
    if (this.waterAtmosphereMat?.uniforms) {
      this.waterAtmosphereMat.uniforms.uTime.value = elapsedTime;
      const projWeight = proj ? 0.32 : 0.0;
      const biomeWeight = 1.0 - projWeight;
      const circadianNightMix = 1.0 - envDaylight;

      if (proj) {
        this.tmpWaterTopColor.setRGB(
          proj.waterVolume.topWaterColor[0] * projWeight + biome.topWaterColor[0] * biomeWeight,
          proj.waterVolume.topWaterColor[1] * projWeight + biome.topWaterColor[1] * biomeWeight,
          proj.waterVolume.topWaterColor[2] * projWeight + biome.topWaterColor[2] * biomeWeight
        );
        this.tmpWaterDeepColor.setRGB(
          proj.waterVolume.deepWaterColor[0] * projWeight + biome.deepWaterColor[0] * biomeWeight,
          proj.waterVolume.deepWaterColor[1] * projWeight + biome.deepWaterColor[1] * biomeWeight,
          proj.waterVolume.deepWaterColor[2] * projWeight + biome.deepWaterColor[2] * biomeWeight
        );
        const projTurb = proj.waterVolume.extinctionCoefficient * 4.0;
        const biomeTurb = biome.turbidity * 2.2;
        this.waterAtmosphereMat.uniforms.uTurbidity.value =
          projTurb * projWeight + biomeTurb * biomeWeight + weather.turbidityBoost * 1.8;
        this.waterAtmosphereMat.uniforms.uExtinction.value =
          proj.waterVolume.extinctionCoefficient * projWeight + biome.turbidity * biomeWeight + weather.turbidityBoost * 0.35;
        const projClarity = Math.max(0.05, 1.0 - proj.waterVolume.extinctionCoefficient * 3.0);
        const biomeClarity = Math.max(0.15, 1.0 - biome.turbidity * 2.1);
        this.waterAtmosphereMat.uniforms.uClarity.value = Math.max(
          0.1,
          projClarity * projWeight + biomeClarity * biomeWeight - weather.turbidityBoost * 0.65
        );
        this.waterAtmosphereMat.uniforms.uDepthHaze.value =
          proj.waterVolume.depthHazeDensity * projWeight + biome.depthHaze * biomeWeight + weather.turbidityBoost * 0.45;
        this.waterAtmosphereMat.uniforms.uCausticStrength.value =
          (proj.waterVolume.causticStrength * projWeight + biome.causticStrength * biomeWeight) *
          weather.causticModulation *
          weather.cloudFlicker;
      } else {
        this.tmpWaterTopColor.setRGB(
          biome.topWaterColor[0],
          biome.topWaterColor[1],
          biome.topWaterColor[2]
        );
        this.tmpWaterDeepColor.setRGB(
          biome.deepWaterColor[0],
          biome.deepWaterColor[1],
          biome.deepWaterColor[2]
        );
        this.waterAtmosphereMat.uniforms.uTurbidity.value = biome.turbidity * 2.2 + weather.turbidityBoost * 1.8;
        this.waterAtmosphereMat.uniforms.uExtinction.value = biome.turbidity + weather.turbidityBoost * 0.35;
        this.waterAtmosphereMat.uniforms.uClarity.value = Math.max(
          0.1,
          Math.max(0.15, 1.0 - biome.turbidity * 2.1) - weather.turbidityBoost * 0.65
        );
        this.waterAtmosphereMat.uniforms.uDepthHaze.value = biome.depthHaze + weather.turbidityBoost * 0.45;
        this.waterAtmosphereMat.uniforms.uCausticStrength.value =
          biome.causticStrength * weather.causticModulation * weather.cloudFlicker;
      }

      // Couple surface & benthic water tint cleanly to circadian dawn/sunset/twilight/midnight mood
      this.tmpColorB.copy(this.circadianTopColor).multiplyScalar(0.26 + 0.38 * envDaylight);
      this.waterAtmosphereMat.uniforms.uTopColor.value
        .copy(this.tmpWaterTopColor)
        .lerp(this.tmpColorB, 0.25 + 0.42 * circadianNightMix);

      this.tmpColorB.copy(this.circadianBackColor).multiplyScalar(0.55);
      this.waterAtmosphereMat.uniforms.uDeepColor.value
        .copy(this.tmpWaterDeepColor)
        .lerp(this.tmpColorB, 0.20 + 0.48 * circadianNightMix);

      this.waterAtmosphereMat.uniforms.uSunIntensity.value = Math.max(
        0.12,
        (0.28 + 0.62 * envDaylight) * weather.cloudFlicker + weather.thunderFlash * 0.65
      );
    }

    // Blend hydrodynamic flow & turbulence across Ecology projection, Biome field, and Underwater Weather
    if (proj) {
      this.tmpBiomeFlow.set(
        proj.flow.flowVelocity.x * 0.55 + biome.flowVelocity[0] * 0.45 + weather.surgeFlowX,
        proj.flow.flowVelocity.y * 0.55 + biome.flowVelocity[1] * 0.45 + weather.surgeFlowY,
        proj.flow.flowVelocity.z * 0.55 + biome.flowVelocity[2] * 0.45 + weather.surgeFlowZ
      );
    } else {
      this.tmpBiomeFlow.set(
        biome.flowVelocity[0] + weather.surgeFlowX,
        biome.flowVelocity[1] + weather.surgeFlowY,
        biome.flowVelocity[2] + weather.surgeFlowZ
      );
    }
    const effectiveFlow = this.tmpBiomeFlow;
    const effectiveTurb = Math.min(
      1.0,
      (proj ? proj.flow.turbulence * 0.55 + biome.turbulence * 0.45 : biome.turbulence) + weather.turbulenceBoost
    );

    // Update Suspended Marine Snow / Weather Particulates
    if (this.particleSystem) {
      const count = proj
        ? Math.round(proj.particles.targetCount * 0.45 + biome.particleDensity * 0.55)
        : Math.round(biome.particleDensity);
      const opacity = proj ? proj.particles.opacity : 0.48;
      const sizeScale = proj ? proj.particles.sizeScale : 1.0;
      this.particleSystem.update(simDt, elapsedTime, effectiveFlow, effectiveTurb, count, opacity, sizeScale, weather);
    }

    // Update Benthic Sediment & Erosion Plumes (+ weather silt squall saltation wisps)
    if (this.sedimentSystem) {
      this.sedimentSystem.setBiomeTint(biome.sandTint);
      if (simDt > 0 && weather.siltEmitRate > 0.15) {
        this.weatherSiltAccumulator += simDt * weather.siltEmitRate;
        while (this.weatherSiltAccumulator >= 1.0) {
          this.weatherSiltAccumulator -= 1.0;
          const sx = (Math.random() - 0.5) * 24.0;
          const sz = (Math.random() - 0.5) * 9.5;
          const sy = getSandBedHeight(sx, sz) + 0.08;
          this.sedimentSystem.emitErosionWisp(
            sx,
            sy,
            sz,
            effectiveFlow.x * 1.4,
            effectiveFlow.z * 1.4,
            0.35 + weather.benthicShearBoost * 0.85
          );
        }
      }
      this.sedimentSystem.update(simDt, effectiveFlow);
    }

    // Update plant materials with biome light/flow/turbulence, optical shadow map, and abyssal + circadian night glow
    const circadianNight = 0.5 + 0.5 * Math.cos((this.dayNightCycle.currentPhase - 0.88) * Math.PI * 2.0);
    if (this.coralObjects && this.coralObjects.plantMaterials) {
      const effectiveNightGlow = Math.max(circadianNight, biome.abyssalGlow);
      // Scan visible fish and benthic fauna once per frame, shared across all plant materials.
      this.floraColliderSelector.prepareFrame(this.boidSim.boids, this.microFaunaSim?.entities ?? []);
      this.floraRodPool.beginFrame();

      const stepInput = this.tmpRodStepInput;
      stepInput.dt = simDt;
      stepInput.elapsedTime = elapsedTime;
      stepInput.flowX = effectiveFlow.x;
      stepInput.flowY = effectiveFlow.y;
      stepInput.flowZ = effectiveFlow.z;
      stepInput.turbulence = effectiveTurb;
      stepInput.internalWaveField = this.boidSim.internalWaveField;
      stepInput.internalWaveTime = this.boidSim.waveElapsedTime;
      stepInput.vortices = this.boidSim.fluidVortices;
      stepInput.impulseX = 0;
      stepInput.impulseY = 0;
      stepInput.impulseZ = 0;

      // Step headless flora antics (circadian blooms, startle-curl, bio-cascades, pollen, pearling, whip-flicks, night coral spawning)
      const lifecyclePlants = this.coralObjects.plantLifecycleSim?.plants;
      this.tmpAnticInputs.length = 0;
      this.tmpBloomInfos.length = 0;
      let anticEvents: ReturnType<FloraAnticsController['step']> | undefined;
      if (lifecyclePlants && lifecyclePlants.length > 0) {
        for (let pi = 0; pi < lifecyclePlants.length; pi++) {
          const p = lifecyclePlants[pi];
          const root = p.stemMaterial.uniforms.uRootOrigin?.value as THREE.Vector3 | undefined;
          this.tmpAnticInputs.push({
            id: p.id,
            x: root ? root.x : p.origin.x,
            y: root ? root.y : p.origin.y,
            z: root ? root.z : p.origin.z,
            growthScale: p.growthScale,
            wiltAmount: p.wiltAmount,
            bioluminescence: p.genome?.bioluminescence ?? 0.15,
            stage: p.stage,
            isBladderTower: p.genome?.lineage === 'bladder_tower',
          });
        }
        anticEvents = this.floraAntics.step(this.tmpAnticInputs, {
          dt: simDt,
          elapsedTime,
          daylight: envDaylight,
          circadianNight,
          thunderFlash: weather.thunderFlash,
          vortices: this.boidSim.fluidVortices,
          fish: this.boidSim.boids,
          shockOriginX: this.lastVolcanoShock.x,
          shockOriginY: this.lastVolcanoShock.y,
          shockOriginZ: this.lastVolcanoShock.z,
          shockStrength: this.lastVolcanoShock.strength,
        });
        if (simDt > 0) {
          this.lastVolcanoShock.strength = 0;
        }

        const rodSpecP = this.tmpRodSpec;
        for (let pi = 0; pi < lifecyclePlants.length; pi++) {
          const p = lifecyclePlants[pi];
          const antic = this.floraAntics.getState(p.id);
          this.tmpBloomInfos.push({ plant: p, antic });
          if (!antic) continue;

          if (p.stemMaterial.uniforms.uStartleCurl) p.stemMaterial.uniforms.uStartleCurl.value = antic.startleCurl;
          if (p.stemMaterial.uniforms.uBioWavePos) p.stemMaterial.uniforms.uBioWavePos.value = antic.bioWavePos;
          if (p.stemMaterial.uniforms.uBioWaveStrength) p.stemMaterial.uniforms.uBioWaveStrength.value = antic.bioWaveStrength;
          if (p.splatMaterial) {
            if (p.splatMaterial.uniforms.uStartleCurl) p.splatMaterial.uniforms.uStartleCurl.value = antic.startleCurl;
            if (p.splatMaterial.uniforms.uBioWavePos) p.splatMaterial.uniforms.uBioWavePos.value = antic.bioWavePos;
            if (p.splatMaterial.uniforms.uBioWaveStrength) p.splatMaterial.uniforms.uBioWaveStrength.value = antic.bioWaveStrength;
          }

          // Step each lifecycle plant's Verlet rod once with its antic whip/draft impulse so stem & splats stay locked together.
          const root = p.stemMaterial.uniforms.uRootOrigin?.value as THREE.Vector3 | undefined;
          const heightRange = p.stemMaterial.uniforms.uHeightRange?.value as THREE.Vector2 | undefined;
          if (
            root &&
            heightRange &&
            p.stemMaterial.uniforms.uRodOffsets &&
            p.stemMaterial.uniforms.uRodEnabled
          ) {
            const colliderTarget = p.stemMaterial.uniforms.uColliderSpheres
              ? (p.stemMaterial.uniforms.uColliderSpheres.value as THREE.Vector4[])
              : this.tmpRodColliders;
            const colliderCount = this.floraColliderSelector.selectNearestFromPrepared(
              root.x,
              root.y,
              root.z,
              6.0,
              colliderTarget
            );
            if (p.stemMaterial.uniforms.uColliderCount) {
              p.stemMaterial.uniforms.uColliderCount.value = colliderCount;
            }
            rodSpecP.rootX = root.x;
            rodSpecP.rootY = root.y;
            rodSpecP.rootZ = root.z;
            rodSpecP.minY = heightRange.x;
            rodSpecP.maxY = heightRange.y;
            rodSpecP.swayStrength = p.stemMaterial.uniforms.uSwayStrength?.value ?? 0.35;
            rodSpecP.growthScale = p.stemMaterial.uniforms.uGrowthScale?.value ?? p.growthScale;
            stepInput.colliders = colliderTarget;
            stepInput.colliderCount = colliderCount;
            stepInput.impulseX = antic.impulseX;
            stepInput.impulseY = antic.impulseY;
            stepInput.impulseZ = antic.impulseZ;
            this.floraRodPool.stepOnceAndWrite(
              rodSpecP,
              stepInput,
              p.stemMaterial.uniforms.uRodOffsets.value as THREE.Vector3[]
            );
            p.stemMaterial.uniforms.uRodEnabled.value = 1.0;
          }

          if (simDt > 0 && antic.vortexImpulse > 0.05) {
            const rX = root ? root.x : p.origin.x;
            const rZ = root ? root.z : p.origin.z;
            const topY = heightRange ? heightRange.x + (heightRange.y - heightRange.x) * 0.78 * p.growthScale : p.origin.y + 1.5;
            this.boidSim.addFluidVortex(
              rX,
              topY,
              rZ,
              0,
              0.38,
              0,
              antic.vortexImpulse,
              1.65,
              1.3
            );
          }
        }
        stepInput.impulseX = 0;
        stepInput.impulseY = 0;
        stepInput.impulseZ = 0;
      }

      const rodSpec = this.tmpRodSpec;
      for (let i = 0; i < this.coralObjects.plantMaterials.length; i++) {
        const mat = this.coralObjects.plantMaterials[i];
        mat.uniforms.uTime.value = elapsedTime;
        if (mat.uniforms.uLightColor) {
          mat.uniforms.uLightColor.value.setRGB(biome.lightColor[0], biome.lightColor[1], biome.lightColor[2]);
        }
        if (mat.uniforms.uAmbientColor) {
          mat.uniforms.uAmbientColor.value.setRGB(biome.ambientColor[0], biome.ambientColor[1], biome.ambientColor[2]);
        }
        if (mat.uniforms.uWaterFlow) {
          mat.uniforms.uWaterFlow.value.set(effectiveFlow.x, effectiveFlow.y, effectiveFlow.z);
        }
        if (mat.uniforms.uWaterTurbulence) {
          mat.uniforms.uWaterTurbulence.value = effectiveTurb;
        }
        if (mat.uniforms.uCircadianNight) {
          mat.uniforms.uCircadianNight.value = effectiveNightGlow;
        }
        if (mat.uniforms.uColumnFieldTex && mat.uniforms.uColumnFieldTex.value !== this.columnTexture2D) {
          mat.uniforms.uColumnFieldTex.value = this.columnTexture2D;
        }
        const root = mat.uniforms.uRootOrigin?.value as THREE.Vector3 | undefined;
        let colliderTarget: THREE.Vector4[] | undefined;
        let colliderCount = 0;
        if (root) {
          if (mat.uniforms.uColliderSpheres && mat.uniforms.uColliderCount) {
            colliderTarget = mat.uniforms.uColliderSpheres.value as THREE.Vector4[];
            colliderCount = this.floraColliderSelector.selectNearestFromPrepared(
              root.x,
              root.y,
              root.z,
              6.0,
              colliderTarget
            );
            mat.uniforms.uColliderCount.value = colliderCount;
          } else if (mat.uniforms.uRodOffsets && mat.uniforms.uRodEnabled) {
            colliderTarget = this.tmpRodColliders;
            colliderCount = this.floraColliderSelector.selectNearestFromPrepared(
              root.x,
              root.y,
              root.z,
              6.0,
              colliderTarget
            );
          }
        }
        if (
          root &&
          mat.uniforms.uRodOffsets &&
          mat.uniforms.uRodEnabled &&
          mat.uniforms.uHeightRange
        ) {
          const heightRange = mat.uniforms.uHeightRange.value as THREE.Vector2;
          rodSpec.rootX = root.x;
          rodSpec.rootY = root.y;
          rodSpec.rootZ = root.z;
          rodSpec.minY = heightRange.x;
          rodSpec.maxY = heightRange.y;
          rodSpec.swayStrength = mat.uniforms.uSwayStrength?.value ?? 0.35;
          rodSpec.growthScale = mat.uniforms.uGrowthScale?.value ?? 1.0;
          stepInput.colliders = colliderTarget;
          stepInput.colliderCount = colliderCount;
          this.floraRodPool.stepOnceAndWrite(
            rodSpec,
            stepInput,
            mat.uniforms.uRodOffsets.value as THREE.Vector3[]
          );
          mat.uniforms.uRodEnabled.value = 1.0;
        }
      }

      if (this.floraBloomEffects) {
        if (simDt > 0 && anticEvents?.coralSpawnTriggered && this.coralObjects.coralEcosystem) {
          this.floraBloomEffects.spawnCoralMassWave(
            this.coralObjects.coralEcosystem.colonies,
            anticEvents.coralSpawnIntensity
          );
        }
        this.floraBloomEffects.update(
          simDt,
          elapsedTime,
          circadianNight,
          effectiveFlow.x,
          effectiveFlow.z,
          this.tmpBloomInfos
        );
      }
    }

    // Plant lifecycle state is advanced by the shared 60 Hz scheduler above.
    // This render-stage section only refreshes the latest biome context for inspection/UI.
    if (this.coralObjects?.plantLifecycleSim) {
      this.coralObjects.plantLifecycleSim.activeBiomeContext = {
        w: biome.w,
        aliennessBias: biome.aliennessBias,
        preferredLineages: biome.preferredLineages,
      };
    }
    benchmarkEngine.markStage('plantLifecycle');

    // 5c. Update 4D Geological Formations & Hydrothermal Vents
    let activeVentCount = 0;
    if (this.geologicalFormations) {
      this.geologicalFormations.update(
        elapsedTime,
        this.boidSim.currentTimeW,
        biome,
        circadianNight,
        this.landscapeSim,
        this.resolveLocalChronoW
      );
      activeVentCount = this.geologicalFormations.getActiveVents(this.ventTelemetryPool);

      // React to intermittent volcanic antics (smoke bursts, convective vortex shocks, ripples, audio)
      const vAct = this.geologicalFormations.getVolcanoActivity();
      if (simDt > 0 && (vAct.eventKind !== 'none' || vAct.audioCue !== 'none')) {
        const vo = this.geologicalFormations.getVolcanoOriginWorld(
          vAct.eventOrigin,
          this.tmpVolcanoOrigin
        );
        const pan = vo.x / 14.0;
        if (vAct.smokeBurstCount > 0 && this.sedimentSystem) {
          for (let s = 0; s < vAct.smokeBurstCount; s++) {
            this.sedimentSystem.emitVentSmokeWisp(
              vo.x + (Math.random() - 0.5) * 0.35,
              vo.y,
              vo.z + (Math.random() - 0.5) * 0.35,
              1.6 * vAct.updraftMultiplier + Math.random() * 0.85,
              Math.min(1.25, 0.72 + vAct.activityLevel * 0.55),
              true
            );
          }
        }
        if (vAct.vortexImpulse > 0.1) {
          this.boidSim.addFluidVortex(
            vo.x,
            vo.y + 0.55,
            vo.z,
            (Math.random() - 0.5) * 0.65,
            1.45 + vAct.vortexImpulse * 0.45,
            (Math.random() - 0.5) * 0.65,
            vAct.vortexImpulse,
            vAct.eventKind === 'eruption_start' ? 5.2 : 3.8,
            vAct.eventKind === 'eruption_start' ? 3.4 : 2.3
          );
          this.lastVolcanoShock.x = vo.x;
          this.lastVolcanoShock.y = vo.y;
          this.lastVolcanoShock.z = vo.z;
          this.lastVolcanoShock.strength = Math.max(
            this.lastVolcanoShock.strength,
            vAct.eventKind === 'eruption_start'
              ? 1.0
              : vAct.eventKind === 'vent_burp' || vAct.eventKind === 'lava_bomb_volley'
                ? 0.68
                : 0.48
          );
        }
        if (vAct.rippleStrength > 0.05) {
          this.addWaterRipple(vo.x, vo.z, vAct.rippleStrength);
        }
        if (vAct.audioCue === 'rumble') {
          aquariumAudio.playVolcanoRumble(0.55 + vAct.activityLevel * 0.45, pan);
        } else if (vAct.audioCue === 'burp') {
          aquariumAudio.playVolcanoPop(0.75, pan);
        } else if (vAct.audioCue === 'eruption') {
          aquariumAudio.playVolcanoPop(1.0, pan);
          aquariumAudio.playVolcanoRumble(1.0, pan);
        }
      }
    }

    // 5d. Step Coupled 3D Bio-Geomorphological Volumetric Field at ~30 Hz (Blooms, Sand Erosion, Vents, Bioluminescence)
    if (this.volumetricField) {
      this.volumetricAccumDt += simDt;
      while (this.volumetricAccumDt >= 1.0 / 30.0) {
        // Preserve fractional remainder and execute every due 30 Hz field quantum.
        // The previous reset-to-zero path silently discarded sub-step simulation time.
        const stepDt = 1.0 / 30.0;
        this.volumetricAccumDt -= stepDt;
        const fieldStepElapsedTime = elapsedTime - this.volumetricAccumDt;
        const canopyLightNorm = this.topAquariumLight ? this.topAquariumLight.intensity / 2.4 : 1.0;
        this.volumetricField.step({
          dt: stepDt,
          timeW: this.boidSim.currentTimeW,
          elapsedTime: fieldStepElapsedTime,
          globalFlow: effectiveFlow,
          turbidity: effectiveTurb + weather.turbidityBoost,
          abyssalGlow: Math.min(1.0, biome.abyssalGlow + weather.biolumBoost * 0.55),
          circadianNight,
          lightIntensity: canopyLightNorm * weather.cloudFlicker + weather.thunderFlash * 0.5,
          deskLampEnabled: this.deskLampEnabled,
          schoolCenter: this.boidSim.schoolCenter,
          schoolActivity: this.boidSim.schoolActivity,
          boids: this.boidSim.boids,
          foodPellets: this.boidSim.foodPellets,
          plants: this.coralObjects?.plantLifecycleSim?.plants,
          biome,
          landscapeField: this.landscapeSim.field4D,
          vents: activeVentCount > 0 ? this.ventTelemetryPool : undefined,
          vortices: this.boidSim.fluidVortices,
          chronoLens: this.boidSim.chronoLens,
          weatherShearBoost: weather.benthicShearBoost,
          weatherBiolumBoost: weather.biolumBoost,
          weatherBloomBoost: weather.bloomBoost,
          internalWaveField: iwField,
        });

        this.volumeTexture3D.needsUpdate = true;
        this.columnTexture2D.needsUpdate = true;
      }

      if (this.fieldOverlay?.isEnabled()) {
        const envTickToken = Math.floor((this.ecologySim?.clock?.simulationTime ?? 0) * 10);
        this.fieldOverlay.update(this.ecologySim?.fields, this.volumetricField, envTickToken);
      }

      // Emit continuous bedload erosion wisps from active high-shear dune crests
      this.erosionEmitAccumulator += simDt;
      if (simDt > 0 && this.sedimentSystem && this.erosionEmitAccumulator >= 0.14) {
        this.erosionEmitAccumulator = 0;
        const crestCount = this.volumetricField.getTopErosionCrests(this.erosionCrestPool, 0.34);
        if (crestCount > 0) {
          const pick = this.erosionCrestPool[this.frameCount % crestCount];
          this.sedimentSystem.emitErosionWisp(
            pick.x,
            pick.y,
            pick.z,
            pick.flowX,
            pick.flowZ,
            pick.shear
          );
        }
      }

      // Emit hydrothermal black-smoker / white-smoker smoke wisps & subtle thermal audio pulses
      const vSmokeMult = this.geologicalFormations
        ? this.geologicalFormations.getVolcanoActivity().smokeRateMultiplier
        : 1.0;
      this.ventEmitAccumulator += simDt * vSmokeMult;
      if (simDt > 0 && this.sedimentSystem && activeVentCount > 0 && this.ventEmitAccumulator >= 0.10) {
        this.ventEmitAccumulator = 0;
        for (let v = 0; v < activeVentCount; v++) {
          const vt = this.ventTelemetryPool[v];
          if (vt.intensity > 0.12) {
            this.sedimentSystem.emitVentSmokeWisp(
              vt.x,
              vt.y,
              vt.z,
              vt.updraftVy,
              vt.intensity,
              vt.kind === 'black_smoker'
            );
            if (vt.intensity > 0.55) {
              aquariumAudio.playHydrothermalPulse(vt.intensity, vt.x / 14.0);
            }
          }
        }
      }
    }

    // Evaluate near-bed Mode-1 orbital wave surge for sessile corals, kelp, and sea anemones
    const benthicIw = iwField.evaluateAt(0, -6.2, 0, this.boidSim.waveElapsedTime, this.benthicIwSample);
    this.tmpBenthicFlow.set(
      effectiveFlow.x + benthicIw.vx * 0.55,
      effectiveFlow.y + benthicIw.vy * 0.35,
      effectiveFlow.z + benthicIw.vz * 0.55
    );

    // 6. Update multi-phenotype sea anemone ecosystem (benthic anchors, 4D Tau bloom, flow, startle)
    if (this.coralObjects?.anemoneEcosystem) {
      const effectiveNightGlow = Math.max(circadianNight, biome.abyssalGlow);
      this.coralObjects.anemoneEcosystem.columnMaterial.uniforms.uCausticStrength.value =
        this.coralObjects.benthicCausticUniforms.uCausticStrength.value;
      this.coralObjects.anemoneEcosystem.tentacleMaterial.uniforms.uCausticStrength.value =
        this.coralObjects.benthicCausticUniforms.uCausticStrength.value;
      this.coralObjects.anemoneEcosystem.update(
        simDt,
        elapsedTime,
        this.landscapeProjection,
        this.coralObjects.reefMap,
        this.coralObjects.rockMap,
        this.boidSim,
        effectiveNightGlow,
        this.tmpBenthicFlow
      );
    }

    // 6b. Update multi-morphology reef coral colonies (benthic anchors, 4D Tau presence, Chrono-Lens, internal wave plankton pulses)
    if (this.coralObjects?.coralEcosystem) {
      const effectiveNightGlow = Math.max(circadianNight, biome.abyssalGlow);
      this.coralObjects.coralEcosystem.update(
        elapsedTime,
        this.boidSim.currentTimeW,
        this.landscapeProjection,
        this.boidSim,
        effectiveNightGlow,
        this.resolveLocalChronoW,
        iwField
      );
    }

    // 6c. Update multi-morphology seaweed & seagrass meadows (benthic anchors, internal wave sway, 4D Tau, Chrono-Lens)
    if (this.coralObjects?.seaweedEcosystem) {
      const effectiveNightGlow = Math.max(circadianNight, biome.abyssalGlow);
      this.coralObjects.seaweedEcosystem.update(
        elapsedTime,
        this.boidSim.currentTimeW,
        this.landscapeProjection,
        this.boidSim,
        effectiveNightGlow,
        this.resolveLocalChronoW,
        this.tmpBenthicFlow
      );
    }

    // 7. Update Rising Micro-Bubbles (Airstone + Benthic Gas Seep + White-Smoker Seep) & Surface Pop Ripples
    this.bubbleRippleCooldown = Math.max(0, this.bubbleRippleCooldown - simDt);
    this.fishBreachRippleCooldown = Math.max(0, this.fishBreachRippleCooldown - simDt);

    if (this.coralObjects && this.coralObjects.bubblePositions) {
      const pos = this.coralObjects.bubblePositions;
      const vel = this.coralObjects.bubbleVelocities;
      const count = pos.length / 3;

      if (simDt > 0) {
        for (let i = 0; i < count; i++) {
          pos[i * 3 + 1] += vel[i * 3 + 1] * simDt;
          pos[i * 3] += Math.sin(elapsedTime * 5.0 + i) * 0.02;

          // Bubble pops at water surface
          if (pos[i * 3 + 1] > 6.7) {
            if (this.bubbleRippleCooldown <= 0) {
              this.bubbleRippleCooldown = 0.28;
              this.addWaterRipple(pos[i * 3], pos[i * 3 + 2], 0.20);
            }

            if (i >= count - 28 && i < count - 12) {
              // BUBBLE_FIELD_NEXUS_01 benthic gas seep
              pos[i * 3 + 1] = -6.4;
              pos[i * 3] = -1.0 + (Math.random() - 0.5) * 0.65;
              pos[i * 3 + 2] = -2.2 + (Math.random() - 0.5) * 0.65;
            } else if (i >= count - 12 && this.ventTelemetryPool[1]) {
              // White-smoker hydrothermal gas seep
              const ws = this.ventTelemetryPool[1];
              pos[i * 3 + 1] = ws.y;
              pos[i * 3] = ws.x + (Math.random() - 0.5) * 0.4;
              pos[i * 3 + 2] = ws.z + (Math.random() - 0.5) * 0.4;
            } else {
              pos[i * 3 + 1] = -6.5;
              pos[i * 3] = -8.0 + (Math.random() - 0.5) * 0.8;
              pos[i * 3 + 2] = -2.5 + (Math.random() - 0.5) * 0.8;
            }
          }
        }
        this.coralObjects.bubbleSystem.geometry.attributes.position.needsUpdate = true;
      }

      const bMat = this.coralObjects.bubbleSystem.material;
      if (bMat instanceof THREE.ShaderMaterial && bMat.uniforms) {
        bMat.uniforms.uTime.value = elapsedTime;
        bMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
        if (this.topAquariumLight) {
          bMat.uniforms.uTopLightColor.value.copy(this.topAquariumLight.color);
        }
        bMat.uniforms.uDeepColor.value.setRGB(
          biome.deepWaterColor[0],
          biome.deepWaterColor[1],
          biome.deepWaterColor[2]
        );
      }
    }

    // Subtle near-surface fish wake capillary ripples
    if (simDt > 0 && this.fishBreachRippleCooldown <= 0) {
      for (let i = 0; i < boidCount; i++) {
        const b = boids[i];
        if (b.temporalAlpha > 0.35 && b.y > 5.85 && b.speed > 0.7) {
          this.fishBreachRippleCooldown = 0.65;
          this.addWaterRipple(b.x, b.z, 0.26);
          break;
        }
      }
    }

    // 7b. Update GPU Water Surface Meniscus, Snell's Window & Active Ripples
    if (this.waterSurfaceMesh && this.waterSurfaceMat) {
      // Spawn overhead raindrop ripples during Surface Squall
      if (simDt > 0 && weather.rainRippleRate > 0.05) {
        this.rainRippleAccumulator += simDt * weather.rainRippleRate;
        while (this.rainRippleAccumulator >= 1.0) {
          this.rainRippleAccumulator -= 1.0;
          if (this.activeSurfaceRipples.length < 22) {
            this.activeSurfaceRipples.push({
              x: (Math.random() - 0.5) * 25.5,
              z: (Math.random() - 0.5) * 10.2,
              radius: 0.12,
              maxRadius: 3.4 + Math.random() * 2.2,
              amplitude: 0.065 + Math.random() * 0.055 * weather.intensityScale,
              speed: 4.4 + Math.random() * 1.8,
              decay: 1.65,
            });
          }
        }
      }

      // Advance active ripple fronts
      if (simDt > 0) {
        for (let rIdx = this.activeSurfaceRipples.length - 1; rIdx >= 0; rIdx--) {
          const r = this.activeSurfaceRipples[rIdx];
          r.radius += r.speed * simDt;
          r.amplitude *= Math.exp(-r.decay * simDt);
          if (r.amplitude < 0.002 || r.radius > r.maxRadius) {
            this.activeSurfaceRipples.splice(rIdx, 1);
          }
        }
      }

      const wu = this.waterSurfaceMat.uniforms;
      wu.uTime.value = elapsedTime;
      wu.uChop.value = weather.surfaceChop;

      const gpuRippleCount = Math.min(this.activeSurfaceRipples.length, MAX_WATER_RIPPLES);
      wu.uRippleCount.value = gpuRippleCount;
      const startOffset = this.activeSurfaceRipples.length - gpuRippleCount;
      for (let k = 0; k < gpuRippleCount; k++) {
        const r = this.activeSurfaceRipples[startOffset + k];
        wu.uRipples.value[k].set(r.x, r.z, r.radius, r.amplitude);
      }

      if (this.waterAtmosphereMat?.uniforms) {
        wu.uTopColor.value.copy(this.waterAtmosphereMat.uniforms.uTopColor.value);
        wu.uDeepColor.value.copy(this.waterAtmosphereMat.uniforms.uDeepColor.value);
        wu.uClarity.value = this.waterAtmosphereMat.uniforms.uClarity.value;
        wu.uSunIntensity.value = this.waterAtmosphereMat.uniforms.uSunIntensity.value;
      }
      if (this.topAquariumLight) {
        wu.uTopLightColor.value.copy(this.topAquariumLight.color);
      }
      wu.uNightGlow.value = Math.max(circadianNight, biome.abyssalGlow);

      const iwK = iwField.getWavenumber();
      wu.uInternalWavePhase.value = iwField.getAngularFrequency() * this.boidSim.waveElapsedTime;
      wu.uInternalWaveKVec.value.set(iwK * iwField.propDirX, iwK * iwField.propDirZ);
      wu.uInternalWaveNonlinearity.value =
        iwField.mode === 'linear' ? 0.0 : iwField.mode === 'soliton' ? 1.0 : iwField.nonlinearity;
      wu.uInternalWaveSlickStrength.value = Math.max(
        0.0,
        Math.min(1.0, (iwField.amplitude / 1.45) * (1.0 - weather.surfaceChop * 0.72))
      );

      // Sync live surface ripples into Volumetric Sunbeam Curtains so rays refract dynamically
      if (this.godRaysMaterial?.uniforms?.uRipples) {
        this.godRaysMaterial.uniforms.uRippleCount.value = gpuRippleCount;
        const rayRipples = this.godRaysMaterial.uniforms.uRipples.value as THREE.Vector4[];
        for (let k = 0; k < gpuRippleCount; k++) {
          rayRipples[k].copy(wu.uRipples.value[k]);
        }
      }
    }

    if (this.frontGlassUniforms) {
      this.frontGlassUniforms.uGlassTime.value = elapsedTime;
      if (this.topAquariumLight) {
        this.frontGlassUniforms.uGlassLightColor.value.copy(this.topAquariumLight.color);
      }
    }

    // 7c. Update Benthic Floor Caustics & Substrate Modulation (Biome + Ecology + Weather blend)
    if (this.coralObjects?.benthicCausticUniforms) {
      const bcu = this.coralObjects.benthicCausticUniforms;
      bcu.uTime.value = elapsedTime;
      bcu.uBiomeSandTint?.value.setRGB(biome.sandTint[0], biome.sandTint[1], biome.sandTint[2]);
      bcu.uBiomeRockTint?.value.setRGB(biome.rockTint[0], biome.rockTint[1], biome.rockTint[2]);
      bcu.uBiomeCausticTint?.value.setRGB(biome.causticTint[0], biome.causticTint[1], biome.causticTint[2]);
      const baseCaustic = proj
        ? proj.waterVolume.causticStrength * 0.35 + biome.causticStrength * 0.65
        : biome.causticStrength;
      bcu.uCausticStrength.value =
        baseCaustic * weather.causticModulation * weather.cloudFlicker + weather.thunderFlash * 0.75;
      const baseTurb = proj ? proj.signature.turbidity * 0.4 + biome.turbidity * 0.6 : biome.turbidity;
      bcu.uTurbidity.value = Math.min(0.95, baseTurb + weather.turbidityBoost);
      bcu.uClarity.value = Math.max(0.05, 1.0 - bcu.uTurbidity.value);
      bcu.uDetritus.value = proj
        ? Math.max(proj.substrate.detritusDarkening, biome.substrateDarkening * 0.75)
        : biome.substrateDarkening * 0.75;
    }

    // 8. Update Food Pellet Meshes
    this.updateFoodPellets();
    benchmarkEngine.markStage('ambientObjects');

    // 9. Micro-fauna state is advanced inside the shared fixed-step scheduler.
    benchmarkEngine.markStage('microFaunaSim');

    this.microFaunaRenderer.update(simDt);
    benchmarkEngine.markStage('microFaunaRender');

    // 9a. Update Benthic/Pelagic Novelties, Spark Wakes, Phase Rings, Sand 4D Memory Traces & Taxonomic Orders
    if (this.noveltiesManager || this.ordersManager) {
      const effectiveNightGlow = Math.max(circadianNight, biome.abyssalGlow);
      this.noveltiesManager?.update(
        simDt,
        elapsedTime,
        this.boidSim,
        this.landscapeProjection,
        (rx, rz, rStrength) => this.addWaterRipple(rx, rz, rStrength),
        effectiveNightGlow
      );
      if (this.noveltiesManager) {
        this.boidSim.bubbleRingTargets = this.noveltiesManager.activeBubbleRingTargets;
      }
      this.ordersManager?.update(
        simDt,
        elapsedTime,
        this.boidSim,
        this.landscapeProjection,
        effectiveFlow,
        effectiveNightGlow,
        this.camera
      );
      this.sparkWakeSystem?.update(
        simDt,
        elapsedTime,
        this.boidSim,
        effectiveFlow,
        effectiveNightGlow,
        this.deskLampEnabled,
        weather.biolumBoost
      );
      this.phaseShiftEffects?.update(simDt, elapsedTime, this.boidSim, this.camera);
      this.sandMemoryTracker.update(
        simDt,
        this.boidSim.currentTimeW,
        this.boidSim.chronoLens,
        this.boidSim.macroBoidsCache,
        this.coralObjects?.benthicCausticUniforms?.uMemoryTraces?.value
      );
    }

    // 9a2. Update Instanced Soft Contact Shadows on Sand Bed
    this.contactShadowManager?.update({
      rockMap: this.coralObjects?.rockMap,
      reefMap: this.coralObjects?.reefMap,
      microFaunaEntities: this.microFaunaSim?.entities,
      ordersManager: this.ordersManager,
      boids,
      daylightStrength: envDaylight * weather.cloudFlicker + weather.thunderFlash * 0.4,
      sandTint: biome.sandTint,
    });

    // Periodic gentle surface raindrop ripples
    if (simDt > 0) {
      this.raindropCooldown -= simDt;
      if (this.raindropCooldown <= 0) {
        this.raindropCooldown = 2.0 + ((Math.sin(elapsedTime * 7.3) * 0.5 + 0.5) * 1.8);
        const rx = Math.sin(elapsedTime * 4.13) * 10.5;
        const rz = Math.cos(elapsedTime * 5.71) * 4.2;
        this.addWaterRipple(rx, rz, 0.28);
      }
      if (this.vortexAudioCooldown > 0) {
        this.vortexAudioCooldown = Math.max(0, this.vortexAudioCooldown - simDt);
      }
    }

    // 9b. Update Authoritative Acoustic Soundscape Projection (Task 004)
    if (this.ecologySim) {
      this.ecologySim.acousticProjection.listenerPosition = {
        x: this.camera.position.x,
        y: this.camera.position.y,
        z: this.camera.position.z,
      };

      if (this.trackedOrganism) {
        this.ecologySim.acousticProjection.attentionFocus = {
          x: this.trackedOrganism.x,
          y: this.trackedOrganism.y,
          z: this.trackedOrganism.z,
        };
      } else {
        this.ecologySim.acousticProjection.attentionFocus = null;
      }

      const mix = this.ecologySim.acousticProjection.projectMix(this.ecologySim.observer.state);
      aquariumAudio.applyProjectedMix(mix);

      // Play any newly derived discrete acoustic events
      const recentAcousticEvents = this.ecologySim.acousticDerivation.getRecentEvents();
      for (const evt of recentAcousticEvents) {
        if (!this.processedAcousticEventIds.has(evt.id)) {
          this.processedAcousticEventIds.add(evt.id);
          const proj = this.ecologySim.acousticProjection.projectEvent(evt);
          aquariumAudio.playSpatialEvent(proj);
        }
      }
      if (this.processedAcousticEventIds.size > 200) {
        this.processedAcousticEventIds.clear();
      }
    }

    // 10. Render Scene & Screen Space Displacement (SSD) Post-Processing Pipeline
    // Skip redundant 2048x2048 shadow map passes while paused (after initial frame) and update at ~30 Hz when running.
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.autoUpdate = false;
      if (this.totalRenderFrames < 2 || (!isSimPaused && (this.totalRenderFrames % 2 === 0))) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
    if (this.ssdPass && this.ssdPass.config.enabled) {
      this.renderer.setRenderTarget(this.ssdPass.renderTarget);
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      benchmarkEngine.markStage('webglRender');

      // Compute screen space projection coordinates for school center and airstone bubble generator
      const sc = this.boidSim.schoolCenter;
      this.tmpSchoolVec.set(sc.x, sc.y, sc.z);
      this.tmpSchoolVec.project(this.camera);
      this.schoolScreenUv.set(
        (this.tmpSchoolVec.x + 1.0) * 0.5,
        (this.tmpSchoolVec.y + 1.0) * 0.5
      );

      this.tmpBubbleVec.set(-8.0, -6.5, -2.5);
      this.tmpBubbleVec.project(this.camera);
      this.bubbleScreenUv.set(
        (this.tmpBubbleVec.x + 1.0) * 0.5,
        (this.tmpBubbleVec.y + 1.0) * 0.5
      );

      // Throttle heavy screen-space wake updates when observer is ABSENT (Task 006 Priority 7)
      const observerState = this.ecologySim?.observer?.state || 'WATCHING';
      if (observerState !== 'ABSENT') {
        this.ssdPass.update(
          elapsedTime,
          this.schoolScreenUv,
          this.boidSim.schoolActivity,
          this.bubbleScreenUv
        );
      }

      // Always keep camera inverse view-proj and tank-bounded volumetric field in sync
      if (this.volumeTexture3D && this.columnTexture2D) {
        this.tmpWaterTopColor.setRGB(
          biome.topWaterColor[0],
          biome.topWaterColor[1],
          biome.topWaterColor[2]
        );
        this.tmpWaterDeepColor.setRGB(
          biome.deepWaterColor[0],
          biome.deepWaterColor[1],
          biome.deepWaterColor[2]
        );
        const baseHaze = this.waterAtmosphereMat?.uniforms?.uDepthHaze?.value ?? biome.depthHaze;
        this.ssdPass.updateVolumetrics({
          camera: this.camera,
          volumeTexture: this.volumeTexture3D,
          columnTexture: this.columnTexture2D,
          elapsedTime,
          topLightColor: this.topAquariumLight ? this.topAquariumLight.color : this.circadianTopColor,
          topLightIntensity: this.topAquariumLight ? this.topAquariumLight.intensity * 0.55 : 1.0,
          deskLampColor: this.deskLampColor,
          deskLampIntensity: this.deskLampEnabled ? this.deskLampLight.intensity * 0.85 : 0.0,
          waterTopColor: this.tmpWaterTopColor,
          waterDeepColor: this.tmpWaterDeepColor,
          schoolCenter: sc,
          schoolActivity: this.boidSim.schoolActivity,
          baseHaze: baseHaze + weather.turbidityBoost * 0.35,
          abyssalGlow: Math.min(1.0, biome.abyssalGlow + weather.biolumBoost * 0.5),
          activeVents: this.ventTelemetryPool,
        });
      }

      if (this.magmaBloomPass && !this.isSoftwareGl) {
        this.magmaBloomPass.render(this.renderer, null, this.ssdPass.renderTarget, dt, false);
      }
      this.ssdPass.setAutoFocusVignette(this.autoFocusVignette);
      this.renderer.setRenderTarget(null);
      this.ssdPass.render(this.renderer);
      benchmarkEngine.markStage('screenSpaceDisplacement');
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
      benchmarkEngine.markStage('webglRender');
    }

    benchmarkEngine.endFrame(this.renderer.info.render.calls, this.renderer.info.render.triangles);

    // 11. Compute accurate FPS & gently adapt offscreen SSD resolution scale
    this.frameCount++;
    this.totalRenderFrames++;
    const now = performance.now();
    const elapsedMs = now - this.lastFpsTime;
    if (elapsedMs >= 500) {
      this.currentFps = Math.max(1, Math.round((this.frameCount * 1000) / elapsedMs));
      if (this.ssdPass && !this.isSoftwareGl && !isSimPaused && this.frameCount >= 8) {
        const avgFrameMs = elapsedMs / this.frameCount;
        const nextScale = stepAdaptiveRenderScale(this.ssdPass.getRenderScale(), avgFrameMs);
        this.ssdPass.setRenderScale(nextScale);
      }
      this.frameCount = 0;
      this.lastFpsTime = now;
    }
  } catch (err) {
    console.error('Render loop error:', err);
  }
}

  private clampSandToTankInterior(sandMesh: THREE.Mesh) {
    const posAttr = sandMesh.geometry?.attributes?.position;
    if (!posAttr) return;
    const maxHalfX = 14.18;
    const maxHalfZ = 6.18;
    let modified = false;
    for (let i = 0; i < posAttr.count; i++) {
      const lx = posAttr.getX(i);
      const ly = posAttr.getY(i);
      if (lx < -maxHalfX || lx > maxHalfX || ly < -maxHalfZ || ly > maxHalfZ) {
        posAttr.setXY(
          i,
          lx < -maxHalfX ? -maxHalfX : lx > maxHalfX ? maxHalfX : lx,
          ly < -maxHalfZ ? -maxHalfZ : ly > maxHalfZ ? maxHalfZ : ly
        );
        modified = true;
      }
    }
    if (modified) {
      posAttr.needsUpdate = true;
      if (typeof sandMesh.userData?.syncSkirt === 'function') {
        sandMesh.userData.syncSkirt();
      }
    }
  }

  private syncAnemoneBasePositions(elapsedTime: number) {
    this.coralObjects?.anemoneEcosystem?.update(
      0,
      elapsedTime,
      this.landscapeProjection,
      this.coralObjects.reefMap,
      this.coralObjects.rockMap,
      this.boidSim
    );
  }

  private updateFoodPellets() {
    // Zero-allocation update of pooled food meshes
    const pellets = this.boidSim.foodPellets;
    const count = Math.min(pellets.length, this.maxFoodPellets);

    for (let i = 0; i < this.maxFoodPellets; i++) {
      const mesh = this.foodMeshPool[i];
      if (i < count) {
        mesh.position.set(pellets[i].x, pellets[i].y, pellets[i].z);
        mesh.visible = true;
      } else if (mesh.visible) {
        mesh.visible = false;
      }
    }
  }

  public dropFoodAtScreen(screenX: number, screenY: number) {
    const rect = this.container.getBoundingClientRect();
    this.interactionNdc.set(
      ((screenX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((screenY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );
    this.interactionRaycaster.setFromCamera(this.interactionNdc, this.camera);

    // Plane inside aquarium at middle depth (Z = 0)
    if (this.interactionRaycaster.ray.intersectPlane(this.interactionPlane, this.interactionTarget)) {
      const target = this.interactionTarget;
      aquariumAudio.playFoodDrop();

      // Clamp inside tank bounds
      const clampedX = Math.max(-13, Math.min(13, target.x));
      const clampedY = Math.max(-5.5, Math.min(6.5, target.y));
      const clampedZ = (Math.random() - 0.5) * 4.0;

      // Spawn food pellet cluster
      for (let i = 0; i < 3; i++) {
        this.boidSim.addFood(
          clampedX + (Math.random() - 0.5) * 0.8,
          clampedY + (Math.random() - 0.5) * 0.8,
          clampedZ + (Math.random() - 0.5) * 0.8
        );
      }

      this.addWaterRipple(clampedX, clampedZ, 0.45);
      this.volumetricField?.injectImpulse('bloom', clampedX, clampedY, clampedZ, 2.2, 0.28);

      if (this.ecologySim) {
        this.ecologySim.dropFood(clampedX, clampedY, clampedZ, 0.5);
      }
    }
  }

  public stirWaterAtScreen(screenX: number, screenY: number) {
    const rect = this.container.getBoundingClientRect();
    this.interactionNdc.set(
      ((screenX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((screenY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );
    this.interactionRaycaster.setFromCamera(this.interactionNdc, this.camera);

    if (this.interactionRaycaster.ray.intersectPlane(this.interactionPlane, this.interactionTarget)) {
      const target = this.interactionTarget;
      aquariumAudio.playGlassTap();
      this.boidSim.disturbance = {
        x: target.x,
        y: target.y,
        z: target.z,
        strength: 1.0,
      };
      // Micro-fauna reaction (crabs threaten, snails retract, shrimp caridoid dart!)
      this.microFaunaSim.startleNearby(target.x, target.y, target.z, 5.5);
      this.sedimentSystem.spawnPuff(target.x, target.z, 0.85);
      this.addWaterRipple(target.x, target.z, 0.75);
      this.volumetricField?.injectImpulse('silt', target.x, -5.8, target.z, 2.9, 0.6);
      this.volumetricField?.injectImpulse('biolum', target.x, target.y, target.z, 3.2, 0.65);
      if (this.ecologySim) {
        this.ecologySim.triggerDisturbance(0.9);
      }
    }
  }

  public stirVortexAtScreen(screenX: number, screenY: number, dxScreen: number, dyScreen: number) {
    const rect = this.container.getBoundingClientRect();
    this.interactionNdc.set(
      ((screenX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((screenY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );
    this.interactionRaycaster.setFromCamera(this.interactionNdc, this.camera);
    if (!this.interactionRaycaster.ray.intersectPlane(this.interactionPlane, this.interactionTarget)) {
      return;
    }

    const wx = THREE.MathUtils.clamp(this.interactionTarget.x, -13.2, 13.2);
    const wy = THREE.MathUtils.clamp(this.interactionTarget.y, -6.2, 6.2);
    const wz = THREE.MathUtils.clamp(this.interactionTarget.z, -4.5, 4.5);

    const speed = Math.hypot(dxScreen, dyScreen);
    const scale = Math.min(4.2, Math.max(0.8, speed * 0.14));
    const dirX = speed > 0.5 ? (dxScreen / speed) * scale : 0.4;
    const dirY = speed > 0.5 ? (-dyScreen / speed) * scale : 0.4;
    const dirZ = Math.sin(wx * 0.5 + wy * 0.5) * 0.6;

    this.boidSim.addFluidVortex(wx, wy, wz, dirX, dirY, dirZ, 1.85, 4.2, 2.8);
    this.volumetricField?.injectVortex(wx, wy, wz, dirX, dirY, dirZ, 4.2, 1.85, 2.8);
    this.volumetricField?.injectImpulse('biolum', wx, wy, wz, 2.6, 0.35);
    if (wy < -3.6) {
      this.volumetricField?.injectImpulse('silt', wx, -5.9, wz, 2.4, 0.28);
      this.sedimentSystem?.spawnPuff(wx, wz, 0.42);
    }
    this.microFaunaSim.startleNearby(wx, wy, wz, 4.2);

    if (this.vortexAudioCooldown <= 0) {
      this.vortexAudioCooldown = 0.38;
      this.addWaterRipple(wx, wz, 0.45);
      aquariumAudio.playWaterSwirl();
    }
  }

  public setChronoLensAtScreen(screenX: number, screenY: number, active: boolean, offsetW?: number) {
    if (!active) {
      this.boidSim.setChronoLens(false, undefined, undefined, undefined, offsetW);
      return;
    }
    const rect = this.container.getBoundingClientRect();
    this.interactionNdc.set(
      ((screenX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((screenY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );
    this.interactionRaycaster.setFromCamera(this.interactionNdc, this.camera);
    if (!this.interactionRaycaster.ray.intersectPlane(this.interactionPlane, this.interactionTarget)) {
      this.boidSim.setChronoLens(true, undefined, undefined, undefined, offsetW);
      return;
    }
    const wx = THREE.MathUtils.clamp(this.interactionTarget.x, -12.5, 12.5);
    const wy = THREE.MathUtils.clamp(this.interactionTarget.y, -5.8, 5.8);
    const wz = THREE.MathUtils.clamp(this.interactionTarget.z, -4.0, 4.0);
    this.boidSim.setChronoLens(true, wx, wy, wz, offsetW);
  }

  public dropSubstrateWafer(screenX?: number, screenY?: number) {
    if (screenX !== undefined && screenY !== undefined) {
      const rect = this.container.getBoundingClientRect();
      this.interactionNdc.set(
        ((screenX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((screenY - rect.top) / Math.max(1, rect.height)) * 2 + 1
      );
      this.interactionRaycaster.setFromCamera(this.interactionNdc, this.camera);
      if (this.interactionRaycaster.ray.intersectPlane(this.interactionPlane, this.interactionTarget)) {
        const target = this.interactionTarget;
        this.microFaunaSim.dropSubstrateWafer(target.x, target.z);
        this.sedimentSystem.spawnPuff(target.x, target.z, 0.6);
        this.addWaterRipple(target.x, target.z, 0.55);
        this.volumetricField?.injectImpulse('silt', target.x, -6.1, target.z, 2.2, 0.42);
        if (this.ecologySim) {
          this.ecologySim.dropFood(target.x, -6.5, target.z, 0.8);
        }
        return;
      }
    }
    this.microFaunaSim.dropSubstrateWafer();
    this.sedimentSystem.spawnPuff(0, 0, 0.6);
    this.addWaterRipple(0, 0, 0.55);
    this.volumetricField?.injectImpulse('silt', 0, -6.1, 0, 2.2, 0.42);
    if (this.ecologySim) {
      this.ecologySim.dropFood(0, -6.5, 0, 0.8);
    }
  }

  public startleMicroFauna() {
    aquariumAudio.playGlassTap();
    this.microFaunaSim.startleNearby(0, -6.0, 0, 20.0);
  }

  public spawnMicroBubblesAt(x: number, y: number, z: number) {
    if (!this.coralObjects || !this.coralObjects.bubblePositions) return;
    const pos = this.coralObjects.bubblePositions;
    const count = pos.length / 3;
    for (let k = 0; k < 3; k++) {
      const idx = Math.floor(Math.random() * count) * 3;
      pos[idx] = x + (Math.random() - 0.5) * 0.3;
      pos[idx + 1] = y + (Math.random() - 0.5) * 0.3;
      pos[idx + 2] = z + (Math.random() - 0.5) * 0.3;
    }
    this.coralObjects.bubbleSystem.geometry.attributes.position.needsUpdate = true;
  }

  /**
   * Raycast into the 3D water volume to find and select the closest organism (fish or micro-fauna).
   */
  public raycastOrganism(screenX: number, screenY: number): InspectedOrganism | null {
    const rect = this.container.getBoundingClientRect();
    this.interactionNdc.set(
      ((screenX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((screenY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );

    this.interactionRaycaster.setFromCamera(this.interactionNdc, this.camera);
    const ray = this.interactionRaycaster.ray;

    let closestDist = Infinity;
    let selected: InspectedOrganism | null = null;
    const tmpPt = this.raycastTmpPt;

    // 1. Check Boid School & Pelagic Leviathans
    const boids = this.boidSim.boids;
    const wSpan = this.boidSim.bounds.maxW - this.boidSim.bounds.minW;
    const pickFloor =
      this.boidSim.showTemporalEchoes || this.boidSim.projectionConfig.mode !== 'current_slice'
        ? 0.04
        : 0.15;
    for (let i = 0; i < boids.length; i++) {
      const b = boids[i];
      if (b.temporalAlpha < pickFloor) continue;
      tmpPt.set(b.x, b.y, b.z);
      const distToRay = ray.distanceToPoint(tmpPt);
      const maxDist = Math.max(1.5, b.scale * 1.6);
      if (distToRay < maxDist) {
        const depthDist = ray.origin.distanceTo(tmpPt);
        const score = distToRay * 2.5 + depthDist * 0.35;
        if (score < closestDist) {
          closestDist = score;
          const cfg = SPECIES_CONFIGS[b.speciesIndex] || SPECIES_CONFIGS[0];
          const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
          let state = 'Cruising';
          if (b.isBursting) state = 'Burst Propulsion';
          else if (b.speed < 1.0) state = 'Gliding / Coasting';
          else if (b.curiosityTimer && b.curiosityTimer > 0) state = 'Investigating Reef';

          selected = {
            id: b.id || `boid_${i}`,
            type: 'boid',
            speciesIndex: b.speciesIndex,
            ontologyTaxonId: AquariumOntology.resolveNode(cfg.name)?.id,
            name: cfg.name,
            scientificName: this.getScientificName(cfg.name),
            category: cfg.regime === 'macro_pelagic' ? 'Macro Pelagic Leviathan' : 'Meso Schooling Teleost',
            description: cfg.description,
            x: b.x,
            y: b.y,
            z: b.z,
            vx: b.vx,
            vy: b.vy,
            vz: b.vz,
            speed: parseFloat(speed.toFixed(2)),
            w: parseFloat(b.w.toFixed(1)),
            temporalAlpha: parseFloat(b.temporalAlpha.toFixed(2)),
            projectionBand: b.projectionBand,
            sliceDeltaW: parseFloat(toroidalDistanceW(b.w, this.boidSim.currentTimeW, wSpan).toFixed(1)),
            scale: parseFloat(b.scale.toFixed(2)),
            state,
            energy: Math.min(100, Math.round(65 + Math.sin(b.swimPhase) * 20)),
            alertness: b.isBursting ? 0.8 : 0.2,
            colorHex: cfg.regime === 'macro_pelagic' ? '#c084fc' : '#38bdf8',
          };
        }
      }
    }

    // 2. Check Benthic & Epibenthic Micro-Fauna (Crabs, Snails, Shrimp, Medusae)
    const entities = this.microFaunaSim.entities;
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i];
      tmpPt.set(e.x, e.y, e.z);
      const distToRay = ray.distanceToPoint(tmpPt);
      const maxDist = Math.max(1.4, e.sizeScale * 1.5);
      if (distToRay < maxDist) {
        const depthDist = ray.origin.distanceTo(tmpPt);
        const score = distToRay * 2.5 + depthDist * 0.35;
        if (score < closestDist) {
          closestDist = score;
          const speed = Math.sqrt(e.vx * e.vx + e.vy * e.vy + e.vz * e.vz);
          const stateFormatted = e.state
            .split('_')
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');

          selected = {
            id: e.id,
            type: 'microfauna',
            ontologyTaxonId: AquariumOntology.resolveNode(e.species)?.id,
            name: e.name,
            scientificName: this.getScientificName(e.species),
            category: this.getCategoryLabel(e.category, e.species),
            description: this.getMicroFaunaDescription(e),
            x: e.x,
            y: e.y,
            z: e.z,
            vx: e.vx,
            vy: e.vy,
            vz: e.vz,
            speed: parseFloat(speed.toFixed(2)),
            scale: parseFloat(e.sizeScale.toFixed(2)),
            state: stateFormatted,
            energy: Math.round(e.energy),
            alertness: parseFloat(e.alertness.toFixed(2)),
            colorHex: '#2dd4bf',
          };
        }
      }
    }

    // 3. Check Multi-Phenotype Sea Anemones
    if (this.coralObjects?.anemoneEcosystem) {
      const hitAnemone = this.coralObjects.anemoneEcosystem.raycast(ray);
      if (hitAnemone && hitAnemone.score < closestDist) {
        closestDist = hitAnemone.score;
        selected = this.coralObjects.anemoneEcosystem.toInspectedOrganism(hitAnemone.individual);
      }
    }

    // 4. Check Multi-Morphology Reef Corals
    if (this.coralObjects?.coralEcosystem) {
      const hitCoral = this.coralObjects.coralEcosystem.raycast(ray);
      if (hitCoral && hitCoral.score < closestDist) {
        closestDist = hitCoral.score;
        selected = this.coralObjects.coralEcosystem.toInspectedOrganism(hitCoral.colony);
      }
    }

    // 5. Check Multi-Morphology Seaweed & Seagrass Meadows
    if (this.coralObjects?.seaweedEcosystem) {
      const hitSeaweed = this.coralObjects.seaweedEcosystem.raycast(ray);
      if (hitSeaweed && hitSeaweed.score < closestDist) {
        closestDist = hitSeaweed.score;
        selected = this.coralObjects.seaweedEcosystem.toInspectedOrganism(hitSeaweed.clump);
      }
    }

    // 6. Check Taxonomic Marine Orders (Nudibranchs, Sea Stars, Brittle Stars, Giant Clams, Seahorses, Cuttlefish, Feather Stars, Salps)
    if (this.ordersManager) {
      const hitOrder = this.ordersManager.raycast(ray);
      if (hitOrder && hitOrder.score < closestDist) {
        closestDist = hitOrder.score;
        selected = hitOrder.organism;
      }
    }

    if (selected) {
      this.trackedOrganism = selected;
      aquariumAudio.playTemporalChime(1.15);
      this.onOrganismSelect?.(selected);
    }
    return selected;
  }

  private readonly centralReefObstacle: Obstacle3D = {
    id: 'central_reef_mound',
    x: 0.0,
    y: -6.2,
    z: -1.0,
    rx: 2.35,
    ry: 0.48,
    rz: 1.88,
    repelStrength: 1.25,
  };

  /**
   * Synchronizes boid & food obstacle ellipsoids to live 4D-projected rock and brain coral meshes
   * with zero per-frame allocations.
   */
  private syncBoidObstaclesFromScene(): void {
    if (!this.coralObjects) return;
    const rockMap = this.coralObjects.rockMap;
    const reefMap = this.coralObjects.reefMap;
    const obstacles = this.boidSim.obstacles;

    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      let mesh: THREE.Mesh | undefined;
      let factor = 0.88;

      switch (obs.id) {
        case 'rock_left_deep':
          mesh = rockMap?.get('ROCK_001');
          break;
        case 'rock_left_front':
          mesh = rockMap?.get('ROCK_002');
          break;
        case 'rock_right_deep':
          mesh = rockMap?.get('ROCK_003');
          break;
        case 'rock_right_front':
          mesh = rockMap?.get('ROCK_004');
          break;
        case 'rock_center_bed':
          mesh = rockMap?.get('ROCK_005');
          break;
        case 'brain_coral_left':
          mesh = reefMap?.get('REEF_001');
          factor = 0.82;
          break;
        case 'brain_coral_right':
          mesh = reefMap?.get('REEF_002');
          factor = 0.82;
          break;
        default:
          break;
      }

      if (!mesh) continue;
      if (!mesh.visible) {
        obs.rx = 0;
        obs.ry = 0;
        obs.rz = 0;
      } else {
        obs.x = mesh.position.x;
        obs.y = mesh.position.y;
        obs.z = mesh.position.z;
        obs.rx = Math.abs(mesh.scale.x) * factor;
        obs.ry = Math.abs(mesh.scale.y) * factor;
        obs.rz = Math.abs(mesh.scale.z) * factor;
      }
    }

    const structureMesh = reefMap?.get('STRUCTURE_001');
    if (structureMesh) {
      if (!structureMesh.visible) {
        this.centralReefObstacle.rx = 0;
        this.centralReefObstacle.ry = 0;
        this.centralReefObstacle.rz = 0;
      } else {
        this.centralReefObstacle.x = structureMesh.position.x;
        this.centralReefObstacle.y = structureMesh.position.y;
        this.centralReefObstacle.z = structureMesh.position.z;
        this.centralReefObstacle.rx = Math.abs(structureMesh.scale.x) * 0.94;
        this.centralReefObstacle.ry = Math.abs(structureMesh.scale.y) * 0.42;
        this.centralReefObstacle.rz = Math.abs(structureMesh.scale.z) * 0.94;
      }
    }
  }

  /**
   * Retrieves live coordinate, velocity, and state for the currently inspected organism.
   */
  public getInspectedOrganismLiveData(id: string): InspectedOrganism | null {
    if (!id) return null;
    const b = this.boidSim.boids.find((item) => item.id === id) ||
      (id.startsWith('boid_') ? this.boidSim.boids[parseInt(id.replace('boid_', ''), 10)] : undefined);

    if (b) {
      const cfg = SPECIES_CONFIGS[b.speciesIndex] || SPECIES_CONFIGS[0];
      const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
      let state = 'Cruising';
      if (b.behaviourType) {
        state = b.behaviourType.charAt(0).toUpperCase() + b.behaviourType.slice(1);
        if (b.isBursting) state += ' (Burst)';
      } else if (b.isBursting) {
        state = 'Burst Propulsion';
      } else if (b.speed < 1.0) {
        state = 'Gliding / Coasting';
      } else if (b.curiosityTimer && b.curiosityTimer > 0) {
        state = 'Investigating Reef';
      }

      const localAcoustic = this.ecologySim?.acousticField.sampleAt(b.x, b.y, b.z);
      const signature = this.ecologySim?.acousticField.getSignature();
      const perceivedAcousticDb = signature ? signature.estimated_loudness_db + ((localAcoustic?.ambient_gain ?? 0.25) - 0.25) * 10.0 : -36.0;
      const recentEvents = this.ecologySim?.acousticDerivation.getRecentEvents() || [];
      const nearbyEvent = recentEvents.find((e) => Math.hypot(e.location.x - b.x, e.location.y - b.y, e.location.z - b.z) < 9.0);

      let acousticSensorySummary = 'Equilibrium: gentle laminar flow murmur';
      if (b.isBursting) {
        acousticSensorySummary = 'Lateral line: rapid hydrodynamic displacement / startle burst';
      } else if (nearbyEvent) {
        const dist = Math.hypot(nearbyEvent.location.x - b.x, nearbyEvent.location.y - b.y, nearbyEvent.location.z - b.z);
        acousticSensorySummary = `Hearing ${nearbyEvent.source.replace(/_/g, ' ')} (${dist.toFixed(1)}m away)`;
      }

      const wSpan = this.boidSim.bounds.maxW - this.boidSim.bounds.minW;
      const linkedAgentId = b.ecologicalAgentId || b.id || id;
      const linkedAgent = this.ecologySim?.agents.find((a) => a.id === linkedAgentId) ?? null;
      const telemetry = this.trajectoryInspector.inspectBoidState(id, b, {
        simulationTime: this.boidSim.simulationTime,
        currentTimeW: this.boidSim.currentTimeW,
        wPeriod: wSpan,
        neighborRadius: this.boidSim.neighborRadius,
        separationRadius: this.boidSim.separationRadius,
        foodSenseRadius: this.boidSim.foodSenseRadius,
        waterTurbidity: this.ecologySim?.environment?.water?.turbidity ?? 0,
        linkedAgent,
      });

      return {
        id,
        type: 'boid',
        speciesIndex: b.speciesIndex,
        ontologyTaxonId: AquariumOntology.resolveNode(cfg.name)?.id,
        name: cfg.name,
        scientificName: this.getScientificName(cfg.name),
        category: cfg.regime === 'macro_pelagic' ? 'Macro Pelagic Leviathan' : 'Meso Schooling Teleost',
        description: cfg.description,
        x: b.x,
        y: b.y,
        z: b.z,
        vx: b.vx,
        vy: b.vy,
        vz: b.vz,
        speed: parseFloat(speed.toFixed(2)),
        w: parseFloat(b.w.toFixed(1)),
        temporalAlpha: parseFloat(b.temporalAlpha.toFixed(2)),
        projectionBand: b.projectionBand,
        sliceDeltaW: parseFloat(toroidalDistanceW(b.w, this.boidSim.currentTimeW, wSpan).toFixed(1)),
        scale: parseFloat(b.scale.toFixed(2)),
        state,
        energy: b.energyLevel !== undefined
          ? Math.round(b.energyLevel)
          : Math.min(100, Math.round(65 + Math.sin(b.swimPhase) * 20)),
        alertness: b.isBursting ? 0.8 : (b.fearDrive ? Math.max(0.2, b.fearDrive) : 0.2),
        colorHex: cfg.regime === 'macro_pelagic' ? '#c084fc' : '#38bdf8',
        perceivedAcousticDb: parseFloat(perceivedAcousticDb.toFixed(1)),
        acousticSensorySummary,
        isAcousticallyStartled: b.isBursting,
        telemetry,
        morphology: (() => {
          const telem = this.morphologyManager.getBoidTelemetry(b.id || id);
          if (!telem) return undefined;
          return {
            aspect: telem.signature.aspect,
            bodyDepth: telem.signature.bodyDepth,
            taper: telem.signature.taper,
            massDistribution: telem.signature.massDistribution,
            flexibility: telem.signature.flexibility,
            asymmetryBias: telem.signature.asymmetryBias,
            curvature: parseFloat(telem.posture.curvature.toFixed(2)),
            compression: parseFloat(telem.posture.compression.toFixed(2)),
            propulsionTension: parseFloat(telem.posture.propulsionTension.toFixed(2)),
            bauplan: telem.bauplanName,
            gait: telem.gaitName,
            eidonomyPattern: telem.eidonomyName,
            strouhalNumber: telem.strouhalNumber,
            dragCoefficient: telem.dragCoefficient,
            chromatophoreState: telem.chromatophoreState,
            ecoPlasticity: telem.ecoPlasticity,
          };
        })(),
      };
    } else {
      const anemoneMatch = this.coralObjects?.anemoneEcosystem?.individuals.find((ind) => ind.spec.id === id);
      if (anemoneMatch && this.coralObjects?.anemoneEcosystem) {
        return this.coralObjects.anemoneEcosystem.toInspectedOrganism(anemoneMatch);
      }

      const coralMatch = this.coralObjects?.coralEcosystem?.colonies.find((c) => c.spec.id === id);
      if (coralMatch && this.coralObjects?.coralEcosystem) {
        return this.coralObjects.coralEcosystem.toInspectedOrganism(coralMatch);
      }

      const seaweedMatch = this.coralObjects?.seaweedEcosystem?.clumps.find((s) => s.spec.id === id);
      if (seaweedMatch && this.coralObjects?.seaweedEcosystem) {
        return this.coralObjects.seaweedEcosystem.toInspectedOrganism(seaweedMatch);
      }

      const orderMatch = this.ordersManager?.getInspectedOrganismById(id);
      if (orderMatch) {
        return orderMatch;
      }

      const entity = this.microFaunaSim.entities.find((e) => e.id === id);
      if (!entity) return null;
      const speed = Math.sqrt(entity.vx * entity.vx + entity.vy * entity.vy + entity.vz * entity.vz);
      const stateFormatted = entity.state
        .split('_')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');

      const localAcoustic = this.ecologySim?.acousticField.sampleAt(entity.x, entity.y, entity.z);
      const signature = this.ecologySim?.acousticField.getSignature();
      const perceivedAcousticDb = signature ? signature.estimated_loudness_db + ((localAcoustic?.ambient_gain ?? 0.25) - 0.25) * 10.0 : -40.0;

      const telemetry = this.trajectoryInspector.inspectMicroFaunaState(entity, {
        simulationTime: this.microFaunaSim.simulationTime,
        waterTurbidity: this.ecologySim?.environment?.water?.turbidity ?? 0,
      });

      return {
        id: entity.id,
        type: 'microfauna',
        ontologyTaxonId: AquariumOntology.resolveNode(entity.species)?.id,
        name: entity.name,
        scientificName: this.getScientificName(entity.species),
        category: this.getCategoryLabel(entity.category, entity.species),
        description: this.getMicroFaunaDescription(entity),
        x: entity.x,
        y: entity.y,
        z: entity.z,
        vx: entity.vx,
        vy: entity.vy,
        vz: entity.vz,
        speed: parseFloat(speed.toFixed(2)),
        scale: parseFloat(entity.sizeScale.toFixed(2)),
        state: stateFormatted,
        energy: Math.round(entity.energy),
        alertness: parseFloat(entity.alertness.toFixed(2)),
        colorHex: '#2dd4bf',
        perceivedAcousticDb: parseFloat(perceivedAcousticDb.toFixed(1)),
        acousticSensorySummary: entity.alertness > 0.6 ? 'Vibration: alert to substrate shock' : 'Substrate vibration sensing: calm',
        isAcousticallyStartled: entity.alertness > 0.6,
        telemetry,
      };
    }
  }

  private getMicroFaunaDescription(entity: { category: string; species: string; attachedSurface: string }): string {
    if (entity.category === 'crab') {
      if (entity.species === 'hermit_crab') {
        return 'Asymmetrical intertidal anomuran carrying a spiral gastropod shell, adept at deposit sifting and shell-tuck defense.';
      }
      return 'Territorial decapod scavenger with laterally scuttling tripod gait, meral threat displays, and active sand burrowing.';
    }
    if (entity.category === 'medusa') {
      const descMap: Record<string, string> = {
        hydromedusa:
          'Translucent crystal hydrozoan with velum ring, four radial gonad sacs, and buoyant rhythmic pulsing.',
        moon_jelly:
          'Pelagic saucer scyphozoan with eight scalloped lappets, four horseshoe gonads, and oblique gliding.',
        sea_nettle:
          'Deep-bell scyphozoan with sixteen ribbed lappets, long spiraling oral-arm curtains, and sweeping parachute drift.',
        crown_jelly:
          'Coronate mesopelagic medusa with sculpted coronal furrow, burglar-alarm rim wave, and helical corkscrew jetting.',
      };
      return descMap[entity.species] || descMap.hydromedusa;
    }
    return `Benthic micro-fauna attached to ${entity.attachedSurface.replace('_', ' ')}.`;
  }

  private getScientificName(key: string): string {
    return AquariumOntology.getScientificName(key);
  }

  private getCategoryLabel(cat: string, species?: string): string {
    if (cat === 'medusa') {
      if (species === 'moon_jelly' || species === 'sea_nettle') return 'Pelagic Scyphozoan Medusa';
      if (species === 'crown_jelly') return 'Coronate Mesopelagic Medusa';
      return 'Pelagic Hydrozoan Medusa';
    }
    const map: Record<string, string> = {
      crab: 'Benthic Decapod Scavenger',
      snail: 'Epibenthic Gastropod Grazer',
      shrimp: 'Demersal Decapod Scavenger',
      medusa: 'Pelagic Hydrozoan Medusa',
    };
    return map[cat] || 'Marine Invertebrate';
  }

  public selectOrganism(org: InspectedOrganism | null) {
    if (org?.type !== 'boid') {
      this.setFirstPersonCamera(false);
    } else if (this.isFirstPersonCamera && this.trackedOrganism?.id !== org.id) {
      this.firstPersonTransitionStartPosition.copy(this.camera.position);
      this.firstPersonTransitionStartOrientation.copy(this.camera.quaternion);
      this.firstPersonTransitionBlend = 0;
      this.firstPersonTargetYaw = 0;
      this.firstPersonTargetPitch = 0;
      this.firstPersonYaw = 0;
      this.firstPersonPitch = 0;
    }
    this.trackedOrganism = org;
    this.updateTrackedOrganismTrajectory();
    if (org) {
      const refreshed = this.getInspectedOrganismLiveData(org.id) ?? org;
      this.trackedOrganism = refreshed;
      this.onOrganismSelect?.(refreshed);
    } else {
      this.onOrganismSelect?.(null);
    }
  }

  public inspectOrganismById(id: string): InspectedOrganism | null {
    const live = this.getInspectedOrganismLiveData(id);
    if (live) {
      this.selectOrganism(live);
    }
    return live;
  }

  public setTrajectorySampleInterval(intervalSeconds: number): number {
    return this.trajectoryInspector.setSampleIntervalSeconds(intervalSeconds);
  }

  public setTrajectoryCapacity(capacity: number): number {
    const next = this.trajectoryInspector.setCapacity(capacity);
    this.updateTrackedOrganismTrajectory();
    return next;
  }

  public setShowTrajectoryTrail(show: boolean): boolean {
    this.showTrajectoryTrail = Boolean(show);
    if (!this.showTrajectoryTrail && this.trajectoryLine) {
      this.trajectoryLine.visible = false;
    } else {
      this.updateTrackedOrganismTrajectory();
    }
    return this.showTrajectoryTrail;
  }

  public clearTrajectoryHistory(id?: string): void {
    this.trajectoryInspector.clear(id);
    if (this.trajectoryLine) {
      this.trajectoryLine.geometry.setDrawRange(0, 0);
      this.trajectoryLine.visible = false;
    }
  }

  private updateTrackedOrganismTrajectory(): void {
    const org = this.trackedOrganism;
    if (!org) {
      if (this.trajectoryLine) {
        this.trajectoryLine.visible = false;
      }
      return;
    }

    if (org.type === 'boid') {
      const b =
        this.boidSim.boids.find((item) => item.id === org.id) ||
        (org.id.startsWith('boid_') ? this.boidSim.boids[parseInt(org.id.replace('boid_', ''), 10)] : undefined);
      if (b) {
        const linkedId = b.ecologicalAgentId || b.id || org.id;
        const linkedAgent = this.ecologySim?.agents.find((a) => a.id === linkedId) ?? null;
        this.trajectoryInspector.sampleBoidIfDue(org.id, b, this.boidSim.simulationTime, linkedAgent);
      }
    } else if (org.type === 'microfauna') {
      const entity = this.microFaunaSim.entities.find((e) => e.id === org.id);
      if (entity) {
        this.trajectoryInspector.sampleMicroFaunaIfDue(entity, this.microFaunaSim.simulationTime);
      }
    }

    if (!this.trajectoryLine) return;
    if (!this.showTrajectoryTrail || (org.type !== 'boid' && org.type !== 'microfauna')) {
      this.trajectoryLine.visible = false;
      return;
    }

    const vertCount = this.trajectoryInspector.copyTrailPositions3D(org.id, this.trajectoryLinePositions);
    if (vertCount >= 2) {
      this.trajectoryLine.geometry.setDrawRange(0, vertCount);
      const posAttr = this.trajectoryLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      posAttr.needsUpdate = true;
      this.trajectoryLine.visible = true;
    } else {
      this.trajectoryLine.visible = false;
    }
  }

  public setShowPerceptionLinks(show: boolean): boolean {
    this.showPerceptionLinks = Boolean(show);
    this.perceptionLinkLastEvalTime = -1;
    if (!this.showPerceptionLinks && this.perceptionLinksLine) {
      this.perceptionLinksLine.geometry.setDrawRange(0, 0);
      this.perceptionLinksLine.visible = false;
    } else {
      this.updateTrackedOrganismPerceptionLinks();
    }
    return this.showPerceptionLinks;
  }

  public getTrackedPerceptionGraph(organismId?: string): AgentInteractionGraphSnapshot | null {
    if (!this.ecologySim) return null;
    const targetId = organismId ?? this.trackedOrganism?.id;
    if (!targetId) return null;
    const b =
      this.boidSim.boids.find((item) => item.id === targetId) ||
      (targetId.startsWith('boid_')
        ? this.boidSim.boids[parseInt(targetId.replace('boid_', ''), 10)]
        : undefined);
    const linkedId = b?.ecologicalAgentId || b?.id || targetId;
    const agent = this.ecologySim.agents.find((a) => a.id === linkedId);
    if (!agent) return null;
    return buildAgentInteractionGraph(
      agent,
      this.ecologySim.agents,
      this.ecologySim.resources.resources,
      AquariumOntology,
      this.ecologySim.clock.simulationTime
    );
  }

  private updateTrackedOrganismPerceptionLinks(): void {
    if (!this.perceptionLinksLine) return;
    if (!this.showPerceptionLinks || !this.trackedOrganism || !this.ecologySim) {
      this.perceptionLinksLine.visible = false;
      this.perceptionLinksLine.geometry.setDrawRange(0, 0);
      return;
    }

    const org = this.trackedOrganism;
    const linkedId = org.telemetry?.observed.ecologicalAgentId ?? org.id;
    const simTime = this.ecologySim.clock.simulationTime;
    if (
      this.perceptionLinkLastAgentId === linkedId &&
      this.perceptionLinkLastEvalTime >= 0 &&
      Math.abs(simTime - this.perceptionLinkLastEvalTime) < 0.1
    ) {
      return;
    }

    const agent = this.ecologySim.agents.find((a) => a.id === linkedId);
    if (!agent) {
      this.perceptionLinksLine.visible = false;
      this.perceptionLinksLine.geometry.setDrawRange(0, 0);
      return;
    }

    this.perceptionLinkLastAgentId = linkedId;
    this.perceptionLinkLastEvalTime = simTime;

    const graph = buildAgentInteractionGraph(
      agent,
      this.ecologySim.agents,
      this.ecologySim.resources.resources,
      AquariumOntology,
      simTime,
      { maxPeerNodes: 14, maxResourceNodes: 10 }
    );

    const maxSegs = AquariumSceneManager.MAX_PERCEPTION_LINKS;
    let segCount = 0;
    for (let i = 0; i < graph.perceptionLinks.length && segCount < maxSegs; i++) {
      const link = graph.perceptionLinks[i];
      const base = segCount * 6;
      this.perceptionLinkPositions[base] = agent.position.x;
      this.perceptionLinkPositions[base + 1] = agent.position.y;
      this.perceptionLinkPositions[base + 2] = agent.position.z;
      this.perceptionLinkPositions[base + 3] = link.targetPosition.x;
      this.perceptionLinkPositions[base + 4] = link.targetPosition.y;
      this.perceptionLinkPositions[base + 5] = link.targetPosition.z;

      let r = 0.22;
      let g = 0.74;
      let b = 0.97;
      if (link.channel === 'lateral_line') {
        r = 0.18;
        g = 0.83;
        b = 0.75;
      } else if (link.channel === 'blocked_w') {
        r = 0.75;
        g = 0.52;
        b = 0.99;
      } else if (link.channel === 'blocked_fov' || link.channel === 'blocked_range') {
        r = 0.96;
        g = 0.62;
        b = 0.04;
      }
      this.perceptionLinkColors[base] = r;
      this.perceptionLinkColors[base + 1] = g;
      this.perceptionLinkColors[base + 2] = b;
      this.perceptionLinkColors[base + 3] = r;
      this.perceptionLinkColors[base + 4] = g;
      this.perceptionLinkColors[base + 5] = b;
      segCount++;
    }

    if (segCount > 0) {
      this.perceptionLinksLine.geometry.setDrawRange(0, segCount * 2);
      (this.perceptionLinksLine.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (this.perceptionLinksLine.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
      this.perceptionLinksLine.visible = true;
    } else {
      this.perceptionLinksLine.geometry.setDrawRange(0, 0);
      this.perceptionLinksLine.visible = false;
    }
  }

  public setDiagnosticHighlightPair(idA: string | null, idB: string | null): void {
    if (!idA || !idB) {
      this.clearDiagnosticHighlightPair();
      return;
    }
    this.diagnosticPairIds = { idA, idB };
    this.updateDiagnosticPairOverlay();
  }

  public clearDiagnosticHighlightPair(): void {
    this.diagnosticPairIds = null;
    if (this.diagnosticPrimaryRing) this.diagnosticPrimaryRing.visible = false;
    if (this.diagnosticPartnerRing) this.diagnosticPartnerRing.visible = false;
    if (this.diagnosticConnectorLine) this.diagnosticConnectorLine.visible = false;
  }

  private updateDiagnosticPairOverlay(): void {
    if (!this.diagnosticPairIds || !this.diagnosticPrimaryRing || !this.diagnosticPartnerRing || !this.diagnosticConnectorLine) {
      return;
    }
    const { idA, idB } = this.diagnosticPairIds;
    const a = this.boidSim.boids.find((item, idx) => (item.id ?? `boid_${idx}`) === idA);
    const b = this.boidSim.boids.find((item, idx) => (item.id ?? `boid_${idx}`) === idB);
    if (!a || !b) {
      this.clearDiagnosticHighlightPair();
      return;
    }

    const diag = this.boidSim.diagnosePair(idA, idB);
    const colorHex =
      diag?.kind === 'visual_overlap_non_interacting'
        ? 0xf59e0b
        : diag?.kind === 'separated_but_interacting'
        ? 0xc084fc
        : diag?.kind === 'interacting_4d'
        ? 0x34d399
        : 0x94a3b8;

    const ringScaleA = Math.max(0.7, a.scale * 0.85);
    this.diagnosticPrimaryRing.visible = true;
    this.diagnosticPrimaryRing.position.set(a.x, a.y, a.z);
    this.diagnosticPrimaryRing.quaternion.copy(this.camera.quaternion);
    this.diagnosticPrimaryRing.scale.set(ringScaleA, ringScaleA, ringScaleA);

    const ringScaleB = Math.max(0.7, b.scale * 0.85);
    this.diagnosticPartnerRing.visible = true;
    this.diagnosticPartnerRing.position.set(b.x, b.y, b.z);
    this.diagnosticPartnerRing.quaternion.copy(this.camera.quaternion);
    this.diagnosticPartnerRing.scale.set(ringScaleB, ringScaleB, ringScaleB);
    (this.diagnosticPartnerRing.material as THREE.MeshBasicMaterial).color.setHex(colorHex);

    this.diagnosticLinePositions[0] = a.x;
    this.diagnosticLinePositions[1] = a.y;
    this.diagnosticLinePositions[2] = a.z;
    this.diagnosticLinePositions[3] = b.x;
    this.diagnosticLinePositions[4] = b.y;
    this.diagnosticLinePositions[5] = b.z;
    const posAttr = this.diagnosticConnectorLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    (this.diagnosticConnectorLine.material as THREE.LineBasicMaterial).color.setHex(colorHex);
    this.diagnosticConnectorLine.visible = true;
  }

  public clearInspectedOrganism() {
    this.setFirstPersonCamera(false);
    this.trackedOrganism = null;
    this.perceptionLinkLastAgentId = null;
    this.perceptionLinkLastEvalTime = -1;
    this.clearDiagnosticHighlightPair();
    if (this.trajectoryLine) {
      this.trajectoryLine.visible = false;
    }
    if (this.perceptionLinksLine) {
      this.perceptionLinksLine.geometry.setDrawRange(0, 0);
      this.perceptionLinksLine.visible = false;
    }
    this.onOrganismSelect?.(null);
  }

  public toggleZenTour(): boolean {
    this.isZenTour = !this.isZenTour;
    if (this.isZenTour) {
      this.clearInspectedOrganism();
      this.tourDirector.reset(this.camera.position, this.currentLookAt, this.camera.fov);
    }
    return this.isZenTour;
  }

  public setPassiveMode(active: boolean): void {
    if (active === this.isPassiveMode) return;
    this.isPassiveMode = active;
    if (active) {
      this.targetCameraOffset.set(0, 0);
      if (!this.isZenTour) {
        this.tourDirector.reset(this.camera.position, this.currentLookAt, this.camera.fov);
      }
    }
  }

  public getActiveTourVignetteLabel(): string {
    return this.tourDirector.getCurrentLabel();
  }

  public setTrackingCamera(enabled: boolean) {
    this.isTrackingCamera = enabled;
    if (enabled) this.setFirstPersonCamera(false);
  }

  public setFirstPersonCamera(enabled: boolean): boolean {
    const shouldEnable = Boolean(enabled && this.trackedOrganism?.type === 'boid');
    if (shouldEnable && !this.isFirstPersonCamera) {
      this.firstPersonTransitionStartPosition.copy(this.camera.position);
      this.firstPersonTransitionStartOrientation.copy(this.camera.quaternion);
      this.firstPersonTransitionBlend = 0;
      this.isZenTour = false;
      this.isPassiveMode = false;
    } else if (!shouldEnable && this.isFirstPersonCamera) {
      this.camera.getWorldDirection(this.firstPersonTransitionDirection);
      this.currentLookAt.copy(this.camera.position).addScaledVector(this.firstPersonTransitionDirection, 10);
      this.firstPersonTransitionBlend = 1;
    }
    this.isFirstPersonCamera = shouldEnable;
    this.firstPersonTargetYaw = 0;
    this.firstPersonTargetPitch = 0;
    this.firstPersonYaw = 0;
    this.firstPersonPitch = 0;
    return this.isFirstPersonCamera;
  }

  public recenterFirstPersonCamera(): void {
    this.firstPersonTargetYaw = 0;
    this.firstPersonTargetPitch = 0;
  }

  public addWaterRipple(worldX: number, worldZ: number, strength: number = 0.5): void {
    if (this.activeSurfaceRipples.length > 12) {
      this.activeSurfaceRipples.shift();
    }
    this.activeSurfaceRipples.push({
      x: worldX,
      z: worldZ,
      radius: 0.2,
      maxRadius: 20.0,
      amplitude: Math.min(strength * 0.18, 0.25),
      speed: 5.2,
      decay: 1.5,
    });
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.activeCameraPreset = preset;
    this.isZenTour = false;
    this.isPassiveMode = false;
    this.clearInspectedOrganism();
    this.onCameraPresetChange?.(preset);
  }

  public cycleCameraPreset(): CameraPreset {
    const order: CameraPreset[] = ['front', 'benthic', 'corner', 'canopy'];
    const currIdx = order.indexOf(this.activeCameraPreset);
    const nextPreset = order[(currIdx + 1) % order.length];
    this.setCameraPreset(nextPreset);
    return nextPreset;
  }

  /**
   * Retrieves statistical diagnostics for organism identity coupling between EcologicalAgent and Boid4D representations.
   */
  public getIdentityCouplingStats(): IdentityBridgeStats {
    if (!this.ecologySim?.agents || !this.boidSim?.boids) {
      return {
        matchedCount: 0,
        unmatchedBoidCount: 0,
        unmatchedAgentCount: 0,
        unmatchedBoidIds: [],
        unmatchedAgentIds: [],
      };
    }
    return bridgeEcologicalStateToBoids(this.ecologySim.agents, this.boidSim.boids);
  }

  /**
   * Retrieves the authoritative 4D landscape simulation state (Task 007).
   */
  public getLandscapeState(): LandscapeState {
    return this.landscapeSim.getState();
  }

  /**
   * Retrieves live diagnostic metrics for the 4D landscape evolution system (Task 007).
   */
  public getLandscapeDiagnostics(): LandscapeDiagnostics {
    return this.landscapeSim.getDiagnostics();
  }

  public getFieldOverlayConfig(): FieldOverlayConfig {
    return this.fieldOverlay
      ? this.fieldOverlay.getConfig()
      : {
          enabled: false,
          channel: 'nutrients',
          sliceZNorm: 0.5,
          opacity: 0.52,
          scaleMode: 'domain',
        };
  }

  public setFieldOverlayConfig(partial: Partial<FieldOverlayConfig>): FieldOverlayConfig {
    if (!this.fieldOverlay) {
      return this.getFieldOverlayConfig();
    }
    const next = this.fieldOverlay.setConfig(partial);
    if (next.enabled) {
      const envTickToken = Math.floor((this.ecologySim?.clock?.simulationTime ?? 0) * 10);
      this.fieldOverlay.update(this.ecologySim?.fields, this.volumetricField, envTickToken);
    }
    return next;
  }

  public getFieldOverlayReadout() {
    return this.fieldOverlay?.getLastReadout() ?? null;
  }

  public getCameraPreset(): CameraPreset {
    return this.activeCameraPreset;
  }

  public setBackdropOpacity(opacity: number): void {
    this.backdropOpacity = THREE.MathUtils.clamp(opacity, 0.1, 1.0);
    if (this.waterAtmosphereMat?.uniforms?.uOpacity) {
      this.waterAtmosphereMat.uniforms.uOpacity.value = this.backdropOpacity;
    }
  }

  public getBackdropOpacity(): number {
    return this.backdropOpacity;
  }

  /**
   * Captures a high-resolution lossless snapshot of the current 3D viewport and triggers download.
   */
  public captureSnapshot(): string {
    // Render current frame directly
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);

    const dataUrl = this.renderer.domElement.toDataURL('image/png');
    aquariumAudio.playCameraShutter();

    // Trigger instant browser download
    const link = document.createElement('a');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    link.download = `chronos-aquarium-${timestamp}.png`;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    return dataUrl;
  }

  private onPointerMove = (e: PointerEvent) => {
    if (this.isDestroyed) return;
    if (this.isFirstPersonCamera) {
      const canvas = this.renderer?.domElement;
      if (canvas && e.target instanceof Node && canvas.contains(e.target)) {
        const rect = canvas.getBoundingClientRect();
        const nx = rect.width > 0 ? THREE.MathUtils.clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1) : 0;
        const ny = rect.height > 0 ? THREE.MathUtils.clamp(1 - ((e.clientY - rect.top) / rect.height) * 2, -1, 1) : 0;
        this.firstPersonTargetYaw = nx * FIRST_PERSON_CAMERA_LIMITS.maxYaw;
        this.firstPersonTargetPitch = ny * FIRST_PERSON_CAMERA_LIMITS.maxPitch;
      }
      return;
    }
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    const nx = (e.clientX / w) * 2 - 1;
    const ny = -(e.clientY / h) * 2 + 1;
    this.targetCameraOffset.x = nx * 2.2;
    this.targetCameraOffset.y = ny * 1.3;
  };

  private onFirstPersonPointerLeave = () => {
    if (this.isFirstPersonCamera) this.recenterFirstPersonCamera();
  };

  private onResize = () => {
    if (!this.container || this.isDestroyed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    const pixelRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.25);
    this.renderer.setPixelRatio(pixelRatio);
    if (this.ssdPass) {
      this.ssdPass.setSize(width, height, pixelRatio);
    }
    if (this.magmaBloomPass) {
      const bloomSize = computeHalfResSize(
        Math.max(1, Math.round(width * pixelRatio)),
        Math.max(1, Math.round(height * pixelRatio))
      );
      this.magmaBloomPass.setSize(bloomSize.width, bloomSize.height);
    }
  };

  public destroy() {
    this.isDestroyed = true;
    cancelAnimationFrame(this.animFrameId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    this.renderer?.domElement?.removeEventListener('pointerleave', this.onFirstPersonPointerLeave);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.microFaunaRenderer.destroy();
    this.particleSystem.destroy(this.scene);
    this.sedimentSystem.destroy(this.scene);
    this.sparkWakeSystem?.dispose(this.scene);
    this.phaseShiftEffects?.dispose(this.scene);
    this.volumetricSunbeams?.dispose(this.scene);
    if (this.waterAtmosphereMat) {
      this.waterAtmosphereMat.dispose();
    }
    if (this.ssdPass) {
      this.ssdPass.dispose();
    }
    if (this.magmaBloomPass) {
      this.magmaBloomPass.dispose();
      this.magmaBloomPass = null;
    }
    this.volumeTexture3D?.dispose();
    this.columnTexture2D?.dispose();
    this.geologicalFormations?.dispose();
    this.noveltiesManager?.dispose();
    this.ordersManager?.dispose();
    this.contactShadowManager?.dispose();
    this.fishMesh?.geometry?.dispose();
    this.fishMaterial?.dispose();
    this.fireflySystem?.mesh?.geometry?.dispose();
    this.fireflySystem?.material?.dispose();
    this.diagnosticPrimaryRing?.geometry?.dispose();
    (this.diagnosticPrimaryRing?.material as THREE.Material | undefined)?.dispose();
    this.diagnosticPartnerRing?.geometry?.dispose();
    (this.diagnosticPartnerRing?.material as THREE.Material | undefined)?.dispose();
    this.diagnosticConnectorLine?.geometry?.dispose();
    (this.diagnosticConnectorLine?.material as THREE.Material | undefined)?.dispose();
    this.trajectoryLine?.geometry?.dispose();
    (this.trajectoryLine?.material as THREE.Material | undefined)?.dispose();
    this.perceptionLinksLine?.geometry?.dispose();
    (this.perceptionLinksLine?.material as THREE.Material | undefined)?.dispose();
    this.fieldOverlay?.dispose();
    this.floraRodPool.reset();
    this.floraAntics.reset();
    this.interSpeciesAntics.reset();
    this.floraBloomEffects?.dispose();
    this.coralObjects?.anemoneEcosystem?.dispose();
    this.coralObjects?.coralEcosystem?.dispose();
    this.coralObjects?.seaweedEcosystem?.dispose();
    if (this.coralObjects) {
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      const collectAndDispose = (mesh: THREE.Mesh | undefined) => {
        if (!mesh) return;
        if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
          disposedGeos.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && !disposedMats.has(m)) {
            disposedMats.add(m);
            const std = m as THREE.MeshStandardMaterial;
            std.roughnessMap?.dispose?.();
            m.dispose();
          }
        }
      };
      this.coralObjects.rockMap?.forEach((m) => collectAndDispose(m));
      this.coralObjects.reefMap?.forEach((m) => collectAndDispose(m));
      this.coralObjects.tubeSponges?.forEach((ts) => collectAndDispose(ts.mesh));
      this.coralObjects.rockTexture?.dispose();
      this.coralObjects.rockBumpTexture?.dispose();
      this.coralObjects.rockNormalTexture?.dispose();
      this.coralObjects.rockRoughnessTexture?.dispose();
      this.coralObjects.coralNormalTexture?.dispose();
    }
    if (this.coralObjects?.bubbleSystem) {
      this.coralObjects.bubbleSystem.geometry.dispose();
      (this.coralObjects.bubbleSystem.material as THREE.Material).dispose();
    }
    this.floraTexture?.dispose();
    for (const geo of this.ownedGlassGeos) {
      geo.dispose();
    }
    this.ownedGlassGeos.length = 0;
    for (const mat of this.ownedGlassMats) {
      mat.dispose();
    }
    this.ownedGlassMats.length = 0;
    for (const geo of this.ownedEnvironmentGeos) {
      geo.dispose();
    }
    this.ownedEnvironmentGeos.length = 0;
    for (const mat of this.ownedEnvironmentMats) {
      mat.dispose();
    }
    this.ownedEnvironmentMats.length = 0;
    if (this.coralObjects?.sandMesh) {
      const skirtMesh = this.coralObjects.sandMesh.userData?.skirtMesh as THREE.Mesh | undefined;
      if (skirtMesh) {
        skirtMesh.geometry.dispose();
        (skirtMesh.material as THREE.Material).dispose();
      }
      const sandMat = this.coralObjects.sandMesh.material as THREE.MeshStandardMaterial | undefined;
      sandMat?.map?.dispose?.();
      sandMat?.normalMap?.dispose?.();
      sandMat?.roughnessMap?.dispose?.();
      sandMat?.bumpMap?.dispose?.();
      this.coralObjects.sandMesh.geometry.dispose();
      sandMat?.dispose();
    }
    if (this.deskLampBeamMesh) {
      this.deskLampBeamMesh.geometry.dispose();
      (this.deskLampBeamMesh.material as THREE.Material).dispose();
    }
    if (this.coralObjects?.plantLifecycleSim) {
      for (const plant of this.coralObjects.plantLifecycleSim.plants) {
        plant.stemMesh?.geometry?.dispose();
        plant.splatMesh?.geometry?.dispose();
        plant.stemMaterial?.dispose();
        plant.splatMaterial?.dispose();
      }
      this.coralObjects.plantLifecycleSim.detritusMesh?.geometry?.dispose();
      (this.coralObjects.plantLifecycleSim.detritusMesh?.material as THREE.Material | undefined)?.dispose();
      this.coralObjects.plantLifecycleSim.sporePoints?.geometry?.dispose();
      (this.coralObjects.plantLifecycleSim.sporePoints?.material as THREE.Material | undefined)?.dispose();
    }
    this.foodGeo.dispose();
    this.foodMat.dispose();
    if (this.environmentRenderTarget) {
      this.scene.environment = null;
      this.environmentRenderTarget.dispose();
      this.environmentRenderTarget = null;
    }
    for (const tex of this.ownedSurfaceTextures) {
      tex.dispose();
    }
    this.ownedSurfaceTextures.length = 0;
    this.renderer.dispose();
    if (this.container.contains(this.renderer.domElement)) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
