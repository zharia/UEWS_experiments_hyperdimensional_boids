/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { getNeutralColumnTexture } from './sandTexture';

export interface ScreenSpaceDisplacementConfig {
  enabled: boolean;
  displacementStrength: number; // 0.0 to 2.5
  chromaticAberration: number;   // 0.0 to 2.0
  waveFrequency: number;        // 0.2 to 3.0
  waveSpeed: number;            // 0.2 to 3.0
  wakeInfluence: boolean;       // fish school and bubbles perturb screen space
  volumetricEnabled: boolean;   // tank-bounded volumetric fog, blooms & light shafts
  debugMode: boolean;           // visualize displacement vector field
}

export const DEFAULT_SSD_CONFIG: ScreenSpaceDisplacementConfig = {
  enabled: true,
  displacementStrength: 0.2,
  chromaticAberration: 0.0,
  waveFrequency: 1.0,
  waveSpeed: 1.0,
  wakeInfluence: true,
  volumetricEnabled: true,
  debugMode: false,
};

export interface VolumetricRenderParams {
  camera: THREE.Camera;
  volumeTexture: THREE.Data3DTexture;
  columnTexture: THREE.DataTexture;
  elapsedTime: number;
  topLightColor: THREE.Color;
  topLightIntensity: number;
  deskLampColor: THREE.Color;
  deskLampIntensity: number;
  waterTopColor: THREE.Color;
  waterDeepColor: THREE.Color;
  schoolCenter: { x: number; y: number; z: number };
  schoolActivity: number;
  baseHaze: number;
  abyssalGlow: number;
  activeVents?: ReadonlyArray<{
    x: number;
    y: number;
    z: number;
    intensity: number;
    plumeRadius: number;
    glowColor: [number, number, number];
  }>;
}

let _neutralVolumeTex: THREE.Data3DTexture | null = null;
function getNeutralVolumeTexture(): THREE.Data3DTexture {
  if (!_neutralVolumeTex) {
    const data = new Uint8Array([0, 0, 0, 255]);
    _neutralVolumeTex = new THREE.Data3DTexture(data, 1, 1, 1);
    _neutralVolumeTex.format = THREE.RGBAFormat;
    _neutralVolumeTex.type = THREE.UnsignedByteType;
    _neutralVolumeTex.minFilter = THREE.LinearFilter;
    _neutralVolumeTex.magFilter = THREE.LinearFilter;
    _neutralVolumeTex.needsUpdate = true;
  }
  return _neutralVolumeTex;
}

const vertexShader = /* glsl */ `
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  precision highp sampler3D;

  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform sampler3D uVolumeTex;
  uniform sampler2D uColumnFieldTex;

  uniform float uTime;
  uniform float uDisplacementStrength;
  uniform float uChromaticAberration;
  uniform float uFrequency;
  uniform float uSpeed;
  uniform vec2 uResolution;
  uniform vec2 uSchoolScreenPos;
  uniform float uSchoolActivity;
  uniform float uSchoolEnabled;
  uniform vec2 uBubbleScreenPos;
  uniform float uBubbleActivity;
  uniform float uDebugMode;
  uniform float uAutoFocusVignette;

  // Volumetric Water Raymarching Uniforms (Strictly bounded inside aquarium glass)
  uniform float uVolumetricEnabled;
  uniform mat4 uInvViewProj;
  uniform vec3 uCameraWorldPos;
  uniform vec3 uTankMin;
  uniform vec3 uTankMax;
  uniform vec3 uTopLightDir;
  uniform vec3 uTopLightColor;
  uniform float uTopLightIntensity;
  uniform vec3 uDeskLampPos;
  uniform vec3 uDeskLampDir;
  uniform vec3 uDeskLampColor;
  uniform float uDeskLampIntensity;
  uniform vec3 uWaterTopColor;
  uniform vec3 uWaterDeepColor;
  uniform vec3 uSchoolCenter;
  uniform float uBaseHaze;
  uniform float uAbyssalGlow;
  uniform int uVentCount;
  uniform vec4 uVentPositions[4];
  uniform vec4 uVentColors[4];

  in vec2 vUv;
  out vec4 fragColor;

  vec2 intersectAABB(vec3 ro, vec3 rd, vec3 boxMin, vec3 boxMax) {
    vec3 safeRd = vec3(
      abs(rd.x) < 1e-5 ? 1e-5 : rd.x,
      abs(rd.y) < 1e-5 ? 1e-5 : rd.y,
      abs(rd.z) < 1e-5 ? 1e-5 : rd.z
    );
    vec3 invD = 1.0 / safeRd;
    vec3 t0 = (boxMin - ro) * invD;
    vec3 t1 = (boxMax - ro) * invD;
    vec3 tMin = min(t0, t1);
    vec3 tMax = max(t0, t1);
    float tNear = max(max(tMin.x, tMin.y), tMin.z);
    float tFar = min(min(tMax.x, tMax.y), tMax.z);
    return vec2(tNear, tFar);
  }

  float hgPhase(float cosTheta, float g) {
    float g2 = g * g;
    float denom = max(0.05, 1.0 + g2 - 2.0 * g * cosTheta);
    return (1.0 - g2) / (4.0 * 3.14159265 * pow(denom, 1.5));
  }

  float reconstructSceneDistance(vec2 sampleUv) {
    float rawDepth = texture(tDepth, sampleUv).x;
    if (rawDepth >= 0.99995) {
      return 1e5;
    }
    vec4 ndc = vec4(sampleUv * 2.0 - 1.0, rawDepth * 2.0 - 1.0, 1.0);
    vec4 worldH = uInvViewProj * ndc;
    vec3 sceneWorld = worldH.xyz / max(1e-5, worldH.w);
    return length(sceneWorld - uCameraWorldPos);
  }

  vec3 computeWorldRayDir(vec2 sampleUv) {
    vec4 ndcFar = vec4(sampleUv * 2.0 - 1.0, 1.0, 1.0);
    vec4 worldFarH = uInvViewProj * ndcFar;
    vec3 worldFar = worldFarH.xyz / max(1e-5, worldFarH.w);
    return normalize(worldFar - uCameraWorldPos);
  }

  void applyTankVolumetrics(inout vec3 col, vec2 sampleUv) {
    if (uVolumetricEnabled < 0.5) return;

    vec3 rd = computeWorldRayDir(sampleUv);
    vec2 hit = intersectAABB(uCameraWorldPos, rd, uTankMin, uTankMax);
    float tScene = reconstructSceneDistance(sampleUv);

    float tNear = max(0.05, hit.x);
    float tFar = min(hit.y, tScene);
    float pathLen = tFar - tNear;

    // Outside aquarium interior (desk, lamp, book, frame rim, outer walls) -> untouched!
    if (pathLen <= 0.02) return;

    const int STEPS = 10;
    float dt = pathLen / float(STEPS);

    // Interleaved gradient noise jitter removes stepping bands cleanly
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));

    vec3 invTankSpan = 1.0 / (uTankMax - uTankMin);
    float cosTop = dot(rd, uTopLightDir);
    float topPhase = 0.25 + 1.35 * hgPhase(cosTop, 0.48);

    float baseExtinction = uBaseHaze * 0.032;
    vec3 bloomAlbedo = vec3(0.14, 0.68, 0.42);
    vec3 siltAlbedo = vec3(0.82, 0.72, 0.56);
    vec3 bioColorBase = mix(vec3(0.08, 0.85, 0.92), vec3(0.55, 0.35, 1.0), uAbyssalGlow) * 0.14;
    float dtWeight = dt * 0.28;
    float tShift055 = uTime * 0.55;
    float tShift038 = uTime * 0.38;

    float transmittance = 1.0;
    vec3 scattered = vec3(0.0);

    for (int i = 0; i < STEPS; i++) {
      float t = tNear + (float(i) + jitter) * dt;
      vec3 p = uCameraWorldPos + rd * t;
      vec3 uvw = clamp((p - uTankMin) * invTankSpan, 0.002, 0.998);

      vec4 field = texture(uVolumeTex, uvw);
      float bloom = field.r;
      float silt = field.g;
      float biolum = field.b;

      // Overhead Beer-Lambert bloom canopy shadow
      vec4 colShadow = texture(uColumnFieldTex, uvw.xz);
      float canopyShadow = exp(-colShadow.r * 1.15 - colShadow.g * 0.65);

      // Local optical extinction coefficient
      float sigmaT = baseExtinction + bloom * 0.095 + silt * 0.115;
      float stepTrans = exp(-sigmaT * dt);

      // Vertical water gradient & depth attenuation
      float depthFactor = clamp(1.0 - uvw.y, 0.0, 1.0);
      vec3 waterAmbient = mix(uWaterTopColor, uWaterDeepColor, pow(depthFactor, 0.85));

      // 1. Canopy Downwelling Volumetric Light Shafts
      float shaftWave = sin(p.x * 0.52 + p.z * 0.34 + tShift055) *
                        cos(p.x * 0.31 - p.z * 0.46 - tShift038);
      float shafts = pow(clamp(shaftWave * 0.5 + 0.5, 0.0, 1.0), 2.3);
      float shaftDepthFade = exp(-depthFactor * 1.15);
      vec3 canopyLight = uTopLightColor * uTopLightIntensity * (0.28 + 0.72 * shafts) *
                         shaftDepthFade * canopyShadow * topPhase;

      // 2. Warm Angled Desk Lamp Spotlight Cone slicing into left tank interior
      vec3 lampScatter = vec3(0.0);
      if (uDeskLampIntensity > 0.01) {
        vec3 toSample = p - uDeskLampPos;
        float distLamp = length(toSample);
        vec3 dirFromLamp = toSample / max(0.001, distLamp);
        float spotCos = dot(dirFromLamp, uDeskLampDir);
        float spotCone = smoothstep(0.42, 0.84, spotCos);
        float lampAtten = 1.0 / (1.0 + distLamp * 0.065 + distLamp * distLamp * 0.003);
        float lampPhase = 0.35 + 1.45 * hgPhase(dot(rd, -dirFromLamp), 0.58);
        lampScatter = uDeskLampColor * (uDeskLampIntensity * spotCone * lampAtten * lampPhase * 0.65);
      }

      // 3. Biological Scattering Albedos:
      //    Bloom = vibrant chlorophyll emerald-jade; Silt = warm quartz sand beige; Base = clear teal haze
      vec3 scatterColor = waterAmbient * baseExtinction +
                          bloomAlbedo * (bloom * 0.095) +
                          siltAlbedo * (silt * 0.115);

      vec3 stepIllum = (waterAmbient * 0.35 + canopyLight * 0.42 + lampScatter) * scatterColor;

      // 4. Bioluminescent Plankton & School Wake Emission
      float schoolProx = exp(-dot(p - uSchoolCenter, p - uSchoolCenter) / 28.0);
      float bioDrive = biolum * (0.12 + 0.88 * max(uAbyssalGlow, schoolProx * uSchoolActivity));
      vec3 bioColor = bioColorBase * bioDrive;

      // 5. Hydrothermal Vent Volumetric Plume Backlight (magma ember / cyan chemosynthesis)
      vec3 ventGlow = vec3(0.0);
      for (int v = 0; v < 4; v++) {
        if (v >= uVentCount) break;
        vec4 vp = uVentPositions[v];
        vec4 vc = uVentColors[v];
        vec3 dv = p - vp.xyz;
        // Elongated upward rising plume glow envelope
        dv.y *= 0.55;
        float rad = max(0.6, vc.w);
        float prox = exp(-dot(dv, dv) / (rad * rad * 1.45));
        float plumeMod = 0.45 + 0.75 * clamp(silt + biolum * 0.8, 0.0, 1.0);
        ventGlow += vc.rgb * (vp.w * prox * plumeMod * 0.24);
      }

      vec3 inScatter = stepIllum / max(0.0005, sigmaT);
      scattered += transmittance * (inScatter * (1.0 - stepTrans) + (bioColor + ventGlow) * dtWeight);
      transmittance *= stepTrans;
    }

    // Preserve underwater clarity floor so fish and benthic details never vanish in mud
    transmittance = clamp(transmittance, 0.36, 1.0);
    col = col * transmittance + scattered * 0.85;
  }

  void main() {
    vec2 uv = vUv;
    float aspect = uResolution.x / max(1.0, uResolution.y);

    // Multi-octave hydrodynamic fluid wave field
    float t = uTime * uSpeed;
    vec2 p = uv * vec2(aspect, 1.0) * uFrequency * 7.5;

    float w1 = sin(p.x * 1.15 + t * 1.1 + sin(p.y * 0.85 + t * 0.7));
    float w2 = cos(p.y * 1.35 - t * 0.95 + cos(p.x * 0.75 - t * 0.5));
    float w3 = sin((p.x + p.y) * 1.6 + t * 1.35);
    float w4 = cos((p.x - p.y) * 1.45 - t * 1.15);

    vec2 waveDisp = vec2(
      (w1 * 0.62 + w3 * 0.38) * 0.0038,
      (w2 * 0.62 + w4 * 0.38) * 0.0038
    );

    // 4D Boid School Kinetic Wake Perturbation
    if (uSchoolEnabled > 0.5 && uSchoolActivity > 0.01) {
      vec2 dSchool = (uv - uSchoolScreenPos) * vec2(aspect, 1.0);
      float distSchool = length(dSchool);
      float radius = 0.32;
      if (distSchool < radius) {
        float f = smoothstep(0.0, 1.0, 1.0 - distSchool / radius);
        float ripple = sin(distSchool * 42.0 - uTime * 7.0) * f;
        vec2 normDir = normalize(dSchool + vec2(0.0001));
        waveDisp += normDir * ripple * (0.0055 * uSchoolActivity);
      }
    }

    // Ascending Airstone Bubble Column Plume
    if (uBubbleActivity > 0.01) {
      vec2 dBubble = (uv - uBubbleScreenPos) * vec2(aspect, 1.0);
      float distBubbleX = abs(dBubble.x);
      if (distBubbleX < 0.16 && uv.y >= uBubbleScreenPos.y - 0.08 && uv.y <= 0.96) {
        float colFalloff = smoothstep(0.16, 0.0, distBubbleX);
        float shimmer = sin(uv.y * 55.0 - uTime * 13.0) * cos(uv.x * 45.0 + uTime * 8.5);
        waveDisp += vec2(shimmer * 0.0038 * colFalloff, sin(uv.y * 28.0 - uTime * 7.5) * 0.0022 * colFalloff);
      }
    }

    // Boundary Meniscus & Screen Edge Damping
    float edgeDistX = min(uv.x, 1.0 - uv.x);
    float edgeDistY = min(uv.y, 1.0 - uv.y);
    float edgeDist = min(edgeDistX, edgeDistY);
    float boundaryDamp = smoothstep(0.003, 0.05, edgeDist);

    float bevel = (1.0 - smoothstep(0.0, 0.03, edgeDist)) * 0.0045;
    vec2 edgeNormal = vec2(
      (uv.x < 0.5 ? 1.0 : -1.0) * (edgeDistX < 0.03 ? 1.0 : 0.0),
      (uv.y < 0.5 ? 1.0 : -1.0) * (edgeDistY < 0.03 ? 1.0 : 0.0)
    );
    waveDisp += edgeNormal * bevel;
    waveDisp *= boundaryDamp * uDisplacementStrength;

    if (uDebugMode > 0.5) {
      vec2 debugVec = waveDisp * 75.0 + 0.5;
      float mag = length(waveDisp) * 90.0;
      fragColor = vec4(debugVec.x, debugVec.y, mag, 1.0);
      return;
    }

    // Spectral Dispersion / Physical Chromatic Aberration
    float caOffset = uChromaticAberration * 0.7;
    vec2 uvR = clamp(uv + waveDisp * (1.0 - caOffset * 0.45), 0.001, 0.999);
    vec2 uvG = clamp(uv + waveDisp, 0.001, 0.999);
    vec2 uvB = clamp(uv + waveDisp * (1.0 + caOffset * 0.45), 0.001, 0.999);

    float r = texture(tDiffuse, uvR).r;
    float g = texture(tDiffuse, uvG).g;
    float b = texture(tDiffuse, uvB).b;
    float a = texture(tDiffuse, uvG).a;

    if (isnan(r) || isinf(r)) r = 0.0;
    if (isnan(g) || isinf(g)) g = 0.0;
    if (isnan(b) || isinf(b)) b = 0.0;
    if (isnan(a) || isinf(a)) a = 1.0;

    float curvature = length(waveDisp) * 3.5 * uDisplacementStrength;
    vec3 col = clamp(vec3(r, g, b), 0.0, 24.0) + vec3(0.012, 0.038, 0.048) * curvature;

    // Depth-aware Tank-Bounded Volumetric Fog, Plankton Blooms, Sand Silt & Light Shafts
    applyTankVolumetrics(col, uvG);

    if (any(isnan(col)) || any(isinf(col))) {
      col = vec3(0.0);
    }
    col = clamp(col, 0.0, 24.0);

    // Hue-preserving HDR highlight roll-off above 0.82 prevents white clipping while keeping midtones exact
    float maxChannel = max(col.r, max(col.g, col.b));
    if (maxChannel > 0.82) {
      float excess = maxChannel - 0.82;
      float compressed = 0.82 + 0.18 * (excess / (0.18 + excess));
      col *= compressed / maxChannel;
    }

    // Subtle optical lens vignette fading in gently during auto zoom-focus / user away mode
    if (uAutoFocusVignette > 0.001) {
      vec2 vigOffset = (vUv - 0.5) * 2.0;
      float vigRadius = length(vigOffset);
      float vigMask = smoothstep(0.52, 1.38, vigRadius);
      float vigStrength = clamp(uAutoFocusVignette, 0.0, 1.0) * vigMask;
      vec3 vigTint = mix(vec3(1.0), vec3(0.54, 0.60, 0.66), vigStrength);
      col *= vigTint * (1.0 - 0.14 * vigStrength);
    }

    fragColor = vec4(col, a);
  }
`;

export class ScreenSpaceDisplacementPass {
  public config: ScreenSpaceDisplacementConfig;
  public renderTarget: THREE.WebGLRenderTarget;

  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private material: THREE.ShaderMaterial;
  private quad: THREE.Mesh;
  private width: number = 1;
  private height: number = 1;
  private tmpViewProj: THREE.Matrix4 = new THREE.Matrix4();

  constructor(width: number, height: number, pixelRatio: number) {
    this.config = { ...DEFAULT_SSD_CONFIG };
    this.width = Math.max(1, Math.floor(width * pixelRatio));
    this.height = Math.max(1, Math.floor(height * pixelRatio));

    const depthTexture = new THREE.DepthTexture(this.width, this.height);
    depthTexture.format = THREE.DepthFormat;
    depthTexture.type = THREE.UnsignedIntType;
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;
    depthTexture.generateMipmaps = false;

    // High precision color buffer with attached depth buffer for tank-bounded raymarching
    this.renderTarget = new THREE.WebGLRenderTarget(this.width, this.height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      stencilBuffer: false,
      depthBuffer: true,
      depthTexture,
    });

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const lampDir = new THREE.Vector3(11.85, -4.3, -1.15).normalize();

    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader,
      fragmentShader,
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        tDepth: { value: depthTexture },
        uVolumeTex: { value: getNeutralVolumeTexture() },
        uColumnFieldTex: { value: getNeutralColumnTexture() },
        uTime: { value: 0 },
        uDisplacementStrength: { value: this.config.displacementStrength },
        uChromaticAberration: { value: this.config.chromaticAberration },
        uFrequency: { value: this.config.waveFrequency },
        uSpeed: { value: this.config.waveSpeed },
        uResolution: { value: new THREE.Vector2(this.width, this.height) },
        uSchoolScreenPos: { value: new THREE.Vector2(0.5, 0.5) },
        uSchoolActivity: { value: 0.0 },
        uSchoolEnabled: { value: this.config.wakeInfluence ? 1.0 : 0.0 },
        uBubbleScreenPos: { value: new THREE.Vector2(0.3, 0.2) },
        uBubbleActivity: { value: 1.0 },
        uDebugMode: { value: this.config.debugMode ? 1.0 : 0.0 },
        uAutoFocusVignette: { value: 0.0 },
        uVolumetricEnabled: { value: this.config.volumetricEnabled ? 1.0 : 0.0 },
        uInvViewProj: { value: new THREE.Matrix4() },
        uCameraWorldPos: { value: new THREE.Vector3(0, 1.8, 26.5) },
        uTankMin: { value: new THREE.Vector3(-14.1, -6.78, -6.1) },
        uTankMax: { value: new THREE.Vector3(14.1, 6.78, 6.1) },
        uTopLightDir: { value: new THREE.Vector3(0.12, 0.98, 0.12).normalize() },
        uTopLightColor: { value: new THREE.Color(0xd4f6ff) },
        uTopLightIntensity: { value: 1.8 },
        uDeskLampPos: { value: new THREE.Vector3(-17.85, 2.8, 1.65) },
        uDeskLampDir: { value: lampDir },
        uDeskLampColor: { value: new THREE.Color(0xffecd0) },
        uDeskLampIntensity: { value: 1.5 },
        uWaterTopColor: { value: new THREE.Color(0x145874) },
        uWaterDeepColor: { value: new THREE.Color(0x031424) },
        uSchoolCenter: { value: new THREE.Vector3(0, 0, 0) },
        uBaseHaze: { value: 0.15 },
        uAbyssalGlow: { value: 0.15 },
        uVentCount: { value: 0 },
        uVentPositions: {
          value: [
            new THREE.Vector4(),
            new THREE.Vector4(),
            new THREE.Vector4(),
            new THREE.Vector4(),
          ],
        },
        uVentColors: {
          value: [
            new THREE.Vector4(),
            new THREE.Vector4(),
            new THREE.Vector4(),
            new THREE.Vector4(),
          ],
        },
      },
      depthTest: false,
      depthWrite: false,
    });

    const geometry = new THREE.PlaneGeometry(2, 2);
    this.quad = new THREE.Mesh(geometry, this.material);
    this.scene.add(this.quad);
  }

  public setSize(width: number, height: number, pixelRatio: number) {
    this.width = Math.max(1, Math.floor(width * pixelRatio));
    this.height = Math.max(1, Math.floor(height * pixelRatio));
    this.renderTarget.setSize(this.width, this.height);
    this.material.uniforms.uResolution.value.set(this.width, this.height);
  }

  public update(
    elapsedTime: number,
    schoolScreenUv: THREE.Vector2,
    schoolActivity: number,
    bubbleScreenUv: THREE.Vector2
  ) {
    const u = this.material.uniforms;
    u.uTime.value = elapsedTime;
    u.uDisplacementStrength.value = this.config.displacementStrength;
    u.uChromaticAberration.value = this.config.chromaticAberration;
    u.uFrequency.value = this.config.waveFrequency;
    u.uSpeed.value = this.config.waveSpeed;
    u.uSchoolScreenPos.value.copy(schoolScreenUv);
    u.uSchoolActivity.value = schoolActivity;
    u.uSchoolEnabled.value = this.config.wakeInfluence ? 1.0 : 0.0;
    u.uBubbleScreenPos.value.copy(bubbleScreenUv);
    u.uVolumetricEnabled.value = this.config.volumetricEnabled ? 1.0 : 0.0;
    u.uDebugMode.value = this.config.debugMode ? 1.0 : 0.0;
  }

  public updateVolumetrics(params: VolumetricRenderParams): void {
    const u = this.material.uniforms;
    params.camera.updateMatrixWorld();
    this.tmpViewProj.multiplyMatrices(
      params.camera.projectionMatrix,
      params.camera.matrixWorldInverse
    );
    (u.uInvViewProj.value as THREE.Matrix4).copy(this.tmpViewProj).invert();
    (u.uCameraWorldPos.value as THREE.Vector3).copy(params.camera.position);

    u.uTime.value = params.elapsedTime;
    u.uVolumeTex.value = params.volumeTexture;
    u.uColumnFieldTex.value = params.columnTexture;
    (u.uTopLightColor.value as THREE.Color).copy(params.topLightColor);
    u.uTopLightIntensity.value = params.topLightIntensity;
    (u.uDeskLampColor.value as THREE.Color).copy(params.deskLampColor);
    u.uDeskLampIntensity.value = params.deskLampIntensity;
    (u.uWaterTopColor.value as THREE.Color).copy(params.waterTopColor);
    (u.uWaterDeepColor.value as THREE.Color).copy(params.waterDeepColor);
    (u.uSchoolCenter.value as THREE.Vector3).set(
      params.schoolCenter.x,
      params.schoolCenter.y,
      params.schoolCenter.z
    );
    u.uSchoolActivity.value = params.schoolActivity;
    u.uBaseHaze.value = params.baseHaze;
    u.uAbyssalGlow.value = params.abyssalGlow;
    u.uVolumetricEnabled.value = this.config.volumetricEnabled ? 1.0 : 0.0;

    const vents = params.activeVents;
    const vCount = vents ? Math.min(4, vents.length) : 0;
    u.uVentCount.value = vCount;
    const posArr = u.uVentPositions.value as THREE.Vector4[];
    const colArr = u.uVentColors.value as THREE.Vector4[];
    for (let i = 0; i < vCount; i++) {
      const vt = vents![i];
      posArr[i].set(vt.x, vt.y, vt.z, vt.intensity);
      colArr[i].set(vt.glowColor[0], vt.glowColor[1], vt.glowColor[2], vt.plumeRadius);
    }
  }

  public render(renderer: THREE.WebGLRenderer) {
    renderer.render(this.scene, this.camera);
  }

  public setAutoFocusVignette(strength: number) {
    this.material.uniforms.uAutoFocusVignette.value = THREE.MathUtils.clamp(
      Number.isFinite(strength) ? strength : 0.0,
      0.0,
      1.0
    );
  }

  public setConfig(partial: Partial<ScreenSpaceDisplacementConfig>) {
    Object.assign(this.config, partial);
  }

  public dispose() {
    this.renderTarget.depthTexture?.dispose();
    this.renderTarget.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}
