import * as THREE from 'three';
import type { ProceduralTexturePack } from './textures';

/**
 * Deterministic gently curving trail center X for a given world Z coordinate.
 * Matches the GLSL implementation in the terrain shader.
 */
export function getTrailCenterX(worldZ: number): number {
  return Math.sin(worldZ * 0.026) * 4.2 + Math.sin(worldZ * 0.011 + 1.1) * 2.4;
}

/**
 * Analytical derivative dX/dZ of the trail centerline for smooth Bronco heading alignment.
 */
export function getTrailSlopeX(worldZ: number): number {
  return Math.cos(worldZ * 0.026) * 4.2 * 0.026 + Math.cos(worldZ * 0.011 + 1.1) * 2.4 * 0.011;
}

/**
 * Smooth radial morph factor (0 = Desert, 1 = Forest) for any point (localX, localZ)
 * relative to the Bronco at (0, 0).
 *
 * When morphing from Desert -> Forest (direction = +1), the wave expands outward:
 * inside waveRadius -> Forest (1), outside -> Desert (0).
 * When morphing from Forest -> Desert (direction = -1), the wave expands outward:
 * inside waveRadius -> Desert (0), outside -> Forest (1).
 */
export function getLocalBiomeFactor(
  localX: number,
  localZ: number,
  centerX: number,
  biomeProgress: number,
  waveRadius: number,
  waveDirection: number, // +1 toward forest, -1 toward desert
): number {
  if (biomeProgress <= 0.0005) return 0;
  if (biomeProgress >= 0.9995) return 1;

  const dx = localX - centerX;
  const dist = Math.hypot(dx, localZ);
  // Subtle organic undulation on the wave edge so it feels alive, not a rigid compass circle
  const angle = Math.atan2(localZ, dx);
  const edgeWobble = Math.sin(angle * 5.0 + biomeProgress * 4.0) * 2.2 + Math.cos(angle * 3.0) * 1.4;
  const band = 7.5;
  const edge = (dist + edgeWobble - waveRadius) / band;
  const t = THREE.MathUtils.clamp(edge * 0.5 + 0.5, 0, 1);
  const smooth = t * t * (3 - 2 * t);

  if (waveDirection >= 0) {
    // Inside wave = Forest (1), Outside = Desert (0)
    return 1 - smooth;
  } else {
    // Inside wave = Desert (0), Outside = Forest (1)
    return smooth;
  }
}

/**
 * Deterministic terrain elevation matching the terrain vertex shader.
 * worldZ = localZ - travelOffset (Bronco drives toward -Z in world space).
 */
export function getTerrainHeight(
  localX: number,
  localZ: number,
  travelZ: number,
  localMorph: number,
): number {
  const wz = localZ - travelZ;
  const trailX = getTrailCenterX(wz);
  const distFromTrail = Math.abs(localX - trailX);

  // Smooth flat-ish track mask (0 right on track, 1 outside 4.2m)
  const trackT = THREE.MathUtils.clamp((distFromTrail - 2.4) / 7.0, 0, 1);
  const trackMask = trackT * trackT * (3 - 2 * trackT);

  // Gentle longitudinal trail undulation
  const roadUndulation =
    Math.sin(wz * 0.045) * 0.28 + Math.cos(wz * 0.092 + 0.5) * 0.12;

  // Desert sculpted wind-swept dunes
  const desertDunes =
    (Math.sin(localX * 0.068 + wz * 0.042) * 1.85 +
      Math.cos(localX * 0.036 - wz * 0.058) * 1.45 +
      Math.sin(localX * 0.14 + wz * 0.09) * 0.35 +
      1.35) *
    trackMask;

  // Forest rolling mossy hills & banks
  const forestHills =
    (Math.sin(localX * 0.052 - wz * 0.048) * 2.25 +
      Math.cos(localX * 0.085 + wz * 0.062) * 1.15 +
      Math.sin(localX * 0.16 - wz * 0.12) * 0.28 +
      1.65) *
    trackMask;

  // Far perimeter elevation rise so the horizon feels naturally enclosed by ridges
  const outerDist = Math.max(0, Math.abs(localX) - 24);
  const ridgeLift = outerDist * outerDist * 0.011;

  return roadUndulation + THREE.MathUtils.lerp(desertDunes, forestHills, localMorph) + ridgeLift;
}

export interface TerrainUniforms {
  uTravelZ: { value: number };
  uBroncoX: { value: number };
  uBiomeProgress: { value: number };
  uWaveRadius: { value: number };
  uWaveDirection: { value: number };
  uWaveIntensity: { value: number };
  uWeatherIntensity: { value: number };
  uTime: { value: number };
  uDesertMap: { value: THREE.Texture };
  uForestMap: { value: THREE.Texture };
  uDesertBump: { value: THREE.Texture };
  uForestBump: { value: THREE.Texture };
}

export interface MorphTerrainSystem {
  mesh: THREE.Mesh;
  uniforms: TerrainUniforms;
  dispose: () => void;
}

export function createMorphTerrain(textures: ProceduralTexturePack): MorphTerrainSystem {
  const size = 160;
  const segments = 128;
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const uniforms: TerrainUniforms = {
    uTravelZ: { value: 0 },
    uBroncoX: { value: 0 },
    uBiomeProgress: { value: 0 },
    uWaveRadius: { value: -12 },
    uWaveDirection: { value: 1 },
    uWaveIntensity: { value: 0 },
    uWeatherIntensity: { value: 1 },
    uTime: { value: 0 },
    uDesertMap: { value: textures.desertColor },
    uForestMap: { value: textures.forestColor },
    uDesertBump: { value: textures.desertBump },
    uForestBump: { value: textures.forestBump },
  };

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.04,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTravelZ = uniforms.uTravelZ;
    shader.uniforms.uBroncoX = uniforms.uBroncoX;
    shader.uniforms.uBiomeProgress = uniforms.uBiomeProgress;
    shader.uniforms.uWaveRadius = uniforms.uWaveRadius;
    shader.uniforms.uWaveDirection = uniforms.uWaveDirection;
    shader.uniforms.uWaveIntensity = uniforms.uWaveIntensity;
    shader.uniforms.uWeatherIntensity = uniforms.uWeatherIntensity;
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uDesertMap = uniforms.uDesertMap;
    shader.uniforms.uForestMap = uniforms.uForestMap;
    shader.uniforms.uDesertBump = uniforms.uDesertBump;
    shader.uniforms.uForestBump = uniforms.uForestBump;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTravelZ;
        uniform float uBroncoX;
        uniform float uBiomeProgress;
        uniform float uWaveRadius;
        uniform float uWaveDirection;
        uniform float uTime;

        varying vec3 vWorldPosLocal;
        varying float vLocalMorph;
        varying float vWaveRibbon;
        varying float vTrackFactor;
        varying vec2 vWorldTexUv;

        float trailCenterX(float wz) {
          return sin(wz * 0.026) * 4.2 + sin(wz * 0.011 + 1.1) * 2.4;
        }

        float computeLocalMorph(vec2 xz) {
          if (uBiomeProgress <= 0.0005) return 0.0;
          if (uBiomeProgress >= 0.9995) return 1.0;
          vec2 rel = vec2(xz.x - uBroncoX, xz.y);
          float d = length(rel);
          float ang = atan(rel.y, rel.x + 1e-6);
          float wobble = sin(ang * 5.0 + uBiomeProgress * 4.0) * 2.2 + cos(ang * 3.0) * 1.4;
          float edge = clamp((d + wobble - uWaveRadius) / 7.5 * 0.5 + 0.5, 0.0, 1.0);
          float sm = edge * edge * (3.0 - 2.0 * edge);
          return uWaveDirection >= 0.0 ? (1.0 - sm) : sm;
        }

        float evalTerrainH(vec2 xz, float lm) {
          float wz = xz.y - uTravelZ;
          float tx = trailCenterX(wz);
          float distFromTrail = abs(xz.x - tx);
          float tt = clamp((distFromTrail - 2.4) / 7.0, 0.0, 1.0);
          float trackMask = tt * tt * (3.0 - 2.0 * tt);

          float roadUnd = sin(wz * 0.045) * 0.28 + cos(wz * 0.092 + 0.5) * 0.12;
          float desertH = (
            sin(xz.x * 0.068 + wz * 0.042) * 1.85 +
            cos(xz.x * 0.036 - wz * 0.058) * 1.45 +
            sin(xz.x * 0.14 + wz * 0.09) * 0.35 +
            1.35
          ) * trackMask;

          float forestH = (
            sin(xz.x * 0.052 - wz * 0.048) * 2.25 +
            cos(xz.x * 0.085 + wz * 0.062) * 1.15 +
            sin(xz.x * 0.16 - wz * 0.12) * 0.28 +
            1.65
          ) * trackMask;

          float outerDist = max(0.0, abs(xz.x) - 24.0);
          float ridgeLift = outerDist * outerDist * 0.011;

          return roadUnd + mix(desertH, forestH, lm) + ridgeLift;
        }
        `,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vec2 pXZ = position.xz;
        float lmC = computeLocalMorph(pXZ);
        float hC = evalTerrainH(pXZ, lmC);
        float eps = 0.65;
        float hX = evalTerrainH(pXZ + vec2(eps, 0.0), computeLocalMorph(pXZ + vec2(eps, 0.0)));
        float hZ = evalTerrainH(pXZ + vec2(0.0, eps), computeLocalMorph(pXZ + vec2(0.0, eps)));
        objectNormal = normalize(vec3(hC - hX, eps, hC - hZ) + vec3(1e-6));
        `,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec2 relWave = vec2(pXZ.x - uBroncoX, pXZ.y);
        float dWave = length(relWave);
        float angWave = atan(relWave.y, relWave.x + 1e-6);
        float wobbleWave = sin(angWave * 5.0 + uBiomeProgress * 4.0) * 2.2 + cos(angWave * 3.0) * 1.4;
        float distToFront = abs(dWave + wobbleWave - uWaveRadius);
        float ribbon = exp(-distToFront * distToFront * 0.085);

        // Subtle seismic ripple lift right along the active transfer wave
        transformed.y = hC + ribbon * 0.32 * sin(uBiomeProgress * 3.14159265);

        float wzCoord = pXZ.y - uTravelZ;
        float distTrail = abs(pXZ.x - trailCenterX(wzCoord));
        vTrackFactor = 1.0 - smoothstep(1.6, 4.4, distTrail);
        vLocalMorph = lmC;
        vWaveRibbon = ribbon;
        vWorldPosLocal = transformed;
        vWorldTexUv = vec2(pXZ.x * 0.11, wzCoord * 0.11);
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uDesertMap;
        uniform sampler2D uForestMap;
        uniform sampler2D uDesertBump;
        uniform sampler2D uForestBump;
        uniform float uWaveIntensity;
        uniform float uWeatherIntensity;
        uniform float uTime;

        varying vec3 vWorldPosLocal;
        varying float vLocalMorph;
        varying float vWaveRibbon;
        varying float vTrackFactor;
        varying vec2 vWorldTexUv;

        float sampleBlendedTerrainBump(vec2 uv) {
          if (vLocalMorph < 0.005) return texture2D(uDesertBump, uv).r;
          if (vLocalMorph > 0.995) return texture2D(uForestBump, uv * 1.15).r;
          float dH = texture2D(uDesertBump, uv).r;
          float fH = texture2D(uForestBump, uv * 1.15).r;
          return mix(dH, fH, vLocalMorph);
        }
        `,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float highMask = smoothstep(3.2, 10.5, vWorldPosLocal.y);
        vec3 blended;

        if (vLocalMorph < 0.005) {
          vec3 desertTex = texture2D(uDesertMap, vWorldTexUv).rgb;
          vec3 desertTrack = vec3(0.56, 0.36, 0.21);
          vec3 desertCol = mix(desertTex * vec3(1.06, 0.96, 0.86), desertTrack, vTrackFactor * 0.48);
          float rutWave = sin(vWorldPosLocal.x * 2.1) * 0.5 + 0.5;
          desertCol *= (1.0 - vTrackFactor * 0.08 * rutWave);
          blended = mix(desertCol, vec3(0.68, 0.35, 0.21), highMask * 0.52);
        } else if (vLocalMorph > 0.995) {
          vec3 forestTex = texture2D(uForestMap, vWorldTexUv * 1.15).rgb;
          vec3 forestTrack = vec3(0.24, 0.19, 0.13);
          vec3 forestCol = mix(forestTex * vec3(0.86, 1.04, 0.84), forestTrack, vTrackFactor * 0.72);
          forestCol = mix(forestCol, vec3(0.25, 0.31, 0.28), highMask * 0.45);
          vec2 swayUv = vWorldTexUv * 2.6 + vec2(sin(uTime * 0.55 + vWorldTexUv.y * 2.2) * 0.09, cos(uTime * 0.45 + vWorldTexUv.x * 2.0) * 0.09);
          float canopy1 = sin(swayUv.x * 3.1 + cos(swayUv.y * 2.7)) * 0.5 + 0.5;
          float canopy2 = cos(swayUv.x * 5.8 - swayUv.y * 4.9 + sin(swayUv.x * 2.1)) * 0.5 + 0.5;
          float canopy3 = sin(swayUv.x * 9.4 + swayUv.y * 8.2) * 0.5 + 0.5;
          float sunGap = smoothstep(0.36, 0.76, canopy1 * 0.52 + canopy2 * 0.33 + canopy3 * 0.15);
          vec3 forestShade = forestCol * vec3(0.58, 0.68, 0.66);
          vec3 forestSunlit = forestCol * vec3(1.42, 1.38, 1.12);
          blended = mix(forestCol, mix(forestShade, forestSunlit, sunGap), uWeatherIntensity);
        } else {
          vec3 desertTex = texture2D(uDesertMap, vWorldTexUv).rgb;
          vec3 forestTex = texture2D(uForestMap, vWorldTexUv * 1.15).rgb;

          vec3 desertTrack = vec3(0.56, 0.36, 0.21);
          vec3 desertCol = mix(desertTex * vec3(1.06, 0.96, 0.86), desertTrack, vTrackFactor * 0.48);
          float rutWave = sin(vWorldPosLocal.x * 2.1) * 0.5 + 0.5;
          desertCol *= (1.0 - vTrackFactor * 0.08 * rutWave);
          desertCol = mix(desertCol, vec3(0.68, 0.35, 0.21), highMask * 0.52);

          vec3 forestTrack = vec3(0.24, 0.19, 0.13);
          vec3 forestCol = mix(forestTex * vec3(0.86, 1.04, 0.84), forestTrack, vTrackFactor * 0.72);
          forestCol = mix(forestCol, vec3(0.25, 0.31, 0.28), highMask * 0.45);

          vec2 swayUv = vWorldTexUv * 2.6 + vec2(sin(uTime * 0.55 + vWorldTexUv.y * 2.2) * 0.09, cos(uTime * 0.45 + vWorldTexUv.x * 2.0) * 0.09);
          float canopy1 = sin(swayUv.x * 3.1 + cos(swayUv.y * 2.7)) * 0.5 + 0.5;
          float canopy2 = cos(swayUv.x * 5.8 - swayUv.y * 4.9 + sin(swayUv.x * 2.1)) * 0.5 + 0.5;
          float canopy3 = sin(swayUv.x * 9.4 + swayUv.y * 8.2) * 0.5 + 0.5;
          float sunGap = smoothstep(0.36, 0.76, canopy1 * 0.52 + canopy2 * 0.33 + canopy3 * 0.15);
          vec3 forestShade = forestCol * vec3(0.58, 0.68, 0.66);
          vec3 forestSunlit = forestCol * vec3(1.42, 1.38, 1.12);
          forestCol = mix(forestCol, mix(forestShade, forestSunlit, sunGap), uWeatherIntensity);

          blended = mix(desertCol, forestCol, vLocalMorph);
        }

        // Subtle world-scrolled micro-contrast from blended sand-ripple / mossy-loam bump maps
        // Cached in terrainBumpCenter for reuse in normal_fragment_maps (avoids redundant fetches)
        float terrainBumpCenter = sampleBlendedTerrainBump(vWorldTexUv);
        float microContrast = mix(0.91, 1.09, terrainBumpCenter);
        blended *= mix(1.0, microContrast, mix(0.62, 0.84, vLocalMorph));

        // Elegant warm-gold to sage shimmer right on the radial biome frontier
        if (vWaveRibbon * uWaveIntensity > 0.002) {
          vec3 frontierGlow = mix(vec3(1.0, 0.78, 0.42), vec3(0.45, 0.92, 0.68), vLocalMorph);
          float shimmer = 0.75 + 0.25 * sin(vWorldTexUv.x * 6.0 + vWorldTexUv.y * 6.0 - uTime * 3.0);
          blended += frontierGlow * vWaveRibbon * uWaveIntensity * 0.55 * shimmer;
        }

        diffuseColor.rgb = blended;
        `,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // World-scrolled blended bump micro-normal perturbation (reuses terrainBumpCenter)
          vec2 dUvDx = dFdx(vWorldTexUv);
          vec2 dUvDy = dFdy(vWorldTexUv);
          float bumpScaleBlended = mix(0.14, 0.19, vLocalMorph) * (1.0 - vTrackFactor * 0.35);
          float hC = terrainBumpCenter;
          float hDx = sampleBlendedTerrainBump(vWorldTexUv + dUvDx);
          float hDy = sampleBlendedTerrainBump(vWorldTexUv + dUvDy);
          vec2 dHdxy = vec2(hDx - hC, hDy - hC) * bumpScaleBlended;

          vec3 surfPos = -vViewPosition;
          vec3 vSigmaX = dFdx(surfPos);
          vec3 vSigmaY = dFdy(surfPos);
          float lenX = length(vSigmaX);
          float lenY = length(vSigmaY);
          if (lenX > 1e-6 && lenY > 1e-6) {
            vSigmaX /= lenX;
            vSigmaY /= lenY;
            vec3 R1 = cross(vSigmaY, normal);
            vec3 R2 = cross(normal, vSigmaX);
            float fDet = dot(vSigmaX, R1) * faceDirection;
            vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
            normal = normalize(abs(fDet) * normal - vGrad + vec3(1e-6));
          }
        }
        `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Damp forest trail has slightly lower roughness for subtle specular sheen
        roughnessFactor = mix(0.92, mix(0.86, 0.62, vTrackFactor), vLocalMorph);
        `,
      );
  };

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  return {
    mesh,
    uniforms,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

export interface SkyDomeSystem {
  mesh: THREE.Mesh;
  update: (
    biomeProgress: number,
    sunDirection: THREE.Vector3,
    weatherIntensity: number,
    nightFactor: number,
    sunsetFactor: number,
    time: number,
  ) => void;
  dispose: () => void;
}

export function createSkyDome(): SkyDomeSystem {
  const geometry = new THREE.SphereGeometry(210, 32, 20);

  const uniforms = {
    uBiome: { value: 0 },
    uWeather: { value: 1 },
    uNight: { value: 0 },
    uSunset: { value: 0 },
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.55, 0.42, -0.72).normalize() },
  };

  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position + vec3(1e-6));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uBiome;
      uniform float uWeather;
      uniform float uNight;
      uniform float uSunset;
      uniform float uTime;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

      vec3 hash33(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yxz + 19.19);
        return fract((p.xxy + p.yxx) * p.zyx);
      }

      float starLayer(vec3 dir, float scale, float threshold, float time) {
        vec3 p = dir * scale;
        vec3 id = floor(p);
        vec3 f = fract(p) - 0.5;
        vec3 rnd = hash33(id);
        if (rnd.x < threshold) return 0.0;
        vec3 offset = (rnd - 0.5) * 0.54;
        float d = length(f - offset);
        float core = smoothstep(0.15, 0.015, d);
        float twinkle = 0.58 + 0.42 * sin(time * (1.7 + rnd.y * 3.6) + rnd.z * 62.8318);
        return core * twinkle * (0.45 + 0.55 * rnd.z);
      }

      void main() {
        vec3 dir = normalize(vWorldDir + vec3(1e-6));
        float h = clamp(dir.y, 0.0, 1.0);

        // Day Desert Palette: crisp cobalt-cerulean zenith -> warm apricot/sand horizon
        vec3 desertZenith = vec3(0.18, 0.44, 0.72);
        vec3 desertMid = vec3(0.64, 0.72, 0.78);
        vec3 desertHorizon = vec3(0.95, 0.78, 0.56);

        // Day Forest Palette: cool misty alpine slate zenith -> pale sage-mist horizon
        vec3 forestZenith = vec3(0.15, 0.26, 0.32);
        vec3 forestMid = vec3(0.42, 0.55, 0.55);
        vec3 forestHorizon = vec3(0.70, 0.79, 0.75);

        vec3 zenith = mix(desertZenith, forestZenith, uBiome);
        vec3 mid = mix(desertMid, forestMid, uBiome);
        vec3 horizon = mix(desertHorizon, forestHorizon, uBiome);

        // Golden-hour Dawn/Sunset tangerine-coral-violet sky gradient
        vec3 sunsetZenith = mix(vec3(0.14, 0.12, 0.30), vec3(0.12, 0.14, 0.26), uBiome);
        vec3 sunsetMid = mix(vec3(0.76, 0.35, 0.34), vec3(0.56, 0.34, 0.38), uBiome);
        vec3 sunsetHorizon = mix(vec3(0.99, 0.54, 0.23), vec3(0.86, 0.52, 0.32), uBiome);

        zenith = mix(zenith, sunsetZenith, uSunset);
        mid = mix(mid, sunsetMid, uSunset);
        horizon = mix(horizon, sunsetHorizon, uSunset);

        // Deep starry night sky palette
        vec3 nightZenith = vec3(0.012, 0.020, 0.052);
        vec3 nightMid = mix(vec3(0.028, 0.044, 0.095), vec3(0.022, 0.048, 0.072), uBiome);
        vec3 nightHorizon = mix(vec3(0.058, 0.082, 0.135), vec3(0.045, 0.082, 0.098), uBiome);

        zenith = mix(zenith, nightZenith, uNight);
        mid = mix(mid, nightMid, uNight);
        horizon = mix(horizon, nightHorizon, uNight);

        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
        col = mix(col, zenith, smoothstep(0.22, 0.85, h));

        // Solar glare & scattering (fades cleanly below horizon & into night)
        vec3 sunDirN = normalize(uSunDir + vec3(1e-6));
        float sunVis = clamp(1.0 - uNight * 1.35, 0.0, 1.0) * smoothstep(-0.12, 0.08, sunDirN.y);
        float sunDot = max(dot(dir, sunDirN), 1e-4);
        float glareBoost = mix(1.0 + uWeather * 0.75, 1.0, uBiome);
        float sunWide = pow(sunDot, mix(3.2, 4.5, uBiome)) * mix(0.32, 0.16, uBiome) * glareBoost;
        float sunHalo = pow(sunDot, mix(11.0, 6.0, uBiome)) * mix(0.55, 0.26, uBiome) * glareBoost;
        float sunCore = smoothstep(0.9955, 0.9990, sunDot) * mix(1.45, 0.55, uBiome) * glareBoost;
        vec3 daySunTint = mix(vec3(1.0, 0.88, 0.64), vec3(0.92, 0.98, 0.88), uBiome);
        vec3 sunTint = mix(daySunTint, vec3(1.0, 0.56, 0.24), uSunset);
        col += sunTint * (sunWide + sunHalo + sunCore) * sunVis;

        // Soft glowing moon disc + lunar halo at night
        if (uNight > 0.02) {
          vec3 moonDir = normalize(vec3(0.42, 0.52, -0.74));
          float moonDot = max(dot(dir, moonDir), 1e-4);
          float moonDisc = smoothstep(0.9983, 0.9990, moonDot);
          float moonMaria = 0.88 + 0.12 * sin(dir.x * 210.0 + dir.y * 170.0) * cos(dir.z * 190.0);
          float moonInnerHalo = pow(moonDot, 96.0) * 0.42;
          float moonOuterHalo = pow(moonDot, 14.0) * 0.16;
          vec3 moonCol = vec3(0.86, 0.92, 1.0);
          col += moonCol * (moonDisc * 1.25 * moonMaria + moonInnerHalo + moonOuterHalo) * uNight;

          // Procedural twinkling starfield in the upper hemisphere
          float starMask = smoothstep(0.03, 0.26, h) * smoothstep(0.18, 0.82, uNight) * (1.0 - moonDisc * 0.95);
          if (starMask > 0.005) {
            float s1 = starLayer(dir, 95.0, 0.935, uTime);
            float s2 = starLayer(dir + vec3(0.37, 0.19, 0.53), 165.0, 0.945, uTime * 1.15);
            vec3 starHue = mix(vec3(0.82, 0.90, 1.0), vec3(1.0, 0.93, 0.80), hash33(floor(dir * 95.0)).y);
            col += starHue * (s1 * 1.05 + s2 * 0.62) * starMask;
          }
        }

        // Low horizon haze / mist band modulated for sunset & night
        float horizonBand = exp(-h * mix(7.5, 4.8, uBiome)) * uWeather * mix(0.22, 0.32, uBiome);
        vec3 dayHaze = mix(vec3(0.94, 0.74, 0.52), vec3(0.74, 0.84, 0.80), uBiome);
        vec3 sunsetHaze = mix(vec3(0.95, 0.48, 0.25), vec3(0.78, 0.46, 0.36), uBiome);
        vec3 nightHaze = mix(vec3(0.055, 0.082, 0.135), vec3(0.045, 0.085, 0.105), uBiome);
        vec3 hazeCol = mix(mix(dayHaze, sunsetHaze, uSunset), nightHaze, uNight);
        col = mix(col, hazeCol, horizonBand);

        // Ground bounce below horizon
        float below = smoothstep(0.0, -0.18, dir.y);
        vec3 dayBelow = mix(vec3(0.76, 0.56, 0.38), vec3(0.22, 0.31, 0.24), uBiome);
        vec3 sunsetBelow = mix(vec3(0.48, 0.24, 0.16), vec3(0.16, 0.18, 0.16), uBiome);
        vec3 nightBelow = vec3(0.022, 0.032, 0.048);
        vec3 belowCol = mix(mix(dayBelow, sunsetBelow, uSunset), nightBelow, uNight);
        col = mix(col, belowCol, below);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;

  return {
    mesh,
    update: (
      biomeProgress: number,
      sunDirection: THREE.Vector3,
      weatherIntensity: number,
      nightFactor: number,
      sunsetFactor: number,
      time: number,
    ) => {
      uniforms.uBiome.value = biomeProgress;
      uniforms.uWeather.value = weatherIntensity;
      uniforms.uNight.value = nightFactor;
      uniforms.uSunset.value = sunsetFactor;
      uniforms.uTime.value = time;
      uniforms.uSunDir.value.copy(sunDirection).normalize();
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
