/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { BiomeSample, computeWPresence } from '../biome/BiomeField4D';
import { LandscapeEvolutionSystem } from '../landscape/LandscapeEvolutionSystem';
import { Obstacle3D } from '../simulation/boids4D';
import { BenthicCausticUniforms } from './sandTexture';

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

interface BasaltColumnDef {
  dx: number;
  dz: number;
  radius: number;
  height: number; // height above local sandbed
  rotY: number;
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

/**
 * Attaches benthic caustic & bloom-canopy shadow projection onto a rock/geological MeshStandardMaterial.
 */
function bindBenthicCausticShader(
  mat: THREE.MeshStandardMaterial,
  benthicUniforms: BenthicCausticUniforms,
  tintWeight: number = 0.85
): void {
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
 * Manages the richer geological architecture inside the aquarium:
 * 1. Volcanic Caldera & Black-Smoker Hydrothermal Vent (VOLCANO_CALDERA_01 / THERMAL_VENT_BLACK_01)
 * 2. Abyssal White-Smoker Carbonate Chimneys (THERMAL_VENT_WHITE_01)
 * 3. Swim-Through Limestone Reef Arch (ARCH_BENTHIC_01)
 * 4. Deep Overhang Shelter Cavern (CAVERN_SHELTER_01)
 * 5. Stepped Climbable Basalt Organ-Pipe Columns (BASALT_COLUMNS_WEST_01)
 * 6. Hypersaline Trench Brine Pool (BRINE_POOL_TRENCH_01)
 * 7. Abyssal Quartz & Amethyst Geode Rift (CRYSTAL_RIFT_EAST_01)
 */
export class GeologicalFormationManager {
  public readonly group: THREE.Group;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  // Root anchors (world X, Z synced to LandscapeEvolutionSystem)
  private volcanoGroup!: THREE.Group;
  private volcanoThroatMat!: THREE.ShaderMaterial;
  private volcanoFissureMat!: THREE.ShaderMaterial;
  private volcanoLight!: THREE.PointLight;
  private whiteSmokerGroup!: THREE.Group;
  private whiteSmokerRimMat!: THREE.ShaderMaterial;
  private archGroup!: THREE.Group;
  private cavernGroup!: THREE.Group;
  private basaltGroup!: THREE.Group;
  private brinePoolGroup!: THREE.Group;
  private brinePoolMat!: THREE.ShaderMaterial;
  private crystalGroup!: THREE.Group;
  private crystalShardMat!: THREE.ShaderMaterial;

  // Dynamic state updated cleanly every frame with zero heap allocations
  private volcanoWorldPos = { x: 4.75, y: -6.5, z: -2.75 };
  private whiteSmokerWorldPos = { x: -5.8, y: -6.7, z: -4.0 };
  private archWorldPos = { x: 2.2, y: -6.7, z: -0.8 };
  private cavernWorldPos = { x: -3.5, y: -6.7, z: -2.5 };
  private basaltWorldPos = { x: -11.3, y: -6.6, z: -3.3 };
  private brineWorldPos = { x: 0.6, y: -6.85, z: -4.1 };
  private crystalWorldPos = { x: 10.6, y: -6.6, z: -3.6 };

  private basaltPresence: number = 1.0;
  private archPresence: number = 1.0;
  private cavernPresence: number = 1.0;
  private volcanoPresence: number = 0.75;
  private whiteSmokerPresence: number = 0.55;
  private brinePresence: number = 0.5;
  private crystalPresence: number = 0.55;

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
  ];

  private readonly archPortals: ArchPortal[] = [
    { x: 2.2, y: -5.45, z: -0.8, axisX: 0, axisZ: 1, width: 1.45, height: 1.35 },
  ];

  private readonly shelterZones: ShelterZone[] = [
    { x: -3.5, y: -5.7, z: -2.1, radius: 1.45 },
  ];

  private readonly exclusionZones: ColonizationExclusionZone[] = [
    { x: 4.75, z: -2.75, radius: 2.45 }, // Hot volcanic cone & vent mouth
    { x: -5.8, z: -4.0, radius: 1.7 },   // White-smoker chimney base
    { x: 0.6, z: -4.1, radius: 1.75 },   // Hypersaline brine pool
    { x: -11.3, z: -3.3, radius: 1.8 },  // Basalt columns
    { x: 10.6, z: -3.6, radius: 1.65 },  // Crystal rift
  ];

  constructor(
    scene: THREE.Scene,
    rockTexture: THREE.Texture,
    rockBumpTexture: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ) {
    this.group = new THREE.Group();
    this.group.name = 'geologicalFormations';

    this.buildVolcanoCaldera(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildWhiteSmokerChimneys(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildLimestoneArch(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildOverhangCavern(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildBasaltColumns(rockTexture, rockBumpTexture, benthicUniforms);
    this.buildBrinePool();
    this.buildCrystalRift(rockTexture, rockBumpTexture, benthicUniforms);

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

  private buildVolcanoCaldera(
    rockTex: THREE.Texture,
    bumpTex: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms
  ): void {
    this.volcanoGroup = new THREE.Group();
    this.volcanoGroup.name = 'VOLCANO_CALDERA_01';

    // 1. Tall fluted basalt-sulfide volcanic caldera lathe profile (buried skirt y = -0.95 -> rim crest y = 3.15)
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(2.35, -0.95), // buried skirt well below shifting sand
      new THREE.Vector2(2.12, 0.0),
      new THREE.Vector2(1.78, 0.72),
      new THREE.Vector2(1.42, 1.52),
      new THREE.Vector2(1.12, 2.32),
      new THREE.Vector2(0.88, 3.08), // outer caldera rim shoulder
      new THREE.Vector2(0.64, 3.16), // jagged caldera lip
      new THREE.Vector2(0.48, 2.52), // inner crater bowl wall
      new THREE.Vector2(0.22, 2.24), // molten throat floor
    ];
    const coneGeo = this.trackGeo(new THREE.LatheGeometry(profile, 40));
    const pos = coneGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const r = Math.hypot(vx, vz);
      const theta = r > 0.005 ? Math.atan2(vz, vx) : 0;

      if (r >= 0.01) {
        // Fluted basalt cooling ridges + crater rim teeth (lower front notches expose glowing lava dome!)
        const ridge =
          Math.sin(theta * 9.0 + vy * 1.1) * 0.12 +
          Math.cos(theta * 5.0 - vy * 1.8) * 0.08 +
          Math.sin(theta * 14.0 + vy * 3.2) * 0.03;
        let rimNotch =
          vy > 2.55 ? Math.sin(theta * 7.0 + 0.6) * 0.22 * Math.min(1, (vy - 2.55) / 0.55) : 0;
        // Front camera sight-notch (+Z face) so the molten crater glow is clearly visible
        if (vy > 2.7 && vz > 0.25) {
          rimNotch -= 0.18 * Math.min(1.0, (vz - 0.25) / 0.45) * Math.min(1.0, (vy - 2.7) / 0.45);
        }
        const scaleR = 1.0 + ridge * (vy > 0.25 ? 1.0 : 0.35);
        pos.setXYZ(i, vx * scaleR, vy + rimNotch, vz * scaleR);
      }

      // Geological mineral stratification vertex colors:
      // obsidian-basalt flanks -> iron-oxide crust -> ochre-sulfur rim -> hot ember inner bowl
      const heightT = Math.max(0, Math.min(1, vy / 3.15));
      const sulfurBand = Math.max(0, 1.0 - Math.abs(heightT - 0.86) * 4.5);
      const innerBowl = r < 0.56 && vy > 2.2 ? Math.min(1, (0.56 - r) * 3.2) : 0;
      const flankVar = 0.88 + 0.14 * Math.sin(theta * 6.0 + vy * 2.5);

      let cr = (0.34 + 0.18 * heightT) * flankVar;
      let cg = (0.30 + 0.10 * heightT) * flankVar;
      let cb = (0.32 + 0.04 * heightT) * flankVar;

      // Sulfur / iron-oxide hydrothermal mineral crust near upper rim
      cr = cr * (1.0 - sulfurBand * 0.55) + 0.78 * sulfurBand * 0.55;
      cg = cg * (1.0 - sulfurBand * 0.55) + 0.52 * sulfurBand * 0.55;
      cb = cb * (1.0 - sulfurBand * 0.55) + 0.20 * sulfurBand * 0.55;

      // Charred ember lip inside throat
      cr = cr * (1.0 - innerBowl * 0.6) + 0.92 * innerBowl * 0.6;
      cg = cg * (1.0 - innerBowl * 0.6) + 0.28 * innerBowl * 0.6;
      cb = cb * (1.0 - innerBowl * 0.6) + 0.08 * innerBowl * 0.6;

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

    // 2. Parasitic side black-smoker chimney spire (DoubleSide so mouth interior is never culled)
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

    // 3. Domed molten magma core bulging inside crater rim (visible over notched front lip!)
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
    this.volcanoGroup.add(domeMesh);

    // 4. Glowing exterior magma fissure veins & crater rim spillover visible from front-angled camera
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

            // Organic branching fissure cracks glowing down upper flanks + bright rim crown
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

    // 5. Local hydrothermal magma PointLight casting warm pulsing glow onto crater, fish & nearby reef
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

    // Pale travertine / calcium-carbonate material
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

    // 3 clustered pagoda-flanged carbonate spires
    const spires = [
      { x: 0.0, z: 0.0, scaleR: 1.0, height: 2.35 },
      { x: -0.58, z: 0.34, scaleR: 0.76, height: 1.72 },
      { x: 0.52, z: 0.28, scaleR: 0.68, height: 1.48 },
    ];

    // Pagoda mineral flange profile
    const spireProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.75, -0.8),
      new THREE.Vector2(0.58, 0.0),
      new THREE.Vector2(0.46, 0.35),
      new THREE.Vector2(0.62, 0.52), // flange 1
      new THREE.Vector2(0.36, 0.65),
      new THREE.Vector2(0.52, 1.05), // flange 2
      new THREE.Vector2(0.29, 1.22),
      new THREE.Vector2(0.42, 1.65), // flange 3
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

    // Chemosynthetic cyan-violet rim glow inside central carbonate mouth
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

    // Swept karst arch curve with deeply buried pillar bases (-0.85) and ~2.0 height central span
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.35, -0.85, 0.0),
      new THREE.Vector3(-1.26, 0.45, 0.05),
      new THREE.Vector3(-0.92, 1.55, 0.02),
      new THREE.Vector3(0.0, 2.02, -0.04),
      new THREE.Vector3(0.92, 1.58, 0.02),
      new THREE.Vector3(1.26, 0.48, 0.05),
      new THREE.Vector3(1.35, -0.85, 0.0),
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
      // Widen pillars slightly near base for stable grounded silhouette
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

    // Sweeping cantilevered cavern shelf/hood opening forward toward +Z
    const hoodGeo = this.trackGeo(new THREE.SphereGeometry(1.75, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.64));
    const hPos = hoodGeo.attributes.position;
    for (let i = 0; i < hPos.count; i++) {
      let vx = hPos.getX(i);
      let vy = hPos.getY(i);
      let vz = hPos.getZ(i);

      // Hollow out front-lower face to form a sheltering grotto pocket
      if (vz > -0.25 && vy < 0.72) {
        const pushBack = (0.72 - vy) * 0.65 * Math.min(1, (vz + 0.25) / 1.4);
        vz -= pushBack * 0.9;
        vy += pushBack * 0.38;
      }

      // Stratified cliff ledges
      const strata = Math.sin(vy * 5.2 + vx * 1.4) * 0.11 + Math.cos(vx * 3.1 + vz * 2.8) * 0.09;
      vx *= 1.15;
      vy *= 0.88;
      vz *= 0.82;

      hPos.setXYZ(i, vx + strata * 0.6, vy + 0.65 + strata * 0.35, vz - 0.15 + strata * 0.5);
    }
    hoodGeo.computeVertexNormals();

    const hoodMesh = new THREE.Mesh(hoodGeo, cavernMat);
    this.cavernGroup.add(hoodMesh);

    // Rear anchor rock wall embedded down into sand (-0.85)
    const wallGeo = this.trackGeo(new THREE.CylinderGeometry(1.35, 1.75, 1.9, 16, 4));
    const wPos = wallGeo.attributes.position;
    for (let i = 0; i < wPos.count; i++) {
      const vx = wPos.getX(i);
      const vy = wPos.getY(i);
      const vz = wPos.getZ(i);
      const n = Math.sin(vx * 2.5 + vy * 3.0) * 0.12;
      wPos.setXYZ(i, vx * 1.15 + n, vy + 0.2, vz * 0.52 - 0.78);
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
        color: 0x4f565f, // dark columnar basalt slate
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

    const skirtDepth = 0.8;
    for (const def of BASALT_COLUMN_DEFS) {
      const totalH = def.height + skirtDepth;
      const colGeo = this.trackGeo(
        new THREE.CylinderGeometry(def.radius * 0.94, def.radius * 1.04, totalH, 6, 3)
      );
      // Slight bevel & jointing notches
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

    // Dark mineral salt crust ring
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

    // Dense hypersaline mirror lens with concentric halocline ripples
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

            float alpha = (1.0 - smoothstep(0.90, 1.0, r)) * (0.35 + 0.58 * uPresence);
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

    // Dark fractured slate matrix base embedded into sand
    const baseGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.1, 1));
    const bPos = baseGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const vx = bPos.getX(i);
      const vy = bPos.getY(i);
      const vz = bPos.getZ(i);
      bPos.setXYZ(i, vx * 1.25, vy * 0.65 - 0.1, vz * 1.1);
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

    // Translucent Fresnel-lit amethyst/quartz crystal cluster shader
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

    // Tapered hexagonal quartz prism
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

  /**
   * Projects 4D manifold height & flow, updates shader uniforms, obstacle hulls, and vent telemetry.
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

    // 1. Compute smooth 4D manifold presences across biomes (keep rock landmarks clearly visible at all w slices)
    this.volcanoPresence = computeWPresence(wVolc, 46.0, 38.0, 0.62);
    this.whiteSmokerPresence = computeWPresence(wWhite, 76.0, 36.0, 0.55);
    this.archPresence = computeWPresence(wArch, 22.0, 42.0, 0.55);
    this.cavernPresence = computeWPresence(wCav, 45.0, 40.0, 0.52);
    this.basaltPresence = computeWPresence(wBasalt, 25.0, 45.0, 0.55);
    this.brinePresence = computeWPresence(wBrine, 58.0, 30.0, 0.24);
    this.crystalPresence = computeWPresence(wCrystal, 76.0, 36.0, 0.55);

    // 2. Sample authoritative seabed height + spatial flow for each formation
    const sVolc = landscapeSim.resolveSurfaceAt(4.75, -2.75, wVolc);
    this.volcanoWorldPos.x = 4.75 + sVolc.flowDelta.x * 0.45;
    this.volcanoWorldPos.y = sVolc.elevation - (1.0 - this.volcanoPresence) * 0.32;
    this.volcanoWorldPos.z = -2.75 + sVolc.flowDelta.z * 0.45;

    const sWhite = landscapeSim.resolveSurfaceAt(-5.8, -4.0, wWhite);
    this.whiteSmokerWorldPos.x = -5.8 + sWhite.flowDelta.x * 0.45;
    this.whiteSmokerWorldPos.y = sWhite.elevation - (1.0 - this.whiteSmokerPresence) * 0.38;
    this.whiteSmokerWorldPos.z = -4.0 + sWhite.flowDelta.z * 0.45;

    const sArch = landscapeSim.resolveSurfaceAt(2.2, -0.8, wArch);
    this.archWorldPos.x = 2.2 + sArch.flowDelta.x * 0.4;
    this.archWorldPos.y = sArch.elevation - (1.0 - this.archPresence) * 0.38;
    this.archWorldPos.z = -0.8 + sArch.flowDelta.z * 0.4;

    const sCav = landscapeSim.resolveSurfaceAt(-3.5, -2.5, wCav);
    this.cavernWorldPos.x = -3.5 + sCav.flowDelta.x * 0.4;
    this.cavernWorldPos.y = sCav.elevation - (1.0 - this.cavernPresence) * 0.38;
    this.cavernWorldPos.z = -2.5 + sCav.flowDelta.z * 0.4;

    const sBasalt = landscapeSim.resolveSurfaceAt(-11.3, -3.3, wBasalt);
    this.basaltWorldPos.x = -11.3 + sBasalt.flowDelta.x * 0.35;
    this.basaltWorldPos.y = sBasalt.elevation - (1.0 - this.basaltPresence) * 0.42;
    this.basaltWorldPos.z = -3.3 + sBasalt.flowDelta.z * 0.35;

    const sBrine = landscapeSim.resolveSurfaceAt(0.6, -4.1, wBrine);
    this.brineWorldPos.x = 0.6 + sBrine.flowDelta.x * 0.4;
    this.brineWorldPos.y = sBrine.elevation;
    this.brineWorldPos.z = -4.1 + sBrine.flowDelta.z * 0.4;

    const sCrystal = landscapeSim.resolveSurfaceAt(10.6, -3.6, wCrystal);
    this.crystalWorldPos.x = 10.6 + sCrystal.flowDelta.x * 0.35;
    this.crystalWorldPos.y = sCrystal.elevation - (1.0 - this.crystalPresence) * 0.42;
    this.crystalWorldPos.z = -3.6 + sCrystal.flowDelta.z * 0.35;

    // 3. Apply transforms & scale emergence smoothly (strictly within tank interior)
    const vScaleY = 0.78 + 0.22 * this.volcanoPresence;
    this.volcanoGroup.position.set(this.volcanoWorldPos.x, this.volcanoWorldPos.y, this.volcanoWorldPos.z);
    this.volcanoGroup.scale.set(1.0, vScaleY, 1.0);

    const wScaleY = 0.72 + 0.28 * this.whiteSmokerPresence;
    this.whiteSmokerGroup.position.set(
      this.whiteSmokerWorldPos.x,
      this.whiteSmokerWorldPos.y,
      this.whiteSmokerWorldPos.z
    );
    this.whiteSmokerGroup.scale.set(1.0, wScaleY, 1.0);

    const aScaleY = 0.76 + 0.24 * this.archPresence;
    this.archGroup.position.set(this.archWorldPos.x, this.archWorldPos.y, this.archWorldPos.z);
    this.archGroup.scale.set(1.0, aScaleY, 1.0);

    const cScaleY = 0.76 + 0.24 * this.cavernPresence;
    this.cavernGroup.position.set(this.cavernWorldPos.x, this.cavernWorldPos.y, this.cavernWorldPos.z);
    this.cavernGroup.scale.set(1.0, cScaleY, 1.0);

    const bScaleY = 0.74 + 0.26 * this.basaltPresence;
    this.basaltGroup.position.set(this.basaltWorldPos.x, this.basaltWorldPos.y, this.basaltWorldPos.z);
    this.basaltGroup.scale.set(1.0, bScaleY, 1.0);

    this.brinePoolGroup.position.set(this.brineWorldPos.x, this.brineWorldPos.y, this.brineWorldPos.z);
    const brineScale = 0.72 + 0.28 * this.brinePresence;
    this.brinePoolGroup.scale.set(brineScale, 1.0, brineScale);
    this.brinePoolGroup.visible = this.brinePresence > 0.08;

    const crScale = 0.74 + 0.26 * this.crystalPresence;
    this.crystalGroup.position.set(this.crystalWorldPos.x, this.crystalWorldPos.y, this.crystalWorldPos.z);
    this.crystalGroup.scale.set(crScale, 0.72 + 0.28 * this.crystalPresence, crScale);

    // 4. Update geological shaders & hydrothermal surge pulses
    const surgeBlack = 0.76 + 0.24 * Math.sin(elapsedTime * 0.55 + 0.5);
    const surgeWhite = 0.75 + 0.25 * Math.cos(elapsedTime * 0.42 + 1.4);
    this.blackVentHeat = Math.min(1.0, this.volcanoPresence * surgeBlack * (0.82 + 0.28 * biome.abyssalGlow));
    this.whiteVentHeat = Math.min(1.0, this.whiteSmokerPresence * surgeWhite * (0.72 + 0.48 * biome.abyssalGlow));

    const throatHeat = 0.38 + 0.62 * this.blackVentHeat;
    this.volcanoThroatMat.uniforms.uTime.value = elapsedTime;
    this.volcanoThroatMat.uniforms.uHeat.value = throatHeat;
    this.volcanoFissureMat.uniforms.uTime.value = elapsedTime;
    this.volcanoFissureMat.uniforms.uHeat.value = throatHeat;
    this.volcanoLight.intensity = 1.2 + 2.4 * this.blackVentHeat;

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

    // 5. Sync obstacle hulls, arch portal, shelter zone & vent telemetry (zero allocation)
    this.ventPool[0].x = this.volcanoWorldPos.x;
    this.ventPool[0].y = this.volcanoWorldPos.y + 3.05 * vScaleY;
    this.ventPool[0].z = this.volcanoWorldPos.z;
    this.ventPool[0].intensity = this.blackVentHeat;
    this.ventPool[0].heat = this.blackVentHeat;

    this.ventPool[1].x = this.whiteSmokerWorldPos.x;
    this.ventPool[1].y = this.whiteSmokerWorldPos.y + 2.3 * wScaleY;
    this.ventPool[1].z = this.whiteSmokerWorldPos.z;
    this.ventPool[1].intensity = this.whiteVentHeat;
    this.ventPool[1].heat = this.whiteVentHeat;

    // Update obstacle hulls
    this.obstacleHulls[0].x = this.volcanoWorldPos.x;
    this.obstacleHulls[0].y = this.volcanoWorldPos.y + 1.45 * vScaleY;
    this.obstacleHulls[0].z = this.volcanoWorldPos.z;
    this.obstacleHulls[0].ry = 1.68 * vScaleY;

    this.obstacleHulls[1].x = this.whiteSmokerWorldPos.x;
    this.obstacleHulls[1].y = this.whiteSmokerWorldPos.y + 1.15 * wScaleY;
    this.obstacleHulls[1].z = this.whiteSmokerWorldPos.z;
    this.obstacleHulls[1].ry = 1.35 * wScaleY;

    // Composite arch: left pillar, right pillar, top lintel (open tunnel in center!)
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

    // Cavern rear wall + overhang hood
    this.obstacleHulls[5].x = this.cavernWorldPos.x;
    this.obstacleHulls[5].y = this.cavernWorldPos.y + 0.85 * cScaleY;
    this.obstacleHulls[5].z = this.cavernWorldPos.z - 0.8;

    this.obstacleHulls[6].x = this.cavernWorldPos.x;
    this.obstacleHulls[6].y = this.cavernWorldPos.y + 1.65 * cScaleY;
    this.obstacleHulls[6].z = this.cavernWorldPos.z + 0.15;

    // Basalt columns
    this.obstacleHulls[7].x = this.basaltWorldPos.x;
    this.obstacleHulls[7].y = this.basaltWorldPos.y + 1.05 * bScaleY;
    this.obstacleHulls[7].z = this.basaltWorldPos.z;
    this.obstacleHulls[7].ry = 1.35 * bScaleY;

    // Crystal rift
    this.obstacleHulls[8].x = this.crystalWorldPos.x;
    this.obstacleHulls[8].y = this.crystalWorldPos.y + 0.95 * (0.55 + 0.45 * this.crystalPresence);
    this.obstacleHulls[8].z = this.crystalWorldPos.z;

    // Arch portal & shelter zone coordinates
    this.archPortals[0].x = this.archWorldPos.x;
    this.archPortals[0].y = this.archWorldPos.y + 0.92 * aScaleY;
    this.archPortals[0].z = this.archWorldPos.z;

    this.shelterZones[0].x = this.cavernWorldPos.x;
    this.shelterZones[0].y = this.cavernWorldPos.y + 0.65 * cScaleY;
    this.shelterZones[0].z = this.cavernWorldPos.z + 0.25;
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

  public getArchPortals(): readonly ArchPortal[] {
    return this.archPortals;
  }

  public getShelterZones(): readonly ShelterZone[] {
    return this.shelterZones;
  }

  public getExclusionZones(): readonly ColonizationExclusionZone[] {
    return this.exclusionZones;
  }

  /**
   * Returns climbable stepped basalt column elevation if (x, z) lies over a basalt terrace,
   * allowing crabs and snails to walk seamlessly onto basalt steps!
   */
  public getSurfaceElevationOverride(x: number, z: number, baseSandY: number): number {
    const dxGroup = x - this.basaltWorldPos.x;
    const dzGroup = z - this.basaltWorldPos.z;
    if (dxGroup * dxGroup + dzGroup * dzGroup > 3.5) {
      return baseSandY;
    }

    const bScaleY = 0.68 + 0.32 * this.basaltPresence;
    let maxTop = baseSandY;
    for (let i = 0; i < BASALT_COLUMN_DEFS.length; i++) {
      const col = BASALT_COLUMN_DEFS[i];
      const ddx = dxGroup - col.dx;
      const ddz = dzGroup - col.dz;
      if (ddx * ddx + ddz * ddz <= col.radius * col.radius * 1.15) {
        const topY = this.basaltWorldPos.y + col.height * bScaleY;
        if (topY > maxTop) maxTop = topY;
      }
    }
    return maxTop;
  }

  public dispose(): void {
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
  }
}
