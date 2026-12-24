/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { SPECIES_CONFIGS } from '../simulation/species';
import { MorphologicalGrammar } from '../morphology/MorphologicalGrammar';
import { GLSL_PERTURB_NORMAL } from './surfaceMaps';
import { GLSL_CEL_SHADING } from './smoothMath';

/**
 * Organismic Base Spindle Geometry (Task 005 + Option 3).
 *
 * Replaces anatomical fish geometry with a smooth, high-resolution neutral organismic
 * spindle that serves as a canvas for D'Arcy Thompson & Gielis morphological transformations.
 *
 * Invariant:
 *   "Fishiness without fish; organismic expression without anatomical simulation."
 *   Zero eyes, zero scales, zero explicit fin meshes.
 */
export function createFishGeometry(): THREE.BufferGeometry {
  const length = 1.6;
  const segmentsX = 48;
  const segmentsRadial = 28;

  const rings = segmentsX + 1;
  const cols = segmentsRadial + 1;
  const vertexCount = rings * cols;

  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segmentsX; i++) {
    const u = i / segmentsX;
    // Cluster ring density gently toward caudal blade (u ~ 0) and cranial curve (u ~ 1)
    const t = u - 0.095 * Math.sin(u * Math.PI * 2.0);
    const x = (t - 0.5) * length;

    // Smooth closed capsule envelope: vanishes cleanly at t=0 (caudal notch) and t=1 (snout apex),
    // while maintaining full cross-section resolution along the trunk & tail blade.
    const isPole = i === 0 || i === segmentsX;
    const rawSine = Math.max(0, Math.sin(Math.max(0, Math.min(1, t)) * Math.PI));
    const poleTaper = isPole ? 0.0 : Math.pow(rawSine, 0.32);
    const trunkScale = (0.11 + 0.125 * Math.sin(Math.pow(t, 0.72) * Math.PI)) * poleTaper;

    for (let j = 0; j <= segmentsRadial; j++) {
      const v = j / segmentsRadial;
      const theta = v * Math.PI * 2.0;

      const idx = i * cols + j;
      const idx3 = idx * 3;
      const idx2 = idx * 2;

      positions[idx3 + 0] = x;
      positions[idx3 + 1] = Math.sin(theta) * trunkScale;
      positions[idx3 + 2] = Math.cos(theta) * trunkScale;

      uvs[idx2 + 0] = t;
      uvs[idx2 + 1] = v;
    }
  }

  for (let i = 0; i < segmentsX; i++) {
    for (let j = 0; j < segmentsRadial; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);

      // Outward winding around +X axis ((+X) x (+theta) points outward)
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const bodyGeo = new THREE.BufferGeometry();
  bodyGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  bodyGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  bodyGeo.setIndex(indices);
  bodyGeo.computeVertexNormals();

  // Assign clean unit axial normals at closed posterior/anterior poles and weld UV-seam normals
  const normAttr = bodyGeo.getAttribute('normal') as THREE.BufferAttribute;
  for (let j = 0; j <= segmentsRadial; j++) {
    normAttr.setXYZ(j, -1, 0, 0);
    normAttr.setXYZ(segmentsX * cols + j, 1, 0, 0);
  }
  for (let i = 1; i < segmentsX; i++) {
    const seamA = i * cols;
    const seamB = i * cols + segmentsRadial;
    const nx = (normAttr.getX(seamA) + normAttr.getX(seamB)) * 0.5;
    const ny = (normAttr.getY(seamA) + normAttr.getY(seamB)) * 0.5;
    const nz = (normAttr.getZ(seamA) + normAttr.getZ(seamB)) * 0.5;
    const len = Math.hypot(nx, ny, nz) || 1;
    normAttr.setXYZ(seamA, nx / len, ny / len, nz / len);
    normAttr.setXYZ(seamB, nx / len, ny / len, nz / len);
  }
  normAttr.needsUpdate = true;

  bodyGeo.computeBoundingSphere();

  return bodyGeo;
}

export function createFishShaderMaterial(): THREE.ShaderMaterial {
  const speciesBodyColors: THREE.Vector3[] = [];
  const speciesStripeColors: THREE.Vector3[] = [];
  const speciesFinColors: THREE.Vector3[] = [];
  const speciesBiolumColors: THREE.Vector3[] = [];

  SPECIES_CONFIGS.forEach((s) => {
    speciesBodyColors.push(new THREE.Vector3(s.bodyColor[0], s.bodyColor[1], s.bodyColor[2]));
    speciesStripeColors.push(new THREE.Vector3(s.stripeColor[0], s.stripeColor[1], s.stripeColor[2]));
    speciesFinColors.push(new THREE.Vector3(s.finColor[0], s.finColor[1], s.finColor[2]));
    speciesBiolumColors.push(new THREE.Vector3(s.bioluminescentColor[0], s.bioluminescentColor[1], s.bioluminescentColor[2]));
  });

  const grammarGLSL = MorphologicalGrammar.getGLSLGrammarFunction();

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeskLampPos: { value: new THREE.Vector3(-17.85, 2.8, 1.65) },
      uDeskLampColor: { value: new THREE.Color(0xffecd0) },
      uDeskLampIntensity: { value: 0.5 },
      uWaterColor: { value: new THREE.Color(0x0c3b52) },
      uCausticStrength: { value: 0.8 },
      uSchoolCenter: { value: new THREE.Vector3(0, 0, 0) },
      uProjectionMode: { value: 0.0 },
      uSpeciesBodyColors: { value: speciesBodyColors },
      uSpeciesStripeColors: { value: speciesStripeColors },
      uSpeciesFinColors: { value: speciesFinColors },
      uSpeciesBiolumColors: { value: speciesBiolumColors },
    },
    vertexShader: `
      // Total active attributes: 3 (pos/norm/uv) + 4 (instanceMatrix) + 8 (custom) = 15 <= 16 WebGL limit
      attribute vec4 aMorphology; // x: aspect, y: bodyDepth, z: taper, w: massDistribution
      attribute vec4 aSignature;  // x: flexibility, y: posteriorExpression, z: surfaceComplexity, w: asymmetryBias
      attribute vec4 aPosture;    // x: curvature, y: compression, z: twist, w: propulsionTension
      attribute float aWavePhase;
      attribute vec4 aBoidState;  // x: projectionCue, y: temporalAlpha, z: speciesIndex, w: bioluminescence
      attribute vec4 aBauplan;    // x: lateralWingFlare, y: dorsalVentralKeel, z: locomotionRegime, w: allometryFilament
      attribute vec4 aGielis;     // x: m, y: n1, z: n2, w: n3
      attribute vec4 aEidonomy;   // x: pattern + turingFreq*0.01, y: legacy packed, z: chromatophoreFlush, w: photophoreBase
      attribute vec3 aPigment;    // x: continuous expressedColorVariant, y: continuous expressedIridescence, z: immutable baseColorVariant

      varying vec3 vNormal;
      varying vec3 vWorldPosition;
      varying vec3 vViewPosition;
      varying float vProjectionCue;
      varying float vTemporalAlpha;
      varying float vSpeciesIndex;
      varying float vBioluminescence;
      varying vec3 vLocalPos;
      varying vec3 vRawPos;
      varying float vSpineT;
      varying float vTension;
      varying vec4 vBauplan;
      varying vec4 vEidonomy;
      varying vec3 vPigment;

      uniform float uTime;

      ${grammarGLSL}

      void main() {
        vProjectionCue = aBoidState.x;
        vTemporalAlpha = aBoidState.y;
        vSpeciesIndex = aBoidState.z;
        vBioluminescence = aBoidState.w;
        vTension = aPosture.w;
        vBauplan = aBauplan;
        vEidonomy = aEidonomy;
        vPigment = aPigment;
        vRawPos = position;

        float baseLength = 1.6;
        vSpineT = clamp((position.x + baseLength * 0.5) / baseLength, 0.0, 1.0);

        // Execute Option 3 procedural morphological grammar on vertex
        vec3 deformedPos = applyMorphologicalGrammarEx(
          position, aMorphology, aSignature, aPosture, aWavePhase, aBauplan, aGielis
        );
        vLocalPos = deformedPos;

        // Orthonormal surface tangent finite differences with pole singularity safeguard
        float eps = 0.022;
        vec3 dX = applyMorphologicalGrammarEx(position + vec3(eps, 0.0, 0.0), aMorphology, aSignature, aPosture, aWavePhase, aBauplan, aGielis) -
                  applyMorphologicalGrammarEx(position - vec3(eps, 0.0, 0.0), aMorphology, aSignature, aPosture, aWavePhase, aBauplan, aGielis);

        vec3 tangC = abs(normal.x) < 0.96
          ? normalize(cross(vec3(1.0, 0.0, 0.0), normal))
          : vec3(0.0, 1.0, 0.0);
        vec3 dC = applyMorphologicalGrammarEx(position + tangC * eps, aMorphology, aSignature, aPosture, aWavePhase, aBauplan, aGielis) -
                  applyMorphologicalGrammarEx(position - tangC * eps, aMorphology, aSignature, aPosture, aWavePhase, aBauplan, aGielis);

        vec3 rawCross = cross(dX, dC);
        float crossLen = length(rawCross);
        vec3 deformedNormal = crossLen > 1e-5 ? rawCross / crossLen : normal;
        if (dot(deformedNormal, normal) < 0.0) {
          deformedNormal = -deformedNormal;
        }

        // Apply instance transform matrix
        vec4 worldPos = instanceMatrix * vec4(deformedPos, 1.0);
        vWorldPosition = worldPos.xyz;

        // Transform normal to world space (guard degenerate pole/scale vectors)
        vec3 worldNormRaw = (instanceMatrix * vec4(deformedNormal, 0.0)).xyz;
        vNormal = dot(worldNormRaw, worldNormRaw) > 1e-8 ? normalize(worldNormRaw) : vec3(0.0, 1.0, 0.0);

        vec4 mvPosition = modelViewMatrix * worldPos;
        vViewPosition = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vWorldPosition;
      varying vec3 vViewPosition;
      varying float vProjectionCue;
      varying float vTemporalAlpha;
      varying float vSpeciesIndex;
      varying float vBioluminescence;
      varying vec3 vLocalPos;
      varying vec3 vRawPos;
      varying float vSpineT;
      varying float vTension;
      varying vec4 vBauplan;
      varying vec4 vEidonomy;
      varying vec3 vPigment;

      uniform float uTime;
      uniform vec3 uDeskLampPos;
      uniform vec3 uDeskLampColor;
      uniform float uDeskLampIntensity;
      uniform vec3 uWaterColor;
      uniform float uCausticStrength;
      uniform vec3 uSchoolCenter;
      uniform float uProjectionMode;

      uniform vec3 uSpeciesBodyColors[6];
      uniform vec3 uSpeciesStripeColors[6];
      uniform vec3 uSpeciesFinColors[6];
      uniform vec3 uSpeciesBiolumColors[6];

      ${GLSL_PERTURB_NORMAL}
      ${GLSL_CEL_SHADING}

      // Smooth hue rotation for natural intra-species genetic pigment diversity
      vec3 shiftMorphHue(vec3 col, float angleRad) {
        float c = cos(angleRad);
        float s = sin(angleRad);
        vec3 k = vec3(0.577350269);
        return col * c + cross(k, col) * s + k * dot(k, col) * (1.0 - c);
      }

      void main() {
        if (vTemporalAlpha < 0.01) {
          discard;
        }

        int spIdx = int(clamp(vSpeciesIndex + 0.5, 0.0, 5.0));
        vec3 baseColor = uSpeciesBodyColors[spIdx];
        vec3 stripeColor = uSpeciesStripeColors[spIdx];
        vec3 finColor = uSpeciesFinColors[spIdx];
        vec3 biolumColor = uSpeciesBiolumColors[spIdx];

        vec3 normal = dot(vNormal, vNormal) > 1e-8 ? normalize(vNormal) : vec3(0.0, 1.0, 0.0);
        vec3 viewDir = dot(vViewPosition, vViewPosition) > 1e-8 ? normalize(vViewPosition) : vec3(0.0, 0.0, 1.0);

        // Decode continuous Eidonomy & pigment state (no floor/fract quantization steps)
        float turingFreq = max(4.0, fract(vEidonomy.x) * 100.0);
        float colorVariant = clamp(vPigment.x, 0.0, 1.0);
        float iridStrength = clamp(vPigment.y, 0.15, 1.0);
        float baseVariant = clamp(vPigment.z, 0.0, 1.0);
        float chromaFlush = vEidonomy.z;
        float photophoreDensity = vEidonomy.w;
        float centeredVar = colorVariant - 0.5;
        // Drive time-dependent drift and hue cycling from the immutable per-individual
        // baseVariant so growing uTime never magnifies pigment fluctuations into phase jumps.
        float patternDrift = uTime * (0.10 + baseVariant * 0.08);
        float pigmentWave = sin(uTime * (0.14 + baseVariant * 0.06) +
          baseVariant * 6.2831853 + vWorldPosition.y * 0.72 + vWorldPosition.x * 0.19);

        // Smooth anatomical fin-membrane masks derived from manifold coordinates
        float rCrossRaw = length(vRawPos.yz);
        float dirYRaw = rCrossRaw > 1e-5 ? vRawPos.y / rCrossRaw : 0.0;
        float dirZRaw = rCrossRaw > 1e-5 ? vRawPos.z / rCrossRaw : 0.0;
        float tailFinMask = smoothstep(0.22, 0.04, vSpineT);
        float dorsalFinMask = smoothstep(0.45, 0.85, dirYRaw) * max(0.0, sin(clamp((vSpineT - 0.28) / 0.36, 0.0, 1.0) * 3.14159265));
        float analFinMask = smoothstep(0.50, 0.85, -dirYRaw) * max(0.0, sin(clamp((vSpineT - 0.20) / 0.24, 0.0, 1.0) * 3.14159265));
        float pecFinMask = (vBauplan.x < 0.5)
          ? smoothstep(0.48, 0.85, abs(dirZRaw)) * smoothstep(0.35, -0.35, dirYRaw) * max(0.0, sin(clamp((vSpineT - 0.46) / 0.24, 0.0, 1.0) * 3.14159265))
          : 0.0;
        float finMembrane = clamp(max(max(tailFinMask, dorsalFinMask), max(analFinMask, pecFinMask)), 0.0, 1.0);

        // ---------------------------------------------------------------------
        // ORGANISMIC EIDONOMY: SPECIES-AUTHENTIC LIVERY & MORPH VARIATION
        // ---------------------------------------------------------------------
        float dorsal = smoothstep(-0.10, 0.22, vLocalPos.y);
        float ventral = smoothstep(0.10, -0.22, vLocalPos.y);
        float lateralCanal = smoothstep(0.11, 0.015, abs(vLocalPos.y));
        float radialMargin = smoothstep(0.10, 0.23, abs(vRawPos.z));

        vec3 organismColor = baseColor;
        float photophoreGlow = 0.0;

        if (spIdx == 0) {
          // 0. Titan Leviathan: slate-indigo dorsum, silver-pewter flanks, burnished gold keel & photophore chain
          vec3 dorsalIndigo = shiftMorphHue(baseColor * 0.72, centeredVar * 0.62);
          vec3 silverFlank = mix(vec3(0.62, 0.69, 0.78), baseColor * 1.45, 0.32 + colorVariant * 0.25);
          vec3 bellyPewter = vec3(0.76, 0.82, 0.88);
          organismColor = mix(silverFlank, dorsalIndigo, dorsal * 0.82);
          organismColor = mix(organismColor, bellyPewter, ventral * 0.68);
          organismColor = mix(organismColor, stripeColor, lateralCanal * 0.72 + dorsalFinMask * 0.65);

          float ventralTrack = smoothstep(0.05, -0.14, vLocalPos.y) * smoothstep(0.08, 0.92, vSpineT);
          float chainWave = pow(max(0.0, sin(vSpineT * turingFreq * 2.2 + patternDrift)), 6.0);
          photophoreGlow = ventralTrack * chainWave * 1.35 + lateralCanal * 0.42;
        } else if (spIdx == 1) {
          // 1. Celestial Ray: deep midnight-teal dorsal cape vs pearl-ivory belly + aqua constellation ocelli
          vec3 dorsalCape = shiftMorphHue(baseColor, centeredVar * 0.68);
          vec3 ventralBelly = mix(finColor, vec3(0.92, 0.95, 0.98), 0.35);
          float dorsalMask = smoothstep(-0.04, 0.07, vRawPos.y);
          organismColor = mix(ventralBelly, dorsalCape, dorsalMask);

          vec2 uvField = vec2(vSpineT * (turingFreq + colorVariant * 2.5) + patternDrift, vRawPos.z * turingFreq * 2.1 + patternDrift * 0.38);
          float hex = cos(uvField.x) +
                      cos(0.5 * uvField.x + 0.866 * uvField.y) +
                      cos(-0.5 * uvField.x + 0.866 * uvField.y);
          float ocelli = smoothstep(1.35, 2.35, hex) * dorsalMask;
          float ocelliCore = smoothstep(2.05, 2.65, hex) * dorsalMask;
          organismColor = mix(organismColor, stripeColor, ocelli * 0.88);
          organismColor = mix(organismColor, stripeColor * 0.82, radialMargin * dorsalMask * 0.55);
          photophoreGlow = (ocelliCore * 1.25 + radialMargin * 0.78);
        } else if (spIdx == 2) {
          // 2. Neon Tetra (Paracheirodon): silvery anterior belly, electric neon-cyan dorsal stripe, scarlet rear blaze
          vec3 neonCyan = shiftMorphHue(baseColor, centeredVar * 0.58);
          vec3 crimsonRear = shiftMorphHue(stripeColor, centeredVar * 0.78);
          vec3 silverBelly = vec3(0.84, 0.89, 0.94);
          vec3 oliveBack = vec3(0.14, 0.28, 0.34);

          organismColor = mix(silverBelly, oliveBack, smoothstep(0.04, 0.20, vLocalPos.y));
          float neonBand = smoothstep(-0.03, 0.08, vLocalPos.y) * smoothstep(0.14, -0.02, vLocalPos.y - 0.07) * smoothstep(0.28, 0.52, vSpineT);
          float crimsonZone = (1.0 - smoothstep(0.42, 0.64, vSpineT)) * smoothstep(0.10, -0.04, vLocalPos.y);
          organismColor = mix(organismColor, neonCyan, clamp(neonBand * 1.25, 0.0, 1.0));
          organismColor = mix(organismColor, crimsonRear, clamp(crimsonZone * 1.15, 0.0, 1.0));
          photophoreGlow = neonBand * 0.85 + crimsonZone * 0.35;
        } else if (spIdx == 3) {
          // 3. Golden Guppy (Fancy Cobra/Flame): sunlit gold anterior, emerald/opal cobra speckles, fiery orange-crimson tail fan
          vec3 goldBody = shiftMorphHue(baseColor, centeredVar * 0.72);
          vec3 flameTail = shiftMorphHue(stripeColor, centeredVar * 0.78);
          vec3 cobraSpotCol = mix(vec3(0.16, 0.78, 0.58), vec3(0.12, 0.14, 0.18), smoothstep(0.45, 0.65, colorVariant));

          float tailTransition = 1.0 - smoothstep(0.20, 0.56, vSpineT);
          organismColor = mix(goldBody * 1.05, goldBody * 0.76, dorsal * 0.35);
          organismColor = mix(organismColor, vec3(0.99, 0.90, 0.66), ventral * 0.42 * (1.0 - tailTransition));
          organismColor = mix(organismColor, flameTail, tailTransition * 0.92);

          float cobraCells = smoothstep(0.52, 0.88, sin(vSpineT * turingFreq * 2.2 + colorVariant * 6.28 + patternDrift) * cos(vLocalPos.y * turingFreq * 2.6));
          float midMask = smoothstep(0.15, 0.45, vSpineT) * (1.0 - smoothstep(0.65, 0.85, vSpineT));
          organismColor = mix(organismColor, cobraSpotCol, cobraCells * midMask * 0.55);
          photophoreGlow = tailTransition * 0.42 + cobraCells * 0.25;
        } else if (spIdx == 4) {
          // 4. Azure Discus (Symphysodon): warm cinnamon-ochre base, 7 dark vertical bars, electric turquoise labyrinth striations, ruby rim
          vec3 discusBase = shiftMorphHue(baseColor, centeredVar * 0.70);
          vec3 turqStripe = shiftMorphHue(stripeColor, centeredVar * 0.62);
          float vertBars = smoothstep(0.35, 0.85, sin(vSpineT * 24.0 + 0.6));
          organismColor = mix(discusBase, discusBase * 0.45, vertBars * 0.42);

          float warp = sin(vLocalPos.y * 9.0 + vSpineT * 3.4 + colorVariant * 3.14 + patternDrift) * 0.42;
          float labyrinth = sin((vLocalPos.y * turingFreq * 1.35 + vSpineT * 6.0 + warp + patternDrift) * 1.5);
          float turqBand = smoothstep(0.10, 0.68, labyrinth);
          organismColor = mix(organismColor, turqStripe, turqBand * 0.84);

          float rimBand = max(dorsalFinMask, analFinMask);
          organismColor = mix(organismColor, finColor, rimBand * 0.75);
          photophoreGlow = turqBand * 0.55 + rimBand * 0.28;
        } else {
          // 5. Bioluminescent Tang: royal ultraviolet-plum body, neon magenta reef bars & unmistakable canary-gold tail wedge
          vec3 tangBody = shiftMorphHue(baseColor, centeredVar * 0.72);
          vec3 tangBar = shiftMorphHue(stripeColor, centeredVar * 0.66);
          float warp = sin(vLocalPos.y * 8.5 + vSpineT * 3.0 + patternDrift) * 0.42;
          float labyrinth = sin((vSpineT * turingFreq + warp + patternDrift) * 1.6);
          float stripeBand = smoothstep(0.18, 0.74, labyrinth);
          float barPulse = smoothstep(0.45, 0.92, -labyrinth) * (1.0 - radialMargin * 0.4);

          organismColor = mix(tangBody * 0.88, tangBody * 1.24, ventral * 0.32);
          organismColor = mix(organismColor, tangBar, stripeBand * 0.80);

          // Vivid canary-gold caudal blade & peduncle scalpel accent
          float caudalGold = smoothstep(0.32, 0.14, vSpineT);
          organismColor = mix(organismColor, finColor, caudalGold * 0.94);
          photophoreGlow = barPulse * 1.05 + lateralCanal * 0.50 + caudalGold * 0.35;
        }

        // Living chromatophore cycle: hue migration and saturation breathing are
        // per-individual, phase-offset, and deliberately slower than locomotion.
        vec3 cycledPigment = shiftMorphHue(organismColor, pigmentWave * (0.16 + iridStrength * 0.13));
        organismColor = mix(organismColor, cycledPigment, 0.72);
        organismColor *= 0.94 + 0.12 * (0.5 + 0.5 * pigmentWave);

        // Translucent sculpted fin membrane tint using species-specific finColor & ray striation
        if (finMembrane > 0.01) {
          float finRay = 0.88 + 0.12 * sin(vLocalPos.y * 36.0 + vSpineT * 28.0);
          vec3 finTint = mix(finColor, shiftMorphHue(finColor, centeredVar * 0.22), 0.5) * finRay;
          organismColor = mix(organismColor, finTint, finMembrane * 0.56);
        }

        // Subtle cranial operculum shadow contour separating anterior head capsule from trunk
        float operculumArch = vSpineT - 0.72 + abs(vLocalPos.y) * 0.18;
        float operculumShadow = exp(-pow(operculumArch / 0.022, 2.0)) * (1.0 - smoothstep(0.18, 0.32, abs(vLocalPos.y)));
        organismColor *= (1.0 - operculumShadow * 0.16);

        // Screen-space derivative bump mapping: fin-ray ridges, gill operculum lip, lateral canal & silky dermal micro-relief
        float finRayRelief = sin(vLocalPos.y * 36.0 + vSpineT * 28.0) * finMembrane * 0.58;
        float lateralGroove = -lateralCanal * (1.0 - finMembrane) * 0.18 * smoothstep(0.15, 0.72, vSpineT);
        float dermalWave = sin(vSpineT * turingFreq * 1.4 + vLocalPos.y * 12.0) * 0.055 * (1.0 - finMembrane);
        float morphBumpH = finRayRelief + operculumShadow * 0.34 + lateralGroove + dermalWave;
        float bumpWeight = 0.028 * smoothstep(0.55, 0.98, vTemporalAlpha);
        normal = chronosPerturbNormal(vWorldPosition, normal, morphBumpH, bumpWeight);
        float NdotV = clamp(dot(normal, viewDir), 0.0, 1.0);
        float fresnel = pow(max(1.0 - NdotV, 1e-4), 2.2);

        // Chromatophore Physiological Response: cryptic dulling vs sympathetic/forage flush
        float flushMix = clamp(chromaFlush, -0.45, 1.0);
        if (flushMix < 0.0) {
          float luma = dot(organismColor, vec3(0.299, 0.587, 0.114));
          organismColor = mix(organismColor, vec3(luma) * 0.78, -flushMix * 0.95);
        } else {
          organismColor = mix(organismColor, mix(stripeColor, biolumColor, 0.35), flushMix * 0.40);
          photophoreGlow *= (1.0 + flushMix * 0.75);
        }

        // Structural iridescence shimmer along oblique angles (scaled gently so warm hues stay rich)
        float filmCos = cos(NdotV * 5.2 + vSpineT * 3.5);
        vec3 iridTint = mix(organismColor, biolumColor, 0.35 + 0.35 * filmCos);
        organismColor = mix(organismColor, iridTint, fresnel * iridStrength * 0.34);

        // Balanced aquatic lighting preserving true species pigment saturation
        vec3 ambient = uWaterColor * 0.44 + vec3(0.18, 0.20, 0.23);

        // Directional overhead sun rays with soft 3-stop cel banding for crisp form separation
        vec3 sunDir = normalize(vec3(0.25, 1.0, 0.25));
        float NdotL = max(dot(normal, sunDir), 0.0);
        float fishBand = mix(NdotL, celDiffuse3(NdotL), 0.65);
        vec3 diffuse = fishBand * vec3(0.58, 0.63, 0.66);

        // Subsurface translucent backlighting through thin caudal, dorsal & pectoral membranes
        float sunForwardScatter = pow(max(dot(-sunDir, viewDir) * 0.5 + 0.5, 1e-4), 2.0);
        vec3 finSSS = finMembrane * (0.12 + 0.22 * sunForwardScatter) * mix(finColor, stripeColor, 0.32);

        // Dynamic surface caustic ripples (gentle underwater dapples without overexposure)
        float caustic = sin(vWorldPosition.x * 2.1 + uTime * 2.4) *
                        sin(vWorldPosition.z * 2.3 + uTime * 2.0) *
                        sin((vWorldPosition.x + vWorldPosition.z) * 1.6 - uTime * 1.7);
        caustic = pow(max(caustic, 1e-4), 3.0) * uCausticStrength * 0.16;
        diffuse += vec3(0.28, 0.64, 0.85) * caustic;

        // Desk lamp soft diffuse lighting
        vec3 lampVec = uDeskLampPos - vWorldPosition;
        float lampDist = length(lampVec);
        vec3 lampDir = lampDist > 1e-4 ? lampVec / lampDist : vec3(0.0, 1.0, 0.0);
        float lampAtten = 1.0 / (1.0 + lampDist * 0.05);
        float lampWrap = max((dot(normal, lampDir) + 0.4) / 1.4, 1e-4);
        vec3 lampDiffuse = pow(lampWrap, 1.3) * uDeskLampColor * uDeskLampIntensity * lampAtten * 0.32;

        // Crisp stylized wet-mucus specular pill on trunk musculature
        vec3 halfSun = dot(sunDir + viewDir, sunDir + viewDir) > 1e-6 ? normalize(sunDir + viewDir) : normal;
        float sunSpecRaw = pow(max(dot(normal, halfSun), 1e-4), 56.0);
        float sunSpec = smoothstep(0.18, 0.34, sunSpecRaw) * (0.20 + iridStrength * 0.10);
        vec3 halfLamp = dot(lampDir + viewDir, lampDir + viewDir) > 1e-6 ? normalize(lampDir + viewDir) : normal;
        float lampSpec = pow(max(dot(normal, halfLamp), 1e-4), 36.0) * uDeskLampIntensity * lampAtten * 0.20;
        vec3 wetSpecular = (sunSpec * vec3(0.86, 0.96, 1.0) + lampSpec * uDeskLampColor) * (1.0 - finMembrane * 0.55);

        // Restrained translucent edge Fresnel rim so fish keep crisp silhouette instead of glowing mush
        vec3 rim = fresnel * (organismColor * 0.14 + finColor * 0.08);

        // Photophore & lateral bioluminescence (modulated by tension, time & density)
        float biolumPulse = vBioluminescence * photophoreDensity * (0.50 + 0.50 * sin(uTime * 3.2 + vWorldPosition.x * 0.9));
        vec3 emission = biolumColor * biolumPulse * (photophoreGlow * 0.38 + fresnel * 0.10);

        // Final lit color + subtle cool-indigo ink contour along grazing silhouette
        vec3 finalColor = organismColor * (ambient + diffuse + lampDiffuse) + finSSS + wetSpecular + rim + emission;
        float contourWeight = smoothstep(0.35, 0.95, vTemporalAlpha);
        finalColor = applyCelContour(finalColor, NdotV, 0.27, 0.075, 0.58 * contourWeight, vec3(0.015, 0.032, 0.058));

        // 4D Temporal phase dispersion shimmer
        if (vTemporalAlpha < 0.95) {
          float phaseFactor = 1.0 - vTemporalAlpha;
          finalColor.r += phaseFactor * 0.16 * sin(uTime * 7.0 + vWorldPosition.y * 3.0);
          finalColor.b += phaseFactor * 0.22 * cos(uTime * 7.0 + vWorldPosition.x * 3.0);
          finalColor += vec3(0.08, 0.20, 0.28) * fresnel * phaseFactor;
        }

        // Slice & Diagnostic-W projection shading (modes 1-3; mode 0 stays untouched)
        if (uProjectionMode > 0.5) {
          float cue = clamp(vProjectionCue, -1.0, 1.0);
          vec3 pastTint = vec3(0.95, 0.36, 0.56);
          vec3 zeroTint = vec3(0.26, 0.85, 0.98);
          vec3 futureTint = vec3(0.98, 0.72, 0.20);
          if (uProjectionMode >= 2.5) {
            // Mode 3: Continuous diverging diagnostic w-colormap preserving form shading
            vec3 diagCol = cue < 0.0
              ? mix(zeroTint, pastTint, clamp(-cue * 1.25, 0.0, 1.0))
              : mix(zeroTint, futureTint, clamp(cue * 1.25, 0.0, 1.0));
            float luma = dot(finalColor, vec3(0.299, 0.587, 0.114));
            vec3 shadedDiag = diagCol * (0.42 + 0.85 * luma) + fresnel * diagCol * 0.26;
            finalColor = mix(finalColor, shadedDiag, 0.62);
          } else {
            // Modes 1 & 2: Adjacent slices & Multi-slice comparison preserve primary slice pigment
            if (cue < -0.35) {
              finalColor = mix(finalColor, pastTint * (0.55 + 0.5 * NdotL) + fresnel * pastTint * 0.25, 0.54);
            } else if (cue > 0.35) {
              vec3 compTint = vec3(0.18, 0.90, 0.78);
              finalColor = mix(finalColor, compTint * (0.55 + 0.5 * NdotL) + fresnel * compTint * 0.25, 0.54);
            } else if (abs(cue) > 0.12) {
              vec3 overlapTint = mix(vec3(0.56, 0.42, 0.96), vec3(0.28, 0.85, 0.95), step(0.0, cue));
              finalColor = mix(finalColor, overlapTint * (0.55 + 0.45 * NdotL), 0.34);
            }
          }
        }

        // Soft hue-preserving highlight ceiling so fish keep rich pigment and never clip white or bloom
        float fishPeak = max(finalColor.r, max(finalColor.g, finalColor.b));
        if (fishPeak > 0.78) {
          float compressedPeak = 0.78 + 0.16 * ((fishPeak - 0.78) / (0.24 + (fishPeak - 0.78)));
          finalColor *= compressedPeak / fishPeak;
        }

        // Pigment and fin pattern masks affect colour/lighting only. They must
        // never punch translucent bands through the organism's body surface.
        // Temporal alpha is reserved exclusively for intentional 4D slice echoes.
        gl_FragColor = vec4(finalColor, clamp(vTemporalAlpha, 0.0, 1.0));
      }
    `,
    // The fish is a closed, opaque skin manifold in the present slice.
    // Depth writes prevent back surfaces and overlapping instances bleeding
    // through the visible skin. Temporal echoes retain their shader alpha.
    transparent: true,
    depthWrite: true,
    blending: THREE.NormalBlending,
    side: THREE.FrontSide,
  });

  return material;
}


/**
 * Instanced fish cast shadows from the same procedural morphology used by the
 * visible pass. Only the present-time body contributes: temporal slice echoes
 * are intentionally excluded to prevent ghost silhouettes on the substrate.
 */
export function createFishShadowDepthMaterial(
  source: THREE.ShaderMaterial
): THREE.ShaderMaterial {
  const depthMaterial = new THREE.ShaderMaterial({
    uniforms: source.uniforms,
    vertexShader: source.vertexShader,
    fragmentShader: `#include <packing>
      varying float vTemporalAlpha;

      void main() {
        if (vTemporalAlpha < 0.95) discard;
        gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
      }
    `,
    side: THREE.FrontSide,
    depthTest: true,
    depthWrite: true,
    transparent: false,
    toneMapped: false,
  });
  depthMaterial.name = 'FishShadowDepthMaterial';
  depthMaterial.customProgramCacheKey = () => 'fish-shadow-depth-v1';
  return depthMaterial;
}
