/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { MicroFaunaEntity } from '../types';
import { MicroFaunaSimulation } from '../simulation/microFauna';
import {
  createHighDetailCrabCarapaceGeometry,
  createHighDetailCrabLegGeometries,
  createHighDetailClawGeometries,
  createSpiralSnailShellGeometry,
  createOrganicSnailFootGeometry,
  createSnailTentacleGeometry,
  createShrimpCarapaceGeometry,
  createShrimpSomiteGeometry,
  createShrimpTelsonGeometry,
  createShrimpUropodGeometry,
  createShrimpPereiopodGeometry,
} from './proceduralMorphology';
import { createMicroFaunaMaps } from './surfaceMaps';

interface CrabRigLeg {
  coxaGroup: THREE.Group;
  kneeGroup: THREE.Group;
  ankleGroup: THREE.Group;
  side: number;
  pairIndex: number;
}

interface MedusaTentacleChain {
  line: THREE.Line;
  positions: Float32Array;
  nodes: THREE.Vector3[];
  prevNodes: THREE.Vector3[];
  localBase: THREE.Vector3;
  restSegLen: number;
  phaseOffset: number;
  radialDirX: number;
  radialDirZ: number;
}

interface EntityRenderNode {
  group: THREE.Group;
  category: string;

  // Crab Rig Components
  leftClaw?: THREE.Group;
  rightClaw?: THREE.Group;
  leftDactyl?: THREE.Mesh;
  rightDactyl?: THREE.Mesh;
  crabLegs?: CrabRigLeg[];
  crabAntennules?: THREE.Group;
  crabEyestalks?: THREE.Group[];

  // Snail Rig Components
  shell?: THREE.Mesh;
  foot?: THREE.Mesh;
  leftTentacle?: THREE.Mesh;
  rightTentacle?: THREE.Mesh;
  snailHead?: THREE.Group;
  snailOperculum?: THREE.Mesh;

  // Medusa Rig Components (Soft-Body Dynamic Mesoglea & Bioluminescence)
  medusaBellMesh?: THREE.Mesh;
  medusaBasePositions?: Float32Array;
  medusaPrecomputed?: {
    r0: Float32Array;
    y0: Float32Array;
    normV: Float32Array;
    marginWeight: Float32Array;
    azimuth4: Float32Array;
    cosAngle: Float32Array;
    sinAngle: Float32Array;
  };
  medusaRingCanal?: THREE.Mesh;
  medusaRadialCanals?: THREE.Mesh[];
  medusaRhopalia?: THREE.Mesh[];
  medusaManubrium?: THREE.Group;
  medusaOralArms?: THREE.Mesh[];
  medusaTentacles?: MedusaTentacleChain[];

  // Entity-specific bioluminescent materials for slight living glow
  medusaBellMat?: THREE.MeshStandardMaterial;
  medusaCanalsMat?: THREE.MeshStandardMaterial;
  medusaManubriumMat?: THREE.MeshStandardMaterial;
  medusaRhopaliaMat?: THREE.MeshStandardMaterial;
  medusaTentacleMat?: THREE.LineBasicMaterial;

  // Ghost Shrimp Rig Components
  shrimpSomiteGroups?: THREE.Group[];
  shrimpPereiopods?: THREE.Mesh[];
  shrimpPleopods?: THREE.Mesh[];
  shrimpAntennae?: THREE.Line[];
}

export interface JellyfishPalette {
  name: string;
  bellColor: number;
  bellEmissive: number;
  canalsColor: number;
  canalsEmissive: number;
  manubriumColor: number;
  manubriumEmissive: number;
  rhopaliaColor: number;
  rhopaliaEmissive: number;
  tentacleColor: number;
}

export const JELLYFISH_PALETTES: JellyfishPalette[] = [
  // 1. Electric Cyan / Aquamarine (crystalline azure glow)
  {
    name: 'Electric Cyan',
    bellColor: 0xd8f8ff,
    bellEmissive: 0x06b6d4,
    canalsColor: 0x38bdf8,
    canalsEmissive: 0x0284c7,
    manubriumColor: 0xf59e0b,
    manubriumEmissive: 0xd97706,
    rhopaliaColor: 0x67e8f9,
    rhopaliaEmissive: 0x06b6d4,
    tentacleColor: 0x38bdf8,
  },
  // 2. Bioluminescent Violet / Amethyst (ethereal orchid & deep purple glow)
  {
    name: 'Bioluminescent Violet',
    bellColor: 0xf5eeff,
    bellEmissive: 0x9333ea,
    canalsColor: 0xc084fc,
    canalsEmissive: 0x7e22ce,
    manubriumColor: 0xf43f5e,
    manubriumEmissive: 0xbe123c,
    rhopaliaColor: 0xe879f9,
    rhopaliaEmissive: 0xa855f7,
    tentacleColor: 0xc084fc,
  },
  // 3. Emerald Seafoam / Mint (glowing lagoon turquoise & mint)
  {
    name: 'Emerald Seafoam',
    bellColor: 0xdcfce7,
    bellEmissive: 0x10b981,
    canalsColor: 0x34d399,
    canalsEmissive: 0x059669,
    manubriumColor: 0xfbbf24,
    manubriumEmissive: 0xb45309,
    rhopaliaColor: 0x6ee7b7,
    rhopaliaEmissive: 0x10b981,
    tentacleColor: 0x34d399,
  },
  // 4. Sunset Coral / Rose Gold (warm glowing pink & gold)
  {
    name: 'Sunset Coral',
    bellColor: 0xffe4e6,
    bellEmissive: 0xf43f5e,
    canalsColor: 0xfb7185,
    canalsEmissive: 0xe11d48,
    manubriumColor: 0xfbbf24,
    manubriumEmissive: 0xd97706,
    rhopaliaColor: 0xfda4af,
    rhopaliaEmissive: 0xf43f5e,
    tentacleColor: 0xfb7185,
  },
  // 5. Deep Azure / Sapphire (glacial ice-blue & royal sapphire glow)
  {
    name: 'Deep Azure',
    bellColor: 0xe0f2fe,
    bellEmissive: 0x2563eb,
    canalsColor: 0x60a5fa,
    canalsEmissive: 0x1d4ed8,
    manubriumColor: 0x10b981,
    manubriumEmissive: 0x047857,
    rhopaliaColor: 0x93c5fd,
    rhopaliaEmissive: 0x3b82f6,
    tentacleColor: 0x60a5fa,
  },
];

interface SharedGeometryCache {
  // Crab geometries
  shoreCrabCarapace: THREE.BufferGeometry;
  crabCoxa: THREE.BufferGeometry;
  crabMerus: THREE.BufferGeometry;
  crabCarpus: THREE.BufferGeometry;
  crabDactylus: THREE.BufferGeometry;
  crabClawPropodus: THREE.BufferGeometry;
  crabClawDactylus: THREE.BufferGeometry;
  crabEyeStem: THREE.BufferGeometry;
  crabEyeCornea: THREE.BufferGeometry;
  crabAntennule: THREE.BufferGeometry;

  // Snail geometries
  neriteShell: THREE.BufferGeometry;
  mysteryShell: THREE.BufferGeometry;
  snailFoot: THREE.BufferGeometry;
  snailTentacle: THREE.BufferGeometry;
  snailOperculum: THREE.BufferGeometry;

  // Medusa geometries (Soft-Body Hydrozoan)
  medusaBellBase: THREE.BufferGeometry;
  medusaRingCanal: THREE.BufferGeometry;
  medusaRadialCanal: THREE.BufferGeometry;
  medusaRhopalium: THREE.BufferGeometry;
  medusaManubriumTube: THREE.BufferGeometry;
  medusaOralArm: THREE.BufferGeometry;

  // Ghost Shrimp geometries
  shrimpCarapace: THREE.BufferGeometry;
  shrimpSomites: THREE.BufferGeometry[];
  shrimpTelson: THREE.BufferGeometry;
  shrimpUropodExo: THREE.BufferGeometry;
  shrimpUropodEndo: THREE.BufferGeometry;
  shrimpPereiopod: THREE.BufferGeometry;
  shrimpPereiopodChela: THREE.BufferGeometry;
  shrimpPleopod: THREE.BufferGeometry;
  shrimpEyeCornea: THREE.BufferGeometry;
  shrimpInternalOrgan: THREE.BufferGeometry;
}

function createSoftBodyMedusaGeometry(): THREE.BufferGeometry {
  const rings = 22;
  const sectors = 32;
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const apexHeight = 0.44;
  const rimRadius = 0.45;

  for (let r = 0; r <= rings; r++) {
    const v = r / rings; // 0 = apex, 1 = margin rim
    // Smooth parabolic bell dome
    const y = apexHeight * (1.0 - Math.pow(v, 1.85));
    // Radial bell profile with delicate inward curve at the velum lip
    let rad = rimRadius * Math.sin(v * Math.PI * 0.5);
    if (v > 0.90) {
      rad -= (v - 0.90) * 0.12;
    }

    for (let s = 0; s <= sectors; s++) {
      const u = s / sectors;
      const theta = u * Math.PI * 2;

      vertices.push(rad * Math.cos(theta), y, rad * Math.sin(theta));
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < sectors; s++) {
      const a = r * (sectors + 1) + s;
      const b = (r + 1) * (sectors + 1) + s;
      const c = (r + 1) * (sectors + 1) + (s + 1);
      const d = r * (sectors + 1) + (s + 1);

      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export class MicroFaunaRenderer {
  public group: THREE.Group;
  private scene: THREE.Scene;
  private sim: MicroFaunaSimulation;
  private nodes: Map<string, EntityRenderNode> = new Map();
  private frameCounter: number = 0;

  // Zero-allocation reusable scratch objects
  private static readonly _activeIdSet = new Set<string>();
  private static readonly _tmpInvQuat = new THREE.Quaternion();
  private static readonly _tmpLocalMargin = new THREE.Vector3();
  private static readonly _tmpWorldAnchor = new THREE.Vector3();
  private static readonly _tmpDiff = new THREE.Vector3();
  private static readonly _tmpLocalPt = new THREE.Vector3();
  private static readonly _tmpBellUp = new THREE.Vector3();
  private static readonly _tmpRadialWorld = new THREE.Vector3();
  private static readonly _tmpPrevPt = new THREE.Vector3();
  private static readonly _tmpStepVel = new THREE.Vector3();
  private static readonly _tmpTangent = new THREE.Vector3();
  private static readonly _tmpLocalVel = new THREE.Vector3();

  // Pre-allocated static geometry cache
  private geoCache!: SharedGeometryCache;

  // Shared high-fidelity PBR Materials
  private materials!: {
    shoreCrabCarapace: THREE.MeshStandardMaterial;
    crabLeg: THREE.MeshStandardMaterial;
    crabLegJoint: THREE.MeshStandardMaterial;
    crabClawTip: THREE.MeshStandardMaterial;
    crabEye: THREE.MeshStandardMaterial;
    neriteShell: THREE.MeshStandardMaterial;
    mysteryShell: THREE.MeshStandardMaterial;
    snailFoot: THREE.MeshStandardMaterial;
    snailTentacle: THREE.MeshStandardMaterial;
    snailOperculum: THREE.MeshStandardMaterial;
    medusaBell: THREE.MeshStandardMaterial;
    medusaCanals: THREE.MeshStandardMaterial;
    medusaManubrium: THREE.MeshStandardMaterial;
    medusaRhopalia: THREE.MeshStandardMaterial;
    medusaTentacle: THREE.LineBasicMaterial;
    shrimpExoskeleton: THREE.MeshStandardMaterial;
    shrimpInternal: THREE.MeshStandardMaterial;
    shrimpEye: THREE.MeshStandardMaterial;
    shrimpAntenna: THREE.LineBasicMaterial;
  };

  constructor(scene: THREE.Scene, sim: MicroFaunaSimulation) {
    this.scene = scene;
    this.sim = sim;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.initGeometries();
    this.initMaterials();
    this.rebuildMeshes();
  }

  private initGeometries() {
    // Generate high-detail crab leg & claw components
    const crabLegParts = createHighDetailCrabLegGeometries();
    const crabClawParts = createHighDetailClawGeometries();

    // Crab eyestalks & antennules
    const crabEyeStem = new THREE.CylinderGeometry(0.024, 0.028, 0.16, 12);
    const crabEyeCornea = new THREE.SphereGeometry(0.044, 12, 10);
    const crabAntennule = new THREE.CylinderGeometry(0.009, 0.004, 0.24, 8);

    // Snail operculum (trapdoor plate)
    const snailOperculum = new THREE.CylinderGeometry(0.14, 0.14, 0.015, 20);
    snailOperculum.scale(0.82, 1.0, 1.22);

    // Soft-Body Medusa Geometries
    const medusaBellBase = createSoftBodyMedusaGeometry();
    const medusaRingCanal = new THREE.TorusGeometry(0.44, 0.010, 8, 32);
    medusaRingCanal.rotateX(Math.PI * 0.5);

    const medusaRadialCanal = new THREE.CylinderGeometry(0.007, 0.007, 0.40, 8);
    medusaRadialCanal.translate(0, 0.20, 0);

    const medusaRhopalium = new THREE.SphereGeometry(0.020, 8, 8);

    const medusaManubriumTube = new THREE.CylinderGeometry(0.038, 0.068, 0.22, 14);
    medusaManubriumTube.translate(0, 0.11, 0);

    const medusaOralArm = new THREE.CylinderGeometry(0.014, 0.003, 0.26, 8);
    medusaOralArm.rotateX(0.18);

    // Ghost Shrimp Geometries
    const shrimpCarapace = createShrimpCarapaceGeometry();
    const shrimpSomites: THREE.BufferGeometry[] = [];
    for (let s = 0; s < 6; s++) {
      shrimpSomites.push(createShrimpSomiteGeometry(s));
    }
    const shrimpTelson = createShrimpTelsonGeometry();
    const shrimpUropodExo = createShrimpUropodGeometry(true);
    const shrimpUropodEndo = createShrimpUropodGeometry(false);
    const shrimpPereiopod = createShrimpPereiopodGeometry(false);
    const shrimpPereiopodChela = createShrimpPereiopodGeometry(true);
    const shrimpPleopod = new THREE.CylinderGeometry(0.007, 0.002, 0.15, 6);
    shrimpPleopod.translate(0, -0.075, 0);
    const shrimpEyeCornea = new THREE.SphereGeometry(0.034, 10, 8);
    const shrimpInternalOrgan = new THREE.SphereGeometry(0.048, 12, 10);
    shrimpInternalOrgan.scale(0.85, 0.9, 1.4);

    this.geoCache = {
      shoreCrabCarapace: createHighDetailCrabCarapaceGeometry(),
      crabCoxa: crabLegParts.coxa,
      crabMerus: crabLegParts.merus,
      crabCarpus: crabLegParts.carpusPropodus,
      crabDactylus: crabLegParts.dactylus,
      crabClawPropodus: crabClawParts.propodus,
      crabClawDactylus: crabClawParts.dactylus,
      crabEyeStem,
      crabEyeCornea,
      crabAntennule,

      neriteShell: createSpiralSnailShellGeometry(true),
      mysteryShell: createSpiralSnailShellGeometry(false),
      snailFoot: createOrganicSnailFootGeometry(),
      snailTentacle: createSnailTentacleGeometry(),
      snailOperculum,

      medusaBellBase,
      medusaRingCanal,
      medusaRadialCanal,
      medusaRhopalium,
      medusaManubriumTube,
      medusaOralArm,

      shrimpCarapace,
      shrimpSomites,
      shrimpTelson,
      shrimpUropodExo,
      shrimpUropodEndo,
      shrimpPereiopod,
      shrimpPereiopodChela,
      shrimpPleopod,
      shrimpEyeCornea,
      shrimpInternalOrgan,
    };
  }

  private ownedSurfaceTextures: THREE.Texture[] = [];

  private initMaterials() {
    const faunaMaps = createMicroFaunaMaps(256);
    this.ownedSurfaceTextures.push(faunaMaps.crab.normalMap, faunaMaps.snail.normalMap);
    if (faunaMaps.crab.roughnessMap) this.ownedSurfaceTextures.push(faunaMaps.crab.roughnessMap);
    if (faunaMaps.snail.roughnessMap) this.ownedSurfaceTextures.push(faunaMaps.snail.roughnessMap);

    this.materials = {
      shoreCrabCarapace: new THREE.MeshStandardMaterial({
        color: 0xa83c26, // Deep rich carcinus terracotta rust
        normalMap: faunaMaps.crab.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: faunaMaps.crab.roughnessMap,
        roughness: 0.42,
        metalness: 0.14,
        side: THREE.DoubleSide,
      }),
      crabLeg: new THREE.MeshStandardMaterial({
        color: 0xc25e36,
        normalMap: faunaMaps.crab.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.44,
        metalness: 0.08,
        side: THREE.DoubleSide,
      }),
      crabLegJoint: new THREE.MeshStandardMaterial({
        color: 0x8a321c,
        roughness: 0.5,
        side: THREE.DoubleSide,
      }),
      crabClawTip: new THREE.MeshStandardMaterial({
        color: 0x2e120c,
        normalMap: faunaMaps.crab.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.28,
        metalness: 0.3,
        side: THREE.DoubleSide,
      }),
      crabEye: new THREE.MeshStandardMaterial({
        color: 0x08080a,
        roughness: 0.06,
        metalness: 0.95,
      }),
      neriteShell: new THREE.MeshStandardMaterial({
        color: 0x3e3830,
        normalMap: faunaMaps.snail.normalMap,
        normalScale: new THREE.Vector2(0.90, 0.90),
        roughnessMap: faunaMaps.snail.roughnessMap,
        roughness: 0.32,
        metalness: 0.18,
        side: THREE.DoubleSide,
      }),
      mysteryShell: new THREE.MeshStandardMaterial({
        color: 0xd99a22,
        normalMap: faunaMaps.snail.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: faunaMaps.snail.roughnessMap,
        roughness: 0.26,
        metalness: 0.12,
        side: THREE.DoubleSide,
      }),
      snailFoot: new THREE.MeshStandardMaterial({
        color: 0xede6dc,
        roughness: 0.32,
        transparent: true,
        opacity: 0.90,
      }),
      snailTentacle: new THREE.MeshStandardMaterial({
        color: 0xe0d6cb,
        roughness: 0.45,
      }),
      snailOperculum: new THREE.MeshStandardMaterial({
        color: 0x5a4838,
        roughness: 0.7,
        metalness: 0.05,
      }),
      medusaBell: new THREE.MeshStandardMaterial({
        color: 0xd6f4fa,
        roughness: 0.18,
        metalness: 0.05,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        emissive: 0x0284c7,
        emissiveIntensity: 0.35,
      }),
      medusaCanals: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.50,
        transparent: true,
        opacity: 0.80,
        depthWrite: false,
      }),
      medusaManubrium: new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xb45309,
        emissiveIntensity: 0.35,
        roughness: 0.3,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
      medusaRhopalia: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
      }),
      medusaTentacle: new THREE.LineBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
      shrimpExoskeleton: new THREE.MeshStandardMaterial({
        color: 0xebf8ff,
        roughness: 0.16,
        metalness: 0.05,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
      }),
      shrimpInternal: new THREE.MeshStandardMaterial({
        color: 0xd97706,
        roughness: 0.35,
        metalness: 0.1,
        emissive: 0xb45309,
        emissiveIntensity: 0.3,
      }),
      shrimpEye: new THREE.MeshStandardMaterial({
        color: 0x09090b,
        roughness: 0.1,
        metalness: 0.9,
      }),
      shrimpAntenna: new THREE.LineBasicMaterial({
        color: 0xc7d2fe,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
    };
  }

  private disposeNode(node: EntityRenderNode) {
    if (node.medusaBellMesh) {
      node.medusaBellMesh.geometry.dispose();
    }
    if (node.medusaTentacles) {
      for (const t of node.medusaTentacles) {
        t.line.geometry.dispose();
      }
    }
    if (node.shrimpAntennae) {
      for (const ant of node.shrimpAntennae) {
        ant.geometry.dispose();
      }
    }
    if (node.medusaBellMat) node.medusaBellMat.dispose();
    if (node.medusaCanalsMat) node.medusaCanalsMat.dispose();
    if (node.medusaManubriumMat) node.medusaManubriumMat.dispose();
    if (node.medusaRhopaliaMat) node.medusaRhopaliaMat.dispose();
    if (node.medusaTentacleMat) node.medusaTentacleMat.dispose();
  }

  public rebuildMeshes() {
    for (const [, node] of this.nodes.entries()) {
      this.disposeNode(node);
    }

    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.nodes.clear();

    for (const entity of this.sim.entities) {
      let node: EntityRenderNode | null = null;
      switch (entity.category) {
        case 'crab':
          node = this.buildCrabMesh(entity);
          break;
        case 'snail':
          node = this.buildSnailMesh(entity);
          break;
        case 'medusa':
          node = this.buildMedusaMesh(entity);
          break;
        case 'shrimp':
          node = this.buildShrimpMesh(entity);
          break;
      }

      if (node) {
        this.nodes.set(entity.id, node);
        this.group.add(node.group);
      }
    }
  }

  // ==========================================================================
  // 1. HIGH-FIDELITY ANATOMICALLY SCULPTED CRAB RIG
  // ==========================================================================
  private buildCrabMesh(entity: MicroFaunaEntity): EntityRenderNode {
    const root = new THREE.Group();

    // Anatomically sculpted shore crab carapace with gastric/cardiac lobes & lateral denticles
    const shellMesh = new THREE.Mesh(this.geoCache.shoreCrabCarapace, this.materials.shoreCrabCarapace);
    shellMesh.position.y = 0.08;
    root.add(shellMesh);

    // 2. Eyestalks & Antennules
    const eyestalkGroups: THREE.Group[] = [];
    [-0.10, 0.10].forEach((xOffset) => {
      const eyeGrp = new THREE.Group();
      eyeGrp.position.set(xOffset, 0.18, 0.22);

      const stem = new THREE.Mesh(this.geoCache.crabEyeStem, this.materials.crabLeg);
      stem.rotation.x = 0.35;
      eyeGrp.add(stem);

      const cornea = new THREE.Mesh(this.geoCache.crabEyeCornea, this.materials.crabEye);
      cornea.position.set(0, 0.09, 0.04);
      eyeGrp.add(cornea);

      root.add(eyeGrp);
      eyestalkGroups.push(eyeGrp);
    });

    // Twin exploratory antennules between the eyestalks
    const antennuleGroup = new THREE.Group();
    antennuleGroup.position.set(0, 0.16, 0.26);
    [-0.03, 0.03].forEach(x => {
      const ant = new THREE.Mesh(this.geoCache.crabAntennule, this.materials.crabLeg);
      ant.position.set(x, 0.06, 0.04);
      ant.rotation.x = 0.5;
      ant.rotation.z = x * 3.0;
      antennuleGroup.add(ant);
    });
    root.add(antennuleGroup);

    // 3. Chelipeds (Claws): Articulated Arm, Swollen Propodus Palm & Clamping Dactylus
    const buildClaw = (isLeft: boolean) => {
      const clawGroup = new THREE.Group();
      const side = isLeft ? -1 : 1;
      const clawScale = 1.15;

      // Arm segment (merus/carpus) connecting from body socket forward and outward
      const arm = new THREE.Mesh(this.geoCache.crabMerus, this.materials.crabLeg);
      arm.rotation.set(-0.30, 0, -side * 0.56, 'YXZ');
      arm.scale.set(clawScale, clawScale, clawScale);
      clawGroup.add(arm);

      // Distal end of arm segment where palm attaches seamlessly
      const armLength = 0.32 * clawScale;
      const armTip = new THREE.Vector3(0, armLength, 0).applyEuler(arm.rotation);

      // Palm (propodus) with fixed lower molariform pollex finger
      const palm = new THREE.Mesh(this.geoCache.crabClawPropodus, this.materials.shoreCrabCarapace);
      palm.position.copy(armTip);
      palm.rotation.set(0.12, side * 0.28, -side * 0.15, 'YXZ');
      palm.scale.set(clawScale, clawScale, clawScale);
      clawGroup.add(palm);

      // Movable upper dactylus finger hinged at dorsal pivot of the palm
      const dactylPivot = new THREE.Group();
      dactylPivot.position.set(armTip.x, armTip.y + 0.05 * clawScale, armTip.z + 0.04 * clawScale);
      dactylPivot.rotation.set(0.12, side * 0.28, -side * 0.15, 'YXZ');

      const dactyl = new THREE.Mesh(this.geoCache.crabClawDactylus, this.materials.crabLeg);
      dactyl.scale.set(clawScale, clawScale, clawScale);
      dactylPivot.add(dactyl);
      clawGroup.add(dactylPivot);

      clawGroup.position.set(side * 0.26, 0.06, 0.16);
      root.add(clawGroup);

      return { clawGroup, dactyl: dactyl as unknown as THREE.Mesh };
    };

    const left = buildClaw(true);
    const right = buildClaw(false);

    // 4. Seamless Articulated Walking Legs (4 pairs for Shore Crab = 8 legs)
    const crabLegs: CrabRigLeg[] = [];
    const legPairs = 4;
    const sideOffsets = [-1, 1];

    sideOffsets.forEach(side => {
      for (let p = 0; p < legPairs; p++) {
        // Coxa pivot positioned directly at the ventral sternum sockets
        const coxaGroup = new THREE.Group();
        const legZ = -0.22 + p * 0.13;
        const legX = side * (0.34 - Math.abs(legZ) * 0.12);
        coxaGroup.position.set(legX, 0.04, legZ);

        // Angle legs radially outward like real crabs
        const legAngleY = (p - (legPairs - 1) * 0.5) * 0.32;
        coxaGroup.rotation.y = legAngleY;

        // Basal Coxa segment inserted into sternal socket
        const coxaMesh = new THREE.Mesh(this.geoCache.crabCoxa, this.materials.crabLegJoint);
        coxaMesh.rotation.z = -side * (Math.PI * 0.14);
        coxaGroup.add(coxaMesh);

        // Merus group attached seamlessly at distal collar of coxa
        const coxaTipX = side * 0.14 * Math.sin(Math.PI * 0.14);
        const coxaTipY = 0.14 * Math.cos(Math.PI * 0.14);
        const merusGroup = new THREE.Group();
        merusGroup.position.set(coxaTipX, coxaTipY, 0);

        // Segment 1: Merus (muscular upper thigh)
        const merusMesh = new THREE.Mesh(this.geoCache.crabMerus, this.materials.crabLeg);
        merusMesh.rotation.z = -side * (Math.PI * 0.36);
        merusGroup.add(merusMesh);

        // Knee joint group attached at distal condyle of merus
        const merusTipX = side * 0.32 * Math.sin(Math.PI * 0.36);
        const merusTipY = 0.32 * Math.cos(Math.PI * 0.36);
        const kneeGroup = new THREE.Group();
        kneeGroup.position.set(merusTipX, merusTipY, 0);

        // Segment 2: Carpus & Propodus (knee + shin)
        const carpusMesh = new THREE.Mesh(this.geoCache.crabCarpus, this.materials.crabLeg);
        carpusMesh.rotation.z = -side * (Math.PI * 0.68);
        kneeGroup.add(carpusMesh);

        // Ankle joint group attached at distal end of carpus
        const carpusTipX = side * 0.28 * Math.sin(Math.PI * 0.68);
        const carpusTipY = 0.28 * Math.cos(Math.PI * 0.68);
        const ankleGroup = new THREE.Group();
        ankleGroup.position.set(carpusTipX, carpusTipY, 0);

        // Segment 3: Dactylus (curved walking claw tip)
        const dactylMesh = new THREE.Mesh(this.geoCache.crabDactylus, this.materials.crabClawTip);
        dactylMesh.rotation.z = -side * (Math.PI * 0.85);
        ankleGroup.add(dactylMesh);

        kneeGroup.add(ankleGroup);
        merusGroup.add(kneeGroup);
        coxaGroup.add(merusGroup);
        root.add(coxaGroup);

        crabLegs.push({ coxaGroup, kneeGroup, ankleGroup, side, pairIndex: p });
      }
    });

    const scale = entity.sizeScale * 1.55;
    root.scale.set(scale, scale, scale);

    return {
      group: root,
      category: 'crab',
      leftClaw: left.clawGroup,
      rightClaw: right.clawGroup,
      leftDactyl: left.dactyl,
      rightDactyl: right.dactyl,
      crabLegs,
      crabAntennules: antennuleGroup,
      crabEyestalks: eyestalkGroups,
      shell: shellMesh,
    };
  }

  // ==========================================================================
  // 2. HIGH-RESOLUTION GASTROPOD SNAIL RIG
  // ==========================================================================
  private buildSnailMesh(entity: MicroFaunaEntity): EntityRenderNode {
    const root = new THREE.Group();
    const isNerite = entity.species === 'nerite_snail';

    // 1. Helicospiral Shell
    const shellGeo = isNerite ? this.geoCache.neriteShell : this.geoCache.mysteryShell;
    const shellMat = isNerite ? this.materials.neriteShell : this.materials.mysteryShell;
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    root.add(shellMesh);

    // 2. Cohesive Muscular Snail Foot with Smooth Sole
    const footMesh = new THREE.Mesh(this.geoCache.snailFoot, this.materials.snailFoot);
    root.add(footMesh);

    // 3. Operculum (Hard protective shell trapdoor)
    const operculum = new THREE.Mesh(this.geoCache.snailOperculum, this.materials.snailOperculum);
    operculum.position.set(0.02, 0.08, -0.18);
    operculum.rotation.x = Math.PI * 0.12;
    root.add(operculum);

    // 4. Snail Head & Sensory Ommatophore Tentacles
    const snailHead = new THREE.Group();
    snailHead.position.set(0, 0.06, 0.32);

    const leftTentacle = new THREE.Mesh(this.geoCache.snailTentacle, this.materials.snailTentacle);
    leftTentacle.position.set(-0.05, 0.04, 0);
    leftTentacle.rotation.z = 0.28;
    leftTentacle.rotation.x = 0.45;
    snailHead.add(leftTentacle);

    const rightTentacle = new THREE.Mesh(this.geoCache.snailTentacle, this.materials.snailTentacle);
    rightTentacle.position.set(0.05, 0.04, 0);
    rightTentacle.rotation.z = -0.28;
    rightTentacle.rotation.x = 0.45;
    snailHead.add(rightTentacle);

    root.add(snailHead);

    const scale = entity.sizeScale * 0.95;
    root.scale.set(scale, scale, scale);

    return {
      group: root,
      category: 'snail',
      shell: shellMesh,
      foot: footMesh,
      leftTentacle,
      rightTentacle,
      snailHead,
      snailOperculum: operculum,
    };
  }

  // ==========================================================================
  // 3. BIOLUMINESCENT HYDROMEDUSA RIG (Soft-Body Gelatinous Hydrozoan)
  // ==========================================================================
  private buildMedusaMesh(entity: MicroFaunaEntity): EntityRenderNode {
    const root = new THREE.Group();

    // Pick distinct bioluminescent color palette per entity
    let hash = 0;
    for (let i = 0; i < entity.id.length; i++) {
      hash = (hash << 5) - hash + entity.id.charCodeAt(i);
      hash |= 0;
    }
    const paletteIdx = Math.abs(hash) % JELLYFISH_PALETTES.length;
    const palette = JELLYFISH_PALETTES[paletteIdx];

    // Individual bioluminescent materials for slight living glow
    const bellMat = new THREE.MeshStandardMaterial({
      color: palette.bellColor,
      roughness: 0.18,
      metalness: 0.05,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      emissive: palette.bellEmissive,
      emissiveIntensity: 0.40,
    });

    const canalsMat = new THREE.MeshStandardMaterial({
      color: palette.canalsColor,
      emissive: palette.canalsEmissive,
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });

    const manubriumMat = new THREE.MeshStandardMaterial({
      color: palette.manubriumColor,
      emissive: palette.manubriumEmissive,
      emissiveIntensity: 0.45,
      roughness: 0.28,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });

    const rhopaliaMat = new THREE.MeshStandardMaterial({
      color: palette.rhopaliaColor,
      emissive: palette.rhopaliaEmissive,
      emissiveIntensity: 0.70,
    });

    const tentacleMat = new THREE.LineBasicMaterial({
      color: palette.tentacleColor,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    // 1. Soft-Body Deformable Bell Mesh
    // Clone instance-specific geometry and store rest coordinates for dynamic deformation
    const bellGeo = this.geoCache.medusaBellBase.clone();
    const basePositions = Float32Array.from(bellGeo.attributes.position.array);

    const vCount = bellGeo.attributes.position.count;
    const r0Arr = new Float32Array(vCount);
    const y0Arr = new Float32Array(vCount);
    const normVArr = new Float32Array(vCount);
    const mwArr = new Float32Array(vCount);
    const az4Arr = new Float32Array(vCount);
    const cosArr = new Float32Array(vCount);
    const sinArr = new Float32Array(vCount);

    for (let i = 0; i < vCount; i++) {
      const x0 = basePositions[i * 3];
      const y0 = basePositions[i * 3 + 1];
      const z0 = basePositions[i * 3 + 2];
      const r0 = Math.sqrt(x0 * x0 + z0 * z0);
      const h = Math.max(0, Math.min(1, y0 / 0.44));
      const normV = 1.0 - h;
      const marginWeight = Math.pow(normV, 1.35);
      const angle = Math.atan2(z0, x0);

      r0Arr[i] = r0;
      y0Arr[i] = y0;
      normVArr[i] = normV;
      mwArr[i] = marginWeight;
      az4Arr[i] = Math.cos(4.0 * angle);
      cosArr[i] = Math.cos(angle);
      sinArr[i] = Math.sin(angle);
    }

    const medusaPrecomputed = {
      r0: r0Arr,
      y0: y0Arr,
      normV: normVArr,
      marginWeight: mwArr,
      azimuth4: az4Arr,
      cosAngle: cosArr,
      sinAngle: sinArr,
    };

    const bellMesh = new THREE.Mesh(bellGeo, bellMat);
    root.add(bellMesh);

    // 2. Marginal Ring Canal (Glows along the lower margin rim)
    const ringMesh = new THREE.Mesh(this.geoCache.medusaRingCanal, canalsMat);
    ringMesh.position.y = 0.01;
    root.add(ringMesh);

    // 3. 4 Radiating Canals (Radiating from apex to margin rim)
    const radialCanals: THREE.Mesh[] = [];
    for (let c = 0; c < 4; c++) {
      const canal = new THREE.Mesh(this.geoCache.medusaRadialCanal, canalsMat);
      canal.rotation.y = (c * Math.PI) / 2;
      canal.rotation.z = 0.76;
      canal.position.set(0, 0.05, 0);
      root.add(canal);
      radialCanals.push(canal);
    }

    // 4. Marginal Rhopalia Beads (12 glowing sensory light beads along rim)
    const rhopalia: THREE.Mesh[] = [];
    for (let r = 0; r < 12; r++) {
      const angle = (r / 12) * Math.PI * 2;
      const rhop = new THREE.Mesh(this.geoCache.medusaRhopalium, rhopaliaMat);
      rhop.position.set(Math.cos(angle) * 0.44, 0.01, Math.sin(angle) * 0.44);
      root.add(rhop);
      rhopalia.push(rhop);
    }

    // 5. Central Manubrium & 4 Oral Arms (Hanging in subumbrella cavity)
    const manubriumGroup = new THREE.Group();
    manubriumGroup.position.set(0, 0.16, 0);

    const tube = new THREE.Mesh(this.geoCache.medusaManubriumTube, manubriumMat);
    tube.position.set(0, -0.06, 0);
    manubriumGroup.add(tube);

    const oralArms: THREE.Mesh[] = [];
    for (let a = 0; a < 4; a++) {
      const arm = new THREE.Mesh(this.geoCache.medusaOralArm, manubriumMat);
      arm.position.set(0, -0.04, 0);
      arm.rotation.y = (a * Math.PI) / 2;
      manubriumGroup.add(arm);
      oralArms.push(arm);
    }
    root.add(manubriumGroup);

    // 6. Trailing Marginal Tentacles (12 Verlet Soft-Body Hydrozoan Filaments)
    const tentacleChains: MedusaTentacleChain[] = [];
    const numTentacles = 12;
    const numNodes = 12;
    const rootScale = entity.sizeScale * 1.3;
    const rimRadius = 0.44;

    for (let t = 0; t < numTentacles; t++) {
      const angle = (t / numTentacles) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const localBase = new THREE.Vector3(cosA * rimRadius, 0.01, sinA * rimRadius);
      const restSegLen = (0.095 + (t % 3) * 0.013) * rootScale;

      const positions = new Float32Array(numNodes * 3);
      const nodes: THREE.Vector3[] = [];
      const prevNodes: THREE.Vector3[] = [];

      for (let j = 0; j < numNodes; j++) {
        const worldPt = new THREE.Vector3(
          entity.x + localBase.x * rootScale,
          entity.y + localBase.y * rootScale - j * restSegLen,
          entity.z + localBase.z * rootScale
        );
        nodes.push(worldPt);
        prevNodes.push(worldPt.clone());

        positions[j * 3] = localBase.x;
        positions[j * 3 + 1] = localBase.y - (j * restSegLen) / rootScale;
        positions[j * 3 + 2] = localBase.z;
      }

      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const line = new THREE.Line(lineGeo, tentacleMat);
      line.frustumCulled = false;
      root.add(line);

      tentacleChains.push({
        line,
        positions,
        nodes,
        prevNodes,
        localBase,
        restSegLen,
        phaseOffset: t * 0.65 + (t % 2) * 0.4,
        radialDirX: cosA,
        radialDirZ: sinA,
      });
    }

    root.scale.set(rootScale, rootScale, rootScale);

    return {
      group: root,
      category: 'medusa',
      medusaBellMesh: bellMesh,
      medusaBasePositions: basePositions,
      medusaPrecomputed,
      medusaRingCanal: ringMesh,
      medusaRadialCanals: radialCanals,
      medusaRhopalia: rhopalia,
      medusaManubrium: manubriumGroup,
      medusaOralArms: oralArms,
      medusaTentacles: tentacleChains,
      medusaBellMat: bellMat,
      medusaCanalsMat: canalsMat,
      medusaManubriumMat: manubriumMat,
      medusaRhopaliaMat: rhopaliaMat,
      medusaTentacleMat: tentacleMat,
    };
  }

  // ==========================================================================
  // 4. HIGH-RESOLUTION GHOST SHRIMP RIG (PALAEMONETES TRANSLUCENT CARIDOID)
  // ==========================================================================
  private buildShrimpMesh(entity: MicroFaunaEntity): EntityRenderNode {
    const root = new THREE.Group();

    // 1. Translucent Carapace with Serrated Rostrum
    const carapaceMesh = new THREE.Mesh(this.geoCache.shrimpCarapace, this.materials.shrimpExoskeleton);
    root.add(carapaceMesh);

    // Internal Visceral Organ / Hepatopancreas (Amber Glowing Gem inside Glass Cephalothorax)
    const organMesh = new THREE.Mesh(this.geoCache.shrimpInternalOrgan, this.materials.shrimpInternal);
    organMesh.position.set(0, 0.02, -0.04);
    root.add(organMesh);

    // 2. Dark Compound Stalked Eyes
    const eyeL = new THREE.Mesh(this.geoCache.shrimpEyeCornea, this.materials.shrimpEye);
    eyeL.position.set(-0.065, 0.05, 0.16);
    root.add(eyeL);

    const eyeR = new THREE.Mesh(this.geoCache.shrimpEyeCornea, this.materials.shrimpEye);
    eyeR.position.set(0.065, 0.05, 0.16);
    root.add(eyeR);

    // 3. Long Sweeping Sensory Antennae
    const shrimpAntennae: THREE.Line[] = [];
    const buildAntenna = (isLeft: boolean) => {
      const numPts = 14;
      const pts: THREE.Vector3[] = [];
      const side = isLeft ? -1 : 1;
      for (let i = 0; i < numPts; i++) {
        const t = i / (numPts - 1);
        const z = 0.18 + Math.sin(t * Math.PI * 0.4) * 0.12 - t * 0.85;
        const x = side * (0.05 + Math.sin(t * Math.PI * 0.6) * 0.18);
        const y = 0.06 + Math.sin(t * Math.PI * 0.8) * 0.14 - t * 0.05;
        pts.push(new THREE.Vector3(x, y, z));
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(lineGeo, this.materials.shrimpAntenna);
      root.add(line);
      shrimpAntennae.push(line);
    };
    buildAntenna(true);
    buildAntenna(false);

    // 4. Ventral Pereiopods (Walking Legs with miniature chelae)
    const shrimpPereiopods: THREE.Mesh[] = [];
    const numLegs = 5;
    for (let l = 0; l < numLegs; l++) {
      const hasChela = l < 2;
      const legGeo = hasChela ? this.geoCache.shrimpPereiopodChela : this.geoCache.shrimpPereiopod;
      const zOffset = 0.08 - l * 0.055;

      const legL = new THREE.Mesh(legGeo, this.materials.shrimpExoskeleton);
      legL.position.set(-0.06, -0.04, zOffset);
      legL.rotation.z = 0.28;
      legL.rotation.x = -0.15 + l * 0.08;
      root.add(legL);
      shrimpPereiopods.push(legL);

      const legR = new THREE.Mesh(legGeo, this.materials.shrimpExoskeleton);
      legR.position.set(0.06, -0.04, zOffset);
      legR.rotation.z = -0.28;
      legR.rotation.x = -0.15 + l * 0.08;
      root.add(legR);
      shrimpPereiopods.push(legR);
    }

    // 5. Hierarchically Articulated 6 Abdominal Somites (Chained Tail Engine)
    const shrimpSomiteGroups: THREE.Group[] = [];
    const shrimpPleopods: THREE.Mesh[] = [];
    let currentParent: THREE.Group = root;

    for (let s = 0; s < 6; s++) {
      const somiteGroup = new THREE.Group();
      if (s === 0) {
        somiteGroup.position.set(0, 0, -0.22);
      } else {
        somiteGroup.position.set(0, -0.015, -0.14);
      }

      const somiteMesh = new THREE.Mesh(this.geoCache.shrimpSomites[s], this.materials.shrimpExoskeleton);
      somiteGroup.add(somiteMesh);

      // Ventral swimmerets (pleopods) under somites 0 to 4
      if (s < 5) {
        const pleopodL = new THREE.Mesh(this.geoCache.shrimpPleopod, this.materials.shrimpExoskeleton);
        pleopodL.position.set(-0.035, -0.06, 0);
        pleopodL.rotation.z = 0.25;
        somiteGroup.add(pleopodL);
        shrimpPleopods.push(pleopodL);

        const pleopodR = new THREE.Mesh(this.geoCache.shrimpPleopod, this.materials.shrimpExoskeleton);
        pleopodR.position.set(0.035, -0.06, 0);
        pleopodR.rotation.z = -0.25;
        somiteGroup.add(pleopodR);
        shrimpPleopods.push(pleopodR);
      }

      currentParent.add(somiteGroup);
      shrimpSomiteGroups.push(somiteGroup);
      currentParent = somiteGroup;
    }

    // 6. Tail Fan: Telson Spine + Uropods
    const telsonMesh = new THREE.Mesh(this.geoCache.shrimpTelson, this.materials.shrimpExoskeleton);
    telsonMesh.position.set(0, 0, -0.08);
    currentParent.add(telsonMesh);

    const uropodExoL = new THREE.Mesh(this.geoCache.shrimpUropodExo, this.materials.shrimpExoskeleton);
    uropodExoL.position.set(-0.03, -0.01, -0.06);
    uropodExoL.rotation.y = 0.32;
    currentParent.add(uropodExoL);

    const uropodExoR = new THREE.Mesh(this.geoCache.shrimpUropodExo, this.materials.shrimpExoskeleton);
    uropodExoR.position.set(0.03, -0.01, -0.06);
    uropodExoR.rotation.y = -0.32;
    currentParent.add(uropodExoR);

    const uropodEndoL = new THREE.Mesh(this.geoCache.shrimpUropodEndo, this.materials.shrimpExoskeleton);
    uropodEndoL.position.set(-0.015, -0.005, -0.06);
    uropodEndoL.rotation.y = 0.16;
    currentParent.add(uropodEndoL);

    const uropodEndoR = new THREE.Mesh(this.geoCache.shrimpUropodEndo, this.materials.shrimpExoskeleton);
    uropodEndoR.position.set(0.015, -0.005, -0.06);
    uropodEndoR.rotation.y = -0.16;
    currentParent.add(uropodEndoR);

    const scale = entity.sizeScale * 1.35;
    root.scale.set(scale, scale, scale);

    return {
      group: root,
      category: 'shrimp',
      shrimpSomiteGroups,
      shrimpPereiopods,
      shrimpPleopods,
      shrimpAntennae,
    };
  }

  // ==========================================================================
  // RENDER LOOP & REAL-TIME ANATOMICAL ANIMATION
  // ==========================================================================
  public update(dt: number) {
    this.frameCounter++;
    const currentEntityIds = MicroFaunaRenderer._activeIdSet;
    currentEntityIds.clear();
    for (let i = 0; i < this.sim.entities.length; i++) {
      currentEntityIds.add(this.sim.entities[i].id);
    }

    // Remove defunct entities
    for (const [id, node] of this.nodes.entries()) {
      if (!currentEntityIds.has(id)) {
        this.disposeNode(node);
        this.group.remove(node.group);
        this.nodes.delete(id);
      }
    }

    // Update active entities
    for (const entity of this.sim.entities) {
      let node = this.nodes.get(entity.id);
      if (!node) {
        switch (entity.category) {
          case 'crab':
            node = this.buildCrabMesh(entity);
            break;
          case 'snail':
            node = this.buildSnailMesh(entity);
            break;
          case 'medusa':
            node = this.buildMedusaMesh(entity);
            break;
          case 'shrimp':
            node = this.buildShrimpMesh(entity);
            break;
        }
        if (node) {
          this.nodes.set(entity.id, node);
          this.group.add(node.group);
        }
      }

      if (!node) continue;

      // Synchronize world transform
      node.group.position.set(entity.x, entity.y, entity.z);
      node.group.rotation.set(entity.pitch, entity.rotationY, entity.roll, 'YXZ');

      switch (entity.category) {
        case 'crab':
          this.animateCrab(node, entity);
          break;
        case 'snail':
          this.animateSnail(node, entity);
          break;
        case 'medusa':
          this.animateMedusa(node, entity, dt);
          break;
        case 'shrimp':
          this.animateShrimp(node, entity);
          break;
      }
    }
  }

  private animateCrab(node: EntityRenderNode, entity: MicroFaunaEntity) {
    const cycle = entity.animCycle;
    const isMoving = Math.abs(entity.vx) > 0.05 || Math.abs(entity.vz) > 0.05;

    // 1. Articulated Walking Leg Kinematics (Alternating Decapod Tripod Gait)
    if (node.crabLegs) {
      for (let i = 0; i < node.crabLegs.length; i++) {
        const { coxaGroup, kneeGroup, ankleGroup, side, pairIndex } = node.crabLegs[i];
        const phaseOffset = (pairIndex % 2) * Math.PI + (side < 0 ? 0 : Math.PI);

        if (isMoving) {
          const stepWave = Math.sin(cycle * 3.4 + phaseOffset);
          const liftWave = Math.cos(cycle * 3.4 + phaseOffset);

          coxaGroup.rotation.y = (pairIndex - 1.5) * 0.32 + stepWave * 0.22;
          kneeGroup.rotation.z = -Math.max(0, liftWave) * 0.28 * side;
          kneeGroup.rotation.x = stepWave * 0.10;
          ankleGroup.rotation.z = Math.max(0, liftWave) * 0.20 * side;
        } else {
          coxaGroup.rotation.y = (pairIndex - 1.5) * 0.32;
          kneeGroup.rotation.z *= 0.88;
          kneeGroup.rotation.x *= 0.88;
          ankleGroup.rotation.z *= 0.88;
        }
      }
    }

    // 2. Cheliped Claws Posture & Pincer Snapping / Grooming / Sifting
    if (node.leftClaw && node.rightClaw) {
      if (entity.state === 'defensive') {
        // Threat display: both claws held high in aggressive stance
        node.leftClaw.rotation.z = -0.92;
        node.leftClaw.rotation.x = -0.55 + Math.sin(cycle * 5.0) * 0.15;
        node.rightClaw.rotation.z = 0.92;
        node.rightClaw.rotation.x = -0.55 + Math.cos(cycle * 5.0) * 0.15;

        if (node.leftDactyl) node.leftDactyl.rotation.z = -0.72;
        if (node.rightDactyl) node.rightDactyl.rotation.z = 0.72;
      } else if (entity.state === 'eating') {
        // Alternating pincers bringing food to mouthparts
        node.leftClaw.rotation.z = -0.22 + Math.sin(cycle * 4.0) * 0.22;
        node.rightClaw.rotation.z = 0.22 - Math.cos(cycle * 4.0) * 0.22;
        node.leftClaw.rotation.x = -0.18;
        node.rightClaw.rotation.x = -0.18;

        if (node.leftDactyl) node.leftDactyl.rotation.z = Math.sin(cycle * 7.0) * 0.28;
        if (node.rightDactyl) node.rightDactyl.rotation.z = Math.cos(cycle * 7.0) * 0.28;
      } else if (entity.state === 'foraging' && isMoving) {
        // Substrate sifting: claws dip down toward sand
        node.leftClaw.rotation.z = -0.36;
        node.rightClaw.rotation.z = 0.36;
        node.leftClaw.rotation.x = 0.14 + Math.sin(cycle * 2.8) * 0.12;
        node.rightClaw.rotation.x = 0.14 + Math.cos(cycle * 2.8) * 0.12;

        if (node.leftDactyl) node.leftDactyl.rotation.z = Math.max(0, Math.sin(cycle * 3.0)) * 0.2;
        if (node.rightDactyl) node.rightDactyl.rotation.z = Math.max(0, Math.cos(cycle * 3.0)) * 0.2;
      } else if (!isMoving) {
        // Idle Grooming: claws tuck in and rub mouthparts / maxillipeds
        node.leftClaw.rotation.z = -0.18 + Math.sin(cycle * 3.0) * 0.06;
        node.rightClaw.rotation.z = 0.18 - Math.sin(cycle * 3.0) * 0.06;
        node.leftClaw.rotation.x = -0.22;
        node.rightClaw.rotation.x = -0.22;

        if (node.leftDactyl) node.leftDactyl.rotation.z = 0;
        if (node.rightDactyl) node.rightDactyl.rotation.z = 0;
      } else {
        node.leftClaw.rotation.z = -0.32 + Math.sin(cycle * 1.2) * 0.05;
        node.rightClaw.rotation.z = 0.32 - Math.sin(cycle * 1.2) * 0.05;
        node.leftClaw.rotation.x = 0.06;
        node.rightClaw.rotation.x = 0.06;

        if (node.leftDactyl) node.leftDactyl.rotation.z = 0;
        if (node.rightDactyl) node.rightDactyl.rotation.z = 0;
      }
    }

    // 3. Eyestalks & Antennules: Eyestalk retraction socket flick
    if (node.crabEyestalks && node.crabEyestalks.length >= 2) {
      const flickTime = entity.eyestalkFlick ?? 0;
      // Socket dip during flick
      const isFlicking = flickTime > 0.1 && flickTime < 0.45;
      const eyeH = isFlicking ? 0.07 : 0.12;
      node.crabEyestalks[0].position.y = eyeH;
      node.crabEyestalks[1].position.y = isFlicking ? 0.09 : 0.12;
    }

    if (node.crabAntennules) {
      node.crabAntennules.rotation.x = 0.15 + Math.sin(cycle * 9.0) * 0.12;
      node.crabAntennules.rotation.y = Math.cos(cycle * 7.0) * 0.10;
    }
  }

  private animateSnail(node: EntityRenderNode, entity: MicroFaunaEntity) {
    const cycle = entity.animCycle;
    const isMoving = Math.abs(entity.vx) > 0.01 || Math.abs(entity.vz) > 0.01;
    const radulaPhase = entity.radulaPhase ?? 0;
    const isRasping = radulaPhase > 0.45 && radulaPhase <= 0.85;

    // 1. Cephalic Ommatophore Tentacle Sensation & Retraction
    if (node.leftTentacle && node.rightTentacle) {
      if (entity.state === 'retracted') {
        node.leftTentacle.scale.set(0.15, 0.15, 0.15);
        node.rightTentacle.scale.set(0.15, 0.15, 0.15);
        if (node.foot) node.foot.scale.set(0.55, 0.55, 0.55);
        if (node.snailOperculum) node.snailOperculum.position.y = 0.04;
      } else {
        node.leftTentacle.scale.set(1, 1, 1);
        node.rightTentacle.scale.set(1, 1, 1);
        if (node.foot) node.foot.scale.set(1, 1, 1);
        if (node.snailOperculum) node.snailOperculum.position.y = 0.08;

        // Independent Chemoreceptive probing frequencies
        const splay = isRasping ? 0.16 : 0;
        node.leftTentacle.rotation.z = 0.28 + splay + Math.sin(cycle * 2.7) * 0.18;
        node.leftTentacle.rotation.x = 0.45 + Math.cos(cycle * 2.1) * 0.12;

        node.rightTentacle.rotation.z = -0.28 - splay - Math.cos(cycle * 3.3) * 0.18;
        node.rightTentacle.rotation.x = 0.45 + Math.sin(cycle * 2.5) * 0.12;
      }
    }

    // 2. Muscular Pedal Locomotion Wave & Radula Scraping Head Dip
    if (node.foot && isMoving) {
      node.foot.rotation.x = Math.sin(cycle * 2.2) * 0.022;
    }

    if (node.snailHead) {
      if (isRasping) {
        // Head lowers toward substrate, rasping biofilm
        node.snailHead.position.y = 0.035;
        node.snailHead.rotation.x = 0.14 + Math.sin(cycle * 6.0) * 0.04;
      } else {
        node.snailHead.position.y = 0.06;
        node.snailHead.rotation.x = isMoving ? Math.sin(cycle * 2.2 + 0.8) * 0.05 : 0;
      }
    }

    // 3. Gravitational Shell Torque
    if (node.shell) {
      if (entity.attachedSurface === 'front_glass') {
        // In front glass pane, gravity exerts a downward torque on the heavy shell whorls
        node.shell.rotation.z = -entity.roll + Math.sin(cycle * 0.8) * 0.03;
        node.shell.rotation.x = 0.16 + Math.cos(cycle * 0.8) * 0.02;
      } else {
        node.shell.rotation.z = 0;
        node.shell.rotation.x = 0;
      }
    }
  }

  // ==========================================================================
  // GHOST SHRIMP KINEMATICS & METACHRONAL PLEOPOD SWIMMING
  // ==========================================================================
  private animateShrimp(node: EntityRenderNode, entity: MicroFaunaEntity) {
    const cycle = entity.animCycle;
    const isDarting = entity.state === 'escape_dart';
    const isMoving = Math.abs(entity.vx) > 0.05 || Math.abs(entity.vz) > 0.05 || Math.abs(entity.vy) > 0.05;

    // 1. Pleopod (Swimmeret) Metachronal Paddling Wave
    if (node.shrimpPleopods) {
      const pleopodPhase = entity.pleopodPhase ?? (cycle * 6.0);
      for (let i = 0; i < node.shrimpPleopods.length; i++) {
        const pairIdx = Math.floor(i / 2);
        const phase = pleopodPhase - pairIdx * 0.7;
        const wave = Math.sin(phase);
        node.shrimpPleopods[i].rotation.x = isDarting ? 0.85 : wave * 0.55;
      }
    }

    // 2. Chained Somite Abdominal Articulation
    if (node.shrimpSomiteGroups) {
      const flexTarget = isDarting ? (entity.abdomenFlex ?? 1.2) : (entity.state === 'foraging' ? 0.35 : 0.22);
      const somitePitch = flexTarget * 0.18;
      for (let s = 0; s < node.shrimpSomiteGroups.length; s++) {
        const humpFactor = (s === 1 || s === 2) ? 1.35 : 1.0;
        node.shrimpSomiteGroups[s].rotation.x = somitePitch * humpFactor;
        node.shrimpSomiteGroups[s].rotation.y = isMoving ? Math.sin(cycle * 4.0 - s * 0.4) * 0.04 : 0;
      }
    }

    // 3. Pereiopod Walking Legs
    if (node.shrimpPereiopods) {
      for (let p = 0; p < node.shrimpPereiopods.length; p++) {
        const leg = node.shrimpPereiopods[p];
        const legIdx = Math.floor(p / 2);
        if (isDarting) {
          leg.rotation.x = 0.55;
        } else if (entity.state === 'foraging' && isMoving) {
          leg.rotation.x = -0.15 + Math.sin(cycle * 7.0 + legIdx * 1.1) * 0.24;
        } else {
          leg.rotation.x = -0.15 + Math.sin(cycle * 1.5 + legIdx * 0.5) * 0.06;
        }
      }
    }

    // 4. Sweeping Antennae Fluid Drag
    if (node.shrimpAntennae) {
      const spd = Math.sqrt(entity.vx * entity.vx + entity.vy * entity.vy + entity.vz * entity.vz);
      for (let a = 0; a < node.shrimpAntennae.length; a++) {
        const antenna = node.shrimpAntennae[a];
        const side = a === 0 ? -1 : 1;
        antenna.rotation.z = side * (0.05 + Math.sin(cycle * 2.0) * 0.04);
        antenna.rotation.x = -spd * 0.08 + Math.cos(cycle * 1.6) * 0.03;
      }
    }
  }

  // ==========================================================================
  // REAL-TIME HYDRODYNAMIC MEDUSA ANIMATION (Soft-Body Mesoglea & Verlet Tentacles)
  // ==========================================================================
  private animateMedusa(node: EntityRenderNode, entity: MicroFaunaEntity, dt: number) {
    const cycle = entity.animCycle;
    const c = entity.constriction ?? 0;
    const cVel = entity.constrictionVel ?? 0;
    const strain = entity.bellStrain ?? 0;
    const wake = entity.jetWakeStrength ?? 0;

    // 1. Soft-Body Bell Dynamic Hydrodynamic Vertex Deformation (Travelling Wave + Rim Curl)
    const yScale = 1.0 + c * 0.21 - strain * 0.05;
    // Exact rim parameters evaluated at v = 1.0 so canals/rhopalia/tentacles stay locked to margin
    const rimLocalC = c - cVel * 0.045 + strain * 0.28;
    const marginDeform = Math.max(0.36, Math.min(1.26, 1.0 - rimLocalC * 0.38));
    // Margin dips slightly during inward nozzle curl and lifts slightly during diastole flare
    const rimYOffset = -rimLocalC * 0.036;
    const rimY = 0.01 * yScale + rimYOffset;

    if (node.medusaBellMesh && node.medusaPrecomputed) {
      const geo = node.medusaBellMesh.geometry;
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const normAttr = geo.attributes.normal as THREE.BufferAttribute;
      const posArr = posAttr.array as Float32Array;
      const normArr = normAttr.array as Float32Array;
      const { r0, y0, normV, marginWeight, azimuth4, cosAngle, sinAngle } = node.medusaPrecomputed;
      const count = posAttr.count;

      for (let i = 0; i < count; i++) {
        const v = normV[i];
        const mw = marginWeight[i];
        // Travelling neuromuscular contraction wave: apex initiates slightly ahead of lower velum
        const localC = c - cVel * 0.045 * v + strain * 0.28 * mw;
        // Subtle 4-fold azimuthal jelly compliance during elastic recoil
        const azWave = 1.0 + strain * 0.024 * mw * azimuth4[i];
        const radialScale = Math.max(0.36, Math.min(1.26, 1.0 - localC * mw * 0.38)) * azWave;

        // Velum rim lip curl near margin (v > 0.72)
        const lipFactor = v > 0.72 ? (v - 0.72) / 0.28 : 0;
        const r = r0[i] * radialScale;
        const y = y0[i] * yScale - localC * 0.036 * lipFactor + strain * 0.012 * mw * azimuth4[i];

        const idx3 = i * 3;
        posArr[idx3] = r * cosAngle[i];
        posArr[idx3 + 1] = y;
        posArr[idx3 + 2] = r * sinAngle[i];
      }
      posAttr.needsUpdate = true;

      // Fast analytic central-difference grid normals across 23x33 bell dome (60 FPS smooth shading, zero allocations)
      const rings = 22;
      const sectors = 32;
      const rowStride = sectors + 1;
      for (let rIdx = 0; rIdx <= rings; rIdx++) {
        const rPrev = rIdx > 0 ? rIdx - 1 : 0;
        const rNext = rIdx < rings ? rIdx + 1 : rings;
        for (let sIdx = 0; sIdx <= sectors; sIdx++) {
          const i = rIdx * rowStride + sIdx;
          const idx3 = i * 3;
          const p3 = (rPrev * rowStride + sIdx) * 3;
          const n3 = (rNext * rowStride + sIdx) * 3;
          const cosA = cosAngle[i];
          const sinA = sinAngle[i];

          const radPrev = posArr[p3] * cosA + posArr[p3 + 2] * sinA;
          const radNext = posArr[n3] * cosA + posArr[n3 + 2] * sinA;
          const dR = radNext - radPrev;
          const dY = posArr[n3 + 1] - posArr[p3 + 1];

          const nx = -dY * cosA;
          const ny = dR;
          const nz = -dY * sinA;
          const invLen = 1.0 / (Math.hypot(nx, ny, nz) || 1.0);
          normArr[idx3] = nx * invLen;
          normArr[idx3 + 1] = ny * invLen;
          normArr[idx3 + 2] = nz * invLen;
        }
      }
      normAttr.needsUpdate = true;
    }

    // 2. Synchronize Ring Canal with Exact Deformed Soft-Body Margin
    if (node.medusaRingCanal) {
      node.medusaRingCanal.position.y = rimY;
      node.medusaRingCanal.scale.set(marginDeform, 1.0, marginDeform);
    }

    // 3. Synchronize 4 Radial Canals
    if (node.medusaRadialCanals) {
      const canalScaleY = Math.max(0.7, 1.0 + c * 0.19);
      for (const canal of node.medusaRadialCanals) {
        canal.position.y = 0.04 + rimYOffset * 0.5;
        canal.scale.set(marginDeform, canalScaleY, marginDeform);
      }
    }

    // 4. Synchronize 12 Marginal Rhopalia Beads directly onto deformed margin rim
    if (node.medusaRhopalia) {
      const numRhop = node.medusaRhopalia.length;
      const rhopR = 0.44 * marginDeform;
      for (let r = 0; r < numRhop; r++) {
        const ang = (r / numRhop) * Math.PI * 2;
        node.medusaRhopalia[r].position.set(
          Math.cos(ang) * rhopR,
          rimY,
          Math.sin(ang) * rhopR
        );
      }
    }

    // 5. Central Manubrium & 4 Oral Arms Fluid Trail + Jet Flare
    const rootPos = node.group.position;
    const rootQuat = node.group.quaternion;
    const invQuat = MicroFaunaRenderer._tmpInvQuat.copy(rootQuat).invert();

    if (node.medusaManubrium) {
      // Transform entity world velocity into bell local space for hydrodynamic trail tilt
      const localVel = MicroFaunaRenderer._tmpLocalVel
        .set(entity.vx, entity.vy, entity.vz)
        .applyQuaternion(invQuat);

      node.medusaManubrium.position.y = 0.16 * yScale;
      const swayZ = -localVel.x * 0.24 + Math.sin(cycle * 0.9) * 0.08;
      const swayX = localVel.z * 0.24 + Math.cos(cycle * 0.78) * 0.08;
      node.medusaManubrium.rotation.z = Math.max(-0.42, Math.min(0.42, swayZ));
      node.medusaManubrium.rotation.x = Math.max(-0.42, Math.min(0.42, swayX));

      if (node.medusaOralArms) {
        // Oral arms tuck gently during jet stroke and billow slightly outward during glide
        const armFlare = 0.08 - c * 0.09 + strain * 0.06;
        for (let a = 0; a < node.medusaOralArms.length; a++) {
          const arm = node.medusaOralArms[a];
          const phase = cycle * 1.15 + a * 1.57;
          arm.rotation.z = armFlare + Math.sin(phase) * 0.07;
          arm.rotation.x = Math.cos(phase * 0.85) * 0.06;
        }
      }
    }

    // 6. Living Bioluminescent Glow Coupled to Muscular Squeeze & Startle Flash
    const alertness = entity.alertness ?? 0;
    const flashMultiplier = 1.0 + alertness * 2.0;
    const slightGlow =
      (0.36 + Math.max(0, c) * 0.22 + Math.min(0.18, wake * 0.08) + Math.sin(cycle * 0.85) * 0.04) *
      flashMultiplier;
    if (node.medusaBellMat) {
      node.medusaBellMat.emissiveIntensity = slightGlow;
    }
    if (node.medusaCanalsMat) {
      node.medusaCanalsMat.emissiveIntensity = slightGlow * 1.5;
    }
    if (node.medusaManubriumMat) {
      node.medusaManubriumMat.emissiveIntensity = slightGlow * 1.2;
    }
    if (node.medusaRhopaliaMat) {
      node.medusaRhopaliaMat.emissiveIntensity = slightGlow * 1.65;
    }

    // 7. Trailing Soft-Body Verlet Tentacles (Momentum, Fluid Drag, Vortex Ring Torus Wake & Bending Stiffness)
    if (node.medusaTentacles && node.group) {
      const rootScale = entity.sizeScale * 1.3;
      const invRootScale = 1.0 / rootScale;
      const simDt = Math.max(0.001, Math.min(dt, 0.033));
      // Bell local +Y axis in world space (thrust/symmetry axis)
      const bellUp = MicroFaunaRenderer._tmpBellUp.set(0, 1, 0).applyQuaternion(rootQuat);
      const bux = bellUp.x;
      const buy = bellUp.y;
      const buz = bellUp.z;
      const verletDamping = Math.pow(0.87, simDt * 60);
      const forceScale = simDt * simDt * 18.0;
      const iq = invQuat;

      for (let t = 0; t < node.medusaTentacles.length; t++) {
        const tentacle = node.medusaTentacles[t];
        const nodes = tentacle.nodes;
        const prevNodes = tentacle.prevNodes;
        const numNodes = nodes.length;
        const segLen = tentacle.restSegLen;

        // Anchor node[0] strictly to deformed bell margin rim in world space
        const localMargin = MicroFaunaRenderer._tmpLocalMargin.set(
          tentacle.localBase.x * marginDeform * rootScale,
          rimY * rootScale,
          tentacle.localBase.z * marginDeform * rootScale
        );
        const worldAnchor = MicroFaunaRenderer._tmpWorldAnchor
          .copy(localMargin)
          .applyQuaternion(rootQuat)
          .add(rootPos);
        const wax = worldAnchor.x;
        const way = worldAnchor.y;
        const waz = worldAnchor.z;

        // Guard against large discontinuity (e.g. first tick or teleport)
        if (nodes[0].distanceToSquared(worldAnchor) > 4.0) {
          for (let j = 0; j < numNodes; j++) {
            nodes[j].set(wax - bux * j * segLen, way - buy * j * segLen, waz - buz * j * segLen);
            prevNodes[j].copy(nodes[j]);
          }
        }
        nodes[0].set(wax, way, waz);
        prevNodes[0].set(wax, way, waz);

        // Radial outward direction for this tentacle in world space
        const radialWorld = MicroFaunaRenderer._tmpRadialWorld
          .set(tentacle.radialDirX, 0, tentacle.radialDirZ)
          .applyQuaternion(rootQuat);
        const rwx = radialWorld.x;
        const rwy = radialWorld.y;
        const rwz = radialWorld.z;

        // Verlet integration + hydrodynamic forces for trailing nodes
        for (let j = 1; j < numNodes; j++) {
          const curr = nodes[j];
          const prev = prevNodes[j];
          const frac = j / (numNodes - 1);

          const cx = curr.x;
          const cy = curr.y;
          const cz = curr.z;

          const vx = (cx - prev.x) * verletDamping;
          const vy = (cy - prev.y) * verletDamping;
          const vz = (cz - prev.z) * verletDamping;

          const axialWake = wake * (1.35 - frac * 0.75) * 1.15;
          const radialWake = wake * (frac - 0.34) * 1.65;
          const eddyPhase = cycle * 0.65 - j * 0.42 + tentacle.phaseOffset;
          const eddyAmp = 0.28 + 0.35 * frac;
          const eddyX = Math.sin(eddyPhase) * eddyAmp;
          const eddyZ = Math.cos(eddyPhase * 0.86) * eddyAmp;

          curr.x = cx + vx + (-bux * axialWake + rwx * radialWake + eddyX) * forceScale;
          curr.y = cy + vy + (-0.16 - buy * axialWake + rwy * radialWake) * forceScale;
          curr.z = cz + vz + (-buz * axialWake + rwz * radialWake + eddyZ) * forceScale;

          prev.x = cx;
          prev.y = cy;
          prev.z = cz;
        }

        // Soft angular bending elasticity near attachment (prevents stiff/angular kinks)
        const rootBias = Math.max(-0.2, -c * 0.35);
        for (let j = 1; j < numNodes; j++) {
          const bendStiffness = 0.14 * Math.pow(1.0 - j / numNodes, 1.4);
          if (bendStiffness > 0.005) {
            let tx: number;
            let ty: number;
            let tz: number;
            if (j === 1) {
              tx = -bux + rwx * rootBias;
              ty = -buy + rwy * rootBias;
              tz = -buz + rwz * rootBias;
            } else {
              tx = nodes[j - 1].x - nodes[j - 2].x;
              ty = nodes[j - 1].y - nodes[j - 2].y;
              tz = nodes[j - 1].z - nodes[j - 2].z;
            }
            const tLen = Math.hypot(tx, ty, tz);
            if (tLen > 1e-4) {
              const invT = segLen / tLen;
              const targetX = nodes[j - 1].x + tx * invT;
              const targetY = nodes[j - 1].y + ty * invT;
              const targetZ = nodes[j - 1].z + tz * invT;
              nodes[j].x += (targetX - nodes[j].x) * bendStiffness;
              nodes[j].y += (targetY - nodes[j].y) * bendStiffness;
              nodes[j].z += (targetZ - nodes[j].z) * bendStiffness;
            }
          }
        }

        // 2-pass Gauss-Seidel distance constraint solver
        for (let iter = 0; iter < 2; iter++) {
          nodes[0].set(wax, way, waz);
          for (let j = 1; j < numNodes; j++) {
            const prevNode = nodes[j - 1];
            const currNode = nodes[j];
            const dx = currNode.x - prevNode.x;
            const dy = currNode.y - prevNode.y;
            const dz = currNode.z - prevNode.z;
            const dist = Math.hypot(dx, dy, dz);
            if (dist > 1e-5) {
              const corr = (dist - segLen) / dist;
              if (j === 1) {
                currNode.x -= dx * corr;
                currNode.y -= dy * corr;
                currNode.z -= dz * corr;
              } else {
                prevNode.x += dx * corr * 0.25;
                prevNode.y += dy * corr * 0.25;
                prevNode.z += dz * corr * 0.25;
                currNode.x -= dx * corr * 0.75;
                currNode.y -= dy * corr * 0.75;
                currNode.z -= dz * corr * 0.75;
              }
            }
          }
        }

        // Convert world points back to bell-local coordinates directly into typed array
        const posAttr = tentacle.line.geometry.attributes.position as THREE.BufferAttribute;
        const posArr = posAttr.array as Float32Array;
        for (let j = 0; j < numNodes; j++) {
          const localPt = MicroFaunaRenderer._tmpLocalPt
            .set(nodes[j].x - rootPos.x, nodes[j].y - rootPos.y, nodes[j].z - rootPos.z)
            .applyQuaternion(iq);
          const j3 = j * 3;
          posArr[j3] = localPt.x * invRootScale;
          posArr[j3 + 1] = localPt.y * invRootScale;
          posArr[j3 + 2] = localPt.z * invRootScale;
        }
        posAttr.needsUpdate = true;
      }
    }
  }

  public destroy() {
    this.scene.remove(this.group);
    this.dispose();
  }

  public dispose() {
    for (const [, node] of this.nodes.entries()) {
      this.disposeNode(node);
    }
    for (const geo of Object.values(this.geoCache)) {
      if (Array.isArray(geo)) {
        geo.forEach(g => g.dispose());
      } else {
        geo.dispose();
      }
    }
    for (const mat of Object.values(this.materials)) {
      mat.dispose();
    }
    for (const tex of this.ownedSurfaceTextures) {
      tex.dispose();
    }
    this.ownedSurfaceTextures = [];
  }
}
