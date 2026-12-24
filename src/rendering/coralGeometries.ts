/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { createSandMesh, BenthicCausticUniforms, getNeutralColumnTexture } from './sandTexture';
import { createProceduralRockTextures, createSculptedRockGeometry } from './rockTexture';
import { createCoralSkeletonMaps } from './surfaceMaps';
import { GLSL_CEL_SHADING } from './smoothMath';
import {
  createAcroporaTreeGeometry,
  createGiantKelpGeometry,
  createCabombaMilfoilGeometry,
  createAmazonSwordGeometry,
} from './plantMorphology';
import { createPlantSplatMesh } from './plantSplats';
import { createPlantShaderMaterial } from './plantShaders';
import { BotanicalPlant, PlantLifecycleSimulation } from '../simulation/plantLifecycle';
import {
  PlantGenome,
  GenerateGenomeOptions,
  generatePlantGenome,
  mutateGenome,
  buildGeometryFromGenome,
} from './plantGenome';
import { LandscapeProjection, TubeSpongeAnchorTarget } from '../landscape/LandscapeProjection';
import { AnemoneEcosystem } from './anemoneEcosystem';
import { CoralEcosystem } from './coralEcosystem';
import { SeaweedEcosystem } from './seaweedEcosystem';

export interface AnemoneAnchorPoint {
  x: number;
  z: number;
  embedDepth: number;
}

export interface CoralSceneObjects {
  coralGroup: THREE.Group;
  sandMesh: THREE.Mesh;
  rockMap: Map<string, THREE.Mesh>;
  reefMap: Map<string, THREE.Mesh>;
  tubeSponges: TubeSpongeAnchorTarget[];
  coralEcosystem: CoralEcosystem;
  seaweedEcosystem: SeaweedEcosystem;
  anemoneEcosystem: AnemoneEcosystem;
  anemoneMesh: THREE.InstancedMesh;
  anemoneBasePositions: THREE.Vector3[];
  anemoneAnchors: AnemoneAnchorPoint[];
  bubbleSystem: THREE.Points;
  bubblePositions: Float32Array;
  bubbleVelocities: Float32Array;
  plantMaterials: THREE.ShaderMaterial[];
  plantLifecycleSim: PlantLifecycleSimulation;
  benthicCausticUniforms: BenthicCausticUniforms;
  rockTexture: THREE.Texture;
  rockBumpTexture: THREE.Texture;
  rockNormalTexture: THREE.Texture;
  rockRoughnessTexture: THREE.Texture;
  coralNormalTexture: THREE.Texture;
}

export function createRefractiveBubbleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1.0 },
      uTopLightColor: { value: new THREE.Color(0xd4f6ff) },
      uDeepColor: { value: new THREE.Color(0x062033) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vSeed;
      varying float vRise;

      void main() {
        vSeed = aSeed;
        float rise = clamp((position.y + 6.8) / 13.6, 0.0, 1.0);
        vRise = rise;

        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float pulse = 1.0 + sin(uTime * 6.5 + aSeed * 19.0) * 0.04;
        float baseSize = 0.24 * aSeed * mix(0.84, 1.32, rise) * pulse;
        float dist = max(1.0, -mvPosition.z);
        gl_PointSize = clamp((baseSize * 460.0 * uPixelRatio) / dist, 3.0, 38.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopLightColor;
      uniform vec3 uDeepColor;
      varying float vSeed;
      varying float vRise;

      void main() {
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        // Subtle buoyancy oblate squash (wider than tall)
        vec2 ellip = vec2(uv.x, uv.y * 1.12);
        float r2 = dot(ellip, ellip);
        if (r2 > 1.0) discard;

        float z = sqrt(max(0.0, 1.0 - r2));
        vec3 N = normalize(vec3(ellip.x, ellip.y, z));

        // Fresnel meniscus edge: bright total internal reflection rim, transparent dark-aqua core
        float fresnel = pow(1.0 - N.z, 2.35);
        float rimBand = smoothstep(0.55, 0.96, sqrt(r2));

        // Primary upper-left overhead catchlight + subtle internal caustic bounce lower-right
        vec3 specDir1 = normalize(vec3(-0.34, 0.68, 0.65));
        vec3 specDir2 = normalize(vec3(0.36, -0.58, 0.72));
        float catchlight = pow(max(0.0, dot(N, specDir1)), 42.0);
        float innerBounce = pow(max(0.0, dot(N, specDir2)), 18.0) * 0.36;

        vec3 coreCol = mix(uDeepColor * 0.65, vec3(0.09, 0.28, 0.40), 0.55);
        vec3 rimCol = mix(vec3(0.76, 0.96, 1.0), uTopLightColor * 1.18, 0.45);
        vec3 col = mix(coreCol, rimCol, clamp(fresnel * 0.92 + rimBand * 0.35, 0.0, 1.0));
        col += mix(uTopLightColor, vec3(1.0), 0.65) * (catchlight * 1.25 + innerBounce);

        // Smooth edge antialiasing
        float edgeAA = 1.0 - smoothstep(0.88, 1.0, sqrt(r2));
        float alpha = clamp(0.14 + fresnel * 0.66 + catchlight * 0.85 + innerBounce * 0.25, 0.12, 0.92) * edgeAA;

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Creates the coral reef ecosystem, procedural sand bed, upgraded botanical flora, and airstone.
 */
export function createCoralReef(scene: THREE.Scene): CoralSceneObjects {
  const coralGroup = new THREE.Group();
  coralGroup.name = 'coralReef';
  const plantMaterials: THREE.ShaderMaterial[] = [];
  const plantLifecycleSim = new PlantLifecycleSimulation();
  let coralEcosystem: CoralEcosystem | null = null;
  let seaweedEcosystem: SeaweedEcosystem | null = null;

  const benthicCausticUniforms: BenthicCausticUniforms = {
    uTime: { value: 0 },
    uCausticStrength: { value: 0.8 },
    uTurbidity: { value: 0.08 },
    uClarity: { value: 0.92 },
    uDetritus: { value: 0.0 },
    uBiomeSandTint: { value: new THREE.Color(1, 1, 1) },
    uBiomeCausticTint: { value: new THREE.Color(0.35, 0.78, 0.98) },
    uBiomeRockTint: { value: new THREE.Color(1, 1, 1) },
    uColumnFieldTex: { value: getNeutralColumnTexture() },
    uTankBoundsXZ: { value: new THREE.Vector4(-14.1, -6.1, 1.0 / 28.2, 1.0 / 12.2) },
  };

  // 1. Procedural Sand bed / Sea floor with multi-frequency noise & dynamic caustics
  const sandMesh = createSandMesh(benthicCausticUniforms);
  coralGroup.add(sandMesh);

  // 2. High-Fidelity Natural Reef Rocks (Sculpted organic stone with procedural strata & mineral veining)
  const { rockTexture, rockBumpTexture, rockNormalTexture, rockRoughnessTexture } = createProceduralRockTextures();
  const coralMaps = createCoralSkeletonMaps(256);
  const rockGeo = createSculptedRockGeometry(0.72, 2);
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xc8c2ba, // Crisp, natural, clearly visible stone grey/buff
    map: rockTexture,
    normalMap: rockNormalTexture,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: rockRoughnessTexture,
    roughness: 0.78,
    metalness: 0.05,
    emissive: 0x2e2924, // Warm ambient baseline so rocks never collapse into pitch-black shadow
    emissiveIntensity: 0.42,
  });

  rockMat.customProgramCacheKey = () => 'benthic-rock-caustic-v2';
  rockMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = benthicCausticUniforms.uTime;
    shader.uniforms.uCausticStrength = benthicCausticUniforms.uCausticStrength;
    shader.uniforms.uTurbidity = benthicCausticUniforms.uTurbidity;
    shader.uniforms.uClarity = benthicCausticUniforms.uClarity;
    shader.uniforms.uBiomeRockTint = benthicCausticUniforms.uBiomeRockTint!;
    shader.uniforms.uBiomeCausticTint = benthicCausticUniforms.uBiomeCausticTint!;
    shader.uniforms.uColumnFieldTex = benthicCausticUniforms.uColumnFieldTex!;
    shader.uniforms.uTankBoundsXZ = benthicCausticUniforms.uTankBoundsXZ!;

    shader.vertexShader = `
      varying vec3 vWorldPosRock;
      varying vec3 vRockWorldNorm;
      ${shader.vertexShader}
    `.replace(
      '#include <worldpos_vertex>',
      `
      #include <worldpos_vertex>
      vWorldPosRock = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vRockWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
      `
    );

    shader.fragmentShader = `
      varying vec3 vWorldPosRock;
      varying vec3 vRockWorldNorm;
      uniform float uTime;
      uniform float uCausticStrength;
      uniform float uTurbidity;
      uniform float uClarity;
      uniform vec3 uBiomeRockTint;
      uniform vec3 uBiomeCausticTint;
      uniform sampler2D uColumnFieldTex;
      uniform vec4 uTankBoundsXZ;

      float hashRock(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float smoothNoiseRock(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hashRock(i);
        float b = hashRock(i + vec2(1.0, 0.0));
        float c = hashRock(i + vec2(0.0, 1.0));
        float d = hashRock(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float causticRibbonsRock(vec2 p, float t) {
        vec2 uv1 = p * 0.45 + vec2(t * 0.14, t * 0.09);
        vec2 uv2 = p * 0.52 - vec2(t * 0.11, -t * 0.16);
        float n1 = smoothNoiseRock(uv1);
        float n2 = smoothNoiseRock(uv2);
        return pow(abs(sin(n1 * 6.28 + n2 * 6.28)), 3.2);
      }

      ${GLSL_CEL_SHADING}
      ${shader.fragmentShader}
    `.replace(
      '#include <dithering_fragment>',
      `
      vec2 rockColUv = clamp((vWorldPosRock.xz - uTankBoundsXZ.xy) * uTankBoundsXZ.zw, 0.001, 0.999);
      vec4 rockColSample = texture2D(uColumnFieldTex, rockColUv);
      float rockBloomShade = rockColSample.r;
      float rockSiltShade = rockColSample.g;

      gl_FragColor.rgb *= uBiomeRockTint;
      gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.76, 0.90, 0.80), clamp(rockBloomShade * 0.65, 0.0, 0.58));

      // Dancing water caustics over rock faces (restrained so foreground silhouettes read crisply)
      float cPat = causticRibbonsRock(vWorldPosRock.xz + vWorldPosRock.yy * 0.3, uTime * 0.8);
      float cAtt = (1.0 - uTurbidity * 0.65) * uCausticStrength * uClarity;
      cAtt *= clamp(1.0 - rockBloomShade * 0.72 - rockSiltShade * 0.42, 0.15, 1.0);
      gl_FragColor.rgb += uBiomeCausticTint * (cPat * cAtt * 0.22);

      // Gentle background-receding cel luminance planes + subtle slate contour
      float rockNdotV = max(0.0, dot(normalize(vRockWorldNorm), normalize(cameraPosition - vWorldPosRock)));
      gl_FragColor.rgb = applyCelLuminance(gl_FragColor.rgb, 4.0, 0.38, 0.16);
      gl_FragColor.rgb = applyCelContour(gl_FragColor.rgb, rockNdotV, 0.25, 0.09, 0.30, vec3(0.015, 0.025, 0.038));

      #include <dithering_fragment>
      `
    );
  };

  const rockMap = new Map<string, THREE.Mesh>();
  const rockPositions = [
    { id: 'ROCK_001', x: -9.5, y: -5.8, z: -2.0, scale: [1.8, 1.4, 1.6] },
    { id: 'ROCK_002', x: -7.0, y: -6.0, z: 1.5, scale: [1.4, 1.2, 1.3] },
    { id: 'ROCK_003', x: 7.5, y: -5.9, z: -1.5, scale: [2.0, 1.5, 1.7] },
    { id: 'ROCK_004', x: 9.8, y: -5.6, z: 1.2, scale: [1.6, 1.3, 1.4] },
    { id: 'ROCK_005', x: -0.5, y: -6.2, z: -2.8, scale: [2.2, 1.1, 1.5] },
  ];

  rockPositions.forEach(r => {
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.name = r.id;
    rock.position.set(r.x, r.y, r.z);
    rock.scale.set(r.scale[0], r.scale[1], r.scale[2]);
    rock.rotation.set(0, 0, 0);
    rock.castShadow = true;
    rock.receiveShadow = true;
    coralGroup.add(rock);
    rockMap.set(r.id, rock);
  });

  // 3. Brain Coral (Diploria) with undulating convolutions
  const brainGeo = new THREE.SphereGeometry(0.78, 36, 24);
  const bPos = brainGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(bPos, i);
    const phi = Math.atan2(v.z, v.x);
    const len = v.length();
    const cosVal = len > 0.0001 ? Math.max(-1, Math.min(1, v.y / len)) : 0;
    const theta = Math.acos(cosVal);
    const ridge = Math.sin(phi * 8.0 + Math.cos(theta * 6.0) * 3.0) * 0.07;
    const norm = len > 0.0001 ? v.clone().normalize() : new THREE.Vector3(0, 1, 0);
    v.addScaledVector(norm, ridge);
    bPos.setXYZ(i, v.x, v.y, v.z);
  }
  brainGeo.computeVertexNormals();
  brainGeo.computeBoundingSphere();

  const reefMap = new Map<string, THREE.Mesh>();
  const brainMat1 = new THREE.MeshStandardMaterial({
    color: 0x4fb89a,
    normalMap: coralMaps.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: coralMaps.roughnessMap,
    roughness: 0.78,
    metalness: 0.06,
    emissive: 0x0f2d24,
    emissiveIntensity: 0.32,
  });
  const brainCoral1 = new THREE.Mesh(brainGeo, brainMat1);
  brainCoral1.name = 'REEF_001';
  brainCoral1.position.set(-6.5, -4.6, 0.5);
  brainCoral1.scale.set(1.1, 0.9, 1.0);
  brainCoral1.castShadow = true;
  brainCoral1.receiveShadow = true;
  coralGroup.add(brainCoral1);
  reefMap.set('REEF_001', brainCoral1);

  const brainMat2 = new THREE.MeshStandardMaterial({
    color: 0xd95a72,
    normalMap: coralMaps.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: coralMaps.roughnessMap,
    roughness: 0.74,
    metalness: 0.06,
    emissive: 0x2b1318,
    emissiveIntensity: 0.32,
  });
  const brainCoral2 = new THREE.Mesh(brainGeo, brainMat2);
  brainCoral2.name = 'REEF_002';
  brainCoral2.position.set(6.2, -4.8, -1.0);
  brainCoral2.scale.set(0.9, 0.8, 0.85);
  brainCoral2.castShadow = true;
  brainCoral2.receiveShadow = true;
  coralGroup.add(brainCoral2);
  reefMap.set('REEF_002', brainCoral2);

  // 3b. Central Reef Structural Mound (STRUCTURE_001) — GAP-002 Resolution
  const moundGeo = new THREE.CylinderGeometry(0.65, 0.95, 0.72, 24, 4);
  const mPos = moundGeo.attributes.position;
  for (let i = 0; i < mPos.count; i++) {
    const vx = mPos.getX(i);
    const vy = mPos.getY(i);
    const vz = mPos.getZ(i);
    const phi = Math.atan2(vz, vx);
    const r = Math.sqrt(vx * vx + vz * vz);
    const noise = Math.sin(phi * 5.0 + vy * 3.0) * 0.07 + Math.cos(r * 3.5 - vy * 2.0) * 0.05;
    mPos.setXYZ(i, vx + (vx / Math.max(0.1, r)) * noise, vy, vz + (vz / Math.max(0.1, r)) * noise);
  }
  moundGeo.computeVertexNormals();

  const moundMat = new THREE.MeshStandardMaterial({
    color: 0x827088, // Calcified reef carbonate / coralline algae rose-grey
    map: rockTexture,
    normalMap: rockNormalTexture,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: rockRoughnessTexture,
    roughness: 0.80,
    metalness: 0.06,
    emissive: 0x1f1422,
    emissiveIntensity: 0.35,
  });
  const centralReefStructure = new THREE.Mesh(moundGeo, moundMat);
  centralReefStructure.name = 'STRUCTURE_001';
  centralReefStructure.position.set(0.0, -6.2, -1.0);
  centralReefStructure.scale.set(2.5, 1.2, 2.0);
  centralReefStructure.castShadow = true;
  centralReefStructure.receiveShadow = true;
  coralGroup.add(centralReefStructure);
  reefMap.set('STRUCTURE_001', centralReefStructure);

  // =========================================================================
  // 4. UPGRADED BOTANICAL FLORA (smin Collars, Splats & Biological Lifecycle)
  // =========================================================================

  // --- PLANT 1: Acropora Millepora Tree 1 (Amethyst / Royal Violet -> Neon Magenta) ---
  const treePos1 = new THREE.Vector3(-11.8, -6.6, 0.8);
  const treeMat1 = createPlantShaderMaterial({
    baseColor: new THREE.Color(0x281238),
    midColor: new THREE.Color(0x8a3ab9),
    tipColor: new THREE.Color(0xff49db),
    senescentColor: new THREE.Color(0x8a5528),
    minY: treePos1.y,
    maxY: -1.2,
    noiseScale: 1.35,
    swayStrength: 0.22,
    rootOrigin: treePos1,
  });
  plantMaterials.push(treeMat1);

  const treeData1 = createAcroporaTreeGeometry(treePos1, 3.4, 0.42, 4);
  const treeMesh1 = new THREE.Mesh(treeData1.stemGeometry, treeMat1);
  treeMesh1.castShadow = false;
  treeMesh1.receiveShadow = false;

  // Polyp splats for Tree 1
  const treeSplats1 = createPlantSplatMesh({
    splats: treeData1.splats,
    baseColor: new THREE.Color(0x8a3ab9),
    midColor: new THREE.Color(0xba45d4),
    tipColor: new THREE.Color(0xff6ef0),
    senescentColor: new THREE.Color(0x8a5528),
    subsurfaceColor: new THREE.Color(0xff88f5),
    minY: treePos1.y,
    maxY: -1.2,
    swayStrength: 0.22,
    rootOrigin: treePos1,
  });
  plantMaterials.push(treeSplats1.material);

  const treeGroup1 = new THREE.Group();
  treeGroup1.add(treeMesh1);
  treeGroup1.add(treeSplats1.mesh);
  coralGroup.add(treeGroup1);

  plantLifecycleSim.registerPlant({
    id: 'acropora_amethyst',
    commonName: 'Amethyst Staghorn Coral',
    scientificName: 'Acropora millepora',
    morphology: 'acropora_tree',
    origin: treePos1,
    baseScale: new THREE.Vector3(1, 1, 1),
    preferredW: 25,
    wBandwidth: 36,
    stage: 'flourishing',
    stageProgress: 0.5,
    overallProgress: 0.55,
    age: 65,
    lifespan: 140,
    speedMultiplier: 1.0,
    growthScale: 1.0,
    wiltAmount: 0.0,
    chlorosis: 0.0,
    health: 100,
    sporeEmit: 0.5,
    shedLeavesCount: 0,
    group: treeGroup1,
    stemMesh: treeMesh1,
    stemMaterial: treeMat1,
    splatMesh: treeSplats1.mesh,
    splatMaterial: treeSplats1.material,
  });

  // --- PLANT 2: Acropora Coral Tree 2 (Terracotta Umber -> Coral Amber -> Translucent Peach) ---
  const treePos2 = new THREE.Vector3(11.4, -6.6, -0.4);
  const treeMat2 = createPlantShaderMaterial({
    baseColor: new THREE.Color(0x3d1c08),
    midColor: new THREE.Color(0xe66025),
    tipColor: new THREE.Color(0xffbe53),
    senescentColor: new THREE.Color(0x73401c),
    minY: treePos2.y,
    maxY: -1.0,
    noiseScale: 1.4,
    swayStrength: 0.24,
    rootOrigin: treePos2,
  });
  plantMaterials.push(treeMat2);

  const treeData2 = createAcroporaTreeGeometry(treePos2, 3.6, 0.44, 4);
  const treeMesh2 = new THREE.Mesh(treeData2.stemGeometry, treeMat2);
  treeMesh2.castShadow = false;
  treeMesh2.receiveShadow = false;

  const treeSplats2 = createPlantSplatMesh({
    splats: treeData2.splats,
    baseColor: new THREE.Color(0xd95a20),
    midColor: new THREE.Color(0xf59e0b),
    tipColor: new THREE.Color(0xfde047),
    senescentColor: new THREE.Color(0x73401c),
    subsurfaceColor: new THREE.Color(0xfef08a),
    minY: treePos2.y,
    maxY: -1.0,
    swayStrength: 0.24,
    rootOrigin: treePos2,
  });
  plantMaterials.push(treeSplats2.material);

  const treeGroup2 = new THREE.Group();
  treeGroup2.add(treeMesh2);
  treeGroup2.add(treeSplats2.mesh);
  coralGroup.add(treeGroup2);

  plantLifecycleSim.registerPlant({
    id: 'acropora_amber',
    commonName: 'Sunfire Coral Bush',
    scientificName: 'Dendronephthya aurea',
    morphology: 'acropora_tree',
    origin: treePos2,
    baseScale: new THREE.Vector3(1, 1, 1),
    preferredW: 28,
    wBandwidth: 36,
    stage: 'growing',
    stageProgress: 0.6,
    overallProgress: 0.32,
    age: 42,
    lifespan: 130,
    speedMultiplier: 1.05,
    growthScale: 0.88,
    wiltAmount: 0.0,
    chlorosis: 0.0,
    health: 95,
    sporeEmit: 0.0,
    shedLeavesCount: 0,
    group: treeGroup2,
    stemMesh: treeMesh2,
    stemMaterial: treeMat2,
    splatMesh: treeSplats2.mesh,
    splatMaterial: treeSplats2.material,
  });

  // --- PLANT 3: Macrocystis Giant Kelp 1 (Deep Peat -> Emerald Chlorophyll -> Chartreuse Blades) ---
  const kelpPos1 = new THREE.Vector3(-4.4, -6.6, -3.4);
  const kelpMat1 = createPlantShaderMaterial({
    baseColor: new THREE.Color(0x0f2b18),
    midColor: new THREE.Color(0x16a34a),
    tipColor: new THREE.Color(0xa3e635),
    senescentColor: new THREE.Color(0xb58025),
    minY: kelpPos1.y,
    maxY: 1.5,
    noiseScale: 1.1,
    swayStrength: 0.45,
    rootOrigin: kelpPos1,
  });
  plantMaterials.push(kelpMat1);

  const kelpData1 = createGiantKelpGeometry(kelpPos1, 8, 7.8);
  const kelpMesh1 = new THREE.Mesh(kelpData1.stemGeometry, kelpMat1);
  kelpMesh1.receiveShadow = false;

  const kelpSplats1 = createPlantSplatMesh({
    splats: kelpData1.splats,
    baseColor: new THREE.Color(0x15803d),
    midColor: new THREE.Color(0x22c55e),
    tipColor: new THREE.Color(0xbbf7d0),
    senescentColor: new THREE.Color(0xb58025),
    subsurfaceColor: new THREE.Color(0xa3e635),
    minY: kelpPos1.y,
    maxY: 1.5,
    swayStrength: 0.45,
    rootOrigin: kelpPos1,
  });
  plantMaterials.push(kelpSplats1.material);

  const kelpGroup1 = new THREE.Group();
  kelpGroup1.add(kelpMesh1);
  kelpGroup1.add(kelpSplats1.mesh);
  coralGroup.add(kelpGroup1);

  plantLifecycleSim.registerPlant({
    id: 'giant_kelp_emerald',
    commonName: 'Giant Ribbon Kelp',
    scientificName: 'Macrocystis pyrifera',
    morphology: 'giant_kelp',
    origin: kelpPos1,
    baseScale: new THREE.Vector3(1, 1, 1),
    preferredW: 4,
    wBandwidth: 36,
    stage: 'flourishing',
    stageProgress: 0.35,
    overallProgress: 0.52,
    age: 82,
    lifespan: 160,
    speedMultiplier: 0.95,
    growthScale: 1.0,
    wiltAmount: 0.0,
    chlorosis: 0.0,
    health: 100,
    sporeEmit: 0.6,
    shedLeavesCount: 0,
    group: kelpGroup1,
    stemMesh: kelpMesh1,
    stemMaterial: kelpMat1,
    splatMesh: kelpSplats1.mesh,
    splatMaterial: kelpSplats1.material,
  });

  // --- PLANT 4: Macrocystis Kelp 2 (Abyssal Teal -> Seafoam Aquamarine -> Radiant Cyan) ---
  const kelpPos2 = new THREE.Vector3(8.6, -6.6, -3.4);
  const kelpMat2 = createPlantShaderMaterial({
    baseColor: new THREE.Color(0x082630),
    midColor: new THREE.Color(0x0d9488),
    tipColor: new THREE.Color(0x38bdf8),
    senescentColor: new THREE.Color(0x78602b),
    minY: kelpPos2.y,
    maxY: 1.2,
    noiseScale: 1.15,
    swayStrength: 0.42,
    rootOrigin: kelpPos2,
  });
  plantMaterials.push(kelpMat2);

  const kelpData2 = createGiantKelpGeometry(kelpPos2, 6, 7.2);
  const kelpMesh2 = new THREE.Mesh(kelpData2.stemGeometry, kelpMat2);
  kelpMesh2.receiveShadow = false;

  const kelpSplats2 = createPlantSplatMesh({
    splats: kelpData2.splats,
    baseColor: new THREE.Color(0x0e7490),
    midColor: new THREE.Color(0x06b6d4),
    tipColor: new THREE.Color(0xa5f3fc),
    senescentColor: new THREE.Color(0x78602b),
    subsurfaceColor: new THREE.Color(0x67e8f9),
    minY: kelpPos2.y,
    maxY: 1.2,
    swayStrength: 0.42,
    rootOrigin: kelpPos2,
  });
  plantMaterials.push(kelpSplats2.material);

  const kelpGroup2 = new THREE.Group();
  kelpGroup2.add(kelpMesh2);
  kelpGroup2.add(kelpSplats2.mesh);
  coralGroup.add(kelpGroup2);

  plantLifecycleSim.registerPlant({
    id: 'giant_kelp_cyan',
    commonName: 'Seafoam Ribbon Kelp',
    scientificName: 'Laminaria saccharina',
    morphology: 'giant_kelp',
    origin: kelpPos2,
    baseScale: new THREE.Vector3(1, 1, 1),
    preferredW: 48,
    wBandwidth: 38,
    stage: 'senescent',
    stageProgress: 0.25,
    overallProgress: 0.77,
    age: 115,
    lifespan: 150,
    speedMultiplier: 1.0,
    growthScale: 0.96,
    wiltAmount: 0.22,
    chlorosis: 0.35,
    health: 68,
    sporeEmit: 0.0,
    shedLeavesCount: 3,
    group: kelpGroup2,
    stemMesh: kelpMesh2,
    stemMaterial: kelpMat2,
    splatMesh: kelpSplats2.mesh,
    splatMaterial: kelpSplats2.material,
  });

  // --- PLANT 5: Cabomba Caroliniana (Fine-Feather Milfoil with Nodal Sheaths & Ruby Apical Buds) ---
  const milfoilPos = new THREE.Vector3(-3.2, -6.6, 2.5);
  const milfoilMat = createPlantShaderMaterial({
    baseColor: new THREE.Color(0x1f2113),
    midColor: new THREE.Color(0x2e8b57),
    tipColor: new THREE.Color(0xf43f5e), // ruby apical tips
    senescentColor: new THREE.Color(0x996d28),
    minY: milfoilPos.y,
    maxY: 0.2,
    noiseScale: 1.6,
    swayStrength: 0.36,
    rootOrigin: milfoilPos,
  });
  plantMaterials.push(milfoilMat);

  const milfoilData = createCabombaMilfoilGeometry(milfoilPos, 6.5, 9);
  const milfoilMesh = new THREE.Mesh(milfoilData.stemGeometry, milfoilMat);
  milfoilMesh.receiveShadow = false;

  const milfoilSplats = createPlantSplatMesh({
    splats: milfoilData.splats,
    baseColor: new THREE.Color(0x166534),
    midColor: new THREE.Color(0x22c55e),
    tipColor: new THREE.Color(0xfb7185), // rose apical feather tips
    senescentColor: new THREE.Color(0x996d28),
    subsurfaceColor: new THREE.Color(0x86efac),
    minY: milfoilPos.y,
    maxY: 0.2,
    swayStrength: 0.36,
    rootOrigin: milfoilPos,
  });
  plantMaterials.push(milfoilSplats.material);

  const milfoilGroup = new THREE.Group();
  milfoilGroup.add(milfoilMesh);
  milfoilGroup.add(milfoilSplats.mesh);
  coralGroup.add(milfoilGroup);

  plantLifecycleSim.registerPlant({
    id: 'cabomba_ruby',
    commonName: 'Green & Pink Fanwort',
    scientificName: 'Cabomba caroliniana',
    morphology: 'cabomba_milfoil',
    origin: milfoilPos,
    baseScale: new THREE.Vector3(1, 1, 1),
    preferredW: 10,
    wBandwidth: 36,
    stage: 'growing',
    stageProgress: 0.85,
    overallProgress: 0.40,
    age: 48,
    lifespan: 120,
    speedMultiplier: 1.1,
    growthScale: 0.95,
    wiltAmount: 0.0,
    chlorosis: 0.0,
    health: 98,
    sporeEmit: 0.0,
    shedLeavesCount: 0,
    group: milfoilGroup,
    stemMesh: milfoilMesh,
    stemMaterial: milfoilMat,
    splatMesh: milfoilSplats.mesh,
    splatMaterial: milfoilSplats.material,
  });

  // --- PLANT 6: Echinodorus Amazon Sword (Broad Lanceolate Rosette with Midrib & Secondary Veins) ---
  const swordPos = new THREE.Vector3(-4.6, -6.5, 0.6);
  const swordMat = createPlantShaderMaterial({
    baseColor: new THREE.Color(0x142e1b),
    midColor: new THREE.Color(0x15803d),
    tipColor: new THREE.Color(0x86efac), // luminous pale lime tips
    senescentColor: new THREE.Color(0xa87422),
    minY: swordPos.y,
    maxY: -1.2,
    noiseScale: 1.25,
    swayStrength: 0.28,
    rootOrigin: swordPos,
  });
  plantMaterials.push(swordMat);

  const swordData = createAmazonSwordGeometry(swordPos, 16, 5.2);
  const swordMesh = new THREE.Mesh(swordData.stemGeometry, swordMat);
  swordMesh.receiveShadow = false;

  const swordSplats = createPlantSplatMesh({
    splats: swordData.splats,
    baseColor: new THREE.Color(0x166534),
    midColor: new THREE.Color(0x22c55e),
    tipColor: new THREE.Color(0x4ade80),
    senescentColor: new THREE.Color(0xa87422),
    subsurfaceColor: new THREE.Color(0x86efac),
    minY: swordPos.y,
    maxY: -1.2,
    swayStrength: 0.28,
    rootOrigin: swordPos,
  });
  plantMaterials.push(swordSplats.material);

  const swordGroup = new THREE.Group();
  swordGroup.add(swordMesh);
  swordGroup.add(swordSplats.mesh);
  coralGroup.add(swordGroup);

  plantLifecycleSim.registerPlant({
    id: 'amazon_sword_bleheri',
    commonName: 'Amazon Sword Plant',
    scientificName: 'Echinodorus bleheri',
    morphology: 'amazon_sword',
    origin: swordPos,
    baseScale: new THREE.Vector3(1, 1, 1),
    preferredW: 20,
    wBandwidth: 38,
    stage: 'sprout',
    stageProgress: 0.6,
    overallProgress: 0.09,
    age: 12,
    lifespan: 135,
    speedMultiplier: 0.9,
    growthScale: 0.32,
    wiltAmount: 0.0,
    chlorosis: 0.0,
    health: 90,
    sporeEmit: 0.0,
    shedLeavesCount: 0,
    group: swordGroup,
    stemMesh: swordMesh,
    stemMaterial: swordMat,
    splatMesh: swordSplats.mesh,
    splatMaterial: swordSplats.material,
  });

  // =========================================================================
  // 4b. PROCEDURAL GENOME FLORA SPECTRUM & SPORE COLONIZATION ENGINE
  // =========================================================================

  let dynamicPlantCounter = 1;
  let cultivationSeed = 73856093;

  function removePlantMaterial(mat: THREE.ShaderMaterial | undefined) {
    if (!mat) return;
    const idx = plantMaterials.indexOf(mat);
    if (idx !== -1) plantMaterials.splice(idx, 1);
    mat.dispose();
  }

  function disposePlantRenderResources(plant: BotanicalPlant) {
    if (plant.stemMesh) {
      plant.stemMesh.geometry.dispose();
    }
    if (plant.splatMesh) {
      plant.splatMesh.geometry.dispose();
    }
    removePlantMaterial(plant.stemMaterial);
    removePlantMaterial(plant.splatMaterial);
  }

  function recycleOldestColonistIfNeeded() {
    if (plantLifecycleSim.plants.length < plantLifecycleSim.maxTotalPlants) return;
    const colonist = plantLifecycleSim.plants.find(p => p.isColonist);
    if (!colonist) return;
    plantLifecycleSim.unregisterPlant(colonist.id);
    coralGroup.remove(colonist.group);
    disposePlantRenderResources(colonist);
  }

  function isSpotClearOfObstacles(cx: number, cz: number): boolean {
    // Avoid airstone plume at (-8.0, -2.5)
    if (Math.hypot(cx + 8.0, cz + 2.5) < 1.8) return false;

    for (const rock of rockMap.values()) {
      const rx = rock.position.x;
      const rz = rock.position.z;
      const rad = Math.max(rock.scale.x, rock.scale.z) * 0.95 + 0.95;
      if (Math.hypot(cx - rx, cz - rz) < rad) return false;
    }

    for (const reef of reefMap.values()) {
      const rx = reef.position.x;
      const rz = reef.position.z;
      const rad = Math.max(reef.scale.x, reef.scale.z) * 1.05 + 0.95;
      if (Math.hypot(cx - rx, cz - rz) < rad) return false;
    }

    if (coralEcosystem) {
      const coralZones = coralEcosystem.getExclusionZones();
      for (let i = 0; i < coralZones.length; i++) {
        const czZone = coralZones[i];
        if (Math.hypot(cx - czZone.x, cz - czZone.z) < czZone.radius + 0.55) {
          return false;
        }
      }
    }

    if (seaweedEcosystem) {
      const swZones = seaweedEcosystem.getExclusionZones();
      for (let i = 0; i < swZones.length; i++) {
        const swZone = swZones[i];
        if (Math.hypot(cx - swZone.x, cz - swZone.z) < swZone.radius + 0.45) {
          return false;
        }
      }
    }

    return true;
  }

  function findOpenSubstrateSpot(rngFn: () => number = Math.random): { x: number; y: number; z: number } {
    let bestX = -4.2;
    let bestZ = 2.4;
    let bestMinDist = -1;

    for (let attempt = 0; attempt < 36; attempt++) {
      const cx = -11.5 + rngFn() * 23.0;
      const cz = -3.8 + rngFn() * 6.6;
      if (!isSpotClearOfObstacles(cx, cz)) continue;

      let minDist = Infinity;
      for (let i = 0; i < plantLifecycleSim.plants.length; i++) {
        const p = plantLifecycleSim.plants[i];
        const d = Math.hypot(p.origin.x - cx, p.origin.z - cz);
        if (d < minDist) minDist = d;
      }

      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        bestX = cx;
        bestZ = cz;
      }
      if (minDist >= 2.2) break;
    }

    const activeProj = LandscapeProjection.getActive();
    const groundY = activeProj ? activeProj.getHeightAt(bestX, bestZ) : -6.6;
    return { x: bestX, y: Math.max(-7.1, Math.min(-4.2, groundY)), z: bestZ };
  }

  function createGenomeMeshes(origin: THREE.Vector3, genome: PlantGenome) {
    const geoData = buildGeometryFromGenome(origin, genome);
    const minY = origin.y;
    const maxY = geoData.bounds.maxY + 0.4;

    const baseCol = new THREE.Color(genome.baseColor);
    const midCol = new THREE.Color(genome.midColor);
    const tipCol = new THREE.Color(genome.tipColor);
    const senCol = new THREE.Color(genome.senescentColor);
    const sssCol = new THREE.Color(genome.subsurfaceColor);

    const stemMat = createPlantShaderMaterial({
      baseColor: baseCol,
      midColor: midCol,
      tipColor: tipCol,
      senescentColor: senCol,
      minY,
      maxY,
      noiseScale: 1.2 + genome.alienness * 0.65,
      swayStrength: genome.swayStrength,
      bioluminescence: genome.bioluminescence,
      iridescence: genome.iridescence,
      pulseSpeed: genome.pulseSpeed,
      rootOrigin: origin,
    });
    plantMaterials.push(stemMat);

    const stemMesh = new THREE.Mesh(geoData.stemGeometry, stemMat);
    stemMesh.castShadow = false;
    stemMesh.receiveShadow = false;

    const splatBundle = createPlantSplatMesh({
      splats: geoData.splats,
      baseColor: baseCol.clone().lerp(midCol, 0.35),
      midColor: midCol,
      tipColor: tipCol,
      senescentColor: senCol,
      subsurfaceColor: sssCol,
      minY,
      maxY,
      swayStrength: genome.swayStrength,
      bioluminescence: genome.bioluminescence,
      iridescence: genome.iridescence,
      fenestration: genome.fenestration,
      serration: genome.serration,
      veinGlow: genome.veinGlow,
      pulseSpeed: genome.pulseSpeed,
      rootOrigin: origin,
    });
    plantMaterials.push(splatBundle.material);

    return { stemMesh, stemMat, splatMesh: splatBundle.mesh, splatMat: splatBundle.material };
  }

  function spawnGenomePlant(
    origin: THREE.Vector3,
    genome: PlantGenome,
    opts: {
      id?: string;
      initialStageProgress?: number; // [0..1] overall lifecycle progress
      isColonist?: boolean;
      parentId?: string;
      preferredW?: number;
      wBandwidth?: number;
    } = {}
  ): BotanicalPlant {
    recycleOldestColonistIfNeeded();

    const id = opts.id ?? `genome_flora_${dynamicPlantCounter++}_${genome.seed.toString(16).slice(0, 4)}`;
    const { stemMesh, stemMat, splatMesh, splatMat } = createGenomeMeshes(origin, genome);

    const group = new THREE.Group();
    group.name = id;
    group.add(stemMesh);
    group.add(splatMesh);
    coralGroup.add(group);

    const lifespan = 115 + (genome.seed % 45);
    const overallProgress = opts.initialStageProgress ?? 0.04;
    const age = overallProgress * lifespan;

    const plant: BotanicalPlant = {
      id,
      commonName: genome.commonName,
      scientificName: genome.scientificName,
      morphology: 'procedural_genome',
      origin: origin.clone(),
      baseScale: new THREE.Vector3(1, 1, 1),
      genome,
      generation: genome.generation,
      isColonist: opts.isColonist ?? false,
      parentId: opts.parentId,
      preferredW: opts.preferredW,
      wBandwidth: opts.wBandwidth ?? 36,
      stage: overallProgress < 0.15 ? 'sprout' : overallProgress < 0.45 ? 'growing' : 'flourishing',
      stageProgress: 0.25,
      overallProgress,
      age,
      lifespan,
      speedMultiplier: 0.9 + ((genome.seed % 30) / 100),
      growthScale: overallProgress < 0.15 ? 0.24 : 0.92,
      wiltAmount: 0.0,
      chlorosis: 0.0,
      health: 96,
      sporeEmit: overallProgress >= 0.45 && overallProgress < 0.72 ? 0.45 : 0.0,
      shedLeavesCount: 0,
      group,
      stemMesh,
      stemMaterial: stemMat,
      splatMesh,
      splatMaterial: splatMat,
    };

    plantLifecycleSim.registerPlant(plant);
    return plant;
  }

  // Seed 4 diverse initial showcase flora spanning real-world & xenobotanical morphology across biomes
  const showcaseSeeds: Array<{
    id: string;
    pos: [number, number, number];
    seed: number;
    options: GenerateGenomeOptions;
    progress: number;
    preferredW: number;
  }> = [
    {
      id: 'genome_lace_rosette',
      pos: [1.2, -6.55, 2.6],
      seed: 410921,
      options: { lineage: 'lace_rosette', aliennessBias: 0.14 },
      progress: 0.50,
      preferredW: 6,
    },
    {
      id: 'genome_gorgonian_fan',
      pos: [9.2, -6.5, 2.4],
      seed: 882107,
      options: { lineage: 'gorgonian_fan', aliennessBias: 0.28 },
      progress: 0.36,
      preferredW: 26,
    },
    {
      id: 'genome_helical_spire',
      pos: [-11.2, -6.5, 2.7],
      seed: 553917,
      options: { lineage: 'helical_spire', aliennessBias: 0.86 },
      progress: 0.56,
      preferredW: 76,
    },
    {
      id: 'genome_bladder_tower',
      pos: [11.8, -6.5, -2.8],
      seed: 991243,
      options: { lineage: 'bladder_tower', aliennessBias: 0.92 },
      progress: 0.30,
      preferredW: 54,
    },
  ];

  for (const s of showcaseSeeds) {
    const genome = generatePlantGenome(s.seed, s.options);
    spawnGenomePlant(new THREE.Vector3(s.pos[0], s.pos[1], s.pos[2]), genome, {
      id: s.id,
      initialStageProgress: s.progress,
      isColonist: false,
      preferredW: s.preferredW,
      wBandwidth: 36,
    });
  }

  // Wire Spore Colonization, Novel Cultivation, and In-Place Mutation handlers
  plantLifecycleSim.onSporeColonize = (parent, x, z, seed) => {
    let targetX = x;
    let targetZ = z;
    if (!isSpotClearOfObstacles(targetX, targetZ)) {
      const clearSpot = findOpenSubstrateSpot();
      targetX = clearSpot.x;
      targetZ = clearSpot.z;
    }
    const activeProj = LandscapeProjection.getActive();
    const groundY = activeProj ? activeProj.getHeightAt(targetX, targetZ) : -6.6;
    const origin = new THREE.Vector3(targetX, Math.max(-7.1, Math.min(-4.2, groundY)), targetZ);
    const biomeCtx = plantLifecycleSim.activeBiomeContext;

    const parentGenome =
      parent.genome ??
      generatePlantGenome(seed ^ 0x9e3779b9, {
        lineage:
          biomeCtx && biomeCtx.preferredLineages.length > 0
            ? biomeCtx.preferredLineages[seed % biomeCtx.preferredLineages.length]
            : parent.morphology === 'acropora_tree'
            ? 'reef_branch'
            : parent.morphology === 'giant_kelp'
            ? 'kelp_ribbon'
            : parent.morphology === 'amazon_sword'
            ? 'lace_rosette'
            : 'helical_spire',
        aliennessBias: biomeCtx?.aliennessBias ?? 0.45,
      });

    const childGenome = mutateGenome(parentGenome, seed);
    spawnGenomePlant(origin, childGenome, {
      initialStageProgress: 0.02,
      isColonist: true,
      parentId: parent.id,
      preferredW: biomeCtx?.w ?? parent.preferredW,
      wBandwidth: 38,
    });
  };

  plantLifecycleSim.onCultivateNovel = (options: GenerateGenomeOptions) => {
    cultivationSeed = (cultivationSeed * 1664525 + 1013904223) >>> 0;
    const spot = findOpenSubstrateSpot();
    const biomeCtx = plantLifecycleSim.activeBiomeContext;
    const resolvedOptions: GenerateGenomeOptions = {
      ...options,
      aliennessBias: options.aliennessBias ?? biomeCtx?.aliennessBias,
      lineage:
        options.lineage ??
        (biomeCtx && biomeCtx.preferredLineages.length > 0 && Math.abs((options.aliennessBias ?? 0.5) - 0.5) < 0.1
          ? biomeCtx.preferredLineages[cultivationSeed % biomeCtx.preferredLineages.length]
          : undefined),
    };
    const genome = generatePlantGenome(cultivationSeed, resolvedOptions);
    return spawnGenomePlant(new THREE.Vector3(spot.x, spot.y, spot.z), genome, {
      initialStageProgress: 0.16, // immediately emerges in vigorous growing phase
      isColonist: true,
      preferredW: biomeCtx?.w,
      wBandwidth: 42,
    });
  };

  plantLifecycleSim.onMutatePlant = (plantId: string) => {
    const plant = plantLifecycleSim.plants.find(p => p.id === plantId);
    if (!plant) return null;

    cultivationSeed = (cultivationSeed * 1664525 + 1013904223) >>> 0;
    const baseGenome =
      plant.genome ??
      generatePlantGenome(cultivationSeed ^ 0x517cc1b7, {
        lineage:
          plant.morphology === 'acropora_tree'
            ? 'reef_branch'
            : plant.morphology === 'giant_kelp'
            ? 'kelp_ribbon'
            : plant.morphology === 'amazon_sword'
            ? 'lace_rosette'
            : 'helical_spire',
        aliennessBias: 0.55,
      });

    const nextGenome = mutateGenome(baseGenome, cultivationSeed);
    const { stemMesh, stemMat, splatMesh, splatMat } = createGenomeMeshes(plant.origin, nextGenome);

    // Swap old meshes cleanly in-place inside plant.group
    plant.group.remove(plant.stemMesh);
    if (plant.splatMesh) plant.group.remove(plant.splatMesh);
    disposePlantRenderResources(plant);

    plant.group.add(stemMesh);
    plant.group.add(splatMesh);

    plant.stemMesh = stemMesh;
    plant.stemMaterial = stemMat;
    plant.splatMesh = splatMesh;
    plant.splatMaterial = splatMat;
    plant.genome = nextGenome;
    plant.generation = nextGenome.generation;
    plant.morphology = 'procedural_genome';
    plant.commonName = nextGenome.commonName;
    plant.scientificName = nextGenome.scientificName;
    plant.age = plant.lifespan * 0.22; // Trigger fresh active growth surge
    plant.wiltAmount = 0.0;
    plant.chlorosis = 0.0;
    plant.health = 100;

    return plant;
  };

  // Add drifting plant detritus and luminous spore systems to scene
  coralGroup.add(plantLifecycleSim.detritusMesh);
  coralGroup.add(plantLifecycleSim.sporePoints);

  // 7. Tube Sponges with open osculum rims (anchored dynamically onto live seabed)
  const spongeMat = new THREE.MeshStandardMaterial({
    color: 0xfa8231,
    normalMap: coralMaps.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: coralMaps.roughnessMap,
    roughness: 0.84,
    metalness: 0.06,
  });
  const spongePositions = [
    { x: -4.0, y: -6.7, z: -1.8, h: 2.4, r: 0.38 },
    { x: -3.5, y: -6.7, z: -1.5, h: 1.8, r: 0.32 },
    { x: -4.4, y: -6.7, z: -1.2, h: 1.4, r: 0.28 },
    { x: 4.2, y: -6.7, z: 0.8, h: 2.1, r: 0.35 },
    { x: 4.8, y: -6.7, z: 0.5, h: 1.6, r: 0.3 },
  ];
  const tubeSponges: TubeSpongeAnchorTarget[] = [];

  spongePositions.forEach(sp => {
    const tubeGeo = new THREE.CylinderGeometry(sp.r * 1.1, sp.r * 0.8, sp.h, 12, 1, true);
    const sponge = new THREE.Mesh(tubeGeo, spongeMat);
    sponge.position.set(sp.x, sp.y - 0.16 + sp.h * 0.5, sp.z);
    sponge.rotation.z = (Math.random() - 0.5) * 0.16;
    sponge.rotation.x = (Math.random() - 0.5) * 0.16;
    sponge.receiveShadow = false;
    coralGroup.add(sponge);
    tubeSponges.push({ mesh: sponge, x: sp.x, z: sp.z, height: sp.h });
  });

  // 8. Multi-Phenotype Sea Anemone Ecosystem (6 Morphologies, 30 Unique Phenotypes)
  const anemoneEcosystem = new AnemoneEcosystem(coralGroup);
  const anemoneMesh = anemoneEcosystem.tentacleMesh;
  const anemoneBasePositions: THREE.Vector3[] = [];
  const anemoneAnchors: AnemoneAnchorPoint[] = [];

  // 8b. Multi-Morphology Reef Coral Ecosystem (7 Growth Forms, 18 Colonies)
  coralEcosystem = new CoralEcosystem(
    coralGroup,
    rockTexture,
    rockBumpTexture,
    benthicCausticUniforms,
    coralMaps
  );

  // 8c. Multi-Morphology Seaweed & Seagrass Ecosystem (6 Growth Forms, 20 Clumps)
  seaweedEcosystem = new SeaweedEcosystem(
    coralGroup,
    benthicCausticUniforms
  );

  // 9. Airstone & Micro-Bubbles System (Physical Refractive Meniscus Shader)
  const bubbleCount = 180;
  const bubbleGeo = new THREE.BufferGeometry();
  const bubblePositions = new Float32Array(bubbleCount * 3);
  const bubbleVelocities = new Float32Array(bubbleCount * 3);
  const bubbleSeeds = new Float32Array(bubbleCount);

  for (let i = 0; i < bubbleCount; i++) {
    bubblePositions[i * 3] = -8.0 + (Math.random() - 0.5) * 0.7;
    bubblePositions[i * 3 + 1] = -6.5 + Math.random() * 13.0;
    bubblePositions[i * 3 + 2] = -2.5 + (Math.random() - 0.5) * 0.7;

    bubbleVelocities[i * 3] = (Math.random() - 0.5) * 0.3;
    bubbleVelocities[i * 3 + 1] = 2.0 + Math.random() * 2.5;
    bubbleVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.3;
    bubbleSeeds[i] = 0.72 + Math.random() * 0.68;
  }

  bubbleGeo.setAttribute('position', new THREE.BufferAttribute(bubblePositions, 3));
  bubbleGeo.setAttribute('aSeed', new THREE.BufferAttribute(bubbleSeeds, 1));

  const bubbleMat = createRefractiveBubbleMaterial();

  const bubbleSystem = new THREE.Points(bubbleGeo, bubbleMat);
  bubbleSystem.renderOrder = 3;
  coralGroup.add(bubbleSystem);

  scene.add(coralGroup);

  return {
    coralGroup,
    sandMesh,
    rockMap,
    reefMap,
    tubeSponges,
    coralEcosystem,
    seaweedEcosystem,
    anemoneEcosystem,
    anemoneMesh,
    anemoneBasePositions,
    anemoneAnchors,
    bubbleSystem,
    bubblePositions,
    bubbleVelocities,
    plantMaterials,
    plantLifecycleSim,
    benthicCausticUniforms,
    rockTexture,
    rockBumpTexture,
    rockNormalTexture,
    rockRoughnessTexture,
    coralNormalTexture: coralMaps.normalMap,
  };
}

