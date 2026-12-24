/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BiomeSample, computeWPresence } from '../biome/BiomeField4D';
import { LandscapeEvolutionSystem } from '../landscape/LandscapeEvolutionSystem';
import { Obstacle3D } from '../simulation/boids4D';
import { BenthicCausticUniforms } from './sandTexture';
import {
  createBrushedMetalTextures,
  createWoodGrainTextures,
} from './surfaceMaps';
import {
  GpuLavaSimulation,
  LavaSimulationDiagnostics,
  sampleVolcanoSpillwayCutDepth,
} from './gpuLavaSimulation';
import {
  VolcanoActivityController,
  type VolcanoActivityFrame,
  type VolcanoOriginKind,
} from '../core/geology/VolcanoActivityController';
import {
  CALDERA_LOCAL_ORIGIN,
  CHIMNEY_LOCAL_ORIGIN,
  VolcanoEjectaSystem,
  createChimneyFlareMaterial,
  createVolcanoShockRing,
} from './volcanoEffects';

export interface ThermalVentTelemetry {
  id: string;
  kind: 'black_smoker' | 'white_smoker';
  x: number;
  y: number;
  z: number;
  intensity: number; // 0..1 overall volumetric/audio drive
  heat: number;      // 0..1 magmatic/thermal glow drive
  updraftVy: number; // buoyant upward plume velocity
  plumeRadius: number;
  glowColor: [number, number, number];
}

export interface ArchPortal {
  x: number;
  y: number;
  z: number;
  axisX: number;
  axisZ: number;
  width: number;
  height: number;
}

export interface ShelterZone {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface ColonizationExclusionZone {
  x: number;
  z: number;
  radius: number;
}

export interface GeologicalPresenceSnapshot {
  id: string;
  presence: number;
  visible: boolean;
  worldY: number;
}

interface BasaltColumnDef {
  dx: number;
  dz: number;
  radius: number;
  height: number; // height above local sandbed
  rotY: number;
}

interface TravertineStepDef {
  dx: number;
  dz: number;
  radius: number;
  height: number;
}

const BASALT_COLUMN_DEFS: BasaltColumnDef[] = [
  { dx: 0.0, dz: 0.0, radius: 0.44, height: 2.55, rotY: 0.1 },
  { dx: -0.68, dz: 0.25, radius: 0.39, height: 1.95, rotY: 0.42 },
  { dx: 0.65, dz: 0.30, radius: 0.41, height: 1.72, rotY: 0.78 },
  { dx: -0.35, dz: -0.62, radius: 0.38, height: 2.75, rotY: 0.25 },
  { dx: 0.48, dz: -0.58, radius: 0.38, height: 2.25, rotY: 0.62 },
  { dx: -1.12, dz: -0.15, radius: 0.35, height: 1.32, rotY: 0.18 },
  { dx: 1.08, dz: -0.12, radius: 0.36, height: 1.15, rotY: 0.54 },
  { dx: -0.25, dz: 0.78, radius: 0.37, height: 0.92, rotY: 0.89 },
  { dx: 0.42, dz: 0.82, radius: 0.34, height: 0.76, rotY: 0.33 },
];

const TRAVERTINE_STEP_DEFS: TravertineStepDef[] = [
  { dx: -0.35, dz: -0.28, radius: 0.86, height: 0.92 },
  { dx: 0.42, dz: -0.05, radius: 0.78, height: 0.66 },
  { dx: -0.18, dz: 0.42, radius: 0.74, height: 0.44 },
  { dx: 0.48, dz: 0.56, radius: 0.58, height: 0.24 },
];

function smoothstepRange(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Attaches benthic caustic & bloom-canopy shadow projection onto a rock/geological MeshStandardMaterial.
 */
function bindBenthicCausticShader(
  mat: THREE.MeshStandardMaterial,
  benthicUniforms: BenthicCausticUniforms,
  tintWeight: number = 0.85
): void {
  mat.customProgramCacheKey = () => `benthic-geo-caustic-v1-${tintWeight.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = benthicUniforms.uTime;
    shader.uniforms.uCausticStrength = benthicUniforms.uCausticStrength;
    shader.uniforms.uTurbidity = benthicUniforms.uTurbidity;
    shader.uniforms.uClarity = benthicUniforms.uClarity;
    shader.uniforms.uBiomeRockTint = benthicUniforms.uBiomeRockTint!;
    shader.uniforms.uBiomeCausticTint = benthicUniforms.uBiomeCausticTint!;
    shader.uniforms.uColumnFieldTex = benthicUniforms.uColumnFieldTex!;
    shader.uniforms.uTankBoundsXZ = benthicUniforms.uTankBoundsXZ!;
    shader.uniforms.uGeoTintWeight = { value: tintWeight };

    shader.vertexShader = `
      varying vec3 vWorldPosGeo;
      ${shader.vertexShader}
    `.replace(
      '#include <worldpos_vertex>',
      `
      #include <worldpos_vertex>
      vWorldPosGeo = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `
    );

    shader.fragmentShader = `
      varying vec3 vWorldPosGeo;
      uniform float uTime;
      uniform float uCausticStrength;
      uniform float uTurbidity;
      uniform float uClarity;
      uniform vec3 uBiomeRockTint;
      uniform vec3 uBiomeCausticTint;
      uniform sampler2D uColumnFieldTex;
      uniform vec4 uTankBoundsXZ;
      uniform float uGeoTintWeight;

      float hashGeo(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float smoothNoiseGeo(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hashGeo(i);
        float b = hashGeo(i + vec2(1.0, 0.0));
        float c = hashGeo(i + vec2(0.0, 1.0));
        float d = hashGeo(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float causticRibbonsGeo(vec2 p, float t) {
        vec2 uv1 = p * 0.45 + vec2(t * 0.14, t * 0.09);
        vec2 uv2 = p * 0.52 - vec2(t * 0.11, -t * 0.16);
        float n1 = smoothNoiseGeo(uv1);
        float n2 = smoothNoiseGeo(uv2);
        return pow(abs(sin(n1 * 6.28 + n2 * 6.28)), 3.2);
      }

      ${shader.fragmentShader}
    `.replace(
      '#include <dithering_fragment>',
      `
      vec2 geoColUv = clamp((vWorldPosGeo.xz - uTankBoundsXZ.xy) * uTankBoundsXZ.zw, 0.001, 0.999);
      vec4 geoColSample = texture2D(uColumnFieldTex, geoColUv);
      float geoBloomShade = geoColSample.r;
      float geoSiltShade = geoColSample.g;

      vec3 effectiveTint = mix(vec3(1.0), uBiomeRockTint, uGeoTintWeight);
      gl_FragColor.rgb *= effectiveTint;
      gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.76, 0.90, 0.80), clamp(geoBloomShade * 0.65, 0.0, 0.58));

      float cPat = causticRibbonsGeo(vWorldPosGeo.xz + vWorldPosGeo.yy * 0.3, uTime * 0.8);
      float cAtt = (1.0 - uTurbidity * 0.65) * uCausticStrength * uClarity;
      cAtt *= clamp(1.0 - geoBloomShade * 0.72 - geoSiltShade * 0.42, 0.15, 1.0);
      gl_FragColor.rgb += uBiomeCausticTint * (cPat * cAtt * 0.30);

      #include <dithering_fragment>
      `
    );
  };
}

/**
 * Manages evolving 4D geological architecture and sunken tank monuments inside the aquarium:
 * Core Landmarks:
 *  1. Volcanic Caldera & Black-Smoker Vent (VOLCANO_CALDERA_01 / THERMAL_VENT_BLACK_01)
 *  2. Abyssal White-Smoker Carbonate Chimneys (THERMAL_VENT_WHITE_01)
 *  3. Swim-Through Limestone Reef Arch (ARCH_BENTHIC_01)
 *  4. Deep Overhang Shelter Cavern (CAVERN_SHELTER_01)
 *  5. Stepped Climbable Basalt Organ-Pipe Columns (BASALT_COLUMNS_WEST_01)
 *  6. Hypersaline Trench Brine Pool (BRINE_POOL_TRENCH_01)
 *  7. Abyssal Quartz & Amethyst Geode Rift (CRYSTAL_RIFT_EAST_01)
 *
 * Regional Evolving Formations (staggered across Tau):
 *  8. Sunlit Travertine Rimstone Pools (TRAVERTINE_TERRACE_01)
 *  9. Wave-Carved Sedimentary Sea Stack (SEA_STACK_PINNACLE_01)
 * 10. Eroded Karst Limestone Hoodoo (KARST_HOODOO_01)
 * 11. Twilight Obsidian Blade Fissure (OBSIDIAN_FISSURE_01)
 * 12. Abyssal Methane Clathrate Spires (METHANE_HYDRATE_SPIRE_01)
 *
 * Sunken Decorative Aquarium Monuments (slowly arise from and sink into the sand across Tau):
 * 13. Sunken Classical Colonnade Ruins (MONUMENT_TEMPLE_RUINS_01) — swim-through pediment arch
 * 14. Sunken Basalt Moai Monolith (MONUMENT_MOAI_STATUE_01)
 * 15. Sunken Galleon Bow & Anchor (MONUMENT_SHIPWRECK_01)
 * 16. Sunken Stone Pagoda Lantern Shrine (MONUMENT_PAGODA_SHRINE_01)
 */
export class GeologicalFormationManager {
  public readonly group: THREE.Group;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly ownedTextures: THREE.Texture[] = [];

  // Core formation groups & animated materials
  private volcanoGroup!: THREE.Group;
  private volcanoDomeMesh!: THREE.Mesh;
  private volcanoThroatMat!: THREE.ShaderMaterial;
  private volcanoFissureMat!: THREE.ShaderMaterial;
  private chimneyFlareMat!: THREE.ShaderMaterial;
  private volcanoLight!: THREE.PointLight;
  private volcanoEjecta!: VolcanoEjectaSystem;
  private volcanoShockRing!: ReturnType<typeof createVolcanoShockRing>;
  private readonly volcanoActivity = new VolcanoActivityController(4079);
  private shockOrigin: VolcanoOriginKind = 'caldera';
  private lavaSim?: GpuLavaSimulation;
  private lastLavaElapsedTime: number = -1;
  private whiteSmokerGroup!: THREE.Group;
  private whiteSmokerRimMat!: THREE.ShaderMaterial;
  private archGroup!: THREE.Group;
  private cavernGroup!: THREE.Group;
  private basaltGroup!: THREE.Group;
  private brinePoolGroup!: THREE.Group;
  private brinePoolMat!: THREE.ShaderMaterial;
  private crystalGroup!: THREE.Group;
  private crystalShardMat!: THREE.ShaderMaterial;

  // Regional evolving formations
  private travertineGroup!: THREE.Group;
  private travertinePoolMat!: THREE.ShaderMaterial;
  private seaStackGroup!: THREE.Group;
  private karstHoodooGroup!: THREE.Group;
  private obsidianGroup!: THREE.Group;
  private obsidianSeamMat!: THREE.ShaderMaterial;
  private methaneGroup!: THREE.Group;
  private methaneIceMat!: THREE.ShaderMaterial;

  // Sunken decorative aquarium monuments
  private templeGroup!: THREE.Group;
  private moaiGroup!: THREE.Group;
  private moaiEyeMat!: THREE.MeshStandardMaterial;
  private shipwreckGroup!: THREE.Group;
  private pagodaGroup!: THREE.Group;
  private pagodaFlameMat!: THREE.ShaderMaterial;

  // Dynamic world positions (zero per-frame heap allocation)
  private volcanoWorldPos = { x: 4.75, y: -6.5, z: -2.75 };
  private whiteSmokerWorldPos = { x: -5.8, y: -6.7, z: -4.0 };
  private archWorldPos = { x: 2.2, y: -6.7, z: -0.8 };
  private cavernWorldPos = { x: -3.5, y: -6.7, z: -2.5 };
  private basaltWorldPos = { x: -11.3, y: -6.6, z: -3.3 };
  private brineWorldPos = { x: 0.6, y: -6.85, z: -4.1 };
  private crystalWorldPos = { x: 10.6, y: -6.6, z: -3.6 };

  private travertineWorldPos = { x: -6.5, y: -6.6, z: 4.5 };
  private seaStackWorldPos = { x: -9.6, y: -6.6, z: 1.2 };
  private karstHoodooWorldPos = { x: -9.9, y: -6.6, z: 4.5 };
  private obsidianWorldPos = { x: 7.2, y: -6.6, z: 1.5 };
  private methaneWorldPos = { x: 4.4, y: -6.6, z: 0.6 };

  private templeWorldPos = { x: 1.85, y: -6.6, z: 4.55 };
  private moaiWorldPos = { x: -0.65, y: -6.6, z: 4.1 };
  private shipwreckWorldPos = { x: 6.4, y: -6.6, z: 4.4 };
  private pagodaWorldPos = { x: 11.6, y: -6.6, z: 4.2 };

  // Smooth presence scalars [0..1]
  private basaltPresence: number = 1.0;
  private archPresence: number = 1.0;
  private cavernPresence: number = 1.0;
  private volcanoPresence: number = 0.75;
  private whiteSmokerPresence: number = 0.55;
  private brinePresence: number = 0.5;
  private crystalPresence: number = 0.55;

  private travertinePresence: number = 0.0;
  private seaStackPresence: number = 0.0;
  private karstHoodooPresence: number = 0.0;
  private obsidianPresence: number = 0.0;
  private methanePresence: number = 0.0;

  private templePresence: number = 0.0;
  private moaiPresence: number = 0.0;
  private shipwreckPresence: number = 0.0;
  private pagodaPresence: number = 0.0;

  private blackVentHeat: number = 0.75;
  private whiteVentHeat: number = 0.5;

  // Pre-allocated telemetry & physics hulls
  private readonly ventPool: ThermalVentTelemetry[] = [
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
      intensity: 0.55,
      heat: 0.55,
      updraftVy: 1.15,
      plumeRadius: 1.35,
      glowColor: [0.22, 0.84, 0.95],
    },
  ];

  // Dynamic obstacle hulls (0..8 core, 9..13 evolving geology, 14..19 sunken monuments)
  // Submerged features dynamically zero out rx/ry/rz so fish swim unobstructed over empty sand.
  private readonly obstacleHulls: Obstacle3D[] = [
    // 0: Volcanic Caldera Cone
    { x: 4.75, y: -5.0, z: -2.75, rx: 2.1, ry: 2.8, rz: 2.0, repelStrength: 1.35 },
    // 1: White-Smoker Carbonate Chimneys
    { x: -5.8, y: -5.3, z: -4.0, rx: 1.25, ry: 2.25, rz: 1.15, repelStrength: 1.2 },
    // 2..4: Composite Hollow Arch (Left Pillar, Right Pillar, Top Lintel -> open center!)
    { x: 1.05, y: -5.65, z: -0.8, rx: 0.58, ry: 1.25, rz: 0.62, repelStrength: 1.15 },
    { x: 3.35, y: -5.65, z: -0.8, rx: 0.58, ry: 1.25, rz: 0.62, repelStrength: 1.15 },
    { x: 2.2, y: -4.25, z: -0.8, rx: 1.35, ry: 0.45, rz: 0.68, repelStrength: 1.1 },
    // 5..6: Overhang Cavern (Rear Wall + Upper Hood -> sheltered pocket below!)
    { x: -3.5, y: -5.8, z: -3.25, rx: 1.75, ry: 1.2, rz: 0.72, repelStrength: 1.15 },
    { x: -3.5, y: -4.65, z: -2.4, rx: 1.85, ry: 0.48, rz: 1.25, repelStrength: 1.1 },
    // 7: Stepped Basalt Columns
    { x: -11.3, y: -5.25, z: -3.3, rx: 1.55, ry: 2.4, rz: 1.35, repelStrength: 1.2 },
    // 8: Crystal Rift Geode
    { x: 10.6, y: -5.55, z: -3.6, rx: 1.4, ry: 1.95, rz: 1.3, repelStrength: 1.2 },

    // 9: Travertine Rimstone Terrace
    { x: -6.5, y: -6.1, z: 4.5, rx: 1.45, ry: 0.65, rz: 1.2, repelStrength: 1.05 },
    // 10: Sea Stack Pinnacle
    { x: -9.6, y: -5.3, z: 1.2, rx: 1.1, ry: 1.4, rz: 1.0, repelStrength: 1.2 },
    // 11: Karst Hoodoo
    { x: -9.9, y: -5.4, z: 4.5, rx: 1.15, ry: 1.25, rz: 1.05, repelStrength: 1.15 },
    // 12: Obsidian Blade Fissure
    { x: 7.2, y: -5.5, z: 1.5, rx: 1.2, ry: 1.3, rz: 1.1, repelStrength: 1.2 },
    // 13: Methane Hydrate Spires
    { x: 4.4, y: -5.6, z: 0.6, rx: 1.15, ry: 1.2, rz: 1.05, repelStrength: 1.15 },

    // 14..16: Sunken Classical Temple Colonnade (Left column, Right column, Top pediment lintel -> center swim-through!)
    { x: 0.8, y: -5.65, z: 4.55, rx: 0.42, ry: 0.95, rz: 0.48, repelStrength: 1.15 },
    { x: 2.9, y: -5.65, z: 4.55, rx: 0.42, ry: 0.95, rz: 0.48, repelStrength: 1.15 },
    { x: 1.85, y: -4.45, z: 4.55, rx: 1.55, ry: 0.42, rz: 0.62, repelStrength: 1.1 },
    // 17: Sunken Moai Statue
    { x: -0.65, y: -5.4, z: 4.1, rx: 0.88, ry: 1.35, rz: 0.88, repelStrength: 1.2 },
    // 18: Sunken Galleon Shipwreck
    { x: 6.4, y: -5.6, z: 4.4, rx: 1.65, ry: 1.15, rz: 1.05, repelStrength: 1.25 },
    // 19: Sunken Pagoda Lantern Shrine
    { x: 11.6, y: -5.35, z: 4.2, rx: 0.85, ry: 1.35, rz: 0.85, repelStrength: 1.15 },
  ];

  private readonly persistentObstacleHulls: Obstacle3D[] = [
    this.obstacleHulls[0],
    this.obstacleHulls[2],
    this.obstacleHulls[3],
    this.obstacleHulls[4],
    this.obstacleHulls[5],
    this.obstacleHulls[6],
    this.obstacleHulls[7],
  ];

  private readonly archPortals: ArchPortal[] = [
    { x: 2.2, y: -5.45, z: -0.8, axisX: 0, axisZ: 1, width: 1.45, height: 1.35 },
    { x: 1.85, y: -5.55, z: 4.55, axisX: 0, axisZ: 1, width: 1.35, height: 1.25 },
  ];

  private readonly shelterZones: ShelterZone[] = [
    { x: -3.5, y: -5.7, z: -2.1, radius: 1.45 },
    { x: 6.4, y: -5.7, z: 4.4, radius: 1.25 },
  ];

  private readonly exclusionZones: ColonizationExclusionZone[] = [
    { x: 4.75, z: -2.75, radius: 2.45 }, // Hot volcanic cone & vent mouth
    { x: -5.8, z: -4.0, radius: 1.7 },   // White-smoker chimney base
    { x: 0.6, z: -4.1, radius: 1.75 },   // Hypersaline brine pool
    { x: -11.3, z: -3.3, radius: 1.8 },  // Basalt columns
    { x: 10.6, z: -3.6, radius: 1.65 },  // Crystal rift
    { x: -6.5, z: 4.5, radius: 1.75 },   // Travertine terrace pools
    { x: -9.6, z: 1.2, radius: 1.45 },   // Sea stack
    { x: -9.9, z: 4.5, radius: 1.45 },   // Karst hoodoo
    { x: 7.2, z: 1.5, radius: 1.55 },    // Obsidian fissure
    { x: 4.4, z: 0.6, radius: 1.45 },    // Methane hydrate spires
    { x: 1.85, z: 4.55, radius: 2.0 },   // Sunken Greek temple colonnade
    { x: -0.65, z: 4.1, radius: 1.35 },  // Sunken Moai statue
    { x: 6.4, z: 4.4, radius: 2.05 },    // Sunken galleon shipwreck
    { x: 11.6, z: 4.2, radius: 1.35 },   // Sunken pagoda shrine
  ];

  constructor(
    scene: THREE.Scene,
    rockTexture: THREE.Texture,
    rockBumpTexture: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms,
    rockNormalTexture?: THREE.Texture,
    rockRoughnessTexture?: THREE.Texture,
    renderer?: THREE.WebGLRenderer,
    isSoftwareGl: boolean = false
  ) {
    this.group = new THREE.Group();
    this.group.name = 'geologicalFormations';

    // Core 7 formations
    this.buildVolcanoCaldera(rockTexture, rockBumpTexture, benthicUniforms);
    this.lavaSim = new GpuLavaSimulation({
      renderer,
      rockTexture,
      isSoftwareGl,
    });
    this.volcanoGroup.add(this.lavaSim.mesh);
    this.buildWhiteSmokerChimneys(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildLimestoneArch(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildOverhangCavern(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildBasaltColumns(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildBrinePool();
    this.buildCrystalRift(rockTexture, rockBumpTexture, benthicUniforms);

    // 5 Evolving regional geological formations
    this.buildTravertineTerrace(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildSeaStack(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildKarstHoodoo(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildObsidianFissure(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildMethaneSpire(rockTexture, rockBumpTexture, benthicUniforms);

    // 4 Multi-part sunken aquarium tank monuments
    this.buildTempleRuins(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildMoaiStatue(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildShipwreck(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildPagodaShrine(rockTexture, rockBumpTexture, benthicUniforms);

    // Upgrade stone materials using shared rockBumpTexture to crisp tangent-space normalMap + roughnessMap
    if (rockNormalTexture) {
      for (let i = 0; i < this.materials.length; i++) {
        const mat = this.materials[i];
        if (mat instanceof THREE.MeshStandardMaterial && mat.bumpMap === rockBumpTexture) {
          const strength = Math.max(0.65, Math.min(1.6, (mat.bumpScale || 0.14) * 7.5));
          mat.bumpMap = null;
          mat.normalMap = rockNormalTexture;
          mat.normalScale.set(strength, strength);
          if (rockRoughnessTexture && !mat.roughnessMap) {
            mat.roughnessMap = rockRoughnessTexture;
          }
          mat.needsUpdate = true;
        }
      }
    }

    // Consolidate static MeshStandardMaterial child meshes per formation/subgroup to cut draw calls
    this.consolidateStaticMeshes(this.whiteSmokerGroup);
    this.consolidateStaticMeshes(this.cavernGroup);
    this.consolidateStaticMeshes(this.basaltGroup);
    this.consolidateStaticMeshes(this.seaStackGroup);
    this.consolidateStaticMeshes(this.karstHoodooGroup);
    this.consolidateStaticMeshes(this.obsidianGroup);
    if (this.templeGroup.children[0]) {
      this.consolidateStaticMeshes(this.templeGroup.children[0]);
    }
    if (this.moaiGroup.children[0]) {
      this.consolidateStaticMeshes(this.moaiGroup.children[0]);
    }
    if (this.shipwreckGroup.children[0]) {
      this.consolidateStaticMeshes(this.shipwreckGroup.children[0]);
    }
    if (this.pagodaGroup.children[0]) {
      this.consolidateStaticMeshes(this.pagodaGroup.children[0]);
    }

    scene.add(this.group);
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  private consolidateStaticMeshes(targetGroup: THREE.Object3D): void {
    targetGroup.updateMatrixWorld(true);
    const parentInv = new THREE.Matrix4().copy(targetGroup.matrixWorld).invert();
    const relMat = new THREE.Matrix4();

    const buckets = new Map<THREE.MeshStandardMaterial, THREE.Mesh[]>();
    const candidateOldGeos = new Set<THREE.BufferGeometry>();

    targetGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const mat = mesh.material;
        if (mat instanceof THREE.MeshStandardMaterial) {
          let list = buckets.get(mat);
          if (!list) {
            list = [];
            buckets.set(mat, list);
          }
          list.push(mesh);
        }
      }
    });

    for (const [mat, meshes] of buckets.entries()) {
      if (meshes.length < 2) continue;

      let hasColors = false;
      for (let i = 0; i < meshes.length; i++) {
        if (meshes[i].geometry.attributes.color) {
          hasColors = true;
          break;
        }
      }

      const allowedAttrs = hasColors
        ? new Set(['position', 'normal', 'uv', 'color'])
        : new Set(['position', 'normal', 'uv']);
      const parts: THREE.BufferGeometry[] = [];

      for (let i = 0; i < meshes.length; i++) {
        const m = meshes[i];
        candidateOldGeos.add(m.geometry);
        relMat.multiplyMatrices(parentInv, m.matrixWorld);
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(relMat);
        if (!g.attributes.normal) {
          g.computeVertexNormals();
        }
        const vCount = g.attributes.position.count;
        if (!g.attributes.uv) {
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
        }
        if (hasColors && !g.attributes.color) {
          const whiteArr = new Float32Array(vCount * 3);
          whiteArr.fill(1.0);
          g.setAttribute('color', new THREE.BufferAttribute(whiteArr, 3));
        }
        for (const attrName of Object.keys(g.attributes)) {
          if (!allowedAttrs.has(attrName)) {
            g.deleteAttribute(attrName);
          }
        }
        parts.push(g);
      }

      const merged = mergeGeometries(parts, false);
      for (let i = 0; i < parts.length; i++) {
        parts[i].dispose();
      }
      if (!merged) continue;

      for (let i = 0; i < meshes.length; i++) {
        const m = meshes[i];
        const parent = m.parent;
        parent?.remove(m);
        if (parent && parent !== targetGroup && parent.children.length === 0) {
          parent.parent?.remove(parent);
        }
      }

      this.trackGeo(merged);
      targetGroup.add(new THREE.Mesh(merged, mat));
    }

    if (candidateOldGeos.size > 0) {
      const stillUsed = new Set<THREE.BufferGeometry>();
      this.group.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          stillUsed.add((child as THREE.Mesh).geometry);
        }
      });
      for (const oldGeo of candidateOldGeos) {
        if (!stillUsed.has(oldGeo)) {
          oldGeo.dispose();
          const idx = this.geometries.indexOf(oldGeo);
          if (idx >= 0) {
            this.geometries.splice(idx, 1);
          }
        }
      }
    }
  }

  // ===========================================================================
  // 1. CORE 7 GEOLOGICAL FORMATIONS
  // ===========================================================================

  private buildVolcanoCaldera(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.volcanoGroup = new THREE.Group();
    this.volcanoGroup.name = 'VOLCANO_CALDERA_01';

    const profile: THREE.Vector2[] = [
      new THREE.Vector2(2.35, -0.95),
      new THREE.Vector2(2.12, 0.0),
      new THREE.Vector2(1.78, 0.72),
      new THREE.Vector2(1.42, 1.52),
      new THREE.Vector2(1.12, 2.32),
      new THREE.Vector2(0.88, 3.08),
      new THREE.Vector2(0.64, 3.16),
      new THREE.Vector2(0.48, 2.52),
      new THREE.Vector2(0.22, 2.24),
    ];
    const detailedProfile: THREE.Vector2[] = [];
    for (let p = 0; p < profile.length - 1; p++) {
      const a = profile[p];
      const b = profile[p + 1];
      for (let step = 0; step < 8; step++) {
        const t = step / 8;
        detailedProfile.push(new THREE.Vector2(
          THREE.MathUtils.lerp(a.x, b.x, t),
          THREE.MathUtils.lerp(a.y, b.y, t)
        ));
      }
    }
    detailedProfile.push(profile[profile.length - 1].clone());
    const coneGeo = this.trackGeo(new THREE.LatheGeometry(detailedProfile, 160));
    const pos = coneGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const r = Math.hypot(vx, vz);
      const theta = r > 0.005 ? Math.atan2(vz, vx) : 0;

      if (r >= 0.01) {
        const ridge =
          Math.sin(theta * 9.0 + vy * 1.1) * 0.12 +
          Math.cos(theta * 5.0 - vy * 1.8) * 0.08 +
          Math.sin(theta * 14.0 + vy * 3.2) * 0.03;
        let rimNotch =
          vy > 2.55 ? Math.sin(theta * 7.0 + 0.6) * 0.22 * Math.min(1, (vy - 2.55) / 0.55) : 0;
        if (vy > 2.7 && vz > 0.25) {
          rimNotch -= 0.18 * Math.min(1.0, (vz - 0.25) / 0.45) * Math.min(1.0, (vy - 2.7) / 0.45);
        }
        const scaleR = 1.0 + ridge * (vy > 0.25 ? 1.0 : 0.35);
        const surfaceX = vx * scaleR;
        const surfaceZ = vz * scaleR;
        const channelCut = sampleVolcanoSpillwayCutDepth(surfaceX, surfaceZ);
        pos.setXYZ(i, surfaceX, vy + rimNotch - channelCut, surfaceZ);
      }

      const heightT = Math.max(0, Math.min(1, vy / 3.15));
      const sulfurBand = Math.max(0, 1.0 - Math.abs(heightT - 0.86) * 4.5);
      const innerBowl = r < 0.56 && vy > 2.2 ? Math.min(1, (0.56 - r) * 3.2) : 0;
      const flankVar = 0.88 + 0.14 * Math.sin(theta * 6.0 + vy * 2.5);

      let cr = (0.34 + 0.18 * heightT) * flankVar;
      let cg = (0.30 + 0.10 * heightT) * flankVar;
      let cb = (0.32 + 0.04 * heightT) * flankVar;

      cr = cr * (1.0 - sulfurBand * 0.55) + 0.78 * sulfurBand * 0.55;
      cg = cg * (1.0 - sulfurBand * 0.55) + 0.52 * sulfurBand * 0.55;
      cb = cb * (1.0 - sulfurBand * 0.55) + 0.20 * sulfurBand * 0.55;

      cr = cr * (1.0 - innerBowl * 0.6) + 0.92 * innerBowl * 0.6;
      cg = cg * (1.0 - innerBowl * 0.6) + 0.28 * innerBowl * 0.6;
      cb = cb * (1.0 - innerBowl * 0.6) + 0.08 * innerBowl * 0.6;

      const bankTint = 0.72 + 0.28 * (1 - Math.min(1, sampleVolcanoSpillwayCutDepth(vx * (1.0 + Math.sin(theta * 9.0 + vy * 1.1) * 0.12 + Math.cos(theta * 5.0 - vy * 1.8) * 0.08 + Math.sin(theta * 14.0 + vy * 3.2) * 0.03), vz) / 0.19));
      cr *= bankTint;
      cg *= bankTint;
      cb *= bankTint;
      colors[i * 3 + 0] = cr;
      colors[i * 3 + 1] = cg;
      colors[i * 3 + 2] = cb;
    }
    coneGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    coneGeo.computeVertexNormals();

    const basaltMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.2,
        roughness: 0.74,
        metalness: 0.14,
        emissive: 0x26110a,
        emissiveIntensity: 0.42,
      })
    );
    bindBenthicCausticShader(basaltMat, benthicUniforms, 0.55);

    const coneMesh = new THREE.Mesh(coneGeo, basaltMat);
    this.volcanoGroup.add(coneMesh);

    const chimneyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5c514d,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.18,
        roughness: 0.78,
        metalness: 0.15,
        emissive: 0x291208,
        emissiveIntensity: 0.42,
        side: THREE.DoubleSide,
      })
    );
    bindBenthicCausticShader(chimneyMat, benthicUniforms, 0.55);

    const chimneyGeo = this.trackGeo(new THREE.CylinderGeometry(0.20, 0.46, 2.05, 14, 5, true));
    const cPos = chimneyGeo.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const vx = cPos.getX(i);
      const vy = cPos.getY(i);
      const vz = cPos.getZ(i);
      const theta = Math.atan2(vz, vx);
      const flange = Math.sin(vy * 8.0) * 0.05 + Math.cos(theta * 4.0) * 0.035;
      cPos.setXYZ(i, vx * (1 + flange), vy, vz * (1 + flange));
    }
    chimneyGeo.computeVertexNormals();
    const chimneyMesh = new THREE.Mesh(chimneyGeo, chimneyMat);
    chimneyMesh.position.set(0.98, 1.85, 0.52);
    chimneyMesh.rotation.z = -0.11;
    this.volcanoGroup.add(chimneyMesh);

    const domeGeo = this.trackGeo(
      new THREE.SphereGeometry(0.66, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.52)
    );
    domeGeo.scale(1.0, 0.58, 1.0);
    this.volcanoThroatMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uHeat: { value: 0.85 },
        },
        vertexShader: `
          varying vec3 vLocal;
          varying vec3 vNormalView;
          void main() {
            vLocal = position;
            vNormalView = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vLocal;
          varying vec3 vNormalView;
          uniform float uTime;
          uniform float uHeat;

          void main() {
            float r = length(vLocal.xz) / 0.66;
            float theta = atan(vLocal.z, vLocal.x);

            float pulse = 0.80 + 0.20 * sin(uTime * 2.6 + r * 4.5);
            float cracks = pow(abs(sin(theta * 5.0 + r * 7.0 - uTime * 0.9)), 3.2);
            float core = exp(-r * r * 1.9);

            vec3 crust = vec3(0.22, 0.06, 0.03);
            vec3 ember = vec3(1.0, 0.34, 0.04);
            vec3 whiteHot = vec3(1.0, 0.84, 0.30);

            float heatMask = clamp((core * 0.95 + cracks * 0.72) * pulse * (0.45 + 0.65 * uHeat), 0.0, 1.0);
            vec3 col = mix(crust, ember, smoothstep(0.08, 0.58, heatMask));
            col = mix(col, whiteHot, smoothstep(0.62, 0.96, heatMask));

            float alpha = smoothstep(1.02, 0.72, r);
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        depthWrite: true,
      })
    );
    const domeMesh = new THREE.Mesh(domeGeo, this.volcanoThroatMat);
    domeMesh.position.set(0, 2.74, 0);
    this.volcanoDomeMesh = domeMesh;
    this.volcanoGroup.add(domeMesh);

    const chimneyCapGeo = this.trackGeo(new THREE.CircleGeometry(0.24, 18));
    chimneyCapGeo.rotateX(-Math.PI * 0.5);
    this.chimneyFlareMat = this.trackMat(createChimneyFlareMaterial());
    const chimneyCapMesh = new THREE.Mesh(chimneyCapGeo, this.chimneyFlareMat);
    chimneyCapMesh.position.set(CHIMNEY_LOCAL_ORIGIN.x, CHIMNEY_LOCAL_ORIGIN.y, CHIMNEY_LOCAL_ORIGIN.z);
    chimneyCapMesh.rotation.z = -0.11;
    this.volcanoGroup.add(chimneyCapMesh);

    this.volcanoEjecta = new VolcanoEjectaSystem();
    this.volcanoGroup.add(this.volcanoEjecta.mesh);

    this.volcanoShockRing = createVolcanoShockRing();
    this.volcanoGroup.add(this.volcanoShockRing.mesh);

    const fissureProfile: THREE.Vector2[] = [
      new THREE.Vector2(1.56, 1.25),
      new THREE.Vector2(1.24, 2.05),
      new THREE.Vector2(0.93, 2.98),
      new THREE.Vector2(0.68, 3.16),
    ];
    const fissureGeo = this.trackGeo(new THREE.LatheGeometry(fissureProfile, 40));
    const fPos = fissureGeo.attributes.position;
    for (let i = 0; i < fPos.count; i++) {
      const vx = fPos.getX(i);
      const vy = fPos.getY(i);
      const vz = fPos.getZ(i);
      const r = Math.hypot(vx, vz);
      if (r < 0.01) continue;
      const theta = Math.atan2(vz, vx);
      const ridge =
        Math.sin(theta * 9.0 + vy * 1.1) * 0.12 +
        Math.cos(theta * 5.0 - vy * 1.8) * 0.08 +
        Math.sin(theta * 14.0 + vy * 3.2) * 0.03;
      const scaleR = (1.0 + ridge) * 1.018;
      fPos.setXYZ(i, vx * scaleR, vy, vz * scaleR);
    }
    this.volcanoFissureMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uHeat: { value: 0.85 },
        },
        vertexShader: `
          varying vec3 vLocal;
          void main() {
            vLocal = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vLocal;
          uniform float uTime;
          uniform float uHeat;

          void main() {
            float theta = atan(vLocal.z, vLocal.x);
            float h = clamp((vLocal.y - 1.25) / 1.91, 0.0, 1.0);

            float crackA = pow(max(0.0, 1.0 - abs(sin(theta * 4.0 + sin(vLocal.y * 2.6) * 0.85)) * 4.8), 2.4);
            float crackB = pow(max(0.0, 1.0 - abs(cos(theta * 7.0 - vLocal.y * 1.9)) * 5.6), 2.8);
            float rimCrown = smoothstep(0.76, 0.99, h) * (0.65 + 0.35 * sin(theta * 7.0 + 0.6));

            float pulse = 0.78 + 0.22 * sin(uTime * 2.2 - h * 4.5 + theta * 2.0);
            float vein = clamp((crackA * 0.85 + crackB * 0.65) * smoothstep(0.05, 0.55, h) + rimCrown, 0.0, 1.0);
            vein *= pulse * (0.45 + 0.75 * uHeat);

            if (vein < 0.04) discard;
            vec3 lavaCol = mix(vec3(1.0, 0.28, 0.03), vec3(1.0, 0.78, 0.22), smoothstep(0.35, 0.95, vein));
            gl_FragColor = vec4(lavaCol * vein * 1.25, vein);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    const fissureMesh = new THREE.Mesh(fissureGeo, this.volcanoFissureMat);
    this.volcanoGroup.add(fissureMesh);

    this.volcanoLight = new THREE.PointLight(0xff5a18, 2.2, 11.5, 1.6);
    this.volcanoLight.position.set(0, 3.35, 0.25);
    this.volcanoGroup.add(this.volcanoLight);

    this.volcanoGroup.position.set(this.volcanoWorldPos.x, this.volcanoWorldPos.y, this.volcanoWorldPos.z);
    this.group.add(this.volcanoGroup);
  }

  private buildWhiteSmokerChimneys(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.whiteSmokerGroup = new THREE.Group();
    this.whiteSmokerGroup.name = 'THERMAL_VENT_WHITE_01';

    const carbonateMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd4dde2,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.14,
        roughness: 0.58,
        metalness: 0.08,
        emissive: 0x102830,
        emissiveIntensity: 0.35,
      })
    );
    bindBenthicCausticShader(carbonateMat, benthicUniforms, 0.6);

    const spires = [
      { x: 0.0, z: 0.0, scaleR: 1.0, height: 2.35 },
      { x: -0.58, z: 0.34, scaleR: 0.76, height: 1.72 },
      { x: 0.52, z: 0.28, scaleR: 0.68, height: 1.48 },
    ];

    const spireProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.75, -1.05),
      new THREE.Vector2(0.58, 0.0),
      new THREE.Vector2(0.46, 0.35),
      new THREE.Vector2(0.62, 0.52),
      new THREE.Vector2(0.36, 0.65),
      new THREE.Vector2(0.52, 1.05),
      new THREE.Vector2(0.29, 1.22),
      new THREE.Vector2(0.42, 1.65),
      new THREE.Vector2(0.22, 1.85),
      new THREE.Vector2(0.26, 2.25),
      new THREE.Vector2(0.14, 2.32),
    ];
    const spireGeo = this.trackGeo(new THREE.LatheGeometry(spireProfile, 20));
    const sPos = spireGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const vx = sPos.getX(i);
      const vy = sPos.getY(i);
      const vz = sPos.getZ(i);
      const theta = Math.atan2(vz, vx);
      const ripple = 1.0 + Math.sin(theta * 5.0 + vy * 4.5) * 0.08;
      sPos.setXYZ(i, vx * ripple, vy, vz * ripple);
    }
    spireGeo.computeVertexNormals();

    for (const s of spires) {
      const m = new THREE.Mesh(spireGeo, carbonateMat);
      m.position.set(s.x, 0, s.z);
      m.scale.set(s.scaleR, s.height / 2.35, s.scaleR);
      m.rotation.y = s.x * 1.3 + s.z;
      this.whiteSmokerGroup.add(m);
    }

    const rimGeo = this.trackGeo(new THREE.CircleGeometry(0.24, 20));
    rimGeo.rotateX(-Math.PI * 0.5);
    this.whiteSmokerRimMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uHeat: { value: 0.5 },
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
          uniform float uTime;
          uniform float uHeat;
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            float pulse = 0.72 + 0.28 * sin(uTime * 1.9 + r * 3.5);
            vec3 col = mix(vec3(0.10, 0.78, 0.92), vec3(0.45, 0.95, 1.0), exp(-r * r * 3.0));
            float alpha = smoothstep(1.0, 0.15, r) * pulse * uHeat;
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const rimMesh = new THREE.Mesh(rimGeo, this.whiteSmokerRimMat);
    rimMesh.position.set(0, 2.28, 0);
    this.whiteSmokerGroup.add(rimMesh);

    this.whiteSmokerGroup.position.set(
      this.whiteSmokerWorldPos.x,
      this.whiteSmokerWorldPos.y,
      this.whiteSmokerWorldPos.z
    );
    this.group.add(this.whiteSmokerGroup);
  }

  private buildLimestoneArch(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.archGroup = new THREE.Group();
    this.archGroup.name = 'ARCH_BENTHIC_01';

    const limestoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xbcb3a4,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.16,
        roughness: 0.72,
        metalness: 0.04,
        emissive: 0x26221c,
        emissiveIntensity: 0.35,
      })
    );
    bindBenthicCausticShader(limestoneMat, benthicUniforms, 0.9);

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.35, -0.95, 0.0),
      new THREE.Vector3(-1.26, 0.45, 0.05),
      new THREE.Vector3(-0.92, 1.55, 0.02),
      new THREE.Vector3(0.0, 2.02, -0.04),
      new THREE.Vector3(0.92, 1.58, 0.02),
      new THREE.Vector3(1.26, 0.48, 0.05),
      new THREE.Vector3(1.35, -0.95, 0.0),
    ]);

    const archGeo = this.trackGeo(new THREE.TubeGeometry(curve, 36, 0.44, 14, false));
    const aPos = archGeo.attributes.position;
    for (let i = 0; i < aPos.count; i++) {
      const vx = aPos.getX(i);
      const vy = aPos.getY(i);
      const vz = aPos.getZ(i);
      const karstNoise =
        Math.sin(vx * 3.4 + vy * 2.7) * 0.08 +
        Math.cos(vz * 4.5 - vy * 3.1) * 0.06 +
        Math.sin((vx + vy) * 7.2) * 0.035;
      const baseFlare = vy < 0.4 ? 1.0 + (0.4 - vy) * 0.22 : 1.0;
      aPos.setXYZ(i, vx * baseFlare + karstNoise * 0.5, vy + karstNoise * 0.4, vz * baseFlare + karstNoise * 0.65);
    }
    archGeo.computeVertexNormals();

    const archMesh = new THREE.Mesh(archGeo, limestoneMat);
    this.archGroup.add(archMesh);

    this.archGroup.position.set(this.archWorldPos.x, this.archWorldPos.y, this.archWorldPos.z);
    this.group.add(this.archGroup);
  }

  private buildOverhangCavern(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.cavernGroup = new THREE.Group();
    this.cavernGroup.name = 'CAVERN_SHELTER_01';

    const cavernMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5c585c,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.2,
        roughness: 0.8,
        metalness: 0.06,
        emissive: 0x16141a,
        emissiveIntensity: 0.34,
      })
    );
    bindBenthicCausticShader(cavernMat, benthicUniforms, 0.85);

    const hoodGeo = this.trackGeo(new THREE.SphereGeometry(1.75, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.64));
    const hPos = hoodGeo.attributes.position;
    for (let i = 0; i < hPos.count; i++) {
      let vx = hPos.getX(i);
      let vy = hPos.getY(i);
      let vz = hPos.getZ(i);

      if (vz > -0.25 && vy < 0.72) {
        const pushBack = (0.72 - vy) * 0.65 * Math.min(1, (vz + 0.25) / 1.4);
        vz -= pushBack * 0.9;
        vy += pushBack * 0.38;
      }

      const strata = Math.sin(vy * 5.2 + vx * 1.4) * 0.11 + Math.cos(vx * 3.1 + vz * 2.8) * 0.09;
      vx *= 1.15;
      vy *= 0.88;
      vz *= 0.82;

      hPos.setXYZ(i, vx + strata * 0.6, vy + 0.65 + strata * 0.35, vz - 0.15 + strata * 0.5);
    }
    hoodGeo.computeVertexNormals();

    const hoodMesh = new THREE.Mesh(hoodGeo, cavernMat);
    this.cavernGroup.add(hoodMesh);

    const wallGeo = this.trackGeo(new THREE.CylinderGeometry(1.35, 1.75, 2.1, 16, 4));
    const wPos = wallGeo.attributes.position;
    for (let i = 0; i < wPos.count; i++) {
      const vx = wPos.getX(i);
      const vy = wPos.getY(i);
      const vz = wPos.getZ(i);
      const n = Math.sin(vx * 2.5 + vy * 3.0) * 0.12;
      wPos.setXYZ(i, vx * 1.15 + n, vy + 0.12, vz * 0.52 - 0.78);
    }
    wallGeo.computeVertexNormals();
    const wallMesh = new THREE.Mesh(wallGeo, cavernMat);
    this.cavernGroup.add(wallMesh);

    this.cavernGroup.position.set(this.cavernWorldPos.x, this.cavernWorldPos.y, this.cavernWorldPos.z);
    this.group.add(this.cavernGroup);
  }

  private buildBasaltColumns(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.basaltGroup = new THREE.Group();
    this.basaltGroup.name = 'BASALT_COLUMNS_WEST_01';

    const basaltMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4f565f,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.12,
        roughness: 0.66,
        metalness: 0.12,
        emissive: 0x121820,
        emissiveIntensity: 0.35,
      })
    );
    bindBenthicCausticShader(basaltMat, benthicUniforms, 0.85);

    const skirtDepth = 0.95;
    for (const def of BASALT_COLUMN_DEFS) {
      const totalH = def.height + skirtDepth;
      const colGeo = this.trackGeo(
        new THREE.CylinderGeometry(def.radius * 0.94, def.radius * 1.04, totalH, 6, 3)
      );
      const p = colGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i);
        const vy = p.getY(i);
        const vz = p.getZ(i);
        const seam = Math.sin(vy * 4.5 + def.rotY) * 0.025;
        p.setXYZ(i, vx * (1.0 + seam), vy, vz * (1.0 + seam));
      }
      colGeo.computeVertexNormals();

      const mesh = new THREE.Mesh(colGeo, basaltMat);
      mesh.position.set(def.dx, def.height - totalH * 0.5, def.dz);
      mesh.rotation.y = def.rotY;
      this.basaltGroup.add(mesh);
    }

    this.basaltGroup.position.set(this.basaltWorldPos.x, this.basaltWorldPos.y, this.basaltWorldPos.z);
    this.group.add(this.basaltGroup);
  }

  private buildBrinePool(): void {
    this.brinePoolGroup = new THREE.Group();
    this.brinePoolGroup.name = 'BRINE_POOL_TRENCH_01';

    const rimGeo = this.trackGeo(new THREE.RingGeometry(1.15, 1.65, 36));
    rimGeo.rotateX(-Math.PI * 0.5);
    rimGeo.scale(1.18, 1.0, 0.78);
    const rimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x79868c,
        roughness: 0.7,
        metalness: 0.18,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.position.y = 0.03;
    this.brinePoolGroup.add(rimMesh);

    const lensGeo = this.trackGeo(new THREE.CircleGeometry(1.25, 36));
    lensGeo.rotateX(-Math.PI * 0.5);
    lensGeo.scale(1.18, 1.0, 0.78);
    this.brinePoolMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uPresence: { value: 0.5 },
          uWaterColor: { value: new THREE.Color(0x0b4b60) },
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
          uniform float uTime;
          uniform float uPresence;
          uniform vec3 uWaterColor;

          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            if (r > 1.0) discard;

            float wave = sin(r * 16.0 - uTime * 1.45 + sin(p.x * 5.0 + uTime)) * 0.5 + 0.5;
            float sheen = pow(wave, 3.0) * 0.35 + (1.0 - r) * 0.25;
            float edgeFoam = smoothstep(0.76, 0.98, r);

            vec3 deepBrine = mix(vec3(0.03, 0.14, 0.19), uWaterColor * 0.75, 0.4);
            vec3 halocline = vec3(0.42, 0.88, 0.92);
            vec3 col = mix(deepBrine, halocline, sheen * 0.55 + edgeFoam * 0.5);

            float alpha = (1.0 - smoothstep(0.90, 1.0, r)) * (0.25 + 0.68 * uPresence);
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const lensMesh = new THREE.Mesh(lensGeo, this.brinePoolMat);
    lensMesh.position.y = 0.05;
    this.brinePoolGroup.add(lensMesh);

    this.brinePoolGroup.position.set(this.brineWorldPos.x, this.brineWorldPos.y, this.brineWorldPos.z);
    this.group.add(this.brinePoolGroup);
  }

  private buildCrystalRift(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.crystalGroup = new THREE.Group();
    this.crystalGroup.name = 'CRYSTAL_RIFT_EAST_01';

    const baseGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.1, 1));
    const bPos = baseGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const vx = bPos.getX(i);
      const vy = bPos.getY(i);
      const vz = bPos.getZ(i);
      bPos.setXYZ(i, vx * 1.25, vy * 0.75 - 0.15, vz * 1.1);
    }
    baseGeo.computeVertexNormals();
    const slateMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b404e,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.16,
        roughness: 0.74,
        metalness: 0.12,
        emissive: 0x101322,
        emissiveIntensity: 0.35,
      })
    );
    bindBenthicCausticShader(slateMat, benthicUniforms, 0.8);
    const baseMesh = new THREE.Mesh(baseGeo, slateMat);
    this.crystalGroup.add(baseMesh);

    this.crystalShardMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uNightGlow: { value: 0.25 },
          uBiomeTint: { value: new THREE.Color(0.58, 0.42, 0.96) },
        },
        vertexShader: `
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          varying float vHeightT;
          void main() {
            vHeightT = clamp(position.y * 0.55 + 0.5, 0.0, 1.0);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vViewPos = -mv.xyz;
            vNormalView = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          varying float vHeightT;
          uniform float uTime;
          uniform float uNightGlow;
          uniform vec3 uBiomeTint;

          void main() {
            vec3 N = normalize(vNormalView);
            vec3 V = normalize(vViewPos);
            float fresnel = pow(1.0 - abs(dot(N, V)), 2.2);
            float shimmer = 0.85 + 0.15 * sin(uTime * 1.7 + vHeightT * 6.0);

            vec3 coreCol = mix(vec3(0.22, 0.16, 0.44), uBiomeTint, 0.55);
            vec3 tipCol = mix(vec3(0.62, 0.86, 1.0), uBiomeTint * 1.35, 0.5);
            vec3 col = mix(coreCol, tipCol, vHeightT * 0.65 + fresnel * 0.55);
            col += tipCol * (fresnel * (0.35 + 0.65 * uNightGlow) * shimmer);

            gl_FragColor = vec4(col, 0.88);
          }
        `,
        transparent: true,
        depthWrite: true,
      })
    );

    const shardDefs = [
      { x: 0.0, y: 0.55, z: 0.0, r: 0.24, h: 1.85, rx: 0.08, rz: -0.05 },
      { x: -0.45, y: 0.35, z: 0.22, r: 0.19, h: 1.45, rx: 0.24, rz: 0.32 },
      { x: 0.46, y: 0.42, z: -0.18, r: 0.21, h: 1.55, rx: -0.22, rz: -0.35 },
      { x: -0.22, y: 0.32, z: -0.46, r: 0.17, h: 1.25, rx: -0.34, rz: 0.14 },
      { x: 0.32, y: 0.28, z: 0.42, r: 0.16, h: 1.18, rx: 0.32, rz: -0.24 },
      { x: -0.68, y: 0.18, z: -0.14, r: 0.14, h: 0.96, rx: 0.12, rz: 0.48 },
      { x: 0.66, y: 0.20, z: 0.14, r: 0.15, h: 1.02, rx: -0.15, rz: -0.46 },
      { x: 0.08, y: 0.26, z: 0.52, r: 0.13, h: 0.88, rx: 0.44, rz: 0.05 },
    ];

    const prismGeo = this.trackGeo(new THREE.CylinderGeometry(0.02, 1.0, 1.0, 6, 1));
    for (const s of shardDefs) {
      const shard = new THREE.Mesh(prismGeo, this.crystalShardMat);
      shard.position.set(s.x, s.y, s.z);
      shard.scale.set(s.r, s.h, s.r);
      shard.rotation.set(s.rx, s.x * 2.1, s.rz);
      this.crystalGroup.add(shard);
    }

    this.crystalGroup.position.set(this.crystalWorldPos.x, this.crystalWorldPos.y, this.crystalWorldPos.z);
    this.group.add(this.crystalGroup);
  }

  // ===========================================================================
  // 2. FIVE EVOLVING REGIONAL GEOLOGICAL FORMATIONS
  // ===========================================================================

  private buildTravertineTerrace(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.travertineGroup = new THREE.Group();
    this.travertineGroup.name = 'TRAVERTINE_TERRACE_01';

    const travertineMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe3d2b4,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.15,
        roughness: 0.58,
        metalness: 0.04,
        emissive: 0x261f12,
        emissiveIntensity: 0.26,
      })
    );
    bindBenthicCausticShader(travertineMat, benthicUniforms, 0.78);

    const rimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf1e5cf,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.11,
        roughness: 0.48,
        metalness: 0.05,
        emissive: 0x2d2618,
        emissiveIntensity: 0.22,
      })
    );
    bindBenthicCausticShader(rimMat, benthicUniforms, 0.7);

    this.travertinePoolMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uPresence: { value: 1.0 },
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
          uniform float uTime;
          uniform float uPresence;
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            if (r > 1.0) discard;
            float ripple = sin(r * 14.0 - uTime * 2.1 + p.x * 4.0) * 0.5 + 0.5;
            vec3 mineral = mix(vec3(0.14, 0.62, 0.72), vec3(0.48, 0.92, 0.96), ripple * 0.45 + (1.0 - r) * 0.35);
            float alpha = (1.0 - smoothstep(0.84, 1.0, r)) * (0.45 + 0.45 * uPresence);
            gl_FragColor = vec4(mineral, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );

    const skirtDepth = 0.85;
    for (let s = 0; s < TRAVERTINE_STEP_DEFS.length; s++) {
      const step = TRAVERTINE_STEP_DEFS[s];
      const totalH = step.height + skirtDepth;
      const bodyGeo = this.trackGeo(
        new THREE.CylinderGeometry(step.radius * 0.96, step.radius * 1.12, totalH, 22, 4)
      );
      const bPos = bodyGeo.attributes.position;
      for (let i = 0; i < bPos.count; i++) {
        const vx = bPos.getX(i);
        const vy = bPos.getY(i);
        const vz = bPos.getZ(i);
        const theta = Math.atan2(vz, vx);
        const scallop = 1.0 + Math.sin(theta * 5.0 + s * 1.3) * 0.08 + Math.cos(vy * 5.0) * 0.04;
        bPos.setXYZ(i, vx * scallop, vy, vz * scallop);
      }
      bodyGeo.computeVertexNormals();
      const bodyMesh = new THREE.Mesh(bodyGeo, travertineMat);
      // Only the two lowest broad steps are initially admitted to crab support.
      // Higher steps require separate reachability evidence before registration.
      bodyMesh.userData.crabWalkableSurface = step.height <= 0.44;
      bodyMesh.position.set(step.dx, step.height - totalH * 0.5, step.dz);
      this.travertineGroup.add(bodyMesh);

      // Raised calcified travertine rim lip
      const lipGeo = this.trackGeo(new THREE.TorusGeometry(step.radius * 0.86, 0.065, 8, 24));
      lipGeo.rotateX(Math.PI * 0.5);
      const lipMesh = new THREE.Mesh(lipGeo, rimMat);
      lipMesh.position.set(step.dx, step.height + 0.02, step.dz);
      this.travertineGroup.add(lipMesh);

      // Shimmering mineral pool lens in upper 3 basins
      if (s < 3) {
        const poolGeo = this.trackGeo(new THREE.CircleGeometry(step.radius * 0.82, 24));
        poolGeo.rotateX(-Math.PI * 0.5);
        const poolMesh = new THREE.Mesh(poolGeo, this.travertinePoolMat);
        poolMesh.position.set(step.dx, step.height + 0.035, step.dz);
        this.travertineGroup.add(poolMesh);
      }
    }

    this.travertineGroup.position.set(
      this.travertineWorldPos.x,
      this.travertineWorldPos.y,
      this.travertineWorldPos.z
    );
    this.group.add(this.travertineGroup);
  }

  /**
   * Return only the broad stone bodies of the low travertine steps as crab
   * support candidates. The raised calcite rims and animated mineral pools
   * are intentionally excluded; other geological formations remain
   * non-walkable until their geometry and reachability are reviewed.
   *
   * The returned meshes retain the formation group's live world transform.
   */
  public getCrabWalkableSurfaces(): THREE.Mesh[] {
    const surfaces: THREE.Mesh[] = [];
    this.travertineGroup.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.userData.crabWalkableSurface === true) {
        surfaces.push(mesh);
      }
    });
    return surfaces;
  }

  private buildSeaStack(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.seaStackGroup = new THREE.Group();
    this.seaStackGroup.name = 'SEA_STACK_PINNACLE_01';

    // Stratified sedimentary sandstone/limestone sea stack with wave-cut undercut notch
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(1.18, -1.1),
      new THREE.Vector2(0.95, 0.0),
      new THREE.Vector2(0.58, 0.42), // wave-cut undercut waist
      new THREE.Vector2(0.54, 0.72),
      new THREE.Vector2(0.76, 1.15),
      new THREE.Vector2(0.84, 1.65),
      new THREE.Vector2(0.72, 2.08),
      new THREE.Vector2(0.45, 2.26),
      new THREE.Vector2(0.02, 2.3),
    ];
    const stackGeo = this.trackGeo(new THREE.LatheGeometry(profile, 28));
    const pos = stackGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const theta = Math.atan2(vz, vx);
      const strata = Math.sin(vy * 8.5 + Math.cos(theta * 2.0) * 0.35) * 0.075;
      const flute = Math.cos(theta * 6.0 + vy * 0.8) * 0.08;
      pos.setXYZ(i, vx * (1.0 + strata + flute), vy, vz * (1.0 + strata + flute));

      // Warm sedimentary ochre/sandstone horizontal bands
      const band = Math.sin(vy * 6.4) * 0.5 + 0.5;
      colors[i * 3 + 0] = 0.64 + 0.22 * band;
      colors[i * 3 + 1] = 0.56 + 0.16 * band;
      colors[i * 3 + 2] = 0.46 + 0.08 * band;
    }
    stackGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    stackGeo.computeVertexNormals();

    const stackMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.18,
        roughness: 0.76,
        metalness: 0.06,
        emissive: 0x221b14,
        emissiveIntensity: 0.28,
      })
    );
    bindBenthicCausticShader(stackMat, benthicUniforms, 0.85);
    this.seaStackGroup.add(new THREE.Mesh(stackGeo, stackMat));

    // Overhanging capstone slab
    const capGeo = this.trackGeo(new THREE.CylinderGeometry(0.95, 0.78, 0.34, 14, 2));
    const cPos = capGeo.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const vx = cPos.getX(i);
      const vy = cPos.getY(i);
      const vz = cPos.getZ(i);
      const j = Math.sin(vx * 3.8 + vz * 4.2) * 0.08;
      cPos.setXYZ(i, vx + j * 0.5, vy + j * 0.25, vz + j * 0.5);
    }
    capGeo.computeVertexNormals();
    const capMesh = new THREE.Mesh(capGeo, stackMat);
    capMesh.position.set(0.06, 2.22, -0.04);
    capMesh.rotation.set(0.05, 0.3, -0.07);
    this.seaStackGroup.add(capMesh);

    // Fallen talus boulders around undercut skirt
    const talusMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x8f806f,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.15,
        roughness: 0.84,
        metalness: 0.04,
      })
    );
    bindBenthicCausticShader(talusMat, benthicUniforms, 0.85);
    const talusGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.36, 0));
    const t1 = new THREE.Mesh(talusGeo, talusMat);
    t1.position.set(-0.78, 0.12, 0.42);
    t1.scale.set(1.2, 0.75, 0.95);
    t1.rotation.set(0.2, 0.7, 0.4);
    this.seaStackGroup.add(t1);

    const t2 = new THREE.Mesh(talusGeo, talusMat);
    t2.position.set(0.74, 0.08, 0.48);
    t2.scale.set(0.95, 0.65, 1.15);
    t2.rotation.set(-0.3, 1.2, 0.2);
    this.seaStackGroup.add(t2);

    this.seaStackGroup.position.set(
      this.seaStackWorldPos.x,
      this.seaStackWorldPos.y,
      this.seaStackWorldPos.z
    );
    this.group.add(this.seaStackGroup);
  }

  private buildKarstHoodoo(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.karstHoodooGroup = new THREE.Group();
    this.karstHoodooGroup.name = 'KARST_HOODOO_01';

    const stalkMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xa49b8d,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.18,
        roughness: 0.76,
        metalness: 0.05,
        emissive: 0x1e1b17,
        emissiveIntensity: 0.28,
      })
    );
    bindBenthicCausticShader(stalkMat, benthicUniforms, 0.88);

    const capMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6f685f,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.22,
        roughness: 0.84,
        metalness: 0.06,
        emissive: 0x181513,
        emissiveIntensity: 0.25,
      })
    );
    bindBenthicCausticShader(capMat, benthicUniforms, 0.82);

    // Fluted eroded stalk tapering to narrow neck
    const stalkProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.98, -1.1),
      new THREE.Vector2(0.78, 0.0),
      new THREE.Vector2(0.56, 0.55),
      new THREE.Vector2(0.36, 1.15),
      new THREE.Vector2(0.28, 1.48),
      new THREE.Vector2(0.44, 1.78),
    ];
    const stalkGeo = this.trackGeo(new THREE.LatheGeometry(stalkProfile, 22));
    const sPos = stalkGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const vx = sPos.getX(i);
      const vy = sPos.getY(i);
      const vz = sPos.getZ(i);
      const theta = Math.atan2(vz, vx);
      const flute = 1.0 + Math.sin(theta * 7.0 + vy * 2.2) * 0.1;
      sPos.setXYZ(i, vx * flute, vy, vz * flute);
    }
    stalkGeo.computeVertexNormals();
    this.karstHoodooGroup.add(new THREE.Mesh(stalkGeo, stalkMat));

    // Overhanging broad mushroom cap plate
    const capGeo = this.trackGeo(new THREE.CylinderGeometry(1.06, 1.18, 0.42, 18, 3));
    const cPos = capGeo.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      const vx = cPos.getX(i);
      const vy = cPos.getY(i);
      const vz = cPos.getZ(i);
      const theta = Math.atan2(vz, vx);
      const rim = Math.sin(theta * 5.0) * 0.09 + Math.cos(theta * 9.0 + vy * 3.0) * 0.04;
      cPos.setXYZ(i, vx * (1.0 + rim), vy + rim * 0.35, vz * (1.0 + rim));
    }
    capGeo.computeVertexNormals();
    const capMesh = new THREE.Mesh(capGeo, capMat);
    capMesh.position.set(0.05, 1.88, 0.02);
    capMesh.rotation.set(0.06, 0.25, -0.08);
    this.karstHoodooGroup.add(capMesh);

    // 3 mineral drip fins supporting underside of cap
    const finGeo = this.trackGeo(new THREE.ConeGeometry(0.16, 0.65, 6));
    for (let f = 0; f < 3; f++) {
      const ang = (f / 3) * Math.PI * 2 + 0.4;
      const fin = new THREE.Mesh(finGeo, stalkMat);
      fin.position.set(Math.cos(ang) * 0.56, 1.56, Math.sin(ang) * 0.56);
      fin.rotation.set(Math.PI, ang, 0.15);
      this.karstHoodooGroup.add(fin);
    }

    this.karstHoodooGroup.position.set(
      this.karstHoodooWorldPos.x,
      this.karstHoodooWorldPos.y,
      this.karstHoodooWorldPos.z
    );
    this.group.add(this.karstHoodooGroup);
  }

  private buildObsidianFissure(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.obsidianGroup = new THREE.Group();
    this.obsidianGroup.name = 'OBSIDIAN_FISSURE_01';

    // Dark vesicular pumice ridge base
    const pumiceGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.05, 1));
    const pPos = pumiceGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const vx = pPos.getX(i);
      const vy = pPos.getY(i);
      const vz = pPos.getZ(i);
      pPos.setXYZ(i, vx * 1.2, vy * 0.68 - 0.18, vz * 0.98);
    }
    pumiceGeo.computeVertexNormals();
    const pumiceMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2f2d34,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.2,
        roughness: 0.88,
        metalness: 0.08,
        emissive: 0x160908,
        emissiveIntensity: 0.3,
      })
    );
    bindBenthicCausticShader(pumiceMat, benthicUniforms, 0.65);
    this.obsidianGroup.add(new THREE.Mesh(pumiceGeo, pumiceMat));

    // Glossy chamfered obsidian glass blades
    const obsidianMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x171d28,
        roughness: 0.25,
        metalness: 0.42,
        emissive: 0x0b1220,
        emissiveIntensity: 0.38,
      })
    );
    const bladeGeo = this.trackGeo(new THREE.CylinderGeometry(0.02, 0.26, 1.0, 5, 1));
    const bladeDefs = [
      { x: 0.0, y: 0.95, z: 0.0, sx: 1.15, sy: 2.05, sz: 0.72, rx: 0.06, ry: 0.2, rz: -0.08 },
      { x: -0.44, y: 0.72, z: 0.18, sx: 0.9, sy: 1.55, sz: 0.62, rx: 0.22, ry: 0.8, rz: 0.28 },
      { x: 0.45, y: 0.78, z: -0.14, sx: 0.95, sy: 1.68, sz: 0.64, rx: -0.18, ry: -0.6, rz: -0.32 },
      { x: -0.22, y: 0.56, z: -0.38, sx: 0.78, sy: 1.25, sz: 0.55, rx: -0.3, ry: 1.2, rz: 0.14 },
      { x: 0.26, y: 0.54, z: 0.36, sx: 0.75, sy: 1.18, sz: 0.54, rx: 0.28, ry: -1.1, rz: -0.18 },
      { x: -0.68, y: 0.42, z: -0.05, sx: 0.66, sy: 0.95, sz: 0.48, rx: 0.08, ry: 0.5, rz: 0.46 },
      { x: 0.68, y: 0.45, z: 0.08, sx: 0.68, sy: 1.02, sz: 0.5, rx: -0.1, ry: -0.4, rz: -0.44 },
    ];
    for (const b of bladeDefs) {
      const blade = new THREE.Mesh(bladeGeo, obsidianMat);
      blade.position.set(b.x, b.y, b.z);
      blade.scale.set(b.sx, b.sy, b.sz);
      blade.rotation.set(b.rx, b.ry, b.rz);
      this.obsidianGroup.add(blade);
    }

    // Glowing copper-ember magma seam nestled in fissure cleft
    const seamGeo = this.trackGeo(new THREE.SphereGeometry(0.46, 18, 12));
    seamGeo.scale(1.4, 0.36, 0.85);
    this.obsidianSeamMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uGlow: { value: 0.8 },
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
          uniform float uTime;
          uniform float uGlow;
          void main() {
            float vein = pow(abs(sin(vUv.x * 12.0 + sin(vUv.y * 8.0) * 1.2 - uTime * 0.8)), 3.0);
            float pulse = 0.7 + 0.3 * sin(uTime * 2.4 + vUv.x * 5.0);
            vec3 col = mix(vec3(0.95, 0.28, 0.05), vec3(1.0, 0.72, 0.24), vein);
            float alpha = clamp((0.28 + vein * 0.72) * pulse * uGlow, 0.0, 1.0);
            gl_FragColor = vec4(col * 1.2, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const seamMesh = new THREE.Mesh(seamGeo, this.obsidianSeamMat);
    seamMesh.position.set(0, 0.24, 0.05);
    this.obsidianGroup.add(seamMesh);

    this.obsidianGroup.position.set(
      this.obsidianWorldPos.x,
      this.obsidianWorldPos.y,
      this.obsidianWorldPos.z
    );
    this.group.add(this.obsidianGroup);
  }

  private buildMethaneSpire(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.methaneGroup = new THREE.Group();
    this.methaneGroup.name = 'METHANE_HYDRATE_SPIRE_01';

    const crustGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.96, 1));
    const cPos = crustGeo.attributes.position;
    for (let i = 0; i < cPos.count; i++) {
      cPos.setXYZ(
        i,
        cPos.getX(i) * 1.18,
        cPos.getY(i) * 0.62 - 0.16,
        cPos.getZ(i) * 1.08
      );
    }
    crustGeo.computeVertexNormals();
    const crustMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc2b98f,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.16,
        roughness: 0.78,
        metalness: 0.06,
        emissive: 0x16242c,
        emissiveIntensity: 0.3,
      })
    );
    bindBenthicCausticShader(crustMat, benthicUniforms, 0.75);
    this.methaneGroup.add(new THREE.Mesh(crustGeo, crustMat));

    this.methaneIceMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uAbyssalGlow: { value: 0.5 },
        },
        vertexShader: `
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          varying float vY;
          void main() {
            vY = clamp(position.y, 0.0, 1.0);
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vViewPos = -mv.xyz;
            vNormalView = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          varying float vY;
          uniform float uTime;
          uniform float uAbyssalGlow;
          void main() {
            vec3 N = normalize(vNormalView);
            vec3 V = normalize(vViewPos);
            float fresnel = pow(1.0 - abs(dot(N, V)), 2.0);
            float pulse = 0.8 + 0.2 * sin(uTime * 1.5 + vY * 5.0);
            vec3 iceCore = vec3(0.55, 0.85, 0.95);
            vec3 glowRim = vec3(0.32, 0.96, 0.88);
            vec3 col = mix(iceCore * 0.7, glowRim, fresnel * 0.75 + vY * 0.25);
            col += glowRim * (0.25 + 0.65 * uAbyssalGlow) * pulse * fresnel;
            gl_FragColor = vec4(col, 0.82);
          }
        `,
        transparent: true,
        depthWrite: true,
      })
    );

    const clathrateProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.36, -0.3),
      new THREE.Vector2(0.32, 0.25),
      new THREE.Vector2(0.24, 0.75),
      new THREE.Vector2(0.30, 1.05),
      new THREE.Vector2(0.18, 1.48),
      new THREE.Vector2(0.05, 1.85),
    ];
    const clathrateGeo = this.trackGeo(new THREE.LatheGeometry(clathrateProfile, 16));
    const spireDefs = [
      { x: 0.0, z: 0.0, sx: 1.15, sy: 1.08, rz: 0.03 },
      { x: -0.45, z: 0.25, sx: 0.82, sy: 0.78, rz: 0.16 },
      { x: 0.44, z: 0.18, sx: 0.88, sy: 0.86, rz: -0.14 },
      { x: -0.22, z: -0.38, sx: 0.74, sy: 0.68, rz: 0.1 },
      { x: 0.28, z: -0.34, sx: 0.72, sy: 0.64, rz: -0.12 },
    ];
    for (const s of spireDefs) {
      const m = new THREE.Mesh(clathrateGeo, this.methaneIceMat);
      m.position.set(s.x, 0.18, s.z);
      m.scale.set(s.sx, s.sy, s.sx);
      m.rotation.z = s.rz;
      this.methaneGroup.add(m);
    }

    this.methaneGroup.position.set(
      this.methaneWorldPos.x,
      this.methaneWorldPos.y,
      this.methaneWorldPos.z
    );
    this.group.add(this.methaneGroup);
  }

  // ===========================================================================
  // 3. FOUR SUNKEN DECORATIVE AQUARIUM MONUMENTS (Arise & Sink Across Tau)
  // ===========================================================================

  private buildTempleRuins(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.templeGroup = new THREE.Group();
    this.templeGroup.name = 'MONUMENT_TEMPLE_RUINS_01';

    const marbleMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd9d2c5,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.12,
        roughness: 0.56,
        metalness: 0.06,
        emissive: 0x24221e,
        emissiveIntensity: 0.28,
      })
    );
    bindBenthicCausticShader(marbleMat, benthicUniforms, 0.82);

    const agedStoneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xa6a89b,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.16,
        roughness: 0.76,
        metalness: 0.05,
        emissive: 0x18201a,
        emissiveIntensity: 0.26,
      })
    );
    bindBenthicCausticShader(agedStoneMat, benthicUniforms, 0.85);

    const innerTilt = new THREE.Group();
    innerTilt.rotation.set(-0.03, 0.08, 0.045);

    // 1. Deeply grounded stepped stylobate base (extends down to -1.15 so emerging looks physical)
    const lowerBaseGeo = this.trackGeo(new THREE.BoxGeometry(3.05, 1.32, 1.56));
    const lowerBase = new THREE.Mesh(lowerBaseGeo, agedStoneMat);
    lowerBase.position.set(0, -0.49, 0);
    innerTilt.add(lowerBase);

    const upperStepGeo = this.trackGeo(new THREE.BoxGeometry(2.74, 0.22, 1.26));
    const upperStep = new THREE.Mesh(upperStepGeo, marbleMat);
    upperStep.position.set(0, 0.24, 0);
    innerTilt.add(upperStep);

    // 2. Pair of fluted Doric columns with echinus & square abacus capitals (wide center span for swim-through!)
    const shaftGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 1.32, 18, 4));
    const sPos = shaftGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const vx = sPos.getX(i);
      const vy = sPos.getY(i);
      const vz = sPos.getZ(i);
      const theta = Math.atan2(vz, vx);
      const flute = 1.0 - Math.max(0, Math.sin(theta * 14.0)) * 0.065;
      sPos.setXYZ(i, vx * flute, vy, vz * flute);
    }
    shaftGeo.computeVertexNormals();

    const echinusGeo = this.trackGeo(new THREE.CylinderGeometry(0.26, 0.19, 0.12, 16));
    const abacusGeo = this.trackGeo(new THREE.BoxGeometry(0.56, 0.1, 0.56));

    for (const colX of [-1.05, 1.05]) {
      const shaft = new THREE.Mesh(shaftGeo, marbleMat);
      shaft.position.set(colX, 0.98, 0);
      innerTilt.add(shaft);

      const echinus = new THREE.Mesh(echinusGeo, marbleMat);
      echinus.position.set(colX, 1.66, 0);
      innerTilt.add(echinus);

      const abacus = new THREE.Mesh(abacusGeo, marbleMat);
      abacus.position.set(colX, 1.75, 0);
      innerTilt.add(abacus);
    }

    // 3. Architrave entablature & triangular beveled pediment gable
    const architraveGeo = this.trackGeo(new THREE.BoxGeometry(2.96, 0.22, 0.72));
    const architrave = new THREE.Mesh(architraveGeo, marbleMat);
    architrave.position.set(0, 1.9, 0);
    innerTilt.add(architrave);

    const pedimentShape = new THREE.Shape();
    pedimentShape.moveTo(-1.54, 0);
    pedimentShape.lineTo(1.54, 0);
    pedimentShape.lineTo(0, 0.58);
    pedimentShape.closePath();
    const pedimentGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(pedimentShape, {
        depth: 0.76,
        bevelEnabled: true,
        bevelThickness: 0.05,
        bevelSize: 0.04,
        bevelSegments: 2,
      })
    );
    pedimentGeo.translate(0, 0, -0.38);
    const pediment = new THREE.Mesh(pedimentGeo, agedStoneMat);
    pediment.position.set(0, 2.0, 0);
    innerTilt.add(pediment);

    // 4. Fallen broken column drum resting beside the plinth
    const drumGeo = this.trackGeo(new THREE.CylinderGeometry(0.19, 0.2, 0.58, 14));
    const drum1 = new THREE.Mesh(drumGeo, marbleMat);
    drum1.position.set(-1.32, 0.14, 0.72);
    drum1.rotation.set(Math.PI * 0.48, 0.35, 0.22);
    innerTilt.add(drum1);

    const drum2 = new THREE.Mesh(drumGeo, agedStoneMat);
    drum2.position.set(1.25, 0.12, -0.68);
    drum2.rotation.set(Math.PI * 0.44, -0.5, -0.18);
    innerTilt.add(drum2);

    this.templeGroup.add(innerTilt);
    this.templeGroup.position.set(this.templeWorldPos.x, this.templeWorldPos.y, this.templeWorldPos.z);
    this.group.add(this.templeGroup);
  }

  private buildMoaiStatue(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.moaiGroup = new THREE.Group();
    this.moaiGroup.name = 'MONUMENT_MOAI_STATUE_01';

    const tuffMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6f7378,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.18,
        roughness: 0.78,
        metalness: 0.08,
        emissive: 0x14181e,
        emissiveIntensity: 0.3,
      })
    );
    bindBenthicCausticShader(tuffMat, benthicUniforms, 0.85);

    const scoriaMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7d3d33,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.2,
        roughness: 0.85,
        metalness: 0.06,
        emissive: 0x1c0b09,
        emissiveIntensity: 0.28,
      })
    );
    bindBenthicCausticShader(scoriaMat, benthicUniforms, 0.72);

    this.moaiEyeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9ef7ea,
        roughness: 0.28,
        metalness: 0.15,
        emissive: 0x22d3ee,
        emissiveIntensity: 0.65,
      })
    );

    const inner = new THREE.Group();
    inner.rotation.set(0.04, -0.22, -0.055);

    // 1. Buried stone chest/collar base (-1.15 -> 0.45)
    const torsoGeo = this.trackGeo(new THREE.CylinderGeometry(0.62, 0.82, 1.65, 10, 2));
    torsoGeo.scale(1.08, 1.0, 0.82);
    const torso = new THREE.Mesh(torsoGeo, tuffMat);
    torso.position.set(0, -0.32, 0);
    inner.add(torso);

    // 2. Tapered trapezoidal carved Moai head block (0.42 -> 2.15)
    const headGeo = this.trackGeo(new THREE.BoxGeometry(0.92, 1.75, 0.86, 4, 6, 4));
    const hPos = headGeo.attributes.position;
    for (let i = 0; i < hPos.count; i++) {
      const vx = hPos.getX(i);
      const vy = hPos.getY(i);
      const vz = hPos.getZ(i);
      const ht = (vy + 0.875) / 1.75; // 0 bottom .. 1 top
      const taperX = 1.0 - ht * 0.2;
      const taperZ = 1.0 - ht * 0.16;
      // Subtle forward chin tilt & concave cheek plane
      const cheekScoop = vz > 0.2 && ht > 0.35 && ht < 0.75 ? -0.06 : 0;
      hPos.setXYZ(i, vx * taperX, vy, vz * taperZ + ht * 0.08 + cheekScoop);
    }
    headGeo.computeVertexNormals();
    const head = new THREE.Mesh(headGeo, tuffMat);
    head.position.set(0, 1.28, 0.02);
    inner.add(head);

    // 3. Heavy overhanging brow ridge
    const browGeo = this.trackGeo(new THREE.BoxGeometry(0.84, 0.22, 0.36));
    const brow = new THREE.Mesh(browGeo, tuffMat);
    brow.position.set(0, 1.74, 0.36);
    brow.rotation.x = 0.18;
    inner.add(brow);

    // 4. Long angular concave nose bridge
    const noseGeo = this.trackGeo(new THREE.BoxGeometry(0.24, 0.68, 0.32));
    const nose = new THREE.Mesh(noseGeo, tuffMat);
    nose.position.set(0, 1.34, 0.44);
    nose.rotation.x = -0.22;
    inner.add(nose);

    // 5. Recessed eye sockets with subtle bioluminescent coral/mineral inlays
    const eyeGeo = this.trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 10));
    eyeGeo.rotateX(Math.PI * 0.5);
    for (const ex of [-0.21, 0.21]) {
      const eye = new THREE.Mesh(eyeGeo, this.moaiEyeMat);
      eye.position.set(ex, 1.56, 0.39);
      inner.add(eye);
    }

    // 6. Carved pursed lips & elongated side ears
    const lipGeo = this.trackGeo(new THREE.BoxGeometry(0.42, 0.11, 0.16));
    const lips = new THREE.Mesh(lipGeo, tuffMat);
    lips.position.set(0, 0.88, 0.42);
    inner.add(lips);

    const earGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.78, 0.24));
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, tuffMat);
      ear.position.set(side * 0.44, 1.24, -0.02);
      inner.add(ear);
    }

    // 7. Weathered red-scoria Pukao cylindrical topknot
    const pukaoGeo = this.trackGeo(new THREE.CylinderGeometry(0.38, 0.44, 0.44, 16));
    const pukao = new THREE.Mesh(pukaoGeo, scoriaMat);
    pukao.position.set(0, 2.3, 0.04);
    pukao.rotation.z = 0.05;
    inner.add(pukao);

    this.moaiGroup.add(inner);
    this.moaiGroup.position.set(this.moaiWorldPos.x, this.moaiWorldPos.y, this.moaiWorldPos.z);
    this.group.add(this.moaiGroup);
  }

  private buildShipwreck(
    _rockTex: THREE.Texture,
    _bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.shipwreckGroup = new THREE.Group();
    this.shipwreckGroup.name = 'MONUMENT_SHIPWRECK_01';

    const oakMaps = createWoodGrainTextures('weathered_oak', 256);
    const verdigrisMaps = createBrushedMetalTextures(256);
    if (oakMaps.map) this.ownedTextures.push(oakMaps.map);
    this.ownedTextures.push(oakMaps.normalMap);
    if (oakMaps.roughnessMap) this.ownedTextures.push(oakMaps.roughnessMap);
    if (oakMaps.bumpMap) this.ownedTextures.push(oakMaps.bumpMap);
    this.ownedTextures.push(verdigrisMaps.normalMap);
    if (verdigrisMaps.roughnessMap) this.ownedTextures.push(verdigrisMaps.roughnessMap);

    const oakHullMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9b8068,
        map: oakMaps.map,
        normalMap: oakMaps.normalMap,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: oakMaps.roughnessMap,
        roughness: 0.88,
        metalness: 0.05,
        emissive: 0x1b140e,
        emissiveIntensity: 0.25,
      })
    );
    bindBenthicCausticShader(oakHullMat, benthicUniforms, 0.78);

    const driftwoodMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb0a490,
        map: oakMaps.map,
        normalMap: oakMaps.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: oakMaps.roughnessMap,
        roughness: 0.84,
        metalness: 0.04,
        emissive: 0x1a1914,
        emissiveIntensity: 0.24,
      })
    );
    bindBenthicCausticShader(driftwoodMat, benthicUniforms, 0.82);

    const verdigrisMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4b706a,
        normalMap: verdigrisMaps.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: verdigrisMaps.roughnessMap,
        roughness: 0.48,
        metalness: 0.65,
        emissive: 0x0c1b18,
        emissiveIntensity: 0.25,
      })
    );
    bindBenthicCausticShader(verdigrisMetalMat, benthicUniforms, 0.6);

    const inner = new THREE.Group();
    inner.rotation.set(0.06, -0.42, 0.14);

    // 1. Pointed bow hull & deeply buried keel (-1.05..0.55)
    const hullGeo = this.trackGeo(new THREE.BoxGeometry(2.6, 1.35, 1.3, 8, 4, 4));
    const hPos = hullGeo.attributes.position;
    for (let i = 0; i < hPos.count; i++) {
      const vx = hPos.getX(i);
      const vy = hPos.getY(i);
      const vz = hPos.getZ(i);
      const prowT = Math.max(0, (vx + 0.3) / 1.6); // taper toward +X prow
      const pinchZ = 1.0 - prowT * prowT * 0.82;
      const keelT = Math.max(0, 1.0 - (vy + 0.675) / 1.35);
      const sheerY = vx > 0 ? vx * vx * 0.18 : 0;
      hPos.setXYZ(i, vx, vy + sheerY, vz * pinchZ * (1.0 - keelT * 0.45));
    }
    hullGeo.computeVertexNormals();
    const hull = new THREE.Mesh(hullGeo, oakHullMat);
    hull.position.set(0, -0.18, 0);
    inner.add(hull);

    // 2. Deck planking cap & stern break
    const deckGeo = this.trackGeo(new THREE.BoxGeometry(2.15, 0.14, 1.05));
    const deck = new THREE.Mesh(deckGeo, driftwoodMat);
    deck.position.set(-0.1, 0.52, 0);
    inner.add(deck);

    // 3. Exposed curved hull ribs along the broken flank
    for (let r = 0; r < 5; r++) {
      const rx = -0.95 + r * 0.38;
      const ribCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(rx, 0.46, -0.52),
        new THREE.Vector3(rx, 0.92, -0.44),
        new THREE.Vector3(rx, 1.12, -0.12),
      ]);
      const ribGeo = this.trackGeo(new THREE.TubeGeometry(ribCurve, 10, 0.055, 6, false));
      inner.add(new THREE.Mesh(ribGeo, driftwoodMat));
    }

    // 4. Jutting angled bowsprit spar pointing forward (+X, +Y)
    const bowspritGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.11, 1.75, 10));
    const bowsprit = new THREE.Mesh(bowspritGeo, driftwoodMat);
    bowsprit.position.set(1.55, 1.02, 0);
    bowsprit.rotation.z = -1.08;
    inner.add(bowsprit);

    // 5. Broken mainmast with crow's nest & tilted yardarm
    const mastGeo = this.trackGeo(new THREE.CylinderGeometry(0.075, 0.12, 1.85, 10));
    const mast = new THREE.Mesh(mastGeo, oakHullMat);
    mast.position.set(-0.25, 1.25, 0);
    mast.rotation.z = 0.08;
    inner.add(mast);

    const nestGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.18, 0.18, 10));
    const nest = new THREE.Mesh(nestGeo, driftwoodMat);
    nest.position.set(-0.31, 1.72, 0);
    inner.add(nest);

    const yardGeo = this.trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 1.45, 8));
    const yard = new THREE.Mesh(yardGeo, driftwoodMat);
    yard.position.set(-0.29, 1.55, 0.04);
    yard.rotation.set(1.22, 0.2, 0.35);
    inner.add(yard);

    // 6. Leaning verdigris ship's anchor & chain ring at bow
    const shankGeo = this.trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 0.95, 8));
    const anchorGroup = new THREE.Group();
    anchorGroup.add(new THREE.Mesh(shankGeo, verdigrisMetalMat));

    const stockGeo = this.trackGeo(new THREE.CylinderGeometry(0.035, 0.035, 0.62, 8));
    stockGeo.rotateZ(Math.PI * 0.5);
    const stock = new THREE.Mesh(stockGeo, verdigrisMetalMat);
    stock.position.y = 0.34;
    anchorGroup.add(stock);

    const flukeGeo = this.trackGeo(
      new THREE.TorusGeometry(0.28, 0.042, 8, 14, Math.PI * 0.95)
    );
    const fluke = new THREE.Mesh(flukeGeo, verdigrisMetalMat);
    fluke.position.y = -0.22;
    fluke.rotation.z = Math.PI * 1.025;
    anchorGroup.add(fluke);

    const ringGeo = this.trackGeo(new THREE.TorusGeometry(0.09, 0.025, 6, 12));
    const ring = new THREE.Mesh(ringGeo, verdigrisMetalMat);
    ring.position.y = 0.52;
    anchorGroup.add(ring);

    anchorGroup.position.set(0.88, 0.42, 0.56);
    anchorGroup.rotation.set(-0.25, 0.3, -0.38);
    inner.add(anchorGroup);

    this.shipwreckGroup.add(inner);
    this.shipwreckGroup.position.set(
      this.shipwreckWorldPos.x,
      this.shipwreckWorldPos.y,
      this.shipwreckWorldPos.z
    );
    this.group.add(this.shipwreckGroup);
  }

  private buildPagodaShrine(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.pagodaGroup = new THREE.Group();
    this.pagodaGroup.name = 'MONUMENT_PAGODA_SHRINE_01';

    const graniteMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x868c89,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.16,
        roughness: 0.72,
        metalness: 0.08,
        emissive: 0x16201c,
        emissiveIntensity: 0.28,
      })
    );
    bindBenthicCausticShader(graniteMat, benthicUniforms, 0.85);

    const roofMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x626b68,
        map: rockTex,
        bumpMap: bumpTex,
        bumpScale: 0.14,
        roughness: 0.62,
        metalness: 0.1,
        emissive: 0x121c1a,
        emissiveIntensity: 0.3,
      })
    );
    bindBenthicCausticShader(roofMat, benthicUniforms, 0.75);

    const inner = new THREE.Group();
    inner.rotation.set(0.03, 0.25, -0.04);

    // 1. Mossy granite stepped base pedestal (buried down to -1.1)
    const plinthGeo = this.trackGeo(new THREE.CylinderGeometry(0.68, 0.84, 1.38, 6));
    const plinth = new THREE.Mesh(plinthGeo, graniteMat);
    plinth.position.y = -0.41;
    inner.add(plinth);

    // 2. Carved lotus shaft post
    const shaftGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.32, 0.62, 10));
    const shaft = new THREE.Mesh(shaftGeo, graniteMat);
    shaft.position.y = 0.56;
    inner.add(shaft);

    // 3. Lower lantern platform slab
    const platformGeo = this.trackGeo(new THREE.CylinderGeometry(0.56, 0.42, 0.16, 6));
    const platform = new THREE.Mesh(platformGeo, graniteMat);
    platform.position.y = 0.92;
    inner.add(platform);

    // 4. Open 4-pillar hexagonal lantern chamber
    const postGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.06, 0.48, 8));
    for (let p = 0; p < 4; p++) {
      const ang = (p / 4) * Math.PI * 2 + Math.PI * 0.25;
      const post = new THREE.Mesh(postGeo, graniteMat);
      post.position.set(Math.cos(ang) * 0.34, 1.22, Math.sin(ang) * 0.34);
      inner.add(post);
    }

    // 5. Pulsing warm-amber/jade shrine spirit flame core inside chamber
    const flameGeo = this.trackGeo(new THREE.OctahedronGeometry(0.18, 1));
    this.pagodaFlameMat = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uNightGlow: { value: 0.5 },
        },
        vertexShader: `
          varying float vY;
          void main() {
            vY = clamp(position.y * 2.5 + 0.5, 0.0, 1.0);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying float vY;
          uniform float uTime;
          uniform float uNightGlow;
          void main() {
            float flicker = 0.8 + 0.2 * sin(uTime * 3.8) * cos(uTime * 2.1);
            vec3 amber = vec3(1.0, 0.72, 0.26);
            vec3 jade = vec3(0.32, 0.96, 0.78);
            vec3 col = mix(amber, jade, 0.35 + 0.45 * uNightGlow) * (0.9 + 0.5 * vY) * flicker;
            gl_FragColor = vec4(col, 0.92);
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const flame = new THREE.Mesh(flameGeo, this.pagodaFlameMat);
    flame.position.y = 1.22;
    inner.add(flame);

    // 6. Upturned curved pagoda roofs (2 tiers via LatheGeometry)
    const roofProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.86, 0.06), // upturned outer eave lip
      new THREE.Vector2(0.74, -0.02),
      new THREE.Vector2(0.42, 0.16),
      new THREE.Vector2(0.18, 0.36),
      new THREE.Vector2(0.0, 0.4),
    ];
    const roofGeo = this.trackGeo(new THREE.LatheGeometry(roofProfile, 6));
    const roof1 = new THREE.Mesh(roofGeo, roofMat);
    roof1.position.y = 1.44;
    inner.add(roof1);

    const roof2 = new THREE.Mesh(roofGeo, roofMat);
    roof2.position.y = 1.76;
    roof2.scale.set(0.68, 0.72, 0.68);
    inner.add(roof2);

    // 7. Sculpted Hoju lotus-bud finial crest
    const finialGeo = this.trackGeo(new THREE.ConeGeometry(0.11, 0.34, 8));
    const finial = new THREE.Mesh(finialGeo, graniteMat);
    finial.position.y = 2.18;
    inner.add(finial);

    this.pagodaGroup.add(inner);
    this.pagodaGroup.position.set(this.pagodaWorldPos.x, this.pagodaWorldPos.y, this.pagodaWorldPos.z);
    this.group.add(this.pagodaGroup);
  }

  // ===========================================================================
  // 4. PER-FRAME 4D EVOLUTION, EMERGENCE & HULL SYNCHRONIZATION
  // ===========================================================================

  private applyEmergence(
    group: THREE.Group,
    worldPos: { x: number; y: number; z: number },
    baseX: number,
    baseZ: number,
    surfaceElevation: number,
    flowDeltaX: number,
    flowDeltaZ: number,
    flowWeight: number,
    presence: number,
    buryDepth: number
  ): number {
    const eased = smoothstepRange(0.02, 0.98, presence);
    const scale = 0.84 + 0.16 * eased;
    worldPos.x = baseX + flowDeltaX * flowWeight;
    worldPos.y = surfaceElevation - (1.0 - eased) * buryDepth;
    worldPos.z = baseZ + flowDeltaZ * flowWeight;

    group.position.set(worldPos.x, worldPos.y, worldPos.z);
    group.scale.set(scale, scale, scale);
    group.visible = eased > 0.015;
    return eased;
  }

  /**
   * Projects 4D manifold height & flow, drives smooth emergence/subsidence across Tau,
   * and updates shader uniforms, obstacle hulls, portals, and vent telemetry.
   */
  public update(
    elapsedTime: number,
    w: number,
    biome: BiomeSample,
    circadianNight: number,
    landscapeSim: LandscapeEvolutionSystem,
    localWResolver?: (x: number, y: number, z: number) => number
  ): void {
    const wVolc = localWResolver ? localWResolver(4.75, -5.2, -2.75) : w;
    const wWhite = localWResolver ? localWResolver(-5.8, -5.2, -4.0) : w;
    const wArch = localWResolver ? localWResolver(2.2, -5.2, -0.8) : w;
    const wCav = localWResolver ? localWResolver(-3.5, -5.4, -2.5) : w;
    const wBasalt = localWResolver ? localWResolver(-11.3, -5.2, -3.3) : w;
    const wBrine = localWResolver ? localWResolver(0.6, -6.5, -4.1) : w;
    const wCrystal = localWResolver ? localWResolver(10.6, -5.4, -3.6) : w;

    const wTravertine = localWResolver ? localWResolver(-6.5, -5.8, 4.5) : w;
    const wSeaStack = localWResolver ? localWResolver(-9.6, -5.4, 1.2) : w;
    const wKarst = localWResolver ? localWResolver(-9.9, -5.4, 4.5) : w;
    const wObsidian = localWResolver ? localWResolver(7.2, -5.4, 1.5) : w;
    const wMethane = localWResolver ? localWResolver(4.4, -5.4, 0.6) : w;

    const wTemple = localWResolver ? localWResolver(1.85, -5.4, 4.55) : w;
    const wMoai = localWResolver ? localWResolver(-0.65, -5.4, 4.1) : w;
    const wShipwreck = localWResolver ? localWResolver(6.4, -5.4, 4.4) : w;
    const wPagoda = localWResolver ? localWResolver(11.6, -5.4, 4.2) : w;

    // 1. Compute smooth toroidal 4D presences
    // Core formations evolve subtly while preserving key anchors
    this.volcanoPresence = computeWPresence(wVolc, 46.0, 38.0, 0.25);
    this.whiteSmokerPresence = computeWPresence(wWhite, 76.0, 30.0, 0.0);
    this.archPresence = computeWPresence(wArch, 22.0, 42.0, 0.38);
    this.cavernPresence = computeWPresence(wCav, 45.0, 40.0, 0.38);
    this.basaltPresence = computeWPresence(wBasalt, 25.0, 45.0, 0.38);
    this.brinePresence = computeWPresence(wBrine, 58.0, 28.0, 0.0);
    this.crystalPresence = computeWPresence(wCrystal, 76.0, 30.0, 0.0);

    // Regional evolving geology staggered around Tau
    this.travertinePresence = computeWPresence(wTravertine, 4.0, 26.0, 0.0);
    this.seaStackPresence = computeWPresence(wSeaStack, 16.0, 26.0, 0.0);
    this.karstHoodooPresence = computeWPresence(wKarst, 32.0, 26.0, 0.0);
    this.obsidianPresence = computeWPresence(wObsidian, 54.0, 26.0, 0.0);
    this.methanePresence = computeWPresence(wMethane, 82.0, 26.0, 0.0);

    // Sunken tank monuments slowly rise out of sediment and recede across biomes
    this.templePresence = computeWPresence(wTemple, 18.0, 24.0, 0.0);
    this.moaiPresence = computeWPresence(wMoai, 40.0, 24.0, 0.0);
    this.shipwreckPresence = computeWPresence(wShipwreck, 62.0, 24.0, 0.0);
    this.pagodaPresence = computeWPresence(wPagoda, 86.0, 24.0, 0.0);

    // 2. Sample authoritative seabed heights + spatial flow & apply smooth vertical emergence
    const sVolc = landscapeSim.resolveSurfaceAt(4.75, -2.75, wVolc);
    this.volcanoWorldPos.x = 4.75 + sVolc.flowDelta.x * 0.45;
    this.volcanoWorldPos.y = sVolc.elevation - (1.0 - this.volcanoPresence) * 0.65;
    this.volcanoWorldPos.z = -2.75 + sVolc.flowDelta.z * 0.45;
    const vScaleY = 0.72 + 0.28 * this.volcanoPresence;
    this.volcanoGroup.position.set(this.volcanoWorldPos.x, this.volcanoWorldPos.y, this.volcanoWorldPos.z);
    this.volcanoGroup.scale.set(1.0, vScaleY, 1.0);

    const sWhite = landscapeSim.resolveSurfaceAt(-5.8, -4.0, wWhite);
    const whiteEased = this.applyEmergence(
      this.whiteSmokerGroup,
      this.whiteSmokerWorldPos,
      -5.8,
      -4.0,
      sWhite.elevation,
      sWhite.flowDelta.x,
      sWhite.flowDelta.z,
      0.4,
      this.whiteSmokerPresence,
      2.3
    );

    const sArch = landscapeSim.resolveSurfaceAt(2.2, -0.8, wArch);
    this.archWorldPos.x = 2.2 + sArch.flowDelta.x * 0.4;
    this.archWorldPos.y = sArch.elevation - (1.0 - this.archPresence) * 0.42;
    this.archWorldPos.z = -0.8 + sArch.flowDelta.z * 0.4;
    const aScaleY = 0.76 + 0.24 * this.archPresence;
    this.archGroup.position.set(this.archWorldPos.x, this.archWorldPos.y, this.archWorldPos.z);
    this.archGroup.scale.set(1.0, aScaleY, 1.0);

    const sCav = landscapeSim.resolveSurfaceAt(-3.5, -2.5, wCav);
    this.cavernWorldPos.x = -3.5 + sCav.flowDelta.x * 0.4;
    this.cavernWorldPos.y = sCav.elevation - (1.0 - this.cavernPresence) * 0.42;
    this.cavernWorldPos.z = -2.5 + sCav.flowDelta.z * 0.4;
    const cScaleY = 0.76 + 0.24 * this.cavernPresence;
    this.cavernGroup.position.set(this.cavernWorldPos.x, this.cavernWorldPos.y, this.cavernWorldPos.z);
    this.cavernGroup.scale.set(1.0, cScaleY, 1.0);

    const sBasalt = landscapeSim.resolveSurfaceAt(-11.3, -3.3, wBasalt);
    this.basaltWorldPos.x = -11.3 + sBasalt.flowDelta.x * 0.35;
    this.basaltWorldPos.y = sBasalt.elevation - (1.0 - this.basaltPresence) * 0.48;
    this.basaltWorldPos.z = -3.3 + sBasalt.flowDelta.z * 0.35;
    const bScaleY = 0.72 + 0.28 * this.basaltPresence;
    this.basaltGroup.position.set(this.basaltWorldPos.x, this.basaltWorldPos.y, this.basaltWorldPos.z);
    this.basaltGroup.scale.set(1.0, bScaleY, 1.0);

    const sBrine = landscapeSim.resolveSurfaceAt(0.6, -4.1, wBrine);
    this.brineWorldPos.x = 0.6 + sBrine.flowDelta.x * 0.4;
    this.brineWorldPos.y = sBrine.elevation;
    this.brineWorldPos.z = -4.1 + sBrine.flowDelta.z * 0.4;
    this.brinePoolGroup.position.set(this.brineWorldPos.x, this.brineWorldPos.y, this.brineWorldPos.z);
    const brineScale = 0.55 + 0.45 * this.brinePresence;
    this.brinePoolGroup.scale.set(brineScale, 1.0, brineScale);
    this.brinePoolGroup.visible = this.brinePresence > 0.06;

    const sCrystal = landscapeSim.resolveSurfaceAt(10.6, -3.6, wCrystal);
    const crystalEased = this.applyEmergence(
      this.crystalGroup,
      this.crystalWorldPos,
      10.6,
      -3.6,
      sCrystal.elevation,
      sCrystal.flowDelta.x,
      sCrystal.flowDelta.z,
      0.35,
      this.crystalPresence,
      2.1
    );

    const sTrav = landscapeSim.resolveSurfaceAt(-6.5, 4.5, wTravertine);
    const travEased = this.applyEmergence(
      this.travertineGroup,
      this.travertineWorldPos,
      -6.5,
      4.5,
      sTrav.elevation,
      sTrav.flowDelta.x,
      sTrav.flowDelta.z,
      0.28,
      this.travertinePresence,
      1.15
    );

    const sStack = landscapeSim.resolveSurfaceAt(-9.6, 1.2, wSeaStack);
    const stackEased = this.applyEmergence(
      this.seaStackGroup,
      this.seaStackWorldPos,
      -9.6,
      1.2,
      sStack.elevation,
      sStack.flowDelta.x,
      sStack.flowDelta.z,
      0.28,
      this.seaStackPresence,
      2.55
    );

    const sKarst = landscapeSim.resolveSurfaceAt(-9.9, 4.5, wKarst);
    const karstEased = this.applyEmergence(
      this.karstHoodooGroup,
      this.karstHoodooWorldPos,
      -9.9,
      4.5,
      sKarst.elevation,
      sKarst.flowDelta.x,
      sKarst.flowDelta.z,
      0.28,
      this.karstHoodooPresence,
      2.35
    );

    const sObsidian = landscapeSim.resolveSurfaceAt(7.2, 1.5, wObsidian);
    const obsidianEased = this.applyEmergence(
      this.obsidianGroup,
      this.obsidianWorldPos,
      7.2,
      1.5,
      sObsidian.elevation,
      sObsidian.flowDelta.x,
      sObsidian.flowDelta.z,
      0.28,
      this.obsidianPresence,
      2.25
    );

    const sMethane = landscapeSim.resolveSurfaceAt(4.4, 0.6, wMethane);
    const methaneEased = this.applyEmergence(
      this.methaneGroup,
      this.methaneWorldPos,
      4.4,
      0.6,
      sMethane.elevation,
      sMethane.flowDelta.x,
      sMethane.flowDelta.z,
      0.28,
      this.methanePresence,
      2.2
    );

    const sTemple = landscapeSim.resolveSurfaceAt(1.85, 4.55, wTemple);
    const templeEased = this.applyEmergence(
      this.templeGroup,
      this.templeWorldPos,
      1.85,
      4.55,
      sTemple.elevation,
      sTemple.flowDelta.x,
      sTemple.flowDelta.z,
      0.22,
      this.templePresence,
      2.45
    );

    const sMoai = landscapeSim.resolveSurfaceAt(-0.65, 4.1, wMoai);
    const moaiEased = this.applyEmergence(
      this.moaiGroup,
      this.moaiWorldPos,
      -0.65,
      4.1,
      sMoai.elevation,
      sMoai.flowDelta.x,
      sMoai.flowDelta.z,
      0.22,
      this.moaiPresence,
      2.55
    );

    const sShip = landscapeSim.resolveSurfaceAt(6.4, 4.4, wShipwreck);
    const shipEased = this.applyEmergence(
      this.shipwreckGroup,
      this.shipwreckWorldPos,
      6.4,
      4.4,
      sShip.elevation,
      sShip.flowDelta.x,
      sShip.flowDelta.z,
      0.22,
      this.shipwreckPresence,
      2.35
    );

    const sPagoda = landscapeSim.resolveSurfaceAt(11.6, 4.2, wPagoda);
    const pagodaEased = this.applyEmergence(
      this.pagodaGroup,
      this.pagodaWorldPos,
      11.6,
      4.2,
      sPagoda.elevation,
      sPagoda.flowDelta.x,
      sPagoda.flowDelta.z,
      0.22,
      this.pagodaPresence,
      2.55
    );

    // 3. Update geological shaders, intermittent volcanic antics & hydrothermal surge pulses
    const activityDt =
      this.lastLavaElapsedTime >= 0
        ? Math.max(0, Math.min(0.05, elapsedTime - this.lastLavaElapsedTime))
        : 1 / 60;
    const act = this.volcanoActivity.step(activityDt, this.volcanoPresence);

    // Subtle seismic micro-tremor applied directly on top of seabed anchor
    this.volcanoGroup.position.set(
      this.volcanoWorldPos.x + act.tremorOffsetX,
      this.volcanoWorldPos.y + act.tremorOffsetY,
      this.volcanoWorldPos.z + act.tremorOffsetZ
    );

    const surgeBlack = 0.76 + 0.24 * Math.sin(elapsedTime * 0.55 + 0.5);
    const surgeWhite = 0.75 + 0.25 * Math.cos(elapsedTime * 0.42 + 1.4);
    const baseBlackHeat = Math.min(1.0, this.volcanoPresence * surgeBlack * (0.82 + 0.28 * biome.abyssalGlow));
    this.blackVentHeat = Math.min(1.25, baseBlackHeat + act.heatSurge * 0.55);
    this.whiteVentHeat = Math.min(
      1.0,
      this.whiteSmokerPresence * whiteEased * surgeWhite * (0.72 + 0.48 * biome.abyssalGlow)
    );

    const throatHeat = Math.min(1.35, 0.38 + 0.62 * this.blackVentHeat + act.heatSurge * 0.45);
    this.volcanoThroatMat.uniforms.uTime.value = elapsedTime;
    this.volcanoThroatMat.uniforms.uHeat.value = throatHeat;
    this.volcanoFissureMat.uniforms.uTime.value = elapsedTime;
    this.volcanoFissureMat.uniforms.uHeat.value = throatHeat;
    this.chimneyFlareMat.uniforms.uTime.value = elapsedTime;
    this.chimneyFlareMat.uniforms.uFlare.value = Math.min(1.0, 0.08 + act.chimneyFlare * 0.92);

    // Breathe/inflate the molten throat plug before and during eruptions
    const swellScale = Math.max(0.88, 1.0 + act.throatSwell);
    this.volcanoDomeMesh.scale.set(1.0 + act.throatSwell * 0.25, swellScale, 1.0 + act.throatSwell * 0.25);
    this.volcanoDomeMesh.position.y = 2.74 + act.throatSwell * 0.22;

    if (act.ejectaBurstCount > 0 || act.steamBurstCount > 0 || act.emberBurstCount > 0) {
      const power =
        act.eventKind === 'eruption_start'
          ? 1.25
          : act.eventKind === 'lava_bomb_volley'
            ? 1.1
            : act.eventKind === 'chimney_flare'
              ? 0.95
              : act.eventKind === 'vent_burp'
                ? 0.9
                : 0.55;
      this.volcanoEjecta.spawnBurst(
        act.eventOrigin,
        act.ejectaBurstCount,
        act.steamBurstCount,
        act.emberBurstCount,
        power
      );
      if (act.eventKind === 'vent_burp' || act.eventKind === 'chimney_flare' || act.eventKind === 'eruption_start') {
        this.shockOrigin = act.eventOrigin;
      }
    }
    this.volcanoEjecta.step(activityDt, elapsedTime, act.activityLevel, this.volcanoPresence);

    // Expanding underwater thermal shock ring on bursts/eruptions
    if (act.shockwavePulse > 0.001 && this.volcanoPresence > 0.15) {
      const src = this.shockOrigin === 'chimney' ? CHIMNEY_LOCAL_ORIGIN : CALDERA_LOCAL_ORIGIN;
      const ringScale = 0.85 + act.shockwavePulse * (this.shockOrigin === 'chimney' ? 3.2 : 5.4);
      this.volcanoShockRing.mesh.visible = true;
      this.volcanoShockRing.mesh.position.set(
        src.x,
        src.y + 0.08 + act.shockwavePulse * 1.45,
        src.z
      );
      this.volcanoShockRing.mesh.scale.set(ringScale, 1.0, ringScale);
      this.volcanoShockRing.material.uniforms.uProgress.value = act.shockwavePulse;
      this.volcanoShockRing.material.uniforms.uIntensity.value =
        (this.shockOrigin === 'chimney' ? 0.65 : 0.9) * this.volcanoPresence;
    } else {
      this.volcanoShockRing.mesh.visible = false;
    }

    const lavaDt =
      this.lastLavaElapsedTime >= 0
        ? Math.max(0.001, Math.min(0.05, elapsedTime - this.lastLavaElapsedTime))
        : 1 / 60;
    this.lastLavaElapsedTime = elapsedTime;
    let lavaGlowBoost = 0;
    if (this.lavaSim) {
      const causticDrive = Math.max(0.18, (1.0 - circadianNight * 0.6) * (0.6 + 0.4 * biome.abyssalGlow));
      const lavaDrive = Math.min(1.25, this.blackVentHeat + act.heatSurge * 0.45);
      this.lavaSim.step(lavaDt, lavaDrive, this.volcanoPresence, elapsedTime, biome, causticDrive);
      const lavaDiag = this.lavaSim.getDiagnostics();
      this.ventPool[0].plumeRadius =
        1.85 + 0.35 * Math.min(1, lavaDiag.activeMoltenFraction * 6.5) + act.activityLevel * 0.65;
      lavaGlowBoost = 0.48 * Math.min(1, lavaDiag.activeMoltenFraction * 5.0);
    }

    // Shift & flicker the volcano light smoothly between caldera throat and flaring flank chimney
    const chimneyWeight = Math.min(0.8, Math.max(0, act.chimneyFlare - 0.25) * 0.85);
    this.volcanoLight.position.set(
      chimneyWeight * CHIMNEY_LOCAL_ORIGIN.x,
      3.35 - chimneyWeight * 0.35 + act.throatSwell * 0.35,
      0.25 + chimneyWeight * 0.3
    );
    const flicker = 1.0 + Math.sin(elapsedTime * 19.0) * 0.14 * act.activityLevel;
    this.volcanoLight.intensity =
      (1.05 + 1.85 * this.blackVentHeat + lavaGlowBoost + act.heatSurge * 2.4) * flicker;
    this.volcanoLight.color.setRGB(
      1.0,
      Math.min(0.72, 0.34 + act.activityLevel * 0.24),
      Math.min(0.32, 0.08 + act.activityLevel * 0.14)
    );

    this.whiteSmokerRimMat.uniforms.uTime.value = elapsedTime;
    this.whiteSmokerRimMat.uniforms.uHeat.value = 0.3 + 0.7 * this.whiteVentHeat;

    this.brinePoolMat.uniforms.uTime.value = elapsedTime;
    this.brinePoolMat.uniforms.uPresence.value = this.brinePresence;
    this.brinePoolMat.uniforms.uWaterColor.value.setRGB(
      biome.topWaterColor[0],
      biome.topWaterColor[1],
      biome.topWaterColor[2]
    );

    const nightGlow = Math.max(circadianNight, biome.abyssalGlow);
    this.crystalShardMat.uniforms.uTime.value = elapsedTime;
    this.crystalShardMat.uniforms.uNightGlow.value = nightGlow;
    this.crystalShardMat.uniforms.uBiomeTint.value.setRGB(
      0.38 + biome.causticTint[0] * 0.55,
      0.30 + biome.causticTint[1] * 0.45,
      0.78 + biome.causticTint[2] * 0.22
    );

    this.travertinePoolMat.uniforms.uTime.value = elapsedTime;
    this.travertinePoolMat.uniforms.uPresence.value = travEased;

    this.obsidianSeamMat.uniforms.uTime.value = elapsedTime;
    this.obsidianSeamMat.uniforms.uGlow.value = (0.45 + 0.55 * nightGlow) * obsidianEased;

    this.methaneIceMat.uniforms.uTime.value = elapsedTime;
    this.methaneIceMat.uniforms.uAbyssalGlow.value = nightGlow;

    this.moaiEyeMat.emissiveIntensity = (0.35 + 0.75 * nightGlow) * moaiEased;

    this.pagodaFlameMat.uniforms.uTime.value = elapsedTime;
    this.pagodaFlameMat.uniforms.uNightGlow.value = nightGlow;

    // 4. Sync vent telemetry, obstacle hulls, arch portals & shelter zones (zero allocation)
    this.ventPool[0].x = this.volcanoWorldPos.x;
    this.ventPool[0].y = this.volcanoWorldPos.y + 3.05 * vScaleY;
    this.ventPool[0].z = this.volcanoWorldPos.z;
    this.ventPool[0].intensity = Math.min(1.25, this.blackVentHeat);
    this.ventPool[0].heat = Math.min(1.25, this.blackVentHeat);
    this.ventPool[0].updraftVy = 1.55 * act.updraftMultiplier;

    this.ventPool[1].x = this.whiteSmokerWorldPos.x;
    this.ventPool[1].y = this.whiteSmokerWorldPos.y + 2.3;
    this.ventPool[1].z = this.whiteSmokerWorldPos.z;
    this.ventPool[1].intensity = this.whiteVentHeat;
    this.ventPool[1].heat = this.whiteVentHeat;

    // Core hulls 0..8
    this.obstacleHulls[0].x = this.volcanoWorldPos.x;
    this.obstacleHulls[0].y = this.volcanoWorldPos.y + 1.45 * vScaleY;
    this.obstacleHulls[0].z = this.volcanoWorldPos.z;
    this.obstacleHulls[0].ry = 1.68 * vScaleY;

    if (whiteEased > 0.12) {
      this.obstacleHulls[1].x = this.whiteSmokerWorldPos.x;
      this.obstacleHulls[1].y = this.whiteSmokerWorldPos.y + 1.15;
      this.obstacleHulls[1].z = this.whiteSmokerWorldPos.z;
      this.obstacleHulls[1].rx = 1.25 * whiteEased;
      this.obstacleHulls[1].ry = 1.35 * whiteEased;
      this.obstacleHulls[1].rz = 1.15 * whiteEased;
    } else {
      this.obstacleHulls[1].rx = 0;
      this.obstacleHulls[1].ry = 0;
      this.obstacleHulls[1].rz = 0;
    }

    this.obstacleHulls[2].x = this.archWorldPos.x - 1.22;
    this.obstacleHulls[2].y = this.archWorldPos.y + 0.9 * aScaleY;
    this.obstacleHulls[2].z = this.archWorldPos.z;
    this.obstacleHulls[2].ry = 1.05 * aScaleY;

    this.obstacleHulls[3].x = this.archWorldPos.x + 1.22;
    this.obstacleHulls[3].y = this.archWorldPos.y + 0.9 * aScaleY;
    this.obstacleHulls[3].z = this.archWorldPos.z;
    this.obstacleHulls[3].ry = 1.05 * aScaleY;

    this.obstacleHulls[4].x = this.archWorldPos.x;
    this.obstacleHulls[4].y = this.archWorldPos.y + 1.98 * aScaleY;
    this.obstacleHulls[4].z = this.archWorldPos.z;

    this.obstacleHulls[5].x = this.cavernWorldPos.x;
    this.obstacleHulls[5].y = this.cavernWorldPos.y + 0.85 * cScaleY;
    this.obstacleHulls[5].z = this.cavernWorldPos.z - 0.8;

    this.obstacleHulls[6].x = this.cavernWorldPos.x;
    this.obstacleHulls[6].y = this.cavernWorldPos.y + 1.65 * cScaleY;
    this.obstacleHulls[6].z = this.cavernWorldPos.z + 0.15;

    this.obstacleHulls[7].x = this.basaltWorldPos.x;
    this.obstacleHulls[7].y = this.basaltWorldPos.y + 1.05 * bScaleY;
    this.obstacleHulls[7].z = this.basaltWorldPos.z;
    this.obstacleHulls[7].ry = 1.35 * bScaleY;

    if (crystalEased > 0.12) {
      this.obstacleHulls[8].x = this.crystalWorldPos.x;
      this.obstacleHulls[8].y = this.crystalWorldPos.y + 0.95;
      this.obstacleHulls[8].z = this.crystalWorldPos.z;
      this.obstacleHulls[8].rx = 1.4 * crystalEased;
      this.obstacleHulls[8].ry = 1.45 * crystalEased;
      this.obstacleHulls[8].rz = 1.3 * crystalEased;
    } else {
      this.obstacleHulls[8].rx = 0;
      this.obstacleHulls[8].ry = 0;
      this.obstacleHulls[8].rz = 0;
    }

    // Evolving geology hulls 9..13 (zeroed when buried)
    this.syncDynamicHull(9, this.travertineWorldPos, 0.45, 1.45, 0.58, 1.2, travEased);
    this.syncDynamicHull(10, this.seaStackWorldPos, 1.15, 1.08, 1.32, 1.0, stackEased);
    this.syncDynamicHull(11, this.karstHoodooWorldPos, 1.1, 1.12, 1.2, 1.05, karstEased);
    this.syncDynamicHull(12, this.obsidianWorldPos, 1.0, 1.18, 1.22, 1.08, obsidianEased);
    this.syncDynamicHull(13, this.methaneWorldPos, 0.92, 1.1, 1.15, 1.02, methaneEased);

    // Sunken temple colonnade hulls 14..16 (left column, right column, top pediment)
    if (templeEased > 0.12) {
      this.obstacleHulls[14].x = this.templeWorldPos.x - 1.05;
      this.obstacleHulls[14].y = this.templeWorldPos.y + 0.95;
      this.obstacleHulls[14].z = this.templeWorldPos.z;
      this.obstacleHulls[14].rx = 0.42 * templeEased;
      this.obstacleHulls[14].ry = 0.95 * templeEased;
      this.obstacleHulls[14].rz = 0.48 * templeEased;

      this.obstacleHulls[15].x = this.templeWorldPos.x + 1.05;
      this.obstacleHulls[15].y = this.templeWorldPos.y + 0.95;
      this.obstacleHulls[15].z = this.templeWorldPos.z;
      this.obstacleHulls[15].rx = 0.42 * templeEased;
      this.obstacleHulls[15].ry = 0.95 * templeEased;
      this.obstacleHulls[15].rz = 0.48 * templeEased;

      this.obstacleHulls[16].x = this.templeWorldPos.x;
      this.obstacleHulls[16].y = this.templeWorldPos.y + 2.1;
      this.obstacleHulls[16].z = this.templeWorldPos.z;
      this.obstacleHulls[16].rx = 1.55 * templeEased;
      this.obstacleHulls[16].ry = 0.42 * templeEased;
      this.obstacleHulls[16].rz = 0.62 * templeEased;
    } else {
      for (let h = 14; h <= 16; h++) {
        this.obstacleHulls[h].rx = 0;
        this.obstacleHulls[h].ry = 0;
        this.obstacleHulls[h].rz = 0;
      }
    }

    // Sunken monument hulls 17..19
    this.syncDynamicHull(17, this.moaiWorldPos, 1.2, 0.88, 1.35, 0.88, moaiEased);
    this.syncDynamicHull(18, this.shipwreckWorldPos, 0.85, 1.65, 1.15, 1.05, shipEased);
    this.syncDynamicHull(19, this.pagodaWorldPos, 1.15, 0.85, 1.35, 0.85, pagodaEased);

    // Arch portals & shelter zones
    this.archPortals[0].x = this.archWorldPos.x;
    this.archPortals[0].y = this.archWorldPos.y + 0.92 * aScaleY;
    this.archPortals[0].z = this.archWorldPos.z;
    this.archPortals[0].width = 1.45;
    this.archPortals[0].height = 1.35 * aScaleY;

    this.archPortals[1].x = this.templeWorldPos.x;
    this.archPortals[1].y = this.templeWorldPos.y + 1.08;
    this.archPortals[1].z = this.templeWorldPos.z;
    if (templeEased > 0.35) {
      this.archPortals[1].width = 1.35 * templeEased;
      this.archPortals[1].height = 1.25 * templeEased;
    } else {
      this.archPortals[1].width = 0;
      this.archPortals[1].height = 0;
    }

    this.shelterZones[0].x = this.cavernWorldPos.x;
    this.shelterZones[0].y = this.cavernWorldPos.y + 0.65 * cScaleY;
    this.shelterZones[0].z = this.cavernWorldPos.z + 0.25;

    this.shelterZones[1].x = this.shipwreckWorldPos.x;
    this.shelterZones[1].y = this.shipwreckWorldPos.y + 0.72;
    this.shelterZones[1].z = this.shipwreckWorldPos.z;
    this.shelterZones[1].radius = shipEased > 0.3 ? 1.25 * shipEased : 0;
  }

  private syncDynamicHull(
    idx: number,
    worldPos: { x: number; y: number; z: number },
    yOffset: number,
    baseRx: number,
    baseRy: number,
    baseRz: number,
    eased: number
  ): void {
    const hull = this.obstacleHulls[idx];
    if (eased > 0.12) {
      hull.x = worldPos.x;
      hull.y = worldPos.y + yOffset;
      hull.z = worldPos.z;
      hull.rx = baseRx * eased;
      hull.ry = baseRy * eased;
      hull.rz = baseRz * eased;
    } else {
      hull.rx = 0;
      hull.ry = 0;
      hull.rz = 0;
    }
  }

  public getActiveVents(out: ThermalVentTelemetry[]): number {
    const count = Math.min(out.length, this.ventPool.length);
    for (let i = 0; i < count; i++) {
      const src = this.ventPool[i];
      const dst = out[i];
      dst.id = src.id;
      dst.kind = src.kind;
      dst.x = src.x;
      dst.y = src.y;
      dst.z = src.z;
      dst.intensity = src.intensity;
      dst.heat = src.heat;
      dst.updraftVy = src.updraftVy;
      dst.plumeRadius = src.plumeRadius;
      dst.glowColor[0] = src.glowColor[0];
      dst.glowColor[1] = src.glowColor[1];
      dst.glowColor[2] = src.glowColor[2];
    }
    return count;
  }

  public getObstacleHulls(): readonly Obstacle3D[] {
    return this.obstacleHulls;
  }

  /**
   * Returns only persistent core geological hulls for static startup volumetric occlusion,
   * so transient/sinking features don't permanently mask water cells when submerged.
   */
  public getPersistentObstacleHulls(): readonly Obstacle3D[] {
    return this.persistentObstacleHulls;
  }

  public getArchPortals(): readonly ArchPortal[] {
    return this.archPortals;
  }

  public getShelterZones(): readonly ShelterZone[] {
    return this.shelterZones;
  }

  public getExclusionZones(): readonly ColonizationExclusionZone[] {
    return this.exclusionZones;
  }

  public getFormationStates(): GeologicalPresenceSnapshot[] {
    return [
      { id: 'VOLCANO_CALDERA_01', presence: this.volcanoPresence, visible: this.volcanoGroup.visible, worldY: this.volcanoWorldPos.y },
      { id: 'THERMAL_VENT_WHITE_01', presence: this.whiteSmokerPresence, visible: this.whiteSmokerGroup.visible, worldY: this.whiteSmokerWorldPos.y },
      { id: 'ARCH_BENTHIC_01', presence: this.archPresence, visible: this.archGroup.visible, worldY: this.archWorldPos.y },
      { id: 'CAVERN_SHELTER_01', presence: this.cavernPresence, visible: this.cavernGroup.visible, worldY: this.cavernWorldPos.y },
      { id: 'BASALT_COLUMNS_WEST_01', presence: this.basaltPresence, visible: this.basaltGroup.visible, worldY: this.basaltWorldPos.y },
      { id: 'BRINE_POOL_TRENCH_01', presence: this.brinePresence, visible: this.brinePoolGroup.visible, worldY: this.brineWorldPos.y },
      { id: 'CRYSTAL_RIFT_EAST_01', presence: this.crystalPresence, visible: this.crystalGroup.visible, worldY: this.crystalWorldPos.y },
      { id: 'TRAVERTINE_TERRACE_01', presence: this.travertinePresence, visible: this.travertineGroup.visible, worldY: this.travertineWorldPos.y },
      { id: 'SEA_STACK_PINNACLE_01', presence: this.seaStackPresence, visible: this.seaStackGroup.visible, worldY: this.seaStackWorldPos.y },
      { id: 'KARST_HOODOO_01', presence: this.karstHoodooPresence, visible: this.karstHoodooGroup.visible, worldY: this.karstHoodooWorldPos.y },
      { id: 'OBSIDIAN_FISSURE_01', presence: this.obsidianPresence, visible: this.obsidianGroup.visible, worldY: this.obsidianWorldPos.y },
      { id: 'METHANE_HYDRATE_SPIRE_01', presence: this.methanePresence, visible: this.methaneGroup.visible, worldY: this.methaneWorldPos.y },
      { id: 'MONUMENT_TEMPLE_RUINS_01', presence: this.templePresence, visible: this.templeGroup.visible, worldY: this.templeWorldPos.y },
      { id: 'MONUMENT_MOAI_STATUE_01', presence: this.moaiPresence, visible: this.moaiGroup.visible, worldY: this.moaiWorldPos.y },
      { id: 'MONUMENT_SHIPWRECK_01', presence: this.shipwreckPresence, visible: this.shipwreckGroup.visible, worldY: this.shipwreckWorldPos.y },
      { id: 'MONUMENT_PAGODA_SHRINE_01', presence: this.pagodaPresence, visible: this.pagodaGroup.visible, worldY: this.pagodaWorldPos.y },
    ];
  }

  /**
   * Returns the top elevation of stepped basalt columns or travertine terraces.
   * Surface-attached fauna such as snails may use these elevations; sand crabs deliberately do not.
   */
  public getSurfaceElevationOverride(x: number, z: number, baseSandY: number): number {
    let maxTop = baseSandY;

    const dxBasalt = x - this.basaltWorldPos.x;
    const dzBasalt = z - this.basaltWorldPos.z;
    if (dxBasalt * dxBasalt + dzBasalt * dzBasalt <= 3.5) {
      const bScaleY = 0.72 + 0.28 * this.basaltPresence;
      for (let i = 0; i < BASALT_COLUMN_DEFS.length; i++) {
        const col = BASALT_COLUMN_DEFS[i];
        const ddx = dxBasalt - col.dx;
        const ddz = dzBasalt - col.dz;
        if (ddx * ddx + ddz * ddz <= col.radius * col.radius * 1.15) {
          const topY = this.basaltWorldPos.y + col.height * bScaleY;
          if (topY > maxTop) maxTop = topY;
        }
      }
    }

    if (this.travertineGroup.visible) {
      const dxTrav = x - this.travertineWorldPos.x;
      const dzTrav = z - this.travertineWorldPos.z;
      if (dxTrav * dxTrav + dzTrav * dzTrav <= 3.6) {
        const travScale = this.travertineGroup.scale.y;
        for (let i = 0; i < TRAVERTINE_STEP_DEFS.length; i++) {
          const step = TRAVERTINE_STEP_DEFS[i];
          const ddx = dxTrav - step.dx;
          const ddz = dzTrav - step.dz;
          if (ddx * ddx + ddz * ddz <= step.radius * step.radius) {
            const topY = this.travertineWorldPos.y + step.height * travScale;
            if (topY > maxTop) maxTop = topY;
          }
        }
      }
    }

    return maxTop;
  }

  public getVolcanoActivity(): Readonly<VolcanoActivityFrame> {
    return this.volcanoActivity.state;
  }

  public getVolcanoOriginWorld(
    origin: VolcanoOriginKind,
    out: { x: number; y: number; z: number }
  ): { x: number; y: number; z: number } {
    const vScaleY = 0.72 + 0.28 * this.volcanoPresence;
    const local = origin === 'chimney' ? CHIMNEY_LOCAL_ORIGIN : CALDERA_LOCAL_ORIGIN;
    out.x = this.volcanoWorldPos.x + local.x;
    out.y = this.volcanoWorldPos.y + local.y * vScaleY;
    out.z = this.volcanoWorldPos.z + local.z;
    return out;
  }

  public triggerVolcanoBurp(origin: VolcanoOriginKind = 'caldera'): void {
    this.volcanoActivity.triggerBurp(origin);
  }

  public triggerVolcanoEruption(): void {
    this.volcanoActivity.triggerEruption();
  }

  public getLavaDiagnostics(): LavaSimulationDiagnostics | null {
    return this.lavaSim ? this.lavaSim.getDiagnostics() : null;
  }

  public dispose(): void {
    this.lavaSim?.dispose();
    this.volcanoEjecta?.dispose();
    this.volcanoShockRing?.geometry.dispose();
    this.volcanoShockRing?.material.dispose();
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
    for (let i = 0; i < this.ownedTextures.length; i++) {
      this.ownedTextures[i].dispose();
    }
  }
}
