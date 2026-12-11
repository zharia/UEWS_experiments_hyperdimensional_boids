/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { GenerateGenomeOptions, GenomeLineage, PlantGenome } from '../rendering/plantGenome';
import { computeWPresence } from '../biome/BiomeField4D';
import { createPlantShadowDepthMaterial } from '../rendering/plantShaders';

export type PlantLifecycleStage =
  | 'sprout'       // Germinating tender juvenile shoot pushing from holdfast
  | 'growing'      // Vegetative elongation, leaf bud unfurling, vascular thickening
  | 'flourishing'  // Full maturity, peak chlorophyll, luminous spore/gamete release
  | 'senescent'    // Wilting, chlorosis yellowing, necrotic browning, leaf shedding
  | 'rebirth';     // Senescent dissolution and emergence of fresh vigorous sprout

export type PlantMorphologyType =
  | 'acropora_tree'
  | 'giant_kelp'
  | 'cabomba_milfoil'
  | 'amazon_sword'
  | 'procedural_genome';

export interface BotanicalPlant {
  id: string;
  commonName: string;
  scientificName: string;
  morphology: PlantMorphologyType;
  origin: THREE.Vector3;
  baseScale: THREE.Vector3;

  // Optional procedural genome & evolutionary lineage metadata
  genome?: PlantGenome;
  generation?: number;
  isColonist?: boolean;
  parentId?: string;

  // Optional 4D biome habitat affinity along w-axis
  preferredW?: number;
  wBandwidth?: number;
  biomePresence?: number;

  // Lifecycle parameters
  stage: PlantLifecycleStage;
  stageProgress: number;   // 0.0 to 1.0 within current stage
  overallProgress: number; // 0.0 to 1.0 across full lifetime
  age: number;             // seconds alive in current cycle
  lifespan: number;        // total duration of full lifecycle in seconds
  speedMultiplier: number; // individual growth rate variation

  // Physiological metrics
  growthScale: number;     // 0.15 to 1.05
  wiltAmount: number;      // 0.0 (turgid upright) to 0.75 (drooping)
  chlorosis: number;       // 0.0 (lush green/pigment) to 0.9 (yellow/brown)
  health: number;          // 0 to 100%
  sporeEmit: number;       // 0.0 to 1.0 bioluminescent spore radiance
  shedLeavesCount: number; // cumulative leaf fragments shed

  // Three.js Render references
  group: THREE.Group;
  stemMesh: THREE.Mesh;
  stemMaterial: THREE.ShaderMaterial;
  splatMesh?: THREE.Mesh;
  splatMaterial?: THREE.ShaderMaterial;
}

export interface FloatingDetritusParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  rot: number;
  rotSpeed: number;
  color: THREE.Color;
  life: number;
  maxLife: number;
}

export interface LuminousSporeParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: THREE.Color;
  life: number;
  maxLife: number;
  isPropagule?: boolean;
  parentId?: string;
}

/**
 * The Botanical Lifecycle Simulation Engine.
 * Manages slow organic growth, maturation, senescence wilting, chlorosis decay,
 * spore dispersal, benthic spore colonization, evolutionary genome mutation,
 * leaf detritus shedding, and perennial holdfast rebirth.
 */
export class PlantLifecycleSimulation {
  public plants: BotanicalPlant[] = [];
  public globalSpeedMultiplier: number = 1.0;
  public isPaused: boolean = false;
  public simulationTime: number = 0;
  public maxTotalPlants: number = 14;
  public colonizationEnabled: boolean = true;
  public totalColonizations: number = 0;

  // Drifting environmental particles
  public detritusParticles: FloatingDetritusParticle[] = [];
  public sporeParticles: LuminousSporeParticle[] = [];

  // Particle systems for Three.js rendering
  public detritusMesh!: THREE.InstancedMesh;
  public sporePoints!: THREE.Points;

  // Scene factory hooks & active biome context wired by coralGeometries.ts / aquariumScene.ts
  public onSporeColonize?: (parent: BotanicalPlant, x: number, z: number, seed: number) => void;
  public onCultivateNovel?: (options: GenerateGenomeOptions) => BotanicalPlant | null;
  public onMutatePlant?: (plantId: string) => BotanicalPlant | null;
  public activeBiomeContext: {
    w: number;
    aliennessBias: number;
    preferredLineages: GenomeLineage[];
  } | null = null;
  public colonizationExclusionZones: ReadonlyArray<{ x: number; z: number; radius: number }> = [];

  private detritusDummy = new THREE.Object3D();
  private maxDetritus = 80;
  private maxSpores = 120;
  private colonizationCooldown = 6.0; // initial grace period before first spontaneous spore sprout
  private seedCounter = 104729;

  constructor() {
    this.initParticleSystems();
  }

  private initParticleSystems() {
    // 1. Decaying leaf detritus flakes that drift downward
    const flakeGeo = new THREE.PlaneGeometry(0.18, 0.12);
    const flakeMat = new THREE.MeshStandardMaterial({
      color: 0x8b6529, // senescent golden amber
      roughness: 0.9,
      metalness: 0.05,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });

    this.detritusMesh = new THREE.InstancedMesh(flakeGeo, flakeMat, this.maxDetritus);
    this.detritusMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.detritusMesh.count = 0;

    // 2. Luminous spores (buoyant gametes + settling propagules)
    const sporeGeo = new THREE.BufferGeometry();
    const sporePositions = new Float32Array(this.maxSpores * 3);
    const sporeColors = new Float32Array(this.maxSpores * 3);

    sporeGeo.setAttribute('position', new THREE.BufferAttribute(sporePositions, 3));
    sporeGeo.setAttribute('color', new THREE.BufferAttribute(sporeColors, 3));

    const sporeMat = new THREE.PointsMaterial({
      size: 0.24,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.sporePoints = new THREE.Points(sporeGeo, sporeMat);
  }

  public registerPlant(plant: BotanicalPlant) {
    // Keep stem shadow geometry in lockstep with the visible shader's growth,
    // senescence and current-driven sway deformation.
    plant.stemMesh.customDepthMaterial = createPlantShadowDepthMaterial(plant.stemMaterial);
    plant.stemMesh.castShadow = true;
    this.plants.push(plant);
  }

  public unregisterPlant(plantId: string): BotanicalPlant | null {
    const idx = this.plants.findIndex(p => p.id === plantId);
    if (idx === -1) return null;
    const [removed] = this.plants.splice(idx, 1);
    return removed;
  }

  public setPaused(paused: boolean): boolean {
    this.isPaused = paused;
    return this.isPaused;
  }

  /**
   * Main simulation step for plant lifecycles and spore colonization.
   */
  public update(
    dt: number,
    timeSpeedFactor: number = 1.0,
    waterFlow?: { x: number; y: number; z: number },
    currentTimeW?: number
  ) {
    if (this.isPaused || !Number.isFinite(dt) || dt <= 0) return;

    const effectiveDt = Math.min(0.2, dt) * this.globalSpeedMultiplier * (timeSpeedFactor > 0 ? 1.0 : 0.0);
    this.simulationTime += effectiveDt;
    if (this.colonizationCooldown > 0) {
      this.colonizationCooldown = Math.max(0, this.colonizationCooldown - effectiveDt);
    }

    for (let i = 0; i < this.plants.length; i++) {
      const p = this.plants[i];
      p.age += effectiveDt * p.speedMultiplier;
      p.overallProgress = (p.age % p.lifespan) / p.lifespan;

      const prog = p.overallProgress;
      const biomePresence =
        currentTimeW !== undefined && p.preferredW !== undefined
          ? computeWPresence(currentTimeW, p.preferredW, p.wBandwidth ?? 34.0, 0.2)
          : 1.0;
      p.biomePresence = biomePresence;

      if (prog < 0.15) {
        // --- 1. SPROUT STAGE ---
        p.stage = 'sprout';
        p.stageProgress = prog / 0.15;
        p.growthScale = 0.18 + 0.27 * Math.pow(p.stageProgress, 1.4);
        p.wiltAmount = 0.0;
        p.chlorosis = 0.0;
        p.sporeEmit = 0.0;
        p.health = 80 + 20 * p.stageProgress;
      } else if (prog < 0.45) {
        // --- 2. GROWING STAGE ---
        p.stage = 'growing';
        p.stageProgress = (prog - 0.15) / 0.30;
        const t = p.stageProgress;
        const smoothT = t * t * (3.0 - 2.0 * t);
        p.growthScale = 0.45 + 0.55 * smoothT;
        p.wiltAmount = 0.0;
        p.chlorosis = 0.0;
        p.sporeEmit = 0.0;
        p.health = 100;
      } else if (prog < 0.72) {
        // --- 3. FLOURISHING STAGE ---
        p.stage = 'flourishing';
        p.stageProgress = (prog - 0.45) / 0.27;
        p.growthScale = 1.0 + 0.04 * Math.sin(p.stageProgress * Math.PI);
        p.wiltAmount = 0.0;
        p.chlorosis = 0.0;
        p.health = 100;
        p.sporeEmit = Math.sin(p.stageProgress * Math.PI) * biomePresence;

        // Periodically spawn floating luminous spores & occasional settling propagules
        if (biomePresence > 0.42 && Math.random() < 0.16 * effectiveDt * 3.0 * biomePresence) {
          const isPropagule = this.colonizationEnabled && Math.random() < 0.24;
          this.emitSporeFromPlant(p, isPropagule);
        }
      } else if (prog < 0.93) {
        // --- 4. SENESCENT STAGE ---
        p.stage = 'senescent';
        p.stageProgress = (prog - 0.72) / 0.21;
        const t = p.stageProgress;
        p.growthScale = 1.0 - 0.12 * t;
        p.wiltAmount = Math.pow(t, 1.5) * 0.7;
        p.chlorosis = Math.min(1.0, t * 1.15);
        p.health = Math.max(10, 100 * (1.0 - t));
        p.sporeEmit = 0.0;

        if (biomePresence > 0.4 && Math.random() < 0.22 * effectiveDt * 4.0) {
          this.emitDetritusFromPlant(p);
        }
      } else {
        // --- 5. REBIRTH STAGE ---
        p.stage = 'rebirth';
        p.stageProgress = (prog - 0.93) / 0.07;
        const t = p.stageProgress;
        p.growthScale = mix(0.88, 0.18, t);
        p.wiltAmount = mix(0.7, 0.0, t);
        p.chlorosis = mix(0.85, 0.0, t);
        p.health = mix(10, 85, t);
        p.sporeEmit = 0.0;
      }

      const effectiveGrowth = p.growthScale * biomePresence;

      // Sync updated parameters to Three.js shader uniforms
      p.stemMaterial.uniforms.uGrowthScale.value = effectiveGrowth;
      p.stemMaterial.uniforms.uWiltAmount.value = p.wiltAmount;
      p.stemMaterial.uniforms.uChlorosis.value = p.chlorosis;
      p.stemMaterial.uniforms.uSporeEmit.value = p.sporeEmit;

      if (p.splatMaterial) {
        p.splatMaterial.uniforms.uGrowthScale.value = effectiveGrowth;
        p.splatMaterial.uniforms.uWiltAmount.value = p.wiltAmount;
        p.splatMaterial.uniforms.uChlorosis.value = p.chlorosis;
      }
    }

    // Update drifting particles
    this.updateDetritus(effectiveDt, waterFlow);
    this.updateSpores(effectiveDt, waterFlow);
  }

  private emitSporeFromPlant(plant: BotanicalPlant, isPropagule: boolean = false) {
    if (this.sporeParticles.length >= this.maxSpores) return;

    const angle = Math.random() * Math.PI * 2;
    const rad = isPropagule ? 0.5 + Math.random() * 1.1 : Math.random() * 0.8;
    const px = plant.origin.x + Math.cos(angle) * rad;
    const py = plant.origin.y + (2.0 + Math.random() * 2.0) * plant.growthScale;
    const pz = plant.origin.z + Math.sin(angle) * rad;

    const baseColor = plant.stemMaterial.uniforms.uTipColor?.value ?? new THREE.Color(0x67e8f9);
    const sporeColor = baseColor.clone();
    if (isPropagule) {
      sporeColor.lerp(new THREE.Color(0xfef08a), 0.35);
    }

    // Propagules drift laterally in currents and sink toward open seabed substrate
    const outSpeed = isPropagule ? 0.85 + Math.random() * 0.9 : 0.15;
    this.sporeParticles.push({
      x: px,
      y: py,
      z: pz,
      vx: Math.cos(angle) * outSpeed + (Math.random() - 0.5) * 0.25,
      vy: isPropagule ? -(0.32 + Math.random() * 0.22) : 0.18 + Math.random() * 0.22,
      vz: Math.sin(angle) * outSpeed * 0.6 + (Math.random() - 0.5) * 0.25,
      size: isPropagule ? 0.22 : 0.14 + Math.random() * 0.1,
      color: sporeColor,
      life: 0,
      maxLife: isPropagule ? 8.5 + Math.random() * 3.5 : 5.0 + Math.random() * 4.0,
      isPropagule,
      parentId: plant.id,
    });
  }

  private emitDetritusFromPlant(plant: BotanicalPlant) {
    if (this.detritusParticles.length >= this.maxDetritus) return;

    const angle = Math.random() * Math.PI * 2;
    const rad = 0.4 + Math.random() * 1.2;
    const px = plant.origin.x + Math.cos(angle) * rad;
    const py = plant.origin.y + (1.5 + Math.random() * 2.5) * plant.growthScale;
    const pz = plant.origin.z + Math.sin(angle) * rad;

    const flakeColor = new THREE.Color().lerpColors(
      new THREE.Color(0xb5782a),
      new THREE.Color(0x3a2512),
      Math.random()
    );

    this.detritusParticles.push({
      x: px,
      y: py,
      z: pz,
      vx: (Math.random() - 0.5) * 0.08,
      vy: -0.22 - Math.random() * 0.18,
      vz: (Math.random() - 0.5) * 0.08,
      size: 0.12 + Math.random() * 0.08,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 1.5,
      color: flakeColor,
      life: 0,
      maxLife: 10.0 + Math.random() * 6.0,
    });

    plant.shedLeavesCount++;
  }

  private updateDetritus(dt: number, waterFlow?: { x: number; y: number; z: number }) {
    const alive: FloatingDetritusParticle[] = [];
    const fx = waterFlow ? waterFlow.x * 0.35 : 0;
    const fz = waterFlow ? waterFlow.z * 0.35 : 0;

    for (let i = 0; i < this.detritusParticles.length; i++) {
      const d = this.detritusParticles[i];
      d.life += dt;
      if (d.life >= d.maxLife) continue;

      d.vx += (Math.sin(d.y * 3.0 + d.life * 2.0) * 0.005 + fx * dt);
      d.vz += (Math.cos(d.y * 3.0 + d.life * 1.8) * 0.005 + fz * dt);
      d.rot += d.rotSpeed * dt;

      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;

      if (d.y <= -6.6) {
        d.y = -6.6;
        d.vy = 0;
        d.vx *= 0.8;
        d.vz *= 0.8;
      }

      alive.push(d);
    }

    this.detritusParticles = alive;
    this.detritusMesh.count = Math.min(this.maxDetritus, alive.length);

    for (let i = 0; i < this.detritusMesh.count; i++) {
      const d = alive[i];
      this.detritusDummy.position.set(d.x, d.y, d.z);
      this.detritusDummy.rotation.set(0.4, d.rot, d.rot * 0.5);
      this.detritusDummy.scale.set(d.size, d.size, d.size);
      this.detritusDummy.updateMatrix();

      this.detritusMesh.setMatrixAt(i, this.detritusDummy.matrix);
      this.detritusMesh.setColorAt(i, d.color);
    }

    if (this.detritusMesh.count > 0) {
      this.detritusMesh.instanceMatrix.needsUpdate = true;
      if (this.detritusMesh.instanceColor) this.detritusMesh.instanceColor.needsUpdate = true;
    }
  }

  private isValidColonizationSpot(x: number, z: number): boolean {
    // Keep within aquarium substrate playfield
    if (x < -11.2 || x > 11.2 || z < -4.2 || z > 2.8) return false;
    // Avoid airstone bubble plume (-8.0, -2.5)
    if (Math.hypot(x + 8.0, z + 2.5) < 1.6) return false;
    // Avoid hydrothermal vent throats, hypersaline brine pool, and geological bases
    for (let i = 0; i < this.colonizationExclusionZones.length; i++) {
      const ez = this.colonizationExclusionZones[i];
      if (Math.hypot(x - ez.x, z - ez.z) < ez.radius) {
        return false;
      }
    }
    // Maintain organic spacing from existing flora holdfasts
    for (let i = 0; i < this.plants.length; i++) {
      const p = this.plants[i];
      if (Math.hypot(p.origin.x - x, p.origin.z - z) < 1.85) {
        return false;
      }
    }
    return true;
  }

  private updateSpores(dt: number, waterFlow?: { x: number; y: number; z: number }) {
    const alive: LuminousSporeParticle[] = [];
    const posAttr = this.sporePoints.geometry.attributes.position as THREE.BufferAttribute;
    const colAttr = this.sporePoints.geometry.attributes.color as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const colArr = colAttr.array as Float32Array;
    const fx = waterFlow ? waterFlow.x * 0.7 : 0;
    const fz = waterFlow ? waterFlow.z * 0.7 : 0;

    for (let i = 0; i < this.sporeParticles.length; i++) {
      const s = this.sporeParticles[i];
      s.life += dt;
      if (s.life >= s.maxLife) continue;

      s.vx += Math.sin(s.y * 2.0 + s.life * 1.5) * 0.008 + fx * dt;
      s.vz += Math.cos(s.y * 2.0 + s.life * 1.2) * 0.008 + fz * dt;

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      if (s.y >= 6.7) continue;

      // Benthic spore propagule settlement -> dynamic sprout colonization!
      if (s.isPropagule && s.y <= -6.35) {
        if (
          this.colonizationEnabled &&
          this.colonizationCooldown <= 0 &&
          this.onSporeColonize &&
          this.isValidColonizationSpot(s.x, s.z)
        ) {
          const parent = this.plants.find(p => p.id === s.parentId) ?? this.plants[0];
          if (parent) {
            this.seedCounter = (this.seedCounter * 1664525 + 1013904223) >>> 0;
            this.onSporeColonize(parent, s.x, s.z, this.seedCounter);
            this.totalColonizations++;
            this.colonizationCooldown = 14.0;
          }
        }
        continue; // Propagule consumed on seabed contact
      }

      alive.push(s);
    }

    this.sporeParticles = alive;
    const count = Math.min(this.maxSpores, alive.length);

    for (let i = 0; i < count; i++) {
      const s = alive[i];
      const i3 = i * 3;
      posArr[i3] = s.x;
      posArr[i3 + 1] = s.y;
      posArr[i3 + 2] = s.z;

      const alpha = Math.sin((s.life / s.maxLife) * Math.PI);
      const boost = s.isPropagule ? 1.3 : 1.0;
      colArr[i3] = Math.min(1, s.color.r * alpha * boost);
      colArr[i3 + 1] = Math.min(1, s.color.g * alpha * boost);
      colArr[i3 + 2] = Math.min(1, s.color.b * alpha * boost);
    }

    for (let i = count; i < this.maxSpores; i++) {
      const i3 = i * 3;
      posArr[i3] = 0;
      posArr[i3 + 1] = -999;
      posArr[i3 + 2] = 0;
      colArr[i3] = 0;
      colArr[i3 + 1] = 0;
      colArr[i3 + 2] = 0;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  // --- Interactive Control Methods ---

  public fertilizePlant(plantId: string) {
    const p = this.plants.find(x => x.id === plantId);
    if (!p) return;

    p.health = 100;
    p.age = p.lifespan * 0.35;
    p.wiltAmount = 0.0;
    p.chlorosis = 0.0;
  }

  public prunePlant(plantId: string) {
    const p = this.plants.find(x => x.id === plantId);
    if (!p) return;

    p.age = p.lifespan * 0.94;
  }

  /**
   * Synchronized spore dispersal across all mature specimens,
   * releasing both rising luminous spores and benthic colonizing propagules.
   */
  public triggerSynchronizedBloom() {
    for (let i = 0; i < this.plants.length; i++) {
      const p = this.plants[i];
      p.age = p.lifespan * 0.55;
      for (let s = 0; s < 6; s++) {
        this.emitSporeFromPlant(p, s === 0);
      }
    }
    this.colonizationCooldown = Math.min(this.colonizationCooldown, 1.5);
  }

  /**
   * Cultivates a brand-new procedurally generated botanical or xenobotanical specimen
   * on an open area of the aquarium seabed.
   */
  public cultivateNovelSpecimen(options: GenerateGenomeOptions = {}): BotanicalPlant | null {
    if (!this.onCultivateNovel) return null;
    return this.onCultivateNovel(options);
  }

  /**
   * Mutates an existing plant's morphogenetic genome in place, rebuilding its
   * stem and foliar splat meshes into a novel descendant form.
   */
  public mutatePlant(plantId: string): BotanicalPlant | null {
    if (!this.onMutatePlant) return null;
    return this.onMutatePlant(plantId);
  }

  public setSpeedMultiplier(val: number) {
    this.globalSpeedMultiplier = Math.max(0.1, Math.min(20.0, val));
  }
}

function mix(a: number, b: number, t: number): number {
  return a * (1 - t) + b * t;
}
