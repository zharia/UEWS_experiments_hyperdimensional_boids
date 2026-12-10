/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { computeWPresence } from '../biome/BiomeField4D';
import { LandscapeProjection } from '../landscape/LandscapeProjection';
import { BoidSimulation4D } from '../simulation/boids4D';
import { InspectedOrganism } from '../types';
import { GLSL_PERTURB_NORMAL } from './surfaceMaps';
import { AquariumOntology } from '../ontology';

interface OrderAnchorHint {
  x: number;
  z: number;
}

interface NudibranchState {
  id: string;
  commonName: string;
  scientificName: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  scale: number;
  phase: number;
  paletteIndex: number;
  alertness: number;
  energy: number;
}

interface SeaStarState {
  id: string;
  commonName: string;
  scientificName: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  scale: number;
  phase: number;
  paletteIndex: number;
  alertness: number;
  energy: number;
}

interface BrittleStarState {
  id: string;
  commonName: string;
  scientificName: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  phase: number;
  paletteIndex: number;
  curl: number;
  alertness: number;
  energy: number;
}

interface GiantClamState {
  id: string;
  commonName: string;
  scientificName: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  phase: number;
  paletteIndex: number;
  openness: number;
  alertness: number;
  energy: number;
}

interface SeahorseState {
  id: string;
  commonName: string;
  scientificName: string;
  anchorX: number;
  anchorZ: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  phase: number;
  paletteIndex: number;
  tuck: number;
  alertness: number;
  energy: number;
}

interface CuttlefishState {
  id: string;
  commonName: string;
  scientificName: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  hoverClearance: number;
  scale: number;
  phase: number;
  paletteIndex: number;
  alertness: number;
  dartCooldown: number;
  energy: number;
}

interface FeatherStarState {
  id: string;
  commonName: string;
  scientificName: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  phase: number;
  paletteIndex: number;
  curl: number;
  alertness: number;
  energy: number;
}

interface SalpChainState {
  id: string;
  commonName: string;
  scientificName: string;
  x: number;
  y: number;
  z: number;
  w: number;
  vx: number;
  vy: number;
  vz: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  scale: number;
  phase: number;
  hueOffset: number;
  temporalAlpha: number;
  energy: number;
}

function deterministicRand(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Prepares a primitive BufferGeometry for safe attribute-matched merging:
 * - Converts to non-indexed
 * - Guarantees position, normal, and uv attributes exist
 * - Attaches `aPartData` vec2 (side, partTag) for articulated GPU shaders
 * - Disposes the temporary raw input geometry
 */
function prepPart(
  rawGeo: THREE.BufferGeometry,
  sideVal: number = 0,
  partTag: number = 0
): THREE.BufferGeometry {
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  rawGeo.dispose();

  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  const pos = g.attributes.position;
  if (!g.attributes.uv) {
    const uvArr = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvArr[i * 2 + 0] = pos.getX(i) * 0.5 + 0.5;
      uvArr[i * 2 + 1] = pos.getZ(i) * 0.5 + 0.5;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  }

  const partArr = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    partArr[i * 2 + 0] = sideVal;
    partArr[i * 2 + 1] = partTag;
  }
  g.setAttribute('aPartData', new THREE.BufferAttribute(partArr, 2));
  return g;
}

function mergePreparedParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) {
    parts[i].dispose();
  }
  if (!merged) {
    throw new Error('Failed to merge taxonomic order geometry parts.');
  }
  merged.computeBoundingSphere();
  return merged;
}

/**
 * High-Impact Low-Cost Marine Taxonomic Orders:
 * 1. Order Nudibranchia — Epibenthic Sea Slugs (6 individuals, 1 InstancedMesh)
 * 2. Order Valvatida — Cushion & Reef Sea Stars (6 individuals, 1 InstancedMesh)
 * 3. Order Ophiurida — Crevice Brittle Stars (4 individuals, 1 InstancedMesh)
 * 4. Order Cardiida — Giant Fluted Tridacna Clams (4 individuals, 1 InstancedMesh)
 * 5. Order Syngnathiformes — Anchored Pygmy Seahorses (6 individuals, 1 InstancedMesh)
 * 6. Order Sepiida — Hovering Dwarf Reef Cuttlefish (3 individuals, 1 InstancedMesh)
 * 7. Order Comatulida — Suspension-Feeding Feather Stars (6 individuals, 1 InstancedMesh)
 * 8. Order Salpida — Pelagic Tunicate Salp Chains (3 chains × 8 zooids = 24, 1 InstancedMesh)
 */
export class TaxonomicOrdersManager {
  public readonly group: THREE.Group = new THREE.Group();

  // Meshes & per-instance buffers
  public nudibranchMesh!: THREE.InstancedMesh;
  private nudibranchMat!: THREE.ShaderMaterial;
  private nudibranchAttr!: THREE.InstancedBufferAttribute; // vec4(phase, palette, alertness, speed)
  public readonly nudibranchs: NudibranchState[] = [];

  public seaStarMesh!: THREE.InstancedMesh;
  private seaStarMat!: THREE.ShaderMaterial;
  private seaStarAttr!: THREE.InstancedBufferAttribute; // vec4(phase, palette, alertness, 0)
  public readonly seaStars: SeaStarState[] = [];

  public brittleStarMesh!: THREE.InstancedMesh;
  private brittleStarMat!: THREE.ShaderMaterial;
  private brittleStarAttr!: THREE.InstancedBufferAttribute; // vec4(phase, palette, curl, 0)
  public readonly brittleStars: BrittleStarState[] = [];

  public giantClamMesh!: THREE.InstancedMesh;
  private giantClamMat!: THREE.ShaderMaterial;
  private giantClamAttr!: THREE.InstancedBufferAttribute; // vec4(phase, palette, openness, nightGlow)
  public readonly giantClams: GiantClamState[] = [];

  public seahorseMesh!: THREE.InstancedMesh;
  private seahorseMat!: THREE.ShaderMaterial;
  private seahorseAttr!: THREE.InstancedBufferAttribute; // vec4(phase, palette, tuck, 0)
  public readonly seahorses: SeahorseState[] = [];

  public cuttlefishMesh!: THREE.InstancedMesh;
  private cuttlefishMat!: THREE.ShaderMaterial;
  private cuttlefishAttr!: THREE.InstancedBufferAttribute; // vec4(phase, palette, alertness, speed)
  public readonly cuttlefish: CuttlefishState[] = [];

  public featherStarMesh!: THREE.InstancedMesh;
  private featherStarMat!: THREE.ShaderMaterial;
  private featherStarAttr!: THREE.InstancedBufferAttribute; // vec4(phase, palette, curl, flowMag)
  public readonly featherStars: FeatherStarState[] = [];

  public salpMesh!: THREE.InstancedMesh;
  private salpMat!: THREE.ShaderMaterial;
  private salpAttr!: THREE.InstancedBufferAttribute; // vec4(temporalAlpha, phase, hueOffset, segNorm)
  public readonly salpChains: SalpChainState[] = [];
  private readonly salpZooidsPerChain: number = 8;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  // Reusable zero-allocation math helpers
  private readonly dummy: THREE.Object3D = new THREE.Object3D();
  private readonly _upVec: THREE.Vector3 = new THREE.Vector3(0, 1, 0);
  private readonly _fwdVec: THREE.Vector3 = new THREE.Vector3(0, 0, 1);
  private readonly _surfNorm: THREE.Vector3 = new THREE.Vector3(0, 1, 0);
  private readonly _dirVec: THREE.Vector3 = new THREE.Vector3(0, 0, 1);
  private readonly _alignQuat: THREE.Quaternion = new THREE.Quaternion();
  private readonly _spinQuat: THREE.Quaternion = new THREE.Quaternion();
  private readonly _rayPt: THREE.Vector3 = new THREE.Vector3();
  private visualLodAccumulator = 0;
  private readonly visualLodInterval = 1 / 30;
  private readonly visualLodDistanceSq = 25 * 25;

  constructor(
    scene: THREE.Scene,
    landscapeProjection?: LandscapeProjection,
    anchorHints?: OrderAnchorHint[]
  ) {
    this.group.name = 'taxonomic_marine_orders';

    this.initNudibranchs(landscapeProjection);
    this.initSeaStars(landscapeProjection);
    this.initBrittleStars(landscapeProjection);
    this.initGiantClams(landscapeProjection);
    this.initSeahorses(landscapeProjection, anchorHints);
    this.initCuttlefish(landscapeProjection);
    this.initFeatherStars(landscapeProjection);
    this.initSalpChains();

    scene.add(this.group);
  }

  private sampleSurfaceNormal(
    lp: LandscapeProjection | undefined,
    x: number,
    z: number,
    out: THREE.Vector3
  ): number {
    if (!lp) {
      out.set(0, 1, 0);
      return -6.65;
    }
    const eps = 0.22;
    const yC = lp.getHeightAt(x, z);
    const yR = lp.getHeightAt(x + eps, z);
    const yL = lp.getHeightAt(x - eps, z);
    const yF = lp.getHeightAt(x, z + eps);
    const yB = lp.getHeightAt(x, z - eps);
    out.set(-(yR - yL) / (2 * eps), 1.0, -(yF - yB) / (2 * eps)).normalize();
    return yC;
  }

  // ---------------------------------------------------------------------------
  // 1. ORDER NUDIBRANCHIA (Epibenthic Sea Slugs)
  // ---------------------------------------------------------------------------
  private initNudibranchs(landscapeProjection?: LandscapeProjection): void {
    const count = 6;
    const parts: THREE.BufferGeometry[] = [];

    // Sculpted mantle dome + undulating parapodia margin
    const body = new THREE.SphereGeometry(0.14, 16, 12);
    const bPos = body.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      let x = bPos.getX(i);
      let y = bPos.getY(i);
      let z = bPos.getZ(i);
      z *= 2.25; // Elongate anteroposterior axis
      const skirtWave = Math.sin(z * 16.0) * 0.022;
      x *= 1.08 + Math.max(0, -y * 2.5) * 0.45;
      if (y < 0) {
        y *= 0.25; // Flattened creeping ventral foot sole
      } else {
        y = y * 0.72 + skirtWave * Math.abs(x) * 3.0;
      }
      bPos.setXYZ(i, x, y + 0.032, z);
    }
    body.computeVertexNormals();
    parts.push(prepPart(body, 0, 0)); // part 0 = mantle & foot

    // Twin anterior chemosensory rhinophores
    for (const side of [-1, 1]) {
      const rhino = new THREE.ConeGeometry(0.016, 0.095, 7);
      rhino.rotateX(0.32);
      rhino.rotateZ(-side * 0.24);
      rhino.translate(side * 0.042, 0.115, 0.21);
      parts.push(prepPart(rhino, side, 1)); // part 1 = rhinophores
    }

    // Posterior radial branchial gill plume rosette (5 feathery lobes)
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const gill = new THREE.ConeGeometry(0.018, 0.075, 6);
      gill.rotateX(-0.45);
      gill.rotateY(a);
      gill.translate(Math.sin(a) * 0.032, 0.105, -0.17 + Math.cos(a) * 0.032);
      parts.push(prepPart(gill, 0, 2)); // part 2 = gill plume
    }

    const geo = mergePreparedParts(parts);
    this.geometries.push(geo);

    const attrArr = new Float32Array(count * 4);
    this.nudibranchAttr = new THREE.InstancedBufferAttribute(attrArr, 4);
    geo.setAttribute('aInstState', this.nudibranchAttr);

    this.nudibranchMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uNightGlow: { value: 0.2 },
      },
      vertexShader: `
        attribute vec2 aPartData;
        attribute vec4 aInstState; // phase, palette, alertness, speed
        uniform float uTime;
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        void main() {
          vPartData = aPartData;
          vInstState = aInstState;
          vec3 pos = position;

          // Sinusoidal parapodial mantle skirt undulation while crawling
          float edgeMask = smoothstep(0.06, 0.18, abs(pos.x)) * (1.0 - step(0.5, aPartData.y));
          float skirtWave = sin(uTime * 3.8 + aInstState.x - pos.z * 12.0) * 0.026 * edgeMask;
          pos.y += skirtWave;

          // Subtle gill plume pulse & rhinophore twitch
          if (aPartData.y > 1.5) {
            float flare = 1.0 + sin(uTime * 2.4 + aInstState.x) * 0.08 * (1.0 - aInstState.z * 0.7);
            pos.xz *= flare;
          } else if (aPartData.y > 0.5) {
            pos.x += sin(uTime * 4.5 + aInstState.x) * 0.008 * aPartData.x;
          }

          vLocalPos = pos;
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vWorldPos = worldPos.xyz;
          vNormalWorld = normalize((modelMatrix * instanceMatrix * vec4(normal, 0.0)).xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform float uNightGlow;
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        ${GLSL_PERTURB_NORMAL}

        void main() {
          float pal = vInstState.y;
          vec3 bodyCol = vec3(0.10, 0.28, 0.86);
          vec3 rimCol = vec3(0.98, 0.72, 0.12);
          vec3 accentCol = vec3(0.96, 0.24, 0.52);

          if (pal > 1.5) {
            bodyCol = vec3(0.88, 0.24, 0.18);
            rimCol = vec3(0.98, 0.94, 0.84);
            accentCol = vec3(0.98, 0.62, 0.10);
          } else if (pal > 0.5) {
            bodyCol = vec3(0.46, 0.16, 0.72);
            rimCol = vec3(0.18, 0.94, 0.88);
            accentCol = vec3(0.96, 0.42, 0.85);
          }

          float marginMask = smoothstep(0.08, 0.16, abs(vLocalPos.x) + max(0.0, abs(vLocalPos.z) - 0.18) * 0.5);
          float spots = smoothstep(0.55, 0.85, sin(vLocalPos.x * 48.0) * cos(vLocalPos.z * 38.0));
          vec3 col = mix(bodyCol, rimCol, marginMask * 0.85);
          col = mix(col, accentCol, spots * 0.55 * (1.0 - marginMask));

          if (vPartData.y > 0.5) {
            col = mix(accentCol, rimCol, vPartData.y - 1.0);
          }

          float papilla = sin(vLocalPos.x * 64.0) * cos(vLocalPos.z * 56.0) * 0.45;
          vec3 N = chronosPerturbNormal(vWorldPos, normalize(vNormalWorld), papilla, 0.02);
          vec3 L = normalize(vec3(0.25, 0.94, 0.22));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float wrapDiff = max(0.0, (dot(N, L) + 0.5) / 1.5);
          float spec = pow(max(0.0, dot(N, normalize(L + V))), 36.0) * 0.34;

          vec3 lit = col * (0.42 + 0.68 * wrapDiff) + vec3(spec);
          lit += rimCol * (marginMask * 0.18 + uNightGlow * 0.16);
          gl_FragColor = vec4(lit, 1.0);
        }
      `,
    });
    this.materials.push(this.nudibranchMat);

    this.nudibranchMesh = new THREE.InstancedMesh(geo, this.nudibranchMat, count);
    this.nudibranchMesh.frustumCulled = false;

    const specs = [
      { common: 'Blue Dragon Nudibranch', sci: 'Hypselodoris bullockii', x: -4.2, z: 2.1, pal: 0 },
      { common: 'Bullock Chromodorid', sci: 'Chromodoris annae', x: 3.1, z: -0.4, pal: 0 },
      { common: 'Twilight Berry Slug', sci: 'Flabellina iodinea', x: -8.8, z: -0.5, pal: 1 },
      { common: 'Amethyst Sea Goddess', sci: 'Goniobranchus kuniei', x: 8.6, z: 1.8, pal: 1 },
      { common: 'Clown Tambja Slug', sci: 'Nembrotha kubaryana', x: -1.6, z: -3.2, pal: 2 },
      { common: 'Saffron Mantle Slug', sci: 'Halgerda batangas', x: 5.4, z: -1.4, pal: 2 },
    ];

    for (let i = 0; i < count; i++) {
      const sp = specs[i];
      const y = this.sampleSurfaceNormal(landscapeProjection, sp.x, sp.z, this._surfNorm);
      this.nudibranchs.push({
        id: `ORDER_NUDIBRANCH_${i}`,
        commonName: sp.common,
        scientificName: sp.sci,
        x: sp.x,
        y,
        z: sp.z,
        heading: deterministicRand(10 + i * 3.3) * Math.PI * 2,
        speed: 0.08 + deterministicRand(20 + i * 2.1) * 0.05,
        scale: 0.92 + deterministicRand(30 + i * 1.7) * 0.32,
        phase: deterministicRand(40 + i * 5.9) * Math.PI * 2,
        paletteIndex: sp.pal,
        alertness: 0,
        energy: 86,
      });
      attrArr[i * 4 + 0] = this.nudibranchs[i].phase;
      attrArr[i * 4 + 1] = sp.pal;
      attrArr[i * 4 + 2] = 0;
      attrArr[i * 4 + 3] = this.nudibranchs[i].speed;
    }
    this.nudibranchAttr.needsUpdate = true;
    this.group.add(this.nudibranchMesh);
  }

  // ---------------------------------------------------------------------------
  // 2. ORDER VALVATIDA (Cushion & Reef Sea Stars)
  // ---------------------------------------------------------------------------
  private initSeaStars(landscapeProjection?: LandscapeProjection): void {
    const count = 6;
    const parts: THREE.BufferGeometry[] = [];

    // Pentaradial central disc
    const disc = new THREE.SphereGeometry(0.11, 15, 8);
    disc.scale(1.0, 0.34, 1.0);
    disc.translate(0, 0.026, 0);
    parts.push(prepPart(disc, 0, 0));

    // 5 sculpted tapering radial arms
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const arm = new THREE.ConeGeometry(0.058, 0.28, 9, 5);
      arm.rotateX(Math.PI * 0.5); // Tip along +Z
      arm.translate(0, 0.024, 0.16);
      const pos = arm.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const y = pos.getY(v);
        if (y < 0.01) pos.setY(v, 0.004); // Flat tube-foot underside
        else pos.setY(v, y * 0.62);
      }
      arm.computeVertexNormals();
      arm.rotateY(a);
      parts.push(prepPart(arm, k / 5, 1));
    }

    const geo = mergePreparedParts(parts);
    this.geometries.push(geo);

    const attrArr = new Float32Array(count * 4);
    this.seaStarAttr = new THREE.InstancedBufferAttribute(attrArr, 4);
    geo.setAttribute('aInstState', this.seaStarAttr);

    this.seaStarMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        attribute vec2 aPartData;
        attribute vec4 aInstState;
        uniform float uTime;
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        void main() {
          vPartData = aPartData;
          vInstState = aInstState;
          vec3 pos = position;

          float rDist = length(pos.xz);
          float armFlex = sin(uTime * 1.1 + aInstState.x + aPartData.x * 6.283) * 0.016 * smoothstep(0.10, 0.28, rDist);
          pos.y += armFlex;

          vLocalPos = pos;
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vWorldPos = worldPos.xyz;
          vNormalWorld = normalize((modelMatrix * instanceMatrix * vec4(normal, 0.0)).xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        ${GLSL_PERTURB_NORMAL}

        void main() {
          float pal = vInstState.y;
          vec3 baseCol = vec3(0.86, 0.24, 0.14); // Crimson Fromia
          vec3 knobCol = vec3(0.96, 0.66, 0.28);
          if (pal > 1.5) {
            baseCol = vec3(0.14, 0.44, 0.86); // Cobalt Linckia
            knobCol = vec3(0.55, 0.84, 0.96);
          } else if (pal > 0.5) {
            baseCol = vec3(0.82, 0.46, 0.14); // Chocolate-chip / Ochre
            knobCol = vec3(0.32, 0.16, 0.10);
          }

          float ossicle = sin(vLocalPos.x * 58.0) * cos(vLocalPos.z * 58.0);
          float spots = smoothstep(0.45, 0.85, ossicle);
          vec3 col = mix(baseCol, knobCol, spots * 0.68);

          vec3 N = chronosPerturbNormal(vWorldPos, normalize(vNormalWorld), ossicle * 0.65, 0.026);
          vec3 L = normalize(vec3(0.25, 0.94, 0.22));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float wrapDiff = max(0.0, (dot(N, L) + 0.45) / 1.45);
          float spec = pow(max(0.0, dot(N, normalize(L + V))), 18.0) * 0.16;

          gl_FragColor = vec4(col * (0.40 + 0.68 * wrapDiff) + vec3(spec), 1.0);
        }
      `,
    });
    this.materials.push(this.seaStarMat);

    this.seaStarMesh = new THREE.InstancedMesh(geo, this.seaStarMat, count);
    this.seaStarMesh.frustumCulled = false;

    const specs = [
      { common: 'Vermilion Biscuit Star', sci: 'Fromia milleporella', x: -6.1, z: 3.1, pal: 0 },
      { common: 'Indian Reef Star', sci: 'Fromia indica', x: 2.2, z: 1.9, pal: 0 },
      { common: 'Chocolate-Chip Sea Star', sci: 'Protoreaster nodosus', x: -3.0, z: 4.1, pal: 1 },
      { common: 'Ochre Reef Cushion Star', sci: 'Culcita novaeguineae', x: 10.6, z: 0.4, pal: 1 },
      { common: 'Blue Linckia Sea Star', sci: 'Linckia laevigata', x: -10.8, z: 1.6, pal: 2 },
      { common: 'Sapphire Reef Star', sci: 'Linckia multifora', x: 6.8, z: -0.2, pal: 2 },
    ];

    for (let i = 0; i < count; i++) {
      const sp = specs[i];
      const y = this.sampleSurfaceNormal(landscapeProjection, sp.x, sp.z, this._surfNorm);
      this.seaStars.push({
        id: `ORDER_SEASTAR_${i}`,
        commonName: sp.common,
        scientificName: sp.sci,
        x: sp.x,
        y,
        z: sp.z,
        heading: deterministicRand(110 + i * 4.1) * Math.PI * 2,
        speed: 0.032 + deterministicRand(120 + i * 2.7) * 0.018,
        scale: 0.95 + deterministicRand(130 + i * 3.1) * 0.35,
        phase: deterministicRand(140 + i * 7.3) * Math.PI * 2,
        paletteIndex: sp.pal,
        alertness: 0,
        energy: 92,
      });
      attrArr[i * 4 + 0] = this.seaStars[i].phase;
      attrArr[i * 4 + 1] = sp.pal;
      attrArr[i * 4 + 2] = 0;
      attrArr[i * 4 + 3] = 0;
    }
    this.seaStarAttr.needsUpdate = true;
    this.group.add(this.seaStarMesh);
  }

  // ---------------------------------------------------------------------------
  // 3. ORDER OPHIURIDA (Crevice Brittle Stars)
  // ---------------------------------------------------------------------------
  private initBrittleStars(landscapeProjection?: LandscapeProjection): void {
    const count = 4;
    const parts: THREE.BufferGeometry[] = [];

    // Central pentagonal oral disc
    const disc = new THREE.CylinderGeometry(0.085, 0.095, 0.035, 10);
    disc.translate(0, 0.02, 0);
    parts.push(prepPart(disc, 0, 0));

    // 5 long whip-like segmented arms radiating out
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const arm = new THREE.CylinderGeometry(0.005, 0.022, 0.56, 6, 10);
      arm.rotateX(Math.PI * 0.5); // Tip along +Z
      arm.translate(0, 0.018, 0.32);
      arm.rotateY(a);
      parts.push(prepPart(arm, a, 1)); // sideVal encodes arm azimuth!
    }

    const geo = mergePreparedParts(parts);
    this.geometries.push(geo);

    const attrArr = new Float32Array(count * 4);
    this.brittleStarAttr = new THREE.InstancedBufferAttribute(attrArr, 4);
    geo.setAttribute('aInstState', this.brittleStarAttr);

    this.brittleStarMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        attribute vec2 aPartData;
        attribute vec4 aInstState; // phase, palette, curl, 0
        uniform float uTime;
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        void main() {
          vPartData = aPartData;
          vInstState = aInstState;
          vec3 pos = position;

          if (aPartData.y > 0.5) {
            float rDist = length(pos.xz);
            float armT = clamp((rDist - 0.07) / 0.52, 0.0, 1.0);
            float a = aPartData.x;
            vec2 radial = vec2(sin(a), cos(a));
            vec2 tangent = vec2(cos(a), -sin(a));

            // Serpentine lateral sweep + upward suspension feeding reach + startle inward curl
            float sweep = sin(uTime * 2.6 + aInstState.x + a * 2.0 - armT * 5.2) * 0.095 * armT * (1.0 - aInstState.z * 0.75);
            float lift = (0.08 + 0.06 * sin(uTime * 1.7 + a)) * armT * armT * (1.0 - aInstState.z * 0.6);
            float curlPull = aInstState.z * armT * armT * 0.24;

            pos.xz += tangent * sweep - radial * curlPull;
            pos.y += lift + aInstState.z * 0.04 * armT;
          }

          vLocalPos = pos;
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vWorldPos = worldPos.xyz;
          vNormalWorld = normalize((modelMatrix * instanceMatrix * vec4(normal, 0.0)).xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        ${GLSL_PERTURB_NORMAL}

        void main() {
          float rDist = length(vLocalPos.xz);
          float bandWave = sin(rDist * 74.0);
          float band = step(0.0, bandWave);

          vec3 lightBand = vInstState.y > 0.5 ? vec3(0.88, 0.78, 0.58) : vec3(0.84, 0.22, 0.16);
          vec3 darkBand = vec3(0.14, 0.11, 0.10);
          vec3 col = mix(darkBand, lightBand, band * 0.85);
          if (vPartData.y < 0.5) {
            col = mix(darkBand, lightBand, 0.35);
          }

          vec3 N = chronosPerturbNormal(vWorldPos, normalize(vNormalWorld), bandWave * 0.55, 0.022);
          vec3 L = normalize(vec3(0.25, 0.94, 0.22));
          float wrapDiff = max(0.0, (dot(N, L) + 0.45) / 1.45);
          gl_FragColor = vec4(col * (0.38 + 0.68 * wrapDiff), 1.0);
        }
      `,
    });
    this.materials.push(this.brittleStarMat);

    this.brittleStarMesh = new THREE.InstancedMesh(geo, this.brittleStarMat, count);
    this.brittleStarMesh.frustumCulled = false;

    const specs = [
      { common: 'Banded Serpent Star', sci: 'Ophiolepis superba', x: -8.3, z: -1.4, pal: 1 },
      { common: 'Ruby Brittle Star', sci: 'Ophiothrix purpurea', x: 6.4, z: -2.5, pal: 0 },
      { common: 'Harlequin Serpent Star', sci: 'Ophiocoma scolopendrina', x: -0.9, z: -2.0, pal: 1 },
      { common: 'Scarlet Crevice Brittle', sci: 'Ophiomastix annulosa', x: 9.0, z: 0.4, pal: 0 },
    ];

    for (let i = 0; i < count; i++) {
      const sp = specs[i];
      const y = this.sampleSurfaceNormal(landscapeProjection, sp.x, sp.z, this._surfNorm);
      this.brittleStars.push({
        id: `ORDER_BRITTLESTAR_${i}`,
        commonName: sp.common,
        scientificName: sp.sci,
        x: sp.x,
        y,
        z: sp.z,
        rotY: deterministicRand(210 + i * 3.1) * Math.PI * 2,
        scale: 0.9 + deterministicRand(220 + i * 2.9) * 0.28,
        phase: deterministicRand(230 + i * 5.7) * Math.PI * 2,
        paletteIndex: sp.pal,
        curl: 0,
        alertness: 0,
        energy: 88,
      });
      attrArr[i * 4 + 0] = this.brittleStars[i].phase;
      attrArr[i * 4 + 1] = sp.pal;
      attrArr[i * 4 + 2] = 0;
      attrArr[i * 4 + 3] = 0;
    }
    this.brittleStarAttr.needsUpdate = true;
    this.group.add(this.brittleStarMesh);
  }

  // ---------------------------------------------------------------------------
  // 4. ORDER CARDIIDA (Giant Fluted Tridacna Reef Clams)
  // ---------------------------------------------------------------------------
  private initGiantClams(landscapeProjection?: LandscapeProjection): void {
    const count = 4;
    const parts: THREE.BufferGeometry[] = [];

    // Left & right fluted calcified valves hinged along Z axis at y = 0
    for (const side of [-1, 1]) {
      const valve = new THREE.SphereGeometry(0.28, 18, 12, 0, Math.PI);
      const vPos = valve.attributes.position;
      for (let i = 0; i < vPos.count; i++) {
        let x = vPos.getX(i);
        let y = vPos.getY(i);
        let z = vPos.getZ(i);
        // Sculpted radial shell flutes & fluted scutes
        const angle = Math.atan2(y, z);
        const r = Math.hypot(y, z);
        const flute = Math.sin(angle * 7.0) * 0.032 * smoothstepNum(0.08, 0.26, r);
        x = Math.abs(x) * 0.52 * side + side * flute * 0.8;
        y = (y + 0.26) * 0.85;
        z *= 1.35;
        vPos.setXYZ(i, x, y, z);
      }
      valve.computeVertexNormals();
      parts.push(prepPart(valve, side, 0)); // partTag = 0 -> calcareous valve

      // Fleshy scalloped velvet mantle lobe tucked inside each valve lip
      const mantle = new THREE.SphereGeometry(0.23, 16, 10, 0, Math.PI);
      const mPos = mantle.attributes.position;
      for (let i = 0; i < mPos.count; i++) {
        let x = mPos.getX(i);
        let y = mPos.getY(i);
        let z = mPos.getZ(i);
        const angle = Math.atan2(y, z);
        const r = Math.hypot(y, z);
        const ruffle = Math.sin(angle * 7.0) * 0.024 * smoothstepNum(0.05, 0.22, r);
        x = Math.abs(x) * 0.26 * side + side * (0.04 + ruffle);
        y = (y + 0.24) * 0.82;
        z *= 1.24;
        mPos.setXYZ(i, x, y, z);
      }
      mantle.computeVertexNormals();
      parts.push(prepPart(mantle, side, 1)); // partTag = 1 -> iridescent mantle
    }

    const geo = mergePreparedParts(parts);
    this.geometries.push(geo);

    const attrArr = new Float32Array(count * 4);
    this.giantClamAttr = new THREE.InstancedBufferAttribute(attrArr, 4);
    geo.setAttribute('aInstState', this.giantClamAttr);

    this.giantClamMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec2 aPartData; // x: side (-1/+1), y: partTag (0=shell, 1=mantle)
        attribute vec4 aInstState; // phase, palette, openness, nightGlow
        uniform float uTime;
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        void main() {
          vPartData = aPartData;
          vInstState = aInstState;
          vec3 pos = position;
          vec3 nrm = normal;

          // Hinge rotation around local Z-axis proportional to openness
          float openAngle = aPartData.x * (0.08 + aInstState.z * 0.44);
          if (aPartData.y > 0.5) {
            // Mantle spreads gently over upper valve lip when fully open
            openAngle *= 0.82;
            float topMask = smoothstep(0.14, 0.42, pos.y);
            pos.x += aPartData.x * topMask * aInstState.z * (0.05 + 0.012 * sin(uTime * 1.4 + pos.z * 14.0));
          }

          float c = cos(openAngle);
          float s = sin(openAngle);
          pos.xy = vec2(pos.x * c - pos.y * s, pos.x * s + pos.y * c);
          nrm.xy = vec2(nrm.x * c - nrm.y * s, nrm.x * s + nrm.y * c);

          vLocalPos = pos;
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vWorldPos = worldPos.xyz;
          vNormalWorld = normalize((modelMatrix * instanceMatrix * vec4(nrm, 0.0)).xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        ${GLSL_PERTURB_NORMAL}

        void main() {
          vec3 N0 = normalize(vNormalWorld);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(vec3(0.25, 0.94, 0.22));

          if (vPartData.y < 0.5) {
            // Calcareous fluted aragonite shell with coralline algae crust
            float growthLines = sin(vLocalPos.y * 46.0 + abs(vLocalPos.z) * 18.0);
            vec3 limestone = vec3(0.80, 0.77, 0.70);
            vec3 algaeTint = vec3(0.42, 0.46, 0.38);
            vec3 col = mix(limestone, algaeTint, smoothstep(0.02, 0.26, vLocalPos.y) * 0.35 + growthLines * 0.08);
            vec3 N = chronosPerturbNormal(vWorldPos, N0, growthLines * 0.6, 0.025);
            float diff = max(0.0, (dot(N, L) + 0.45) / 1.45);
            gl_FragColor = vec4(col * (0.38 + 0.66 * diff), 1.0);
          } else {
            // Iridescent velvety Tridacna mantle (cobalt / emerald / turquoise ocelli)
            float pal = vInstState.y;
            vec3 mantleBase = pal > 1.5
              ? vec3(0.08, 0.54, 0.52)
              : pal > 0.5
                ? vec3(0.14, 0.26, 0.78)
                : vec3(0.08, 0.22, 0.64);
            vec3 iridHue = pal > 1.5
              ? vec3(0.22, 0.96, 0.68)
              : vec3(0.20, 0.88, 1.0);

            float spots = smoothstep(0.25, 0.78, sin(vLocalPos.z * 32.0) * cos(vLocalPos.y * 26.0));
            float velveBump = sin(vLocalPos.z * 52.0 + vLocalPos.y * 38.0) * 0.4;
            vec3 N = chronosPerturbNormal(vWorldPos, N0, velveBump, 0.016);
            float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.2);
            vec3 col = mix(mantleBase, iridHue, spots * 0.55 + fresnel * 0.65);

            float diff = max(0.0, (dot(N, L) + 0.55) / 1.55);
            vec3 lit = col * (0.42 + 0.62 * diff) + iridHue * (fresnel * 0.32 + vInstState.w * 0.34);
            gl_FragColor = vec4(lit, 1.0);
          }
        }
      `,
    });
    this.materials.push(this.giantClamMat);

    this.giantClamMesh = new THREE.InstancedMesh(geo, this.giantClamMat, count);
    this.giantClamMesh.frustumCulled = false;

    const specs = [
      { common: 'Electric Blue Crocea Clam', sci: 'Tridacna crocea', x: -4.4, z: -0.4, pal: 0 },
      { common: 'Maxima Reef Giant Clam', sci: 'Tridacna maxima', x: 3.4, z: 1.1, pal: 1 },
      { common: 'Emerald Fluted Clam', sci: 'Tridacna squamosa', x: -1.1, z: 0.9, pal: 2 },
      { common: 'Azure Boring Clam', sci: 'Tridacna crocea', x: 8.1, z: -2.4, pal: 0 },
    ];

    for (let i = 0; i < count; i++) {
      const sp = specs[i];
      const y = this.sampleSurfaceNormal(landscapeProjection, sp.x, sp.z, this._surfNorm) - 0.04;
      this.giantClams.push({
        id: `ORDER_CLAM_${i}`,
        commonName: sp.common,
        scientificName: sp.sci,
        x: sp.x,
        y,
        z: sp.z,
        rotY: -0.35 + deterministicRand(310 + i * 2.3) * 0.7,
        scale: 0.95 + deterministicRand(320 + i * 1.9) * 0.25,
        phase: deterministicRand(330 + i * 4.1) * Math.PI * 2,
        paletteIndex: sp.pal,
        openness: 0.9,
        alertness: 0,
        energy: 95,
      });
      attrArr[i * 4 + 0] = this.giantClams[i].phase;
      attrArr[i * 4 + 1] = sp.pal;
      attrArr[i * 4 + 2] = 0.9;
      attrArr[i * 4 + 3] = 0.2;
    }
    this.giantClamAttr.needsUpdate = true;
    this.group.add(this.giantClamMesh);
  }

  // ---------------------------------------------------------------------------
  // 5. ORDER SYNGNATHIFORMES (Anchored Pygmy Reef Seahorses)
  // ---------------------------------------------------------------------------
  private initSeahorses(
    landscapeProjection?: LandscapeProjection,
    anchorHints?: OrderAnchorHint[]
  ): void {
    const count = 6;
    const parts: THREE.BufferGeometry[] = [];

    // Sculpted S-curve spinal body (curled prehensile tail -> curved abdomen -> arched neck)
    const spineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.22, -0.05), // Curled tail tip
      new THREE.Vector3(0, -0.25, 0.03),
      new THREE.Vector3(0, -0.18, 0.05),
      new THREE.Vector3(0, -0.06, -0.01),
      new THREE.Vector3(0, 0.06, 0.04),  // Belly pouch
      new THREE.Vector3(0, 0.17, -0.01), // Arched nape
      new THREE.Vector3(0, 0.24, 0.03),  // Coronet base
    ]);
    const bodyTube = new THREE.TubeGeometry(spineCurve, 22, 0.042, 9, false);
    const tPos = bodyTube.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const x = tPos.getX(i);
      const y = tPos.getY(i);
      const z = tPos.getZ(i);
      // Taper down along prehensile tail and thicken belly slightly
      const hNorm = (y + 0.26) / 0.50;
      const profileScale = hNorm < 0.35
        ? 0.24 + (hNorm / 0.35) * 0.65
        : hNorm < 0.68
          ? 1.15 - Math.abs(hNorm - 0.55) * 1.4
          : 0.72;
      tPos.setXYZ(i, x * profileScale * 0.85, y, z * (0.95 + profileScale * 0.15));
    }
    bodyTube.computeVertexNormals();
    parts.push(prepPart(bodyTube, 0, 0));

    // Equine head & tubular snout
    const head = new THREE.SphereGeometry(0.048, 10, 8);
    head.scale(0.8, 0.9, 1.15);
    head.translate(0, 0.245, 0.05);
    parts.push(prepPart(head, 0, 0));

    const snout = new THREE.CylinderGeometry(0.012, 0.022, 0.115, 7);
    snout.rotateX(Math.PI * 0.44);
    snout.translate(0, 0.232, 0.125);
    parts.push(prepPart(snout, 0, 0));

    // Coronet crown spike
    const coronet = new THREE.ConeGeometry(0.024, 0.048, 6);
    coronet.rotateX(-0.25);
    coronet.translate(0, 0.295, 0.025);
    parts.push(prepPart(coronet, 0, 0));

    // Delicate fluttering dorsal fin fan (partTag = 1)
    const dorsalFin = new THREE.PlaneGeometry(0.075, 0.11, 2, 4);
    dorsalFin.rotateY(Math.PI * 0.5);
    dorsalFin.translate(0, 0.06, -0.042);
    parts.push(prepPart(dorsalFin, 0, 1));

    const geo = mergePreparedParts(parts);
    this.geometries.push(geo);

    const attrArr = new Float32Array(count * 4);
    this.seahorseAttr = new THREE.InstancedBufferAttribute(attrArr, 4);
    geo.setAttribute('aInstState', this.seahorseAttr);

    this.seahorseMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec2 aPartData;
        attribute vec4 aInstState; // phase, palette, tuck, 0
        uniform float uTime;
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        void main() {
          vPartData = aPartData;
          vInstState = aInstState;
          vec3 pos = position;

          if (aPartData.y > 0.5) {
            // High-frequency ~20 Hz dorsal fin ribbon ripple
            float finOut = smoothstep(-0.01, -0.078, pos.z);
            pos.x += sin(uTime * 24.0 + aInstState.x + pos.y * 42.0) * 0.022 * finOut;
          } else {
            // Subtle head tuck when startled + gentle tail curl
            float headMask = smoothstep(0.14, 0.28, pos.y);
            pos.z -= aInstState.z * 0.035 * headMask;
            pos.y -= aInstState.z * 0.025 * headMask;
          }

          vLocalPos = pos;
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vWorldPos = worldPos.xyz;
          vNormalWorld = normalize((modelMatrix * instanceMatrix * vec4(normal, 0.0)).xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        ${GLSL_PERTURB_NORMAL}

        void main() {
          float pal = vInstState.y;
          vec3 col = pal > 1.5
            ? vec3(0.94, 0.36, 0.48) // Pink Pygmy Bargibanti
            : pal > 0.5
              ? vec3(0.95, 0.68, 0.18) // Golden Yellow Lined
              : vec3(0.76, 0.52, 0.28); // Amber Spiny Seahorse

          float rings = sin(vLocalPos.y * 62.0);
          float spots = smoothstep(0.45, 0.85, sin(vLocalPos.y * 44.0) * cos(vLocalPos.z * 48.0));
          col = mix(col, vec3(0.98, 0.92, 0.72), spots * 0.35);

          if (vPartData.y > 0.5) {
            col = mix(col, vec3(0.92, 0.96, 1.0), 0.52);
          }

          vec3 N = chronosPerturbNormal(vWorldPos, normalize(vNormalWorld), rings * 0.55, 0.020);
          vec3 L = normalize(vec3(0.25, 0.94, 0.22));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float wrapDiff = max(0.0, (dot(N, L) + 0.5) / 1.5);
          float spec = pow(max(0.0, dot(N, normalize(L + V))), 24.0) * 0.22;
          gl_FragColor = vec4(col * (0.42 + 0.66 * wrapDiff) + vec3(spec), 1.0);
        }
      `,
    });
    this.materials.push(this.seahorseMat);

    this.seahorseMesh = new THREE.InstancedMesh(geo, this.seahorseMat, count);
    this.seahorseMesh.frustumCulled = false;

    const fallbackAnchors: OrderAnchorHint[] = [
      { x: -10.4, z: 0.8 },
      { x: -5.2, z: -2.2 },
      { x: -2.5, z: 2.1 },
      { x: 4.1, z: 1.8 },
      { x: 8.8, z: -0.9 },
      { x: 10.9, z: 2.2 },
    ];
    const specs = [
      { common: 'Golden Reef Seahorse', sci: 'Hippocampus kuda', pal: 1 },
      { common: 'Pygmy Coral Seahorse', sci: 'Hippocampus bargibanti', pal: 2 },
      { common: 'Thorny Estuary Seahorse', sci: 'Hippocampus histrix', pal: 0 },
      { common: 'Saffron Kelp Seahorse', sci: 'Hippocampus reidi', pal: 1 },
      { common: 'Roseate Gorgonian Seahorse', sci: 'Hippocampus denise', pal: 2 },
      { common: 'Lined Amber Seahorse', sci: 'Hippocampus erectus', pal: 0 },
    ];

    for (let i = 0; i < count; i++) {
      const hint = anchorHints && anchorHints[i] ? anchorHints[i] : fallbackAnchors[i];
      const ax = THREE.MathUtils.clamp(hint.x + (deterministicRand(400 + i) - 0.5) * 0.5, -12.6, 12.6);
      const az = THREE.MathUtils.clamp(hint.z + (deterministicRand(410 + i) - 0.5) * 0.5, -4.8, 4.8);
      const groundY = this.sampleSurfaceNormal(landscapeProjection, ax, az, this._surfNorm);
      const y = groundY + 0.95 + deterministicRand(420 + i) * 0.85;
      const sp = specs[i];
      this.seahorses.push({
        id: `ORDER_SEAHORSE_${i}`,
        commonName: sp.common,
        scientificName: sp.sci,
        anchorX: ax,
        anchorZ: az,
        x: ax,
        y,
        z: az,
        rotY: deterministicRand(430 + i) * Math.PI * 2,
        scale: 0.92 + deterministicRand(440 + i) * 0.28,
        phase: deterministicRand(450 + i) * Math.PI * 2,
        paletteIndex: sp.pal,
        tuck: 0,
        alertness: 0,
        energy: 90,
      });
      attrArr[i * 4 + 0] = this.seahorses[i].phase;
      attrArr[i * 4 + 1] = sp.pal;
      attrArr[i * 4 + 2] = 0;
      attrArr[i * 4 + 3] = 0;
    }
    this.seahorseAttr.needsUpdate = true;
    this.group.add(this.seahorseMesh);
  }

  // ---------------------------------------------------------------------------
  // 6. ORDER SEPIIDA (Hovering Dwarf Reef Cuttlefish)
  // ---------------------------------------------------------------------------
  private initCuttlefish(landscapeProjection?: LandscapeProjection): void {
    const count = 3;
    const parts: THREE.BufferGeometry[] = [];

    // Streamlined oval mantle body (flattened ventrally, arched dorsally)
    const mantle = new THREE.SphereGeometry(0.17, 18, 14);
    const mPos = mantle.attributes.position;
    for (let i = 0; i < mPos.count; i++) {
      let x = mPos.getX(i);
      let y = mPos.getY(i);
      let z = mPos.getZ(i);
      z *= 1.85; // Tapered oval cuttlebone mantle along Z
      const taperBack = smoothstepNum(0.32, -0.32, z);
      x *= 0.92 - taperBack * 0.35;
      y = y > 0 ? y * 0.62 : y * 0.36;
      mPos.setXYZ(i, x, y, z - 0.04);
    }
    mantle.computeVertexNormals();
    parts.push(prepPart(mantle, 0, 0));

    // Undulating continuous lateral fin skirt along both flanks (partTag = 1)
    for (const side of [-1, 1]) {
      const skirt = new THREE.PlaneGeometry(0.11, 0.48, 3, 14);
      skirt.rotateX(-Math.PI * 0.5);
      skirt.translate(side * 0.165, -0.005, -0.07);
      parts.push(prepPart(skirt, side, 1));
    }

    // Anterior head & cone of 8 short arms (+Z forward)
    const head = new THREE.SphereGeometry(0.105, 12, 10);
    head.scale(1.05, 0.72, 1.0);
    head.translate(0, -0.005, 0.23);
    parts.push(prepPart(head, 0, 0));

    for (let k = 0; k < 6; k++) {
      const a = ((k / 6) - 0.5) * Math.PI * 1.4;
      const arm = new THREE.ConeGeometry(0.024, 0.16, 6);
      arm.rotateX(Math.PI * 0.5);
      arm.translate(Math.sin(a) * 0.045, Math.cos(a) * 0.028 - 0.012, 0.34);
      parts.push(prepPart(arm, 0, 2));
    }

    const geo = mergePreparedParts(parts);
    this.geometries.push(geo);

    const attrArr = new Float32Array(count * 4);
    this.cuttlefishAttr = new THREE.InstancedBufferAttribute(attrArr, 4);
    geo.setAttribute('aInstState', this.cuttlefishAttr);

    this.cuttlefishMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uNightGlow: { value: 0.2 },
      },
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec2 aPartData;
        attribute vec4 aInstState; // phase, palette, alertness, speed
        uniform float uTime;
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        void main() {
          vPartData = aPartData;
          vInstState = aInstState;
          vec3 pos = position;

          if (aPartData.y > 0.5 && aPartData.y < 1.5) {
            // Traveling lateral fin-skirt wave along Z
            float outer = smoothstep(0.11, 0.22, abs(pos.x));
            float waveFreq = 7.5 + aInstState.w * 5.0;
            pos.y += sin(pos.z * 18.0 - uTime * waveFreq + aInstState.x) * 0.032 * outer;
          } else if (aPartData.y > 1.5) {
            // Gentle arm posture flare when alert
            float tip = smoothstep(0.26, 0.42, pos.z);
            pos.xy *= (1.0 + aInstState.z * 0.45 * tip);
          }

          vLocalPos = pos;
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vWorldPos = worldPos.xyz;
          vNormalWorld = normalize((modelMatrix * instanceMatrix * vec4(normal, 0.0)).xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uNightGlow;
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        ${GLSL_PERTURB_NORMAL}

        void main() {
          // Animated traveling chromatophore passing-cloud color bands
          float cloudPhase = vLocalPos.z * 11.0 - uTime * (3.6 + vInstState.z * 6.0) + vInstState.x;
          float bandWave = sin(cloudPhase + sin(vLocalPos.x * 16.0) * 0.8) * 0.5 + 0.5;
          float zebra = smoothstep(0.28, 0.72, bandWave);

          vec3 darkBase = vInstState.y > 0.5 ? vec3(0.24, 0.14, 0.34) : vec3(0.28, 0.20, 0.14);
          vec3 goldWave = vInstState.y > 0.5 ? vec3(0.98, 0.46, 0.78) : vec3(0.95, 0.76, 0.36);
          vec3 electricRim = vec3(0.20, 0.92, 0.98);

          vec3 col = mix(darkBase, goldWave, zebra * (0.65 + vInstState.z * 0.35));
          if (vPartData.y > 0.5 && vPartData.y < 1.5) {
            // Luminous pulsing margin on undulating fin skirt
            float edge = smoothstep(0.13, 0.21, abs(vLocalPos.x));
            col = mix(col, electricRim, edge * (0.45 + 0.35 * zebra));
          }

          float papilla = sin(vLocalPos.x * 46.0) * cos(vLocalPos.z * 46.0) * 0.38;
          vec3 N = chronosPerturbNormal(vWorldPos, normalize(vNormalWorld), papilla, 0.018);
          vec3 L = normalize(vec3(0.25, 0.94, 0.22));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float wrapDiff = max(0.0, (dot(N, L) + 0.5) / 1.5);
          float spec = pow(max(0.0, dot(N, normalize(L + V))), 28.0) * 0.26;

          vec3 lit = col * (0.42 + 0.66 * wrapDiff) + vec3(spec);
          lit += electricRim * (zebra * 0.12 + uNightGlow * 0.18);
          gl_FragColor = vec4(lit, 1.0);
        }
      `,
    });
    this.materials.push(this.cuttlefishMat);

    this.cuttlefishMesh = new THREE.InstancedMesh(geo, this.cuttlefishMat, count);
    this.cuttlefishMesh.frustumCulled = false;

    const specs = [
      { common: 'Flamboyant Dwarf Cuttlefish', sci: 'Metasepia pfefferi', x: -3.6, z: 1.4, pal: 1 },
      { common: 'Stumpy-Spined Cuttlefish', sci: 'Sepia bandensis', x: 4.2, z: -0.6, pal: 0 },
      { common: 'Broadclub Dwarf Cuttlefish', sci: 'Sepia latimanus', x: -0.4, z: -1.8, pal: 0 },
    ];

    for (let i = 0; i < count; i++) {
      const sp = specs[i];
      const groundY = this.sampleSurfaceNormal(landscapeProjection, sp.x, sp.z, this._surfNorm);
      const hover = 1.15 + i * 0.32;
      const heading = deterministicRand(510 + i * 4.7) * Math.PI * 2;
      this.cuttlefish.push({
        id: `ORDER_CUTTLEFISH_${i}`,
        commonName: sp.common,
        scientificName: sp.sci,
        x: sp.x,
        y: groundY + hover,
        z: sp.z,
        vx: Math.sin(heading) * 0.35,
        vy: 0,
        vz: Math.cos(heading) * 0.35,
        dirX: Math.sin(heading),
        dirY: 0,
        dirZ: Math.cos(heading),
        hoverClearance: hover,
        scale: 0.92 + deterministicRand(520 + i) * 0.22,
        phase: deterministicRand(530 + i * 6.3) * Math.PI * 2,
        paletteIndex: sp.pal,
        alertness: 0,
        dartCooldown: 0,
        energy: 89,
      });
      attrArr[i * 4 + 0] = this.cuttlefish[i].phase;
      attrArr[i * 4 + 1] = sp.pal;
      attrArr[i * 4 + 2] = 0;
      attrArr[i * 4 + 3] = 0.35;
    }
    this.cuttlefishAttr.needsUpdate = true;
    this.group.add(this.cuttlefishMesh);
  }

  // ---------------------------------------------------------------------------
  // 7. ORDER COMATULIDA (Suspension-Feeding Feather Stars / Crinoids)
  // ---------------------------------------------------------------------------
  private initFeatherStars(landscapeProjection?: LandscapeProjection): void {
    const count = 6;
    const parts: THREE.BufferGeometry[] = [];

    // Basal grasping cirri calyx pedestal
    const calyx = new THREE.CylinderGeometry(0.055, 0.085, 0.075, 10);
    calyx.translate(0, 0.036, 0);
    parts.push(prepPart(calyx, 0, 0));

    // 10 radiating curved pinnate feather arms
    const armCount = 10;
    for (let k = 0; k < armCount; k++) {
      const a = (k / armCount) * Math.PI * 2;
      const frond = new THREE.PlaneGeometry(0.085, 0.44, 2, 10);
      const fPos = frond.attributes.position;
      for (let v = 0; v < fPos.count; v++) {
        const lx = fPos.getX(v);
        const ly = fPos.getY(v) + 0.22; // 0..0.44
        const hT = ly / 0.44;
        // Taper tip and curve gracefully outward like an open crinoid chalice
        const widthProfile = Math.sin(Math.min(1, hT * 1.05) * Math.PI) * 1.15;
        const outward = Math.pow(hT, 1.35) * 0.20;
        fPos.setXYZ(v, lx * widthProfile, ly * 0.88 + 0.05, outward);
      }
      frond.computeVertexNormals();
      frond.rotateY(a);
      parts.push(prepPart(frond, a, 1));
    }

    const geo = mergePreparedParts(parts);
    this.geometries.push(geo);

    const attrArr = new Float32Array(count * 4);
    this.featherStarAttr = new THREE.InstancedBufferAttribute(attrArr, 4);
    geo.setAttribute('aInstState', this.featherStarAttr);

    this.featherStarMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      side: THREE.DoubleSide,
      vertexShader: `
        attribute vec2 aPartData;
        attribute vec4 aInstState; // phase, palette, curl, flowMag
        uniform float uTime;
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        void main() {
          vPartData = aPartData;
          vInstState = aInstState;
          vec3 pos = position;

          if (aPartData.y > 0.5) {
            float rDist = length(pos.xz);
            float hT = clamp((pos.y - 0.05) / 0.39, 0.0, 1.0);
            vec2 radial = rDist > 1e-4 ? pos.xz / rDist : vec2(sin(aPartData.x), cos(aPartData.x));

            // Protective inward arm curl + fluid current pinnule feathering
            float curlPull = aInstState.z * hT * hT * 0.19;
            float swayAmp = (0.024 + aInstState.w * 0.032) * (1.0 - aInstState.z * 0.8);
            float sway = sin(uTime * 2.2 + aInstState.x + aPartData.x - hT * 3.2) * swayAmp * hT;
            pos.xz += radial * (sway - curlPull);
            pos.y += aInstState.z * hT * 0.04;
          }

          vLocalPos = pos;
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vWorldPos = worldPos.xyz;
          vNormalWorld = normalize((modelMatrix * instanceMatrix * vec4(normal, 0.0)).xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        ${GLSL_PERTURB_NORMAL}

        void main() {
          float pal = vInstState.y;
          vec3 baseCol = vec3(0.76, 0.14, 0.22); // Crimson Gold Crinoid
          vec3 tipCol = vec3(0.98, 0.80, 0.24);
          if (pal > 1.5) {
            baseCol = vec3(0.16, 0.14, 0.22); // Obsidian Amber Feather Star
            tipCol = vec3(0.96, 0.58, 0.18);
          } else if (pal > 0.5) {
            baseCol = vec3(0.42, 0.18, 0.72); // Violet Pearl Crinoid
            tipCol = vec3(0.92, 0.88, 0.98);
          }

          float pinnuleWave = sin(length(vLocalPos.xz) * 110.0 + vLocalPos.y * 85.0);
          float hT = clamp(vLocalPos.y / 0.42, 0.0, 1.0);
          vec3 col = mix(baseCol, tipCol, hT * 0.75 + (pinnuleWave * 0.5 + 0.5) * 0.18);

          vec3 N = chronosPerturbNormal(vWorldPos, normalize(vNormalWorld), pinnuleWave * 0.55, 0.024);
          vec3 L = normalize(vec3(0.25, 0.94, 0.22));
          float wrapDiff = max(0.0, (dot(N, L) + 0.5) / 1.5);
          gl_FragColor = vec4(col * (0.40 + 0.66 * wrapDiff), 1.0);
        }
      `,
    });
    this.materials.push(this.featherStarMat);

    this.featherStarMesh = new THREE.InstancedMesh(geo, this.featherStarMat, count);
    this.featherStarMesh.frustumCulled = false;

    const specs = [
      { common: 'Noble Crimson Feather Star', sci: 'Himerometra robustipinna', x: -6.9, z: -0.9, pal: 0 },
      { common: 'Royal Violet Crinoid', sci: 'Comanthus bennetti', x: 5.2, z: -1.6, pal: 1 },
      { common: 'Obsidian Amber Feather Star', sci: 'Oxycomanthus bennetti', x: -9.8, z: -2.4, pal: 2 },
      { common: 'Sunburst Reef Crinoid', sci: 'Stephanometra indica', x: 1.5, z: -1.4, pal: 0 },
      { common: 'Twilight Lilac Feather Star', sci: 'Lamprometra palmata', x: 7.4, z: 0.9, pal: 1 },
      { common: 'Gilded Basin Crinoid', sci: 'Cenometra bella', x: -3.2, z: -2.6, pal: 2 },
    ];

    for (let i = 0; i < count; i++) {
      const sp = specs[i];
      const y = this.sampleSurfaceNormal(landscapeProjection, sp.x, sp.z, this._surfNorm) - 0.02;
      this.featherStars.push({
        id: `ORDER_FEATHERSTAR_${i}`,
        commonName: sp.common,
        scientificName: sp.sci,
        x: sp.x,
        y,
        z: sp.z,
        rotY: deterministicRand(610 + i * 2.1) * Math.PI * 2,
        scale: 0.92 + deterministicRand(620 + i * 3.7) * 0.28,
        phase: deterministicRand(630 + i * 5.3) * Math.PI * 2,
        paletteIndex: sp.pal,
        curl: 0.1,
        alertness: 0,
        energy: 91,
      });
      attrArr[i * 4 + 0] = this.featherStars[i].phase;
      attrArr[i * 4 + 1] = sp.pal;
      attrArr[i * 4 + 2] = 0.1;
      attrArr[i * 4 + 3] = 0.2;
    }
    this.featherStarAttr.needsUpdate = true;
    this.group.add(this.featherStarMesh);
  }

  // ---------------------------------------------------------------------------
  // 8. ORDER SALPIDA (Pelagic Translucent Salp Chains)
  // ---------------------------------------------------------------------------
  private initSalpChains(): void {
    const chainCount = 3;
    const totalZooids = chainCount * this.salpZooidsPerChain;
    const parts: THREE.BufferGeometry[] = [];

    // Barrel-shaped crystalline gelatinous tunicate body aligned along +Z
    const barrel = new THREE.CylinderGeometry(0.048, 0.056, 0.22, 10, 4, true);
    barrel.rotateX(Math.PI * 0.5);
    parts.push(prepPart(barrel, 0, 0)); // part 0 = translucent test barrel

    // Inner dense glowing visceral nucleus core
    const nucleus = new THREE.SphereGeometry(0.026, 8, 8);
    nucleus.translate(0, -0.012, -0.025);
    parts.push(prepPart(nucleus, 0, 1)); // part 1 = visceral nucleus

    const geo = mergePreparedParts(parts);
    this.geometries.push(geo);

    const attrArr = new Float32Array(totalZooids * 4);
    this.salpAttr = new THREE.InstancedBufferAttribute(attrArr, 4);
    geo.setAttribute('aInstState', this.salpAttr);

    this.salpMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uNightGlow: { value: 0.25 },
      },
      vertexShader: `
        attribute vec2 aPartData;
        attribute vec4 aInstState; // temporalAlpha, phase, hueOffset, segNorm
        uniform float uTime;
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vNormalDir;

        void main() {
          vPartData = aPartData;
          vInstState = aInstState;
          vec3 pos = position;

          // Rhythmic peristaltic jet-pumping contraction along muscle bands
          float pulse = sin(uTime * 2.8 + aInstState.y - aInstState.w * 4.5);
          if (aPartData.y < 0.5) {
            pos.xy *= (1.0 + pulse * 0.12);
          }

          vLocalPos = pos;
          vNormalDir = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uNightGlow;
        varying vec2 vPartData;
        varying vec4 vInstState;
        varying vec3 vLocalPos;
        varying vec3 vNormalDir;

        void main() {
          float alpha = vInstState.x;
          if (alpha <= 0.02) discard;

          if (vPartData.y > 0.5) {
            // Warm bioluminescent golden-amber visceral nucleus
            vec3 nucCol = mix(vec3(1.0, 0.55, 0.18), vec3(0.95, 0.85, 0.35), vInstState.z);
            gl_FragColor = vec4(nucCol * (0.95 + uNightGlow * 0.65), alpha * 0.92);
            return;
          }

          // Crystalline muscle band rings & fresnel rim shimmer
          float bands = pow(max(0.0, cos(vLocalPos.z * 58.0)), 6.0);
          float fresnel = pow(1.0 - abs(vNormalDir.z), 2.0);
          vec3 shellTint = mix(vec3(0.24, 0.78, 0.98), vec3(0.64, 0.42, 0.98), vInstState.z);
          vec3 col = shellTint * (fresnel * 0.65 + bands * 0.75) * (0.85 + uNightGlow * 0.55);
          float outAlpha = clamp((fresnel * 0.32 + bands * 0.46) * alpha, 0.0, 0.86);
          gl_FragColor = vec4(col, outAlpha);
        }
      `,
    });
    this.materials.push(this.salpMat);

    this.salpMesh = new THREE.InstancedMesh(geo, this.salpMat, totalZooids);
    this.salpMesh.frustumCulled = false;

    const specs = [
      { common: 'Twin-Sailed Salp Chain', sci: 'Thetys vagina', x: -4.8, y: 2.2, z: -0.8, w: 35 },
      { common: 'Lantern Tunicate Ribbon', sci: 'Pyrosoma atlanticum', x: 3.8, y: 1.4, z: 1.2, w: 55 },
      { common: 'Crystalline Salp Garland', sci: 'Salpa maxima', x: 0.2, y: 3.1, z: -2.0, w: 72 },
    ];

    for (let c = 0; c < chainCount; c++) {
      const sp = specs[c];
      const ang = deterministicRand(710 + c * 4.3) * Math.PI * 2;
      const vx = Math.cos(ang) * 0.28;
      const vy = 0.04;
      const vz = Math.sin(ang) * 0.22;
      const len = Math.hypot(vx, vy, vz) || 1;
      this.salpChains.push({
        id: `ORDER_SALP_${c}`,
        commonName: sp.common,
        scientificName: sp.sci,
        x: sp.x,
        y: sp.y,
        z: sp.z,
        w: sp.w,
        vx,
        vy,
        vz,
        dirX: vx / len,
        dirY: vy / len,
        dirZ: vz / len,
        scale: 0.95 + c * 0.08,
        phase: deterministicRand(720 + c * 6.1) * Math.PI * 2,
        hueOffset: deterministicRand(730 + c * 3.7),
        temporalAlpha: 1.0,
        energy: 90,
      });
    }
    this.group.add(this.salpMesh);
  }

  // ---------------------------------------------------------------------------
  // FRAME UPDATE (Zero Heap Allocations)
  // ---------------------------------------------------------------------------
  public update(
    dt: number,
    elapsedTime: number,
    boidSim: BoidSimulation4D,
    landscapeProjection?: LandscapeProjection,
    flowVec?: { x: number; y: number; z: number },
    nightGlow: number = 0.25,
    camera?: THREE.Camera
  ): void {
    // Distant aquarium views need less CPU-side transform/terrain work. Keep
    // shader clocks live every frame; only defer CPU instance updates to 30 Hz.
    const cameraDistanceSq = camera
      ? camera.position.x * camera.position.x + camera.position.y * camera.position.y + camera.position.z * camera.position.z
      : 0;
    const useDistantLod = !!camera && cameraDistanceSq > this.visualLodDistanceSq;
    const frameDt = Math.min(0.05, Math.max(0.0, dt));
    this.visualLodAccumulator += frameDt;
    for (let i = 0; i < this.materials.length; i++) {
      const material = this.materials[i];
      if (material instanceof THREE.ShaderMaterial) {
        const uniforms = material.uniforms;
        if (uniforms.uTime) uniforms.uTime.value = elapsedTime;
        if (uniforms.uNightGlow) uniforms.uNightGlow.value = nightGlow;
      }
    }
    if (useDistantLod && this.visualLodAccumulator < this.visualLodInterval) return;
    const clampedDt = Math.min(0.05, this.visualLodAccumulator);
    this.visualLodAccumulator = 0;
    const dummy = this.dummy;
    const dist = boidSim.disturbance;
    const macros = boidSim.macroBoidsCache;
    const vortices = boidSim.fluidVortices;
    const fx = flowVec?.x ?? 0.15;
    const fy = flowVec?.y ?? 0.0;
    const fz = flowVec?.z ?? 0.05;
    const flowMag = Math.min(1.5, Math.hypot(fx, fy, fz));

    const isStartledAt = (x: number, y: number, z: number, radiusSq: number): boolean => {
      if (dist) {
        const d2 = (x - dist.x) ** 2 + (y - dist.y) ** 2 + (z - dist.z) ** 2;
        if (d2 < radiusSq) return true;
      }
      for (let m = 0; m < macros.length; m++) {
        const macro = macros[m];
        const d2 = (x - macro.x) ** 2 + (y - macro.y) ** 2 + (z - macro.z) ** 2;
        if (d2 < radiusSq) return true;
      }
      for (let vp = 0; vp < vortices.length; vp++) {
        const vor = vortices[vp];
        if (vor.age >= vor.maxAge) continue;
        const d2 = (x - vor.x) ** 2 + (y - vor.y) ** 2 + (z - vor.z) ** 2;
        if (d2 < vor.radius * vor.radius) return true;
      }
      return false;
    };

    // 1. Update Nudibranchs (Creep gently along terrain normals)
    this.nudibranchMat.uniforms.uTime.value = elapsedTime;
    this.nudibranchMat.uniforms.uNightGlow.value = nightGlow;
    const nudiArr = this.nudibranchAttr.array as Float32Array;
    for (let i = 0; i < this.nudibranchs.length; i++) {
      const nb = this.nudibranchs[i];
      const startled = isStartledAt(nb.x, nb.y, nb.z, 4.5);
      nb.alertness += ((startled ? 1 : 0) - nb.alertness) * Math.min(1, clampedDt * 4.0);

      nb.heading += Math.sin(elapsedTime * 0.45 + nb.phase) * 0.25 * clampedDt;
      const moveSpd = nb.speed * (1.0 - nb.alertness * 0.45);
      nb.x += Math.sin(nb.heading) * moveSpd * clampedDt;
      nb.z += Math.cos(nb.heading) * moveSpd * clampedDt;

      if (nb.x < -12.4 || nb.x > 12.4) {
        nb.x = THREE.MathUtils.clamp(nb.x, -12.4, 12.4);
        nb.heading = -nb.heading;
      }
      if (nb.z < -4.8 || nb.z > 4.8) {
        nb.z = THREE.MathUtils.clamp(nb.z, -4.8, 4.8);
        nb.heading = Math.PI - nb.heading;
      }

      nb.y = this.sampleSurfaceNormal(landscapeProjection, nb.x, nb.z, this._surfNorm) + 0.008;

      dummy.position.set(nb.x, nb.y, nb.z);
      this._alignQuat.setFromUnitVectors(this._upVec, this._surfNorm);
      this._spinQuat.setFromAxisAngle(this._upVec, nb.heading);
      dummy.quaternion.copy(this._alignQuat).multiply(this._spinQuat);
      dummy.scale.setScalar(nb.scale);
      dummy.updateMatrix();
      this.nudibranchMesh.setMatrixAt(i, dummy.matrix);

      nudiArr[i * 4 + 2] = nb.alertness;
      nudiArr[i * 4 + 3] = moveSpd;
    }
    this.nudibranchMesh.instanceMatrix.needsUpdate = true;
    this.nudibranchAttr.needsUpdate = true;

    // 2. Update Sea Stars (Slow pentaradial terrain-normal creep)
    this.seaStarMat.uniforms.uTime.value = elapsedTime;
    const starArr = this.seaStarAttr.array as Float32Array;
    for (let i = 0; i < this.seaStars.length; i++) {
      const ss = this.seaStars[i];
      ss.heading += Math.sin(elapsedTime * 0.22 + ss.phase) * 0.14 * clampedDt;
      ss.x += Math.sin(ss.heading) * ss.speed * clampedDt;
      ss.z += Math.cos(ss.heading) * ss.speed * clampedDt;

      if (ss.x < -12.4 || ss.x > 12.4) {
        ss.x = THREE.MathUtils.clamp(ss.x, -12.4, 12.4);
        ss.heading = -ss.heading;
      }
      if (ss.z < -4.8 || ss.z > 4.8) {
        ss.z = THREE.MathUtils.clamp(ss.z, -4.8, 4.8);
        ss.heading = Math.PI - ss.heading;
      }

      ss.y = this.sampleSurfaceNormal(landscapeProjection, ss.x, ss.z, this._surfNorm) + 0.006;

      dummy.position.set(ss.x, ss.y, ss.z);
      this._alignQuat.setFromUnitVectors(this._upVec, this._surfNorm);
      this._spinQuat.setFromAxisAngle(this._upVec, ss.heading);
      dummy.quaternion.copy(this._alignQuat).multiply(this._spinQuat);
      dummy.scale.setScalar(ss.scale);
      dummy.updateMatrix();
      this.seaStarMesh.setMatrixAt(i, dummy.matrix);

      starArr[i * 4 + 2] = ss.alertness;
    }
    this.seaStarMesh.instanceMatrix.needsUpdate = true;
    this.seaStarAttr.needsUpdate = true;

    // 3. Update Brittle Stars (Anchored serpentine arm waving & startle curl)
    this.brittleStarMat.uniforms.uTime.value = elapsedTime;
    const britArr = this.brittleStarAttr.array as Float32Array;
    for (let i = 0; i < this.brittleStars.length; i++) {
      const bs = this.brittleStars[i];
      const startled = isStartledAt(bs.x, bs.y, bs.z, 6.25);
      bs.alertness += ((startled ? 1 : 0) - bs.alertness) * Math.min(1, clampedDt * 5.0);
      bs.curl += ((startled ? 0.92 : 0.05) - bs.curl) * Math.min(1, clampedDt * (startled ? 6.5 : 1.4));
      bs.y = this.sampleSurfaceNormal(landscapeProjection, bs.x, bs.z, this._surfNorm) + 0.005;

      dummy.position.set(bs.x, bs.y, bs.z);
      this._alignQuat.setFromUnitVectors(this._upVec, this._surfNorm);
      this._spinQuat.setFromAxisAngle(this._upVec, bs.rotY);
      dummy.quaternion.copy(this._alignQuat).multiply(this._spinQuat);
      dummy.scale.setScalar(bs.scale);
      dummy.updateMatrix();
      this.brittleStarMesh.setMatrixAt(i, dummy.matrix);

      britArr[i * 4 + 2] = bs.curl;
    }
    this.brittleStarMesh.instanceMatrix.needsUpdate = true;
    this.brittleStarAttr.needsUpdate = true;

    // 4. Update Giant Clams (Sunlit gape & startled valve snap-shut)
    this.giantClamMat.uniforms.uTime.value = elapsedTime;
    const clamArr = this.giantClamAttr.array as Float32Array;
    for (let i = 0; i < this.giantClams.length; i++) {
      const gc = this.giantClams[i];
      const startled = isStartledAt(gc.x, gc.y, gc.z, 6.25);
      gc.alertness += ((startled ? 1 : 0) - gc.alertness) * Math.min(1, clampedDt * 6.0);
      const targetOpen = startled ? 0.05 : 0.92 - nightGlow * 0.25;
      const rate = startled ? 9.5 : 1.1;
      gc.openness += (targetOpen - gc.openness) * Math.min(1, clampedDt * rate);
      gc.y = this.sampleSurfaceNormal(landscapeProjection, gc.x, gc.z, this._surfNorm) - 0.04;

      dummy.position.set(gc.x, gc.y, gc.z);
      this._alignQuat.setFromUnitVectors(this._upVec, this._surfNorm);
      this._spinQuat.setFromAxisAngle(this._upVec, gc.rotY);
      dummy.quaternion.copy(this._alignQuat).multiply(this._spinQuat);
      dummy.scale.setScalar(gc.scale);
      dummy.updateMatrix();
      this.giantClamMesh.setMatrixAt(i, dummy.matrix);

      clamArr[i * 4 + 2] = gc.openness;
      clamArr[i * 4 + 3] = nightGlow;
    }
    this.giantClamMesh.instanceMatrix.needsUpdate = true;
    this.giantClamAttr.needsUpdate = true;

    // 5. Update Seahorses (Softly tethered spring bobbing + flow orientation)
    this.seahorseMat.uniforms.uTime.value = elapsedTime;
    const seaArr = this.seahorseAttr.array as Float32Array;
    for (let i = 0; i < this.seahorses.length; i++) {
      const sh = this.seahorses[i];
      const startled = isStartledAt(sh.x, sh.y, sh.z, 5.5);
      sh.alertness += ((startled ? 1 : 0) - sh.alertness) * Math.min(1, clampedDt * 5.0);
      sh.tuck += ((startled ? 0.9 : 0.0) - sh.tuck) * Math.min(1, clampedDt * 4.5);

      const groundY = this.sampleSurfaceNormal(landscapeProjection, sh.anchorX, sh.anchorZ, this._surfNorm);
      const targetX = sh.anchorX + Math.sin(elapsedTime * 0.55 + sh.phase) * 0.35 + fx * 0.18;
      const targetY = groundY + 0.95 + Math.sin(elapsedTime * 0.95 + sh.phase * 1.4) * 0.24;
      const targetZ = sh.anchorZ + Math.cos(elapsedTime * 0.48 + sh.phase) * 0.32 + fz * 0.18;

      const springK = 1.0 - Math.exp(-clampedDt * 2.4);
      sh.x += (targetX - sh.x) * springK;
      sh.y += (targetY - sh.y) * springK;
      sh.z += (targetZ - sh.z) * springK;

      const targetYaw = Math.atan2(fx + Math.cos(elapsedTime * 0.35 + sh.phase) * 0.2, fz + 0.25);
      sh.rotY += (targetYaw - sh.rotY) * Math.min(1, clampedDt * 1.8);

      dummy.position.set(sh.x, sh.y, sh.z);
      dummy.rotation.set(0.08 * Math.sin(elapsedTime * 1.2 + sh.phase), sh.rotY, 0);
      dummy.scale.setScalar(sh.scale);
      dummy.updateMatrix();
      this.seahorseMesh.setMatrixAt(i, dummy.matrix);

      seaArr[i * 4 + 2] = sh.tuck;
    }
    this.seahorseMesh.instanceMatrix.needsUpdate = true;
    this.seahorseAttr.needsUpdate = true;

    // 6. Update Dwarf Cuttlefish (Hovering above seabed + startled jet recoil)
    this.cuttlefishMat.uniforms.uTime.value = elapsedTime;
    this.cuttlefishMat.uniforms.uNightGlow.value = nightGlow;
    const cutArr = this.cuttlefishAttr.array as Float32Array;
    for (let i = 0; i < this.cuttlefish.length; i++) {
      const cf = this.cuttlefish[i];
      cf.dartCooldown = Math.max(0, cf.dartCooldown - clampedDt);

      const startled = isStartledAt(cf.x, cf.y, cf.z, 7.5);
      cf.alertness += ((startled ? 1 : 0) - cf.alertness) * Math.min(1, clampedDt * 5.0);
      if (startled && cf.dartCooldown <= 0) {
        cf.dartCooldown = 2.2;
        cf.vx -= cf.dirX * 1.65;
        cf.vz -= cf.dirZ * 1.65;
        cf.vy += 0.35;
      }

      const groundY = this.sampleSurfaceNormal(landscapeProjection, cf.x, cf.z, this._surfNorm);
      const targetY = Math.min(4.2, groundY + cf.hoverClearance + Math.sin(elapsedTime * 1.1 + cf.phase) * 0.18);

      let steerX = Math.sin(elapsedTime * 0.42 + cf.phase) * 0.32 + fx * 0.12;
      let steerY = (targetY - cf.y) * 1.8;
      let steerZ = Math.cos(elapsedTime * 0.37 + cf.phase * 1.3) * 0.28 + fz * 0.12;

      if (cf.x < -10.5) steerX += (-10.5 - cf.x) * 0.8;
      if (cf.x > 10.5) steerX -= (cf.x - 10.5) * 0.8;
      if (cf.z < -4.0) steerZ += (-4.0 - cf.z) * 0.8;
      if (cf.z > 4.0) steerZ -= (cf.z - 4.0) * 0.8;

      cf.vx += steerX * clampedDt;
      cf.vy += steerY * clampedDt;
      cf.vz += steerZ * clampedDt;

      const drag = Math.exp(-clampedDt * 1.15);
      cf.vx = THREE.MathUtils.clamp(cf.vx * drag, -1.8, 1.8);
      cf.vy = THREE.MathUtils.clamp(cf.vy * drag, -0.9, 0.9);
      cf.vz = THREE.MathUtils.clamp(cf.vz * drag, -1.8, 1.8);

      cf.x = THREE.MathUtils.clamp(cf.x + cf.vx * clampedDt, -12.2, 12.2);
      cf.y = THREE.MathUtils.clamp(cf.y + cf.vy * clampedDt, groundY + 0.45, 5.0);
      cf.z = THREE.MathUtils.clamp(cf.z + cf.vz * clampedDt, -4.6, 4.6);

      const spd = Math.hypot(cf.vx, cf.vy, cf.vz);
      if (spd > 0.05 && cf.dartCooldown <= 1.2) {
        const aAlpha = 1.0 - Math.exp(-clampedDt * 3.5);
        cf.dirX += (cf.vx / spd - cf.dirX) * aAlpha;
        cf.dirY += (cf.vy / spd * 0.35 - cf.dirY) * aAlpha;
        cf.dirZ += (cf.vz / spd - cf.dirZ) * aAlpha;
        const dLen = Math.hypot(cf.dirX, cf.dirY, cf.dirZ) || 1;
        cf.dirX /= dLen;
        cf.dirY /= dLen;
        cf.dirZ /= dLen;
      }

      dummy.position.set(cf.x, cf.y, cf.z);
      this._dirVec.set(cf.dirX, cf.dirY, cf.dirZ).normalize();
      dummy.quaternion.setFromUnitVectors(this._fwdVec, this._dirVec);
      dummy.scale.setScalar(cf.scale);
      dummy.updateMatrix();
      this.cuttlefishMesh.setMatrixAt(i, dummy.matrix);

      cutArr[i * 4 + 2] = cf.alertness;
      cutArr[i * 4 + 3] = spd;
    }
    this.cuttlefishMesh.instanceMatrix.needsUpdate = true;
    this.cuttlefishAttr.needsUpdate = true;

    // 7. Update Feather Stars (Current-responsive suspension fans + protective curl)
    this.featherStarMat.uniforms.uTime.value = elapsedTime;
    const featArr = this.featherStarAttr.array as Float32Array;
    for (let i = 0; i < this.featherStars.length; i++) {
      const fs = this.featherStars[i];
      const startled = isStartledAt(fs.x, fs.y, fs.z, 6.25);
      fs.alertness += ((startled ? 1 : 0) - fs.alertness) * Math.min(1, clampedDt * 5.0);
      const targetCurl = startled ? 0.92 : Math.max(0.02, 0.24 - flowMag * 0.16);
      fs.curl += (targetCurl - fs.curl) * Math.min(1, clampedDt * (startled ? 6.0 : 1.6));
      fs.y = this.sampleSurfaceNormal(landscapeProjection, fs.x, fs.z, this._surfNorm) - 0.02;

      dummy.position.set(fs.x, fs.y, fs.z);
      this._alignQuat.setFromUnitVectors(this._upVec, this._surfNorm);
      this._spinQuat.setFromAxisAngle(this._upVec, fs.rotY);
      dummy.quaternion.copy(this._alignQuat).multiply(this._spinQuat);
      dummy.scale.setScalar(fs.scale);
      dummy.updateMatrix();
      this.featherStarMesh.setMatrixAt(i, dummy.matrix);

      featArr[i * 4 + 2] = fs.curl;
      featArr[i * 4 + 3] = flowMag;
    }
    this.featherStarMesh.instanceMatrix.needsUpdate = true;
    this.featherStarAttr.needsUpdate = true;

    // 8. Update Pelagic Salp Chains (3 chain heads × 8 trailing zooids)
    this.salpMat.uniforms.uTime.value = elapsedTime;
    this.salpMat.uniforms.uNightGlow.value = nightGlow;
    const salpArr = this.salpAttr.array as Float32Array;
    const minSalpPresence = boidSim.showTemporalEchoes ? 0.22 : 0.08;
    let zIdx = 0;

    for (let c = 0; c < this.salpChains.length; c++) {
      const sc = this.salpChains[c];
      sc.temporalAlpha = computeWPresence(boidSim.currentTimeW, sc.w, 24.0, minSalpPresence);

      let steerX = Math.sin(elapsedTime * 0.28 + sc.phase) * 0.12 + fx * 0.18;
      let steerY = Math.cos(elapsedTime * 0.34 + sc.phase * 1.2) * 0.08;
      let steerZ = Math.sin(elapsedTime * 0.24 - sc.phase) * 0.12 + fz * 0.18;

      if (sc.x < -10.0) steerX += (-10.0 - sc.x) * 0.4;
      if (sc.x > 10.0) steerX -= (sc.x - 10.0) * 0.4;
      if (sc.y < -1.8) steerY += (-1.8 - sc.y) * 0.45;
      if (sc.y > 4.8) steerY -= (sc.y - 4.8) * 0.45;
      if (sc.z < -3.6) steerZ += (-3.6 - sc.z) * 0.4;
      if (sc.z > 3.6) steerZ -= (sc.z - 3.6) * 0.4;

      sc.vx = THREE.MathUtils.clamp((sc.vx + steerX * clampedDt) * Math.exp(-clampedDt * 0.45), -0.55, 0.55);
      sc.vy = THREE.MathUtils.clamp((sc.vy + steerY * clampedDt) * Math.exp(-clampedDt * 0.45), -0.35, 0.35);
      sc.vz = THREE.MathUtils.clamp((sc.vz + steerZ * clampedDt) * Math.exp(-clampedDt * 0.45), -0.55, 0.55);

      sc.x = THREE.MathUtils.clamp(sc.x + sc.vx * clampedDt, -11.8, 11.8);
      sc.y = THREE.MathUtils.clamp(sc.y + sc.vy * clampedDt, -2.5, 5.2);
      sc.z = THREE.MathUtils.clamp(sc.z + sc.vz * clampedDt, -4.4, 4.4);

      const spd = Math.hypot(sc.vx, sc.vy, sc.vz);
      if (spd > 0.02) {
        const aAlpha = 1.0 - Math.exp(-clampedDt * 2.2);
        sc.dirX += (sc.vx / spd - sc.dirX) * aAlpha;
        sc.dirY += (sc.vy / spd - sc.dirY) * aAlpha;
        sc.dirZ += (sc.vz / spd - sc.dirZ) * aAlpha;
        const dLen = Math.hypot(sc.dirX, sc.dirY, sc.dirZ) || 1;
        sc.dirX /= dLen;
        sc.dirY /= dLen;
        sc.dirZ /= dLen;
      }

      // Compute orthogonal ribbon lateral vectors for analytical trailing S-wave
      const latX = -sc.dirZ;
      const latZ = sc.dirX;
      const latLen = Math.hypot(latX, latZ) || 1;
      const lx = latX / latLen;
      const lz = latZ / latLen;

      for (let seg = 0; seg < this.salpZooidsPerChain; seg++) {
        const segNorm = seg / (this.salpZooidsPerChain - 1);
        const trailDist = seg * 0.23 * sc.scale;
        const ribbonWave = Math.sin(elapsedTime * 1.9 + sc.phase - seg * 0.72) * 0.11 * (0.3 + segNorm * 0.7);
        const vertWave = Math.cos(elapsedTime * 1.4 + sc.phase - seg * 0.55) * 0.06 * segNorm;

        const zx = sc.x - sc.dirX * trailDist + lx * ribbonWave;
        const zy = sc.y - sc.dirY * trailDist + vertWave;
        const zz = sc.z - sc.dirZ * trailDist + lz * ribbonWave;

        dummy.position.set(zx, zy, zz);
        this._dirVec.set(sc.dirX, sc.dirY, sc.dirZ).normalize();
        dummy.quaternion.setFromUnitVectors(this._fwdVec, this._dirVec);
        const taper = sc.scale * (1.0 - segNorm * 0.25);
        dummy.scale.set(taper, taper, taper);
        dummy.updateMatrix();
        this.salpMesh.setMatrixAt(zIdx, dummy.matrix);

        const i4 = zIdx * 4;
        salpArr[i4 + 0] = sc.temporalAlpha;
        salpArr[i4 + 1] = sc.phase;
        salpArr[i4 + 2] = sc.hueOffset;
        salpArr[i4 + 3] = segNorm;
        zIdx++;
      }
    }
    this.salpMesh.instanceMatrix.needsUpdate = true;
    this.salpAttr.needsUpdate = true;
  }

  // ---------------------------------------------------------------------------
  // RAYCAST & ORGANISM DOSSIER INSPECTION
  // ---------------------------------------------------------------------------
  private buildInspectedOrganism(
    id: string,
    name: string,
    scientificName: string,
    category: string,
    description: string,
    x: number,
    y: number,
    z: number,
    speed: number,
    scale: number,
    state: string,
    energy: number,
    alertness: number,
    colorHex: string,
    w?: number
  ): InspectedOrganism {
    return {
      id,
      type: 'order',
      ontologyTaxonId: AquariumOntology.resolveNode(category)?.id ?? AquariumOntology.resolveNode(scientificName)?.id,
      name,
      scientificName,
      category,
      description,
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      speed: parseFloat(speed.toFixed(2)),
      w,
      scale: parseFloat(scale.toFixed(2)),
      state,
      energy: Math.round(energy),
      alertness: parseFloat(alertness.toFixed(2)),
      colorHex,
    };
  }

  public getInspectedOrganismById(id: string): InspectedOrganism | null {
    const nudi = this.nudibranchs.find((n) => n.id === id);
    if (nudi) {
      return this.buildInspectedOrganism(
        nudi.id,
        nudi.commonName,
        nudi.scientificName,
        'Order Nudibranchia',
        'Epibenthic dorid sea slug undulating a vivid aposematic mantle skirt along the reef floor.',
        nudi.x,
        nudi.y,
        nudi.z,
        nudi.speed,
        nudi.scale,
        nudi.alertness > 0.45 ? 'Alert / Flaring Gill Plume' : 'Grazing Reef Substrate',
        nudi.energy,
        nudi.alertness,
        '#f472b6'
      );
    }

    const star = this.seaStars.find((s) => s.id === id);
    if (star) {
      return this.buildInspectedOrganism(
        star.id,
        star.commonName,
        star.scientificName,
        'Order Valvatida',
        'Pentaradial echinoderm creeping along seabed slopes via hydraulic tube feet.',
        star.x,
        star.y,
        star.z,
        star.speed,
        star.scale,
        'Tube-Foot Benthic Creep',
        star.energy,
        star.alertness,
        '#fb7185'
      );
    }

    const brit = this.brittleStars.find((b) => b.id === id);
    if (brit) {
      return this.buildInspectedOrganism(
        brit.id,
        brit.commonName,
        brit.scientificName,
        'Order Ophiurida',
        'Crevice-dwelling ophiuroid waving five slender banded arms to capture suspended detritus.',
        brit.x,
        brit.y,
        brit.z,
        0,
        brit.scale,
        brit.curl > 0.45 ? 'Curled Defensive Posture' : 'Suspension Feeding',
        brit.energy,
        brit.alertness,
        '#f59e0b'
      );
    }

    const clam = this.giantClams.find((c) => c.id === id);
    if (clam) {
      return this.buildInspectedOrganism(
        clam.id,
        clam.commonName,
        clam.scientificName,
        'Order Cardiida',
        'Photosynthetic fluted Tridacna bivalve hosting iridescent zooxanthellae in its velvety mantle.',
        clam.x,
        clam.y,
        clam.z,
        0,
        clam.scale,
        clam.openness < 0.35 ? 'Valves Snapped Shut' : 'Mantle Fully Extended',
        clam.energy,
        clam.alertness,
        '#38bdf8'
      );
    }

    const horse = this.seahorses.find((s) => s.id === id);
    if (horse) {
      return this.buildInspectedOrganism(
        horse.id,
        horse.commonName,
        horse.scientificName,
        'Order Syngnathiformes',
        'Upright syngnathid ambusher hovering near holdfast anchors with high-frequency dorsal fin flutter.',
        horse.x,
        horse.y,
        horse.z,
        0.15,
        horse.scale,
        horse.tuck > 0.4 ? 'Tucked Near Holdfast' : 'Hovering Ambush',
        horse.energy,
        horse.alertness,
        '#fbbf24'
      );
    }

    const cuttle = this.cuttlefish.find((c) => c.id === id);
    if (cuttle) {
      return this.buildInspectedOrganism(
        cuttle.id,
        cuttle.commonName,
        cuttle.scientificName,
        'Order Sepiida',
        'Hovering benthic cephalopod rippling lateral fin skirts and flashing dynamic chromatophore waves.',
        cuttle.x,
        cuttle.y,
        cuttle.z,
        Math.hypot(cuttle.vx, cuttle.vy, cuttle.vz),
        cuttle.scale,
        cuttle.dartCooldown > 0.6 ? 'Jet Recoil Burst' : 'Chromatophore Hover Patrol',
        cuttle.energy,
        cuttle.alertness,
        '#c084fc'
      );
    }

    const feather = this.featherStars.find((f) => f.id === id);
    if (feather) {
      return this.buildInspectedOrganism(
        feather.id,
        feather.commonName,
        feather.scientificName,
        'Order Comatulida',
        'Feather-armed crinoid extending pinnate filter fans into water currents and curling when startled.',
        feather.x,
        feather.y,
        feather.z,
        0,
        feather.scale,
        feather.curl > 0.5 ? 'Arms Curled Tightly' : 'Filter Fan Unfurled',
        feather.energy,
        feather.alertness,
        '#e879f9'
      );
    }

    const salp = this.salpChains.find((s) => s.id === id);
    if (salp) {
      return this.buildInspectedOrganism(
        salp.id,
        salp.commonName,
        salp.scientificName,
        'Order Salpida',
        'Colonial pelagic tunicate chain gliding via coordinated barrel-siphon jet contractions.',
        salp.x,
        salp.y,
        salp.z,
        Math.hypot(salp.vx, salp.vy, salp.vz),
        salp.scale,
        'Colonial Jet Drift',
        salp.energy,
        0.1,
        '#22d3ee',
        parseFloat(salp.w.toFixed(1))
      );
    }

    return null;
  }

  public raycast(ray: THREE.Ray): { organism: InspectedOrganism; score: number } | null {
    let bestScore = Infinity;
    let bestId: string | null = null;

    const testCandidate = (id: string, x: number, y: number, z: number, hitRadius: number) => {
      this._rayPt.set(x, y, z);
      const d = ray.distanceToPoint(this._rayPt);
      if (d < hitRadius) {
        const depth = ray.origin.distanceTo(this._rayPt);
        const score = d * 2.5 + depth * 0.35;
        if (score < bestScore) {
          bestScore = score;
          bestId = id;
        }
      }
    };

    for (let i = 0; i < this.nudibranchs.length; i++) {
      const o = this.nudibranchs[i];
      testCandidate(o.id, o.x, o.y, o.z, 0.85 * o.scale);
    }
    for (let i = 0; i < this.seaStars.length; i++) {
      const o = this.seaStars[i];
      testCandidate(o.id, o.x, o.y, o.z, 0.9 * o.scale);
    }
    for (let i = 0; i < this.brittleStars.length; i++) {
      const o = this.brittleStars[i];
      testCandidate(o.id, o.x, o.y, o.z, 1.0 * o.scale);
    }
    for (let i = 0; i < this.giantClams.length; i++) {
      const o = this.giantClams[i];
      testCandidate(o.id, o.x, o.y, o.z, 0.95 * o.scale);
    }
    for (let i = 0; i < this.seahorses.length; i++) {
      const o = this.seahorses[i];
      testCandidate(o.id, o.x, o.y, o.z, 0.95 * o.scale);
    }
    for (let i = 0; i < this.cuttlefish.length; i++) {
      const o = this.cuttlefish[i];
      testCandidate(o.id, o.x, o.y, o.z, 1.1 * o.scale);
    }
    for (let i = 0; i < this.featherStars.length; i++) {
      const o = this.featherStars[i];
      testCandidate(o.id, o.x, o.y, o.z, 0.95 * o.scale);
    }
    for (let i = 0; i < this.salpChains.length; i++) {
      const o = this.salpChains[i];
      if (o.temporalAlpha < 0.15) continue;
      testCandidate(o.id, o.x, o.y, o.z, 1.15 * o.scale);
    }

    if (!bestId) return null;
    const organism = this.getInspectedOrganismById(bestId);
    return organism ? { organism, score: bestScore } : null;
  }

  public dispose(): void {
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
    this.group.parent?.remove(this.group);
  }
}

function smoothstepNum(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
