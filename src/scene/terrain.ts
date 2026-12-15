import * as THREE from 'three';
import type { BiomeWeights } from '../types/scene';
import type { ProceduralTexturePack } from './textures';

const _tmpBiomeWeights = new THREE.Vector3(1, 0, 0);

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
 * Smooth 3-biome radial morph weights (x = Desert, y = Forest, z = Snow) for any point
 * (localX, localZ) relative to the vehicle at (centerX, 0). Zero allocations: writes into `out`.
 */
export function getLocalBiomeWeights(
  localX: number,
  localZ: number,
  centerX: number,
  fromBiome: THREE.Vector3,
  toBiome: THREE.Vector3,
  waveProgress: number,
  waveRadius: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  if (waveProgress <= 0.0005) {
    return out.copy(fromBiome);
  }
  if (waveProgress >= 0.9995) {
    return out.copy(toBiome);
  }

  const dx = localX - centerX;
  const distSq = dx * dx + localZ * localZ;
  // Max edge wobble (2.2 + 1.4 = 3.6) + band half-width 7.5 = 11.5: beyond this the
  // smoothstep is saturated, so skip hypot/atan2/sin/cos entirely.
  const outer = waveRadius + 11.5;
  if (distSq >= outer * outer) {
    return out.copy(fromBiome);
  }
  const inner = Math.max(0, waveRadius - 11.5);
  if (inner > 0 && distSq <= inner * inner) {
    return out.copy(toBiome);
  }

  const dist = Math.sqrt(distSq);
  const angle = Math.atan2(localZ, dx);
  const edgeWobble =
    Math.sin(angle * 5.0 + waveProgress * 4.0) * 2.2 + Math.cos(angle * 3.0) * 1.4;
  const band = 7.5;
  const edge = (dist + edgeWobble - waveRadius) / band;
  const t = THREE.MathUtils.clamp(edge * 0.5 + 0.5, 0, 1);
  const smooth = t * t * (3 - 2 * t);
  const inside = 1 - smooth;

  const wD = fromBiome.x + (toBiome.x - fromBiome.x) * inside;
  const wF = fromBiome.y + (toBiome.y - fromBiome.y) * inside;
  const wS = fromBiome.z + (toBiome.z - fromBiome.z) * inside;
  const sum = wD + wF + wS;
  if (sum > 1e-5) {
    const inv = 1 / sum;
    out.set(wD * inv, wF * inv, wS * inv);
  } else {
    out.set(1, 0, 0);
  }
  return out;
}

/**
 * Smooth radial morph factor (0 = Desert, 1 = Forest) for any point (localX, localZ)
 * relative to the Bronco at (0, 0).
 *
 * When `fromBiome` and `toBiome` are provided, evaluates full 3-biome radial morphing
 * (optionally writing normalized (desert, forest, snow) weights into `outWeights`) and
 * returns the resulting forest weight for backward compatibility.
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
  fromBiome?: THREE.Vector3,
  toBiome?: THREE.Vector3,
  waveProgress?: number,
  outWeights?: THREE.Vector3,
): number {
  if (fromBiome && toBiome) {
    const target = outWeights ?? _tmpBiomeWeights;
    getLocalBiomeWeights(
      localX,
      localZ,
      centerX,
      fromBiome,
      toBiome,
      waveProgress ?? biomeProgress,
      waveRadius,
      target,
    );
    return target.y;
  }

  if (biomeProgress <= 0.0005) {
    if (outWeights) outWeights.set(1, 0, 0);
    return 0;
  }
  if (biomeProgress >= 0.9995) {
    if (outWeights) outWeights.set(0, 1, 0);
    return 1;
  }

  const dx = localX - centerX;
  const distSq = dx * dx + localZ * localZ;
  // Same saturated-smoothstep bounds as getLocalBiomeWeights: exact outside the wobbled band.
  const outer = waveRadius + 11.5;
  if (distSq >= outer * outer) {
    const f = waveDirection >= 0 ? 0 : 1;
    if (outWeights) outWeights.set(1 - f, f, 0);
    return f;
  }
  const inner = Math.max(0, waveRadius - 11.5);
  if (inner > 0 && distSq <= inner * inner) {
    const f = waveDirection >= 0 ? 1 : 0;
    if (outWeights) outWeights.set(1 - f, f, 0);
    return f;
  }

  const dist = Math.sqrt(distSq);
  // Subtle organic undulation on the wave edge so it feels alive, not a rigid compass circle
  const angle = Math.atan2(localZ, dx);
  const edgeWobble = Math.sin(angle * 5.0 + biomeProgress * 4.0) * 2.2 + Math.cos(angle * 3.0) * 1.4;
  const band = 7.5;
  const edge = (dist + edgeWobble - waveRadius) / band;
  const t = THREE.MathUtils.clamp(edge * 0.5 + 0.5, 0, 1);
  const smooth = t * t * (3 - 2 * t);

  const factor = waveDirection >= 0 ? 1 - smooth : smooth;
  if (outWeights) {
    outWeights.set(1 - factor, factor, 0);
  }
  return factor;
}

/**
 * Deterministic terrain elevation matching the terrain vertex shader.
 * worldZ = localZ - travelOffset (Bronco drives toward -Z in world space).
 *
 * Supports both legacy 4-arg Desert<->Forest (`localMorph` in [0, 1]) and 3-biome
 * Desert/Forest/Snow elevation via optional 5th argument (snow weight scalar,
 * `THREE.Vector3(desert, forest, snow)`, or `BiomeWeights`).
 */
export function getTerrainHeight(
  localX: number,
  localZ: number,
  travelZ: number,
  localMorph: number,
  snowWeightOrWeights?: number | THREE.Vector3 | BiomeWeights,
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

  let wDesert: number;
  let wForest: number;
  let wSnow: number;

  if (snowWeightOrWeights === undefined) {
    wDesert = 1 - localMorph;
    wForest = localMorph;
    wSnow = 0;
  } else if (typeof snowWeightOrWeights === 'number') {
    wSnow = THREE.MathUtils.clamp(snowWeightOrWeights, 0, 1);
    const rem = 1 - wSnow;
    wDesert = rem * (1 - localMorph);
    wForest = rem * localMorph;
  } else if ('x' in snowWeightOrWeights) {
    wDesert = snowWeightOrWeights.x;
    wForest = snowWeightOrWeights.y;
    wSnow = snowWeightOrWeights.z;
  } else {
    wDesert = snowWeightOrWeights.desert;
    wForest = snowWeightOrWeights.forest;
    wSnow = snowWeightOrWeights.snow;
  }

  // Desert sculpted wind-swept dunes
  const desertDunes =
    wDesert > 0.0001
      ? (Math.sin(localX * 0.068 + wz * 0.042) * 1.85 +
          Math.cos(localX * 0.036 - wz * 0.058) * 1.45 +
          Math.sin(localX * 0.14 + wz * 0.09) * 0.35 +
          1.35) *
        trackMask
      : 0;

  // Forest rolling mossy hills & banks
  const forestHills =
    wForest > 0.0001
      ? (Math.sin(localX * 0.052 - wz * 0.048) * 2.25 +
          Math.cos(localX * 0.085 + wz * 0.062) * 1.15 +
          Math.sin(localX * 0.16 - wz * 0.12) * 0.28 +
          1.65) *
        trackMask
      : 0;

  // Alpine wind-sculpted snow drifts & deeper banked snowbanks
  const snowDrifts =
    wSnow > 0.0001
      ? (Math.sin(localX * 0.058 + wz * 0.054 + 0.8) * 2.15 +
          Math.cos(localX * 0.094 - wz * 0.038) * 1.35 +
          Math.sin(localX * 0.19 + wz * 0.15) * 0.42 +
          1.85) *
        trackMask
      : 0;

  // Far perimeter elevation rise so the horizon feels naturally enclosed by ridges
  const outerDist = Math.max(0, Math.abs(localX) - 24);
  const ridgeLift = outerDist * outerDist * 0.011;

  return (
    roadUndulation +
    desertDunes * wDesert +
    forestHills * wForest +
    snowDrifts * wSnow +
    ridgeLift
  );
}

export interface TerrainUniforms {
  uTravelZ: { value: number };
  uBroncoX: { value: number };
  uBiomeProgress: { value: number };
  uFromBiome: { value: THREE.Vector3 };
  uToBiome: { value: THREE.Vector3 };
  uWaveProgress: { value: number };
  uWaveRadius: { value: number };
  uWaveDirection: { value: number };
  uWaveIntensity: { value: number };
  uWeatherIntensity: { value: number };
  uTime: { value: number };
  uDesertMap: { value: THREE.Texture };
  uForestMap: { value: THREE.Texture };
  uSnowMap: { value: THREE.Texture };
  uDesertBump: { value: THREE.Texture };
  uForestBump: { value: THREE.Texture };
  uSnowBump: { value: THREE.Texture };
}

export interface MorphTerrainSystem {
  mesh: THREE.Mesh;
  uniforms: TerrainUniforms;
  update: (
    travelZ: number,
    broncoX: number,
    biomeProgress: number,
    waveRadius?: number,
    waveDirection?: number,
    waveIntensity?: number,
    weatherIntensity?: number,
    time?: number,
    fromBiome?: THREE.Vector3,
    toBiome?: THREE.Vector3,
    waveProgress?: number,
  ) => void;
  dispose: () => void;
}

export function createMorphTerrain(textures: ProceduralTexturePack): MorphTerrainSystem {
  const size = 160;
  const segments = 96;
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);

  const uniforms: TerrainUniforms = {
    uTravelZ: { value: 0 },
    uBroncoX: { value: 0 },
    uBiomeProgress: { value: 0 },
    // (0, 0, 0) sentinel enables legacy 2-biome uBiomeProgress/uWaveDirection fallback
    // until a caller provides explicit 3-biome weights via uniforms or terrain.update(...)
    uFromBiome: { value: new THREE.Vector3(0, 0, 0) },
    uToBiome: { value: new THREE.Vector3(0, 0, 0) },
    uWaveProgress: { value: 0 },
    uWaveRadius: { value: -12 },
    uWaveDirection: { value: 1 },
    uWaveIntensity: { value: 0 },
    uWeatherIntensity: { value: 1 },
    uTime: { value: 0 },
    uDesertMap: { value: textures.desertColor },
    uForestMap: { value: textures.forestColor },
    uSnowMap: { value: textures.snowAlbedo },
    uDesertBump: { value: textures.desertBump },
    uForestBump: { value: textures.forestBump },
    uSnowBump: { value: textures.snowBump },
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
    shader.uniforms.uFromBiome = uniforms.uFromBiome;
    shader.uniforms.uToBiome = uniforms.uToBiome;
    shader.uniforms.uWaveProgress = uniforms.uWaveProgress;
    shader.uniforms.uWaveRadius = uniforms.uWaveRadius;
    shader.uniforms.uWaveDirection = uniforms.uWaveDirection;
    shader.uniforms.uWaveIntensity = uniforms.uWaveIntensity;
    shader.uniforms.uWeatherIntensity = uniforms.uWeatherIntensity;
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uDesertMap = uniforms.uDesertMap;
    shader.uniforms.uForestMap = uniforms.uForestMap;
    shader.uniforms.uSnowMap = uniforms.uSnowMap;
    shader.uniforms.uDesertBump = uniforms.uDesertBump;
    shader.uniforms.uForestBump = uniforms.uForestBump;
    shader.uniforms.uSnowBump = uniforms.uSnowBump;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTravelZ;
        uniform float uBroncoX;
        uniform float uBiomeProgress;
        uniform vec3 uFromBiome;
        uniform vec3 uToBiome;
        uniform float uWaveProgress;
        uniform float uWaveRadius;
        uniform float uWaveDirection;
        uniform float uTime;

        varying vec3 vWorldPosLocal;
        varying vec3 vBiomeWeights;
        varying float vWaveRibbon;
        varying float vTrackFactor;
        varying vec2 vWorldTexUv;

        float trailCenterX(float wz) {
          return sin(wz * 0.026) * 4.2 + sin(wz * 0.011 + 1.1) * 2.4;
        }

        vec3 normalizeWeights(vec3 w) {
          float s = w.x + w.y + w.z;
          return s > 1e-5 ? (w / s) : vec3(1.0, 0.0, 0.0);
        }

        vec3 computeLocalWeights(vec2 xz) {
          float threeBiomeActive = step(0.001, dot(uFromBiome + uToBiome, vec3(1.0)));
          vec2 rel = vec2(xz.x - uBroncoX, xz.y);
          float dSq = dot(rel, rel);
          if (threeBiomeActive > 0.5) {
            if (uWaveProgress <= 0.0005) return normalizeWeights(uFromBiome);
            if (uWaveProgress >= 0.9995) return normalizeWeights(uToBiome);
            // Wobble (max 3.6) + band half-width 7.5 = 11.5: saturated smoothstep, skip atan/sin/cos
            float outer = uWaveRadius + 11.5;
            if (dSq >= outer * outer) return normalizeWeights(uFromBiome);
            float inner = max(0.0, uWaveRadius - 11.5);
            if (inner > 0.0 && dSq <= inner * inner) return normalizeWeights(uToBiome);
            float d = sqrt(dSq);
            float ang = atan(rel.y, rel.x + 1e-6);
            float wobble = sin(ang * 5.0 + uWaveProgress * 4.0) * 2.2 + cos(ang * 3.0) * 1.4;
            float edge = clamp((d + wobble - uWaveRadius) / 7.5 * 0.5 + 0.5, 0.0, 1.0);
            float sm = edge * edge * (3.0 - 2.0 * edge);
            float inside = 1.0 - sm;
            return normalizeWeights(mix(uFromBiome, uToBiome, inside));
          }

          if (uBiomeProgress <= 0.0005) return vec3(1.0, 0.0, 0.0);
          if (uBiomeProgress >= 0.9995) return vec3(0.0, 1.0, 0.0);
          float outerL = uWaveRadius + 11.5;
          if (dSq >= outerL * outerL) return uWaveDirection >= 0.0 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
          float innerL = max(0.0, uWaveRadius - 11.5);
          if (innerL > 0.0 && dSq <= innerL * innerL) return uWaveDirection >= 0.0 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          float dL = sqrt(dSq);
          float angL = atan(rel.y, rel.x + 1e-6);
          float wobbleL = sin(angL * 5.0 + uBiomeProgress * 4.0) * 2.2 + cos(angL * 3.0) * 1.4;
          float edgeL = clamp((dL + wobbleL - uWaveRadius) / 7.5 * 0.5 + 0.5, 0.0, 1.0);
          float smL = edgeL * edgeL * (3.0 - 2.0 * edgeL);
          float lm = uWaveDirection >= 0.0 ? (1.0 - smL) : smL;
          return vec3(1.0 - lm, lm, 0.0);
        }

        float evalTerrainH(vec2 xz, vec3 bw) {
          float wz = xz.y - uTravelZ;
          float tx = trailCenterX(wz);
          float distFromTrail = abs(xz.x - tx);
          float tt = clamp((distFromTrail - 2.4) / 7.0, 0.0, 1.0);
          float trackMask = tt * tt * (3.0 - 2.0 * tt);

          float roadUnd = sin(wz * 0.045) * 0.28 + cos(wz * 0.092 + 0.5) * 0.12;
          float biomeH = 0.0;

          if (bw.x > 0.001) {
            float desertH = (
              sin(xz.x * 0.068 + wz * 0.042) * 1.85 +
              cos(xz.x * 0.036 - wz * 0.058) * 1.45 +
              sin(xz.x * 0.14 + wz * 0.09) * 0.35 +
              1.35
            ) * trackMask;
            biomeH += desertH * bw.x;
          }

          if (bw.y > 0.001) {
            float forestH = (
              sin(xz.x * 0.052 - wz * 0.048) * 2.25 +
              cos(xz.x * 0.085 + wz * 0.062) * 1.15 +
              sin(xz.x * 0.16 - wz * 0.12) * 0.28 +
              1.65
            ) * trackMask;
            biomeH += forestH * bw.y;
          }

          if (bw.z > 0.001) {
            float snowH = (
              sin(xz.x * 0.058 + wz * 0.054 + 0.8) * 2.15 +
              cos(xz.x * 0.094 - wz * 0.038) * 1.35 +
              sin(xz.x * 0.19 + wz * 0.15) * 0.42 +
              1.85
            ) * trackMask;
            biomeH += snowH * bw.z;
          }

          float outerDist = max(0.0, abs(xz.x) - 24.0);
          float ridgeLift = outerDist * outerDist * 0.011;

          return roadUnd + biomeH + ridgeLift;
        }
        `,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vec2 pXZ = position.xz;
        vec3 bwC = computeLocalWeights(pXZ);
        float hC = evalTerrainH(pXZ, bwC);
        float eps = 0.65;
        // Reuse the center weights for both finite-difference taps: the weights vary far slower
        // than the height field, so the normals stay visually identical at 1/3 the weight cost.
        float hX = evalTerrainH(pXZ + vec2(eps, 0.0), bwC);
        float hZ = evalTerrainH(pXZ + vec2(0.0, eps), bwC);
        objectNormal = normalize(vec3(hC - hX, eps, hC - hZ) + vec3(1e-6));
        `,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float threeBiomeFlag = step(0.001, dot(uFromBiome + uToBiome, vec3(1.0)));
        float activeWaveProg = threeBiomeFlag > 0.5 ? uWaveProgress : uBiomeProgress;
        vec2 relWave = vec2(pXZ.x - uBroncoX, pXZ.y);
        float dWave = length(relWave);
        float ribbon = 0.0;
        // Beyond 14m of the nominal frontier the ribbon is < 1e-4: skip atan/sin/cos per vertex
        if (abs(dWave - uWaveRadius) < 14.0) {
          float angWave = atan(relWave.y, relWave.x + 1e-6);
          float wobbleWave = sin(angWave * 5.0 + activeWaveProg * 4.0) * 2.2 + cos(angWave * 3.0) * 1.4;
          float distToFront = abs(dWave + wobbleWave - uWaveRadius);
          ribbon = exp(-distToFront * distToFront * 0.085);
        }

        // Subtle seismic ripple lift right along the active transfer wave
        transformed.y = hC + ribbon * 0.32 * sin(activeWaveProg * 3.14159265);

        float wzCoord = pXZ.y - uTravelZ;
        float distTrail = abs(pXZ.x - trailCenterX(wzCoord));
        vTrackFactor = 1.0 - smoothstep(1.6, 4.4, distTrail);
        vBiomeWeights = bwC;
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
        uniform sampler2D uSnowMap;
        uniform sampler2D uDesertBump;
        uniform sampler2D uForestBump;
        uniform sampler2D uSnowBump;
        uniform float uWaveIntensity;
        uniform float uWeatherIntensity;
        uniform float uTime;

        varying vec3 vWorldPosLocal;
        varying vec3 vBiomeWeights;
        varying float vWaveRibbon;
        varying float vTrackFactor;
        varying vec2 vWorldTexUv;

        float sampleBlendedTerrainBump(vec2 uv, vec3 bw) {
          float bSum = 0.0;
          if (bw.x > 0.004) {
            bSum += texture2D(uDesertBump, uv).r * bw.x;
          }
          if (bw.y > 0.004) {
            bSum += texture2D(uForestBump, uv * 1.15).r * bw.y;
          }
          if (bw.z > 0.004) {
            bSum += texture2D(uSnowBump, uv * 1.25).r * bw.z;
          }
          return bSum;
        }
        `,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float bwSum = vBiomeWeights.x + vBiomeWeights.y + vBiomeWeights.z;
        vec3 bw = bwSum > 1e-5 ? (vBiomeWeights / bwSum) : vec3(1.0, 0.0, 0.0);
        float highMask = smoothstep(3.2, 10.5, vWorldPosLocal.y);
        vec3 blended = vec3(0.0);

        if (bw.x > 0.004) {
          vec3 desertTex = texture2D(uDesertMap, vWorldTexUv).rgb;
          vec3 desertTrack = vec3(0.56, 0.36, 0.21);
          vec3 desertCol = mix(desertTex * vec3(1.06, 0.96, 0.86), desertTrack, vTrackFactor * 0.48);
          float rutWave = sin(vWorldPosLocal.x * 2.1) * 0.5 + 0.5;
          desertCol *= (1.0 - vTrackFactor * 0.08 * rutWave);
          desertCol = mix(desertCol, vec3(0.68, 0.35, 0.21), highMask * 0.52);
          blended += desertCol * bw.x;
        }

        if (bw.y > 0.004) {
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
          forestCol = mix(forestCol, mix(forestShade, forestSunlit, sunGap), uWeatherIntensity);
          blended += forestCol * bw.y;
        }

        if (bw.z > 0.004) {
          vec3 snowTex = texture2D(uSnowMap, vWorldTexUv * 1.25).rgb;
          vec3 snowTrack = vec3(0.58, 0.68, 0.79);
          vec3 snowCol = mix(snowTex * vec3(0.92, 0.96, 1.02), snowTrack, vTrackFactor * 0.50);
          float snowRut = sin(vWorldPosLocal.x * 2.3) * 0.5 + 0.5;
          snowCol *= (1.0 - vTrackFactor * 0.09 * snowRut);
          // High alpine ridges blend toward wind-scoured blue-slate snowpack
          snowCol = mix(snowCol, vec3(0.68, 0.76, 0.86), highMask * 0.36);
          blended += snowCol * bw.z;
        }

        // Distance-culled single-tap blended bump height (skips distant bump fetches > 48m)
        float terrainViewDistSq = dot(vViewPosition, vViewPosition);
        float terrainBumpCenter = terrainViewDistSq < 2304.0
          ? sampleBlendedTerrainBump(vWorldTexUv, bw)
          : 0.5;
        float bumpMicroFade = 1.0 - smoothstep(1296.0, 2209.0, terrainViewDistSq);
        float microContrast = mix(0.91, 1.09, terrainBumpCenter);
        float contrastAmount = (bw.x * 0.62 + bw.y * 0.84 + bw.z * 0.56) * bumpMicroFade;
        blended *= mix(1.0, microContrast, contrastAmount);

        // Subtle sunlit snow crystal micro-sparkle on near high-bump facets
        if (bw.z > 0.004 && bumpMicroFade > 0.001) {
          float sparkle = smoothstep(0.86, 0.98, terrainBumpCenter);
          blended += vec3(0.14, 0.17, 0.21) * sparkle * bw.z * bumpMicroFade;
        }

        // Elegant warm-gold / sage / glacial-cyan shimmer right on the radial biome frontier
        if (vWaveRibbon * uWaveIntensity > 0.002) {
          vec3 frontierGlow =
            vec3(1.0, 0.78, 0.42) * bw.x +
            vec3(0.45, 0.92, 0.68) * bw.y +
            vec3(0.58, 0.88, 1.0) * bw.z;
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
          // Single-sample screen-space derivative bump perturbation (0 extra texture fetches;
          // skips distant bump perturbation beyond 45m with smooth 32m->45m fade)
          float dHx = dFdx(terrainBumpCenter);
          float dHy = dFdy(terrainBumpCenter);
          vec3 surfPos = -vViewPosition;
          vec3 vSigmaX = dFdx(surfPos);
          vec3 vSigmaY = dFdy(surfPos);
          float bumpDistFade = 1.0 - smoothstep(1024.0, 2025.0, terrainViewDistSq);
          if (bumpDistFade > 0.001) {
            float bumpScaleBlended =
              (bw.x * 0.14 + bw.y * 0.19 + bw.z * 0.16) * (1.0 - vTrackFactor * 0.35) * bumpDistFade;
            vec2 dHdxy = vec2(dHx, dHy) * bumpScaleBlended;
            float lenX = length(vSigmaX);
            float lenY = length(vSigmaY);
            if (lenX > 1e-5 && lenY > 1e-5) {
              vSigmaX /= lenX;
              vSigmaY /= lenY;
              vec3 R1 = cross(vSigmaY, normal);
              vec3 R2 = cross(normal, vSigmaX);
              float fDet = dot(vSigmaX, R1) * faceDirection;
              vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
              normal = normalize(abs(fDet) * normal - vGrad + vec3(1e-5));
            }
          }
        }
        `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Desert sand stays matte; damp forest trail and icy compacted snow tracks catch crisp specular sheen
        float desertRough = 0.92;
        float forestRough = mix(0.86, 0.62, vTrackFactor);
        float snowRough = mix(0.76, 0.36, vTrackFactor);
        roughnessFactor = desertRough * bw.x + forestRough * bw.y + snowRough * bw.z;
        `,
      );
  };

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  return {
    mesh,
    uniforms,
    update: (
      travelZ: number,
      broncoX: number,
      biomeProgress: number,
      waveRadius?: number,
      waveDirection?: number,
      waveIntensity?: number,
      weatherIntensity?: number,
      time?: number,
      fromBiome?: THREE.Vector3,
      toBiome?: THREE.Vector3,
      waveProgress?: number,
    ) => {
      uniforms.uTravelZ.value = travelZ;
      uniforms.uBroncoX.value = broncoX;
      uniforms.uBiomeProgress.value = biomeProgress;
      if (waveRadius !== undefined) uniforms.uWaveRadius.value = waveRadius;
      if (waveDirection !== undefined) uniforms.uWaveDirection.value = waveDirection;
      if (waveIntensity !== undefined) uniforms.uWaveIntensity.value = waveIntensity;
      if (weatherIntensity !== undefined) uniforms.uWeatherIntensity.value = weatherIntensity;
      if (time !== undefined) uniforms.uTime.value = time;

      if (fromBiome && toBiome) {
        uniforms.uFromBiome.value.copy(fromBiome);
        uniforms.uToBiome.value.copy(toBiome);
        uniforms.uWaveProgress.value = waveProgress ?? biomeProgress;
      } else {
        uniforms.uFromBiome.value.set(0, 0, 0);
        uniforms.uToBiome.value.set(0, 0, 0);
        uniforms.uWaveProgress.value = waveProgress ?? biomeProgress;
      }
    },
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
    snowFactor?: number,
  ) => void;
  dispose: () => void;
}

export function createSkyDome(): SkyDomeSystem {
  const geometry = new THREE.SphereGeometry(210, 32, 20);

  const uniforms = {
    uBiome: { value: 0 },
    uSnow: { value: 0 },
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
      uniform float uSnow;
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
        float snow = clamp(uSnow, 0.0, 1.0);

        // Day Desert Palette: crisp cobalt-cerulean zenith -> warm apricot/sand horizon
        vec3 desertZenith = vec3(0.18, 0.44, 0.72);
        vec3 desertMid = vec3(0.64, 0.72, 0.78);
        vec3 desertHorizon = vec3(0.95, 0.78, 0.56);

        // Day Forest Palette: cool misty alpine slate zenith -> pale sage-mist horizon
        vec3 forestZenith = vec3(0.15, 0.26, 0.32);
        vec3 forestMid = vec3(0.42, 0.55, 0.55);
        vec3 forestHorizon = vec3(0.70, 0.79, 0.75);

        // Day Winter Alpine Snow Palette: deep crisp glacial steel zenith -> luminous frosty mist horizon
        vec3 snowZenith = vec3(0.14, 0.28, 0.50);
        vec3 snowMid = vec3(0.54, 0.68, 0.82);
        vec3 snowHorizon = vec3(0.83, 0.90, 0.96);

        vec3 zenith = mix(mix(desertZenith, forestZenith, uBiome), snowZenith, snow);
        vec3 mid = mix(mix(desertMid, forestMid, uBiome), snowMid, snow);
        vec3 horizon = mix(mix(desertHorizon, forestHorizon, uBiome), snowHorizon, snow);

        // Golden-hour Dawn/Sunset tangerine-coral-violet sky gradient (+ winter rose alpenglow)
        vec3 sunsetZenith = mix(
          mix(vec3(0.14, 0.12, 0.30), vec3(0.12, 0.14, 0.26), uBiome),
          vec3(0.10, 0.13, 0.30),
          snow
        );
        vec3 sunsetMid = mix(
          mix(vec3(0.76, 0.35, 0.34), vec3(0.56, 0.34, 0.38), uBiome),
          vec3(0.62, 0.40, 0.52),
          snow
        );
        vec3 sunsetHorizon = mix(
          mix(vec3(0.99, 0.54, 0.23), vec3(0.86, 0.52, 0.32), uBiome),
          vec3(0.92, 0.64, 0.52),
          snow
        );

        zenith = mix(zenith, sunsetZenith, uSunset);
        mid = mix(mid, sunsetMid, uSunset);
        horizon = mix(horizon, sunsetHorizon, uSunset);

        // Deep starry night sky palette (+ crisp arctic cobalt night scatter for snow)
        vec3 nightZenith = mix(vec3(0.012, 0.020, 0.052), vec3(0.010, 0.024, 0.062), snow);
        vec3 nightMid = mix(
          mix(vec3(0.028, 0.044, 0.095), vec3(0.022, 0.048, 0.072), uBiome),
          vec3(0.026, 0.054, 0.115),
          snow
        );
        vec3 nightHorizon = mix(
          mix(vec3(0.058, 0.082, 0.135), vec3(0.045, 0.082, 0.098), uBiome),
          vec3(0.072, 0.116, 0.185),
          snow
        );

        zenith = mix(zenith, nightZenith, uNight);
        mid = mix(mid, nightMid, uNight);
        horizon = mix(horizon, nightHorizon, uNight);

        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
        col = mix(col, zenith, smoothstep(0.22, 0.85, h));

        // Solar glare & winter ice-crystal scattering (fades cleanly below horizon & into night)
        vec3 sunDirN = normalize(uSunDir + vec3(1e-6));
        float sunVis = clamp(1.0 - uNight * 1.35, 0.0, 1.0) * smoothstep(-0.12, 0.08, sunDirN.y);
        float sunDot = max(dot(dir, sunDirN), 1e-4);
        float glareBoost = mix(mix(1.0 + uWeather * 0.75, 1.0, uBiome), 1.05 + uWeather * 0.18, snow);
        float sunWideExp = mix(mix(3.2, 4.5, uBiome), 5.2, snow);
        float sunHaloExp = mix(mix(11.0, 6.0, uBiome), 14.0, snow);
        float sunWide = pow(max(1e-4, sunDot), sunWideExp) * mix(mix(0.32, 0.16, uBiome), 0.22, snow) * glareBoost;
        float sunHalo = pow(max(1e-4, sunDot), sunHaloExp) * mix(mix(0.55, 0.26, uBiome), 0.36, snow) * glareBoost;
        float sunCore = smoothstep(0.9955, 0.9990, sunDot) * mix(mix(1.45, 0.55, uBiome), 1.05, snow) * glareBoost;
        // Subtle 22-degree winter parhelion / ice-crystal ring when snow > 0
        float iceRingDelta = (sunDot - 0.927) * 26.0;
        float iceHaloRing = exp(-(iceRingDelta * iceRingDelta)) * 0.14 * snow * (0.45 + 0.55 * uWeather);
        vec3 daySunTint = mix(
          mix(vec3(1.0, 0.88, 0.64), vec3(0.92, 0.98, 0.88), uBiome),
          vec3(0.94, 0.98, 1.0),
          snow
        );
        vec3 sunTint = mix(daySunTint, mix(vec3(1.0, 0.56, 0.24), vec3(1.0, 0.68, 0.56), snow), uSunset);
        col += sunTint * (sunWide + sunHalo + sunCore + iceHaloRing) * sunVis;

        // Soft glowing moon disc + lunar halo (crisper glacial scatter + faint aurora in winter snow)
        if (uNight > 0.02) {
          vec3 moonDir = normalize(vec3(0.42, 0.52, -0.74));
          float moonDot = max(dot(dir, moonDir), 1e-4);
          float moonDisc = smoothstep(0.9983, 0.9990, moonDot);
          float moonMaria = 0.88 + 0.12 * sin(dir.x * 210.0 + dir.y * 170.0) * cos(dir.z * 190.0);
          float moonInnerHalo = pow(max(1e-4, moonDot), 96.0) * mix(0.42, 0.54, snow);
          float moonOuterHalo = pow(max(1e-4, moonDot), mix(14.0, 10.0, snow)) * mix(0.16, 0.24, snow);
          float lunarIceDelta = (moonDot - 0.927) * 22.0;
          float lunarIceRing = exp(-(lunarIceDelta * lunarIceDelta)) * 0.08 * snow;
          vec3 moonCol = mix(vec3(0.86, 0.92, 1.0), vec3(0.82, 0.94, 1.0), snow);
          col += moonCol * (moonDisc * 1.25 * moonMaria + moonInnerHalo + moonOuterHalo + lunarIceRing) * uNight;

          // Subtle high-altitude alpine aurora ribbon in winter night sky
          if (snow > 0.05) {
            float auroraBand = smoothstep(0.14, 0.34, h) * smoothstep(0.76, 0.38, h);
            float curtain = sin(dir.x * 5.2 + dir.z * 3.1 + uTime * 0.22) * 0.5 + 0.5;
            float ripple = sin(dir.x * 13.0 - uTime * 0.38 + curtain * 2.4) * 0.5 + 0.5;
            float auroraMask = auroraBand * pow(max(1e-4, curtain * ripple), 2.2) * snow * uNight;
            vec3 auroraCol = mix(vec3(0.16, 0.76, 0.62), vec3(0.28, 0.54, 0.92), h);
            col += auroraCol * auroraMask * 0.22;
          }

          // Procedural twinkling starfield in the upper hemisphere
          float starMask = smoothstep(0.03, 0.26, h) * smoothstep(0.18, 0.82, uNight) * (1.0 - moonDisc * 0.95);
          if (starMask > 0.005) {
            float s1 = starLayer(dir, 95.0, 0.935, uTime);
            float s2 = starLayer(dir + vec3(0.37, 0.19, 0.53), 165.0, 0.945, uTime * 1.15);
            vec3 starHue = mix(vec3(0.82, 0.90, 1.0), vec3(1.0, 0.93, 0.80), hash33(floor(dir * 95.0)).y);
            col += starHue * (s1 * 1.05 + s2 * 0.62) * starMask;
          }
        }

        // Low horizon haze / mist band modulated for sunset, night & alpine snow
        float horizonExp = mix(mix(7.5, 4.8, uBiome), 5.2, snow);
        float horizonStrength = mix(mix(0.22, 0.32, uBiome), 0.36, snow);
        float horizonBand = exp(-h * horizonExp) * uWeather * horizonStrength;
        vec3 dayHaze = mix(
          mix(vec3(0.94, 0.74, 0.52), vec3(0.74, 0.84, 0.80), uBiome),
          vec3(0.84, 0.91, 0.97),
          snow
        );
        vec3 sunsetHaze = mix(
          mix(vec3(0.95, 0.48, 0.25), vec3(0.78, 0.46, 0.36), uBiome),
          vec3(0.86, 0.62, 0.58),
          snow
        );
        vec3 nightHaze = mix(
          mix(vec3(0.055, 0.082, 0.135), vec3(0.045, 0.085, 0.105), uBiome),
          vec3(0.075, 0.118, 0.188),
          snow
        );
        vec3 hazeCol = mix(mix(dayHaze, sunsetHaze, uSunset), nightHaze, uNight);
        col = mix(col, hazeCol, horizonBand);

        // Ground bounce below horizon
        float below = smoothstep(0.0, -0.18, dir.y);
        vec3 dayBelow = mix(
          mix(vec3(0.76, 0.56, 0.38), vec3(0.22, 0.31, 0.24), uBiome),
          vec3(0.70, 0.78, 0.88),
          snow
        );
        vec3 sunsetBelow = mix(
          mix(vec3(0.48, 0.24, 0.16), vec3(0.16, 0.18, 0.16), uBiome),
          vec3(0.44, 0.36, 0.42),
          snow
        );
        vec3 nightBelow = mix(vec3(0.022, 0.032, 0.048), vec3(0.048, 0.072, 0.110), snow);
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
      snowFactor?: number,
    ) => {
      uniforms.uBiome.value = biomeProgress;
      uniforms.uSnow.value = THREE.MathUtils.clamp(snowFactor ?? 0, 0, 1);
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
