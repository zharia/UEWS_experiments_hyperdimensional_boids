/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { SPECIES_CONFIGS } from '../simulation/species';
import { MorphologicalGrammar } from '../morphology/MorphologicalGrammar';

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
  const speciesBiolumColors: THREE.Vector3[] = [];

  SPECIES_CONFIGS.forEach((s) => {
    speciesBodyColors.push(new THREE.Vector3(s.bodyColor[0], s.bodyColor[1], s.bodyColor[2]));
    speciesStripeColors.push(new THREE.Vector3(s.stripeColor[0], s.stripeColor[1], s.stripeColor[2]));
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
      uSpeciesBodyColors: { value: speciesBodyColors },
      uSpeciesStripeColors: { value: speciesStripeColors },
      uSpeciesBiolumColors: { value: speciesBiolumColors },
    },
    vertexShader: `
      // Total active attributes: 3 (pos/norm/uv) + 4 (instanceMatrix) + 8 (custom) = 15 <= 16 WebGL limit
      attribute vec4 aMorphology; // x: aspect, y: bodyDepth, z: taper, w: massDistribution
      attribute vec4 aSignature;  // x: flexibility, y: posteriorExpression, z: surfaceComplexity, w: asymmetryBias
      attribute vec4 aPosture;    // x: curvature, y: compression, z: twist, w: propulsionTension
      attribute float aWavePhase;
      attribute vec4 aBoidState;  // x: speed, y: temporalAlpha, z: speciesIndex, w: bioluminescence
      attribute vec4 aBauplan;    // x: lateralWingFlare, y: dorsalVentralKeel, z: locomotionRegime, w: allometryFilament
      attribute vec4 aGielis;     // x: m, y: n1, z: n2, w: n3
      attribute vec4 aEidonomy;   // x: pattern + turingFreq*0.01, y: iridescenceBase, z: chromatophoreFlush, w: photophoreBase

      varying vec3 vNormal;
      varying vec3 vWorldPosition;
      varying vec3 vViewPosition;
      varying float vTemporalAlpha;
      varying float vSpeciesIndex;
      varying float vBioluminescence;
      varying vec3 vLocalPos;
      varying vec3 vRawPos;
      varying float vSpineT;
      varying float vTension;
      varying vec4 vBauplan;
      varying vec4 vEidonomy;

      uniform float uTime;

      ${grammarGLSL}

      void main() {
        vTemporalAlpha = aBoidState.y;
        vSpeciesIndex = aBoidState.z;
        vBioluminescence = aBoidState.w;
        vTension = aPosture.w;
        vBauplan = aBauplan;
        vEidonomy = aEidonomy;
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

        // Transform normal to world space
        vNormal = normalize((instanceMatrix * vec4(deformedNormal, 0.0)).xyz);

        vec4 mvPosition = modelViewMatrix * worldPos;
        vViewPosition = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vWorldPosition;
      varying vec3 vViewPosition;
      varying float vTemporalAlpha;
      varying float vSpeciesIndex;
      varying float vBioluminescence;
      varying vec3 vLocalPos;
      varying vec3 vRawPos;
      varying float vSpineT;
      varying float vTension;
      varying vec4 vBauplan;
      varying vec4 vEidonomy;

      uniform float uTime;
      uniform vec3 uDeskLampPos;
      uniform vec3 uDeskLampColor;
      uniform float uDeskLampIntensity;
      uniform vec3 uWaterColor;
      uniform float uCausticStrength;
      uniform vec3 uSchoolCenter;

      uniform vec3 uSpeciesBodyColors[6];
      uniform vec3 uSpeciesStripeColors[6];
      uniform vec3 uSpeciesBiolumColors[6];

      void main() {
        if (vTemporalAlpha < 0.01) {
          discard;
        }

        int spIdx = int(clamp(vSpeciesIndex + 0.5, 0.0, 5.0));
        vec3 baseColor = uSpeciesBodyColors[spIdx];
        vec3 stripeColor = uSpeciesStripeColors[spIdx];
        vec3 biolumColor = uSpeciesBiolumColors[spIdx];

        vec3 normal = normalize(vNormal);
        vec3 viewDir = normalize(vViewPosition);
        float NdotV = max(dot(normal, viewDir), 0.0);
        float fresnel = pow(1.0 - NdotV, 2.2);

        // Decode packed Eidonomy state
        int patternIdx = int(floor(vEidonomy.x + 0.001));
        float turingFreq = max(4.0, fract(vEidonomy.x) * 100.0);
        float iridStrength = vEidonomy.y;
        float chromaFlush = vEidonomy.z;
        float photophoreDensity = vEidonomy.w;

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
        // ORGANISMIC EIDONOMY: TURING FIELDS, IRIDESCENCE & PHOTOPHORES
        // (Zero eyes, zero scales, continuous differential surface fields)
        // ---------------------------------------------------------------------
        float dorsal = smoothstep(-0.12, 0.24, vLocalPos.y);
        float ventral = smoothstep(0.12, -0.24, vLocalPos.y);
        float lateralCanal = smoothstep(0.11, 0.015, abs(vLocalPos.y));
        float radialMargin = smoothstep(0.10, 0.23, abs(vRawPos.z));

        // Base counter-shaded canvas
        vec3 organismColor = mix(baseColor, baseColor * 0.44, dorsal * 0.52);
        organismColor = mix(organismColor, baseColor * 1.28 + vec3(0.06), ventral * 0.34);

        float photophoreGlow = 0.0;

        if (patternIdx == 0) {
          // Pattern 0: Pelagic Counter-Shaded + Ventral Photophore Chain
          organismColor = mix(organismColor, stripeColor, lateralCanal * 0.65);
          float ventralTrack = smoothstep(0.06, -0.14, vLocalPos.y) * smoothstep(0.08, 0.92, vSpineT);
          float chainWave = pow(max(0.0, sin(vSpineT * turingFreq * 2.2)), 6.0);
          photophoreGlow = ventralTrack * chainWave * 1.35 + lateralCanal * 0.45;
        } else if (patternIdx == 1) {
          // Pattern 1: Hexagonal Turing Ocellated Constellation + Luminous Wing Rim
          vec2 uvField = vec2(vSpineT * turingFreq, vRawPos.z * turingFreq * 2.1);
          float hex = cos(uvField.x) +
                      cos(0.5 * uvField.x + 0.866 * uvField.y) +
                      cos(-0.5 * uvField.x + 0.866 * uvField.y);
          float ocelli = smoothstep(1.35, 2.35, hex) * dorsal;
          float ocelliCore = smoothstep(2.05, 2.65, hex) * dorsal;
          organismColor = mix(organismColor, stripeColor, ocelli * 0.82);
          organismColor = mix(organismColor, stripeColor * 0.35, radialMargin * 0.35);
          photophoreGlow = (ocelliCore * 1.2 + radialMargin * 0.85);
        } else if (patternIdx == 2) {
          // Pattern 2: Thin-Film Interference Band + Reticulated Posterior Transition
          float filmShift = 0.5 + 0.5 * cos(NdotV * 6.2831 + vSpineT * 4.0);
          vec3 iridHue = mix(stripeColor, biolumColor, filmShift);
          float band = lateralCanal * smoothstep(0.06, 0.94, vSpineT);
          float posteriorRetic = (1.0 - smoothstep(0.10, 0.52, vSpineT)) *
            smoothstep(0.3, 0.85, sin(vSpineT * turingFreq * 1.8) * cos(vLocalPos.y * turingFreq * 2.4));
          organismColor = mix(organismColor, iridHue, band * (0.65 + 0.30 * iridStrength));
          organismColor = mix(organismColor, stripeColor * 1.15, posteriorRetic * 0.65);
          photophoreGlow = band * 0.65 + posteriorRetic * 0.45;
        } else {
          // Pattern 3: Domain-Warped Turing Labyrinth Striations + Nocturnal Bars
          float warp = sin(vLocalPos.y * 8.5 + vSpineT * 3.0) * 0.42;
          float labyrinth = sin((vSpineT * turingFreq + warp) * 1.6);
          float stripeBand = smoothstep(0.15, 0.72, labyrinth);
          float barPulse = smoothstep(0.45, 0.92, -labyrinth) * (1.0 - radialMargin * 0.4);
          organismColor = mix(organismColor, stripeColor, stripeBand * 0.78);
          photophoreGlow = barPulse * 1.15 + lateralCanal * 0.55;
        }

        // Translucent sculpted fin membrane tint & subtle ray striation
        if (finMembrane > 0.01) {
          float finRay = 0.90 + 0.10 * sin(vLocalPos.y * 36.0 + vSpineT * 28.0);
          vec3 finTint = mix(stripeColor, vec3(0.84, 0.95, 1.0), 0.36) * finRay;
          organismColor = mix(organismColor, finTint, finMembrane * 0.46);
        }

        // Subtle cranial operculum shadow contour separating anterior head capsule from trunk
        float operculumArch = vSpineT - 0.72 + abs(vLocalPos.y) * 0.18;
        float operculumShadow = exp(-pow(operculumArch / 0.022, 2.0)) * (1.0 - smoothstep(0.18, 0.32, abs(vLocalPos.y)));
        organismColor *= (1.0 - operculumShadow * 0.16);

        // Chromatophore Physiological Response: cryptic dulling vs sympathetic/forage flush
        float flushMix = clamp(chromaFlush, -0.45, 1.0);
        if (flushMix < 0.0) {
          float luma = dot(organismColor, vec3(0.299, 0.587, 0.114));
          organismColor = mix(organismColor, vec3(luma) * 0.78, -flushMix * 0.95);
        } else {
          organismColor = mix(organismColor, mix(stripeColor, biolumColor, 0.45), flushMix * 0.45);
          photophoreGlow *= (1.0 + flushMix * 0.75);
        }

        // Structural iridescence shimmer along oblique angles
        float filmCos = cos(NdotV * 5.2 + vSpineT * 3.5);
        vec3 iridTint = mix(baseColor, biolumColor, 0.5 + 0.5 * filmCos);
        organismColor = mix(organismColor, iridTint, fresnel * iridStrength * 0.42);

        // Ambient aquatic lighting
        vec3 ambient = uWaterColor * 0.85 + vec3(0.08, 0.12, 0.16);

        // Directional overhead sun rays
        vec3 sunDir = normalize(vec3(0.25, 1.0, 0.25));
        float NdotL = max(dot(normal, sunDir), 0.0);
        vec3 diffuse = NdotL * vec3(0.65, 0.85, 0.95);

        // Subsurface translucent backlighting through thin caudal, dorsal & pectoral membranes
        float sunForwardScatter = pow(max(dot(-sunDir, viewDir), 0.0) * 0.5 + 0.5, 2.0);
        vec3 finSSS = finMembrane * (0.28 + 0.45 * sunForwardScatter) * mix(stripeColor, vec3(0.45, 0.88, 1.0), 0.5);

        // Dynamic surface caustic ripples
        float caustic = sin(vWorldPosition.x * 2.1 + uTime * 2.4) *
                        sin(vWorldPosition.z * 2.3 + uTime * 2.0) *
                        sin((vWorldPosition.x + vWorldPosition.z) * 1.6 - uTime * 1.7);
        caustic = pow(max(caustic, 0.0), 3.0) * uCausticStrength * 0.55;
        diffuse += vec3(0.35, 0.75, 0.95) * caustic;

        // Desk lamp soft diffuse lighting
        vec3 lampDir = normalize(uDeskLampPos - vWorldPosition);
        float lampDist = length(uDeskLampPos - vWorldPosition);
        float lampAtten = 1.0 / (1.0 + lampDist * 0.05);
        float lampWrap = max((dot(normal, lampDir) + 0.4) / 1.4, 0.0);
        vec3 lampDiffuse = pow(lampWrap, 1.3) * uDeskLampColor * uDeskLampIntensity * lampAtten * 0.6;

        // Wet-mucus Blinn-Phong specular sheen on trunk musculature
        vec3 halfSun = normalize(sunDir + viewDir);
        float sunSpec = pow(max(dot(normal, halfSun), 0.0), 42.0) * (0.34 + iridStrength * 0.18);
        vec3 halfLamp = normalize(lampDir + viewDir);
        float lampSpec = pow(max(dot(normal, halfLamp), 0.0), 28.0) * uDeskLampIntensity * lampAtten * 0.42;
        vec3 wetSpecular = (sunSpec * vec3(0.75, 0.93, 1.0) + lampSpec * uDeskLampColor) * (1.0 - finMembrane * 0.55);

        // Organic translucent edge / Fresnel rim glow
        vec3 rim = fresnel * (baseColor * 0.85 + vec3(0.2, 0.45, 0.65));

        // Photophore & lateral bioluminescence (modulated by tension, time & density)
        float biolumPulse = vBioluminescence * photophoreDensity * (0.50 + 0.50 * sin(uTime * 3.2 + vWorldPosition.x * 0.9));
        vec3 emission = biolumColor * biolumPulse * (photophoreGlow + fresnel * 0.45);

        // Final lit color
        vec3 finalColor = organismColor * (ambient + diffuse + lampDiffuse) + finSSS + wetSpecular + rim + emission;

        // 4D Temporal phase dispersion shimmer
        if (vTemporalAlpha < 0.95) {
          float phaseFactor = 1.0 - vTemporalAlpha;
          finalColor.r += phaseFactor * 0.30 * sin(uTime * 7.0 + vWorldPosition.y * 3.0);
          finalColor.b += phaseFactor * 0.40 * cos(uTime * 7.0 + vWorldPosition.x * 3.0);
          finalColor += vec3(0.12, 0.28, 0.38) * fresnel * phaseFactor * 2.0;
        }

        float finAlphaMod = 1.0 - finMembrane * 0.22 * (1.0 - fresnel);
        gl_FragColor = vec4(finalColor, vTemporalAlpha * finAlphaMod);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });

  return material;
}
