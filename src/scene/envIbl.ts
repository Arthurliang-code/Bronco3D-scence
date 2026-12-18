import * as THREE from 'three';

export type EnvIblPreset = 'day' | 'sunset' | 'night';

export interface MultiTimeEnvIbl {
  readonly textures: Record<EnvIblPreset, THREE.Texture>;
  getTexture(preset: EnvIblPreset): THREE.Texture;
  dispose(): void;
}

const ENV_WIDTH = 512;
const ENV_HEIGHT = 256;
const PRESETS: readonly EnvIblPreset[] = ['day', 'sunset', 'night'];

type Rgb = readonly [number, number, number];

interface ArcBandConfig {
  readonly baseY: number;
  readonly ampY: number;
  readonly phase: number;
  readonly halfWidth: number;
  readonly softness: number;
  readonly centerAz: number;
  readonly halfSpan: number;
  readonly azSoftness: number;
  readonly color: Rgb;
  readonly intensity: number;
}

interface PresetConfig {
  readonly maxValue: number;
  readonly zenithCool: Rgb;
  readonly zenithWarm: Rgb;
  readonly midCool: Rgb;
  readonly midWarm: Rgb;
  readonly hazeCool: Rgb;
  readonly hazeWarm: Rgb;
  readonly horizonBand: Rgb;
  readonly horizonIntensity: number;
  readonly horizonGlowColor: Rgb;
  readonly horizonGlowIntensity: number;
  readonly horizonGlowExponent: number;
  readonly groundHorizon: Rgb;
  readonly groundNadir: Rgb;
  readonly sunDir: readonly [number, number, number];
  readonly sunCoreColor: Rgb;
  readonly sunCoreExponent: number;
  readonly sunCoreIntensity: number;
  readonly sunGlowColor: Rgb;
  readonly sunGlowExponent: number;
  readonly sunGlowIntensity: number;
  readonly sunWideExponent: number;
  readonly sunWideIntensity: number;
  readonly arcs: readonly ArcBandConfig[];
}

function normalizeDir(x: number, y: number, z: number): readonly [number, number, number] {
  const len = Math.sqrt(Math.max(x * x + y * y + z * z, 1e-6));
  return [x / len, y / len, z / len];
}

// Day key light matches BroncoSceneEngine day directional light (22, 24, -18).
const DAY_SUN_DIR = normalizeDir(22, 24, -18);
// Sunset low sun on the -X/+Z horizon side of the engine sun arc.
const SUNSET_SUN_DIR = normalizeDir(-0.8, 0.19, 0.57);
// Night moon matches BroncoSceneEngine _moonLightDir (14, 24, -20).
const NIGHT_MOON_DIR = normalizeDir(14, 24, -20);

const PRESET_CONFIGS: Record<EnvIblPreset, PresetConfig> = {
  day: {
    maxValue: 5.5,
    zenithCool: [0.03, 0.068, 0.19],
    zenithWarm: [0.038, 0.082, 0.2],
    midCool: [0.07, 0.155, 0.34],
    midWarm: [0.085, 0.175, 0.355],
    hazeCool: [0.3, 0.275, 0.225],
    hazeWarm: [0.36, 0.31, 0.24],
    horizonBand: [1.0, 0.92, 0.8],
    horizonIntensity: 2.05,
    horizonGlowColor: [1.0, 0.88, 0.68],
    horizonGlowIntensity: 0.22,
    horizonGlowExponent: 4,
    groundHorizon: [0.155, 0.115, 0.075],
    groundNadir: [0.045, 0.038, 0.032],
    sunDir: DAY_SUN_DIR,
    sunCoreColor: [1.0, 0.94, 0.82],
    sunCoreExponent: 1500,
    sunCoreIntensity: 4.2,
    sunGlowColor: [1.0, 0.88, 0.72],
    sunGlowExponent: 64,
    sunGlowIntensity: 0.75,
    sunWideExponent: 12,
    sunWideIntensity: 0.22,
    arcs: [
      {
        baseY: 0.78,
        ampY: 0.09,
        phase: 0.4,
        halfWidth: 0.042,
        softness: 0.026,
        centerAz: Math.atan2(DAY_SUN_DIR[2], DAY_SUN_DIR[0]) + 0.9,
        halfSpan: 1.35,
        azSoftness: 0.45,
        color: [1.0, 0.95, 0.86],
        intensity: 1.95,
      },
      {
        baseY: 0.43,
        ampY: 0.08,
        phase: 2.6,
        halfWidth: 0.038,
        softness: 0.025,
        centerAz: Math.atan2(DAY_SUN_DIR[2], DAY_SUN_DIR[0]) + 2.2,
        halfSpan: 1.15,
        azSoftness: 0.45,
        color: [0.72, 0.86, 1.0],
        intensity: 1.35,
      },
    ],
  },
  sunset: {
    maxValue: 5.0,
    zenithCool: [0.02, 0.035, 0.115],
    zenithWarm: [0.095, 0.04, 0.12],
    midCool: [0.045, 0.075, 0.2],
    midWarm: [0.29, 0.09, 0.15],
    hazeCool: [0.115, 0.085, 0.145],
    hazeWarm: [0.55, 0.24, 0.08],
    horizonBand: [1.0, 0.55, 0.19],
    horizonIntensity: 2.1,
    horizonGlowColor: [1.0, 0.48, 0.12],
    horizonGlowIntensity: 0.6,
    horizonGlowExponent: 4,
    groundHorizon: [0.135, 0.075, 0.038],
    groundNadir: [0.032, 0.02, 0.013],
    sunDir: SUNSET_SUN_DIR,
    sunCoreColor: [1.0, 0.76, 0.38],
    sunCoreExponent: 380,
    sunCoreIntensity: 3.0,
    sunGlowColor: [1.0, 0.52, 0.18],
    sunGlowExponent: 48,
    sunGlowIntensity: 0.85,
    sunWideExponent: 8,
    sunWideIntensity: 0.25,
    arcs: [
      {
        baseY: 0.62,
        ampY: 0.12,
        phase: 2.2,
        halfWidth: 0.048,
        softness: 0.03,
        centerAz: Math.atan2(SUNSET_SUN_DIR[2], SUNSET_SUN_DIR[0]) + 0.55,
        halfSpan: 1.15,
        azSoftness: 0.4,
        color: [1.0, 0.66, 0.34],
        intensity: 1.45,
      },
      {
        baseY: 0.4,
        ampY: 0.08,
        phase: -0.6,
        halfWidth: 0.042,
        softness: 0.028,
        centerAz: Math.atan2(SUNSET_SUN_DIR[2], SUNSET_SUN_DIR[0]) + 2.35,
        halfSpan: 1.05,
        azSoftness: 0.4,
        color: [0.55, 0.58, 1.0],
        intensity: 1.05,
      },
    ],
  },
  night: {
    maxValue: 1.8,
    zenithCool: [0.008, 0.016, 0.048],
    zenithWarm: [0.01, 0.018, 0.05],
    midCool: [0.017, 0.032, 0.078],
    midWarm: [0.02, 0.035, 0.08],
    hazeCool: [0.03, 0.044, 0.08],
    hazeWarm: [0.034, 0.048, 0.084],
    horizonBand: [0.17, 0.22, 0.32],
    horizonIntensity: 0.65,
    horizonGlowColor: [0.6, 0.72, 0.95],
    horizonGlowIntensity: 0.1,
    horizonGlowExponent: 3,
    groundHorizon: [0.018, 0.023, 0.034],
    groundNadir: [0.005, 0.007, 0.012],
    sunDir: NIGHT_MOON_DIR,
    sunCoreColor: [0.8, 0.89, 1.0],
    sunCoreExponent: 260,
    sunCoreIntensity: 1.05,
    sunGlowColor: [0.66, 0.78, 1.0],
    sunGlowExponent: 26,
    sunGlowIntensity: 0.38,
    sunWideExponent: 6,
    sunWideIntensity: 0.1,
    arcs: [
      {
        baseY: 0.54,
        ampY: 0.11,
        phase: 0.8,
        halfWidth: 0.05,
        softness: 0.032,
        centerAz: Math.atan2(NIGHT_MOON_DIR[2], NIGHT_MOON_DIR[0]) + 0.35,
        halfSpan: 1.3,
        azSoftness: 0.45,
        color: [0.56, 0.68, 0.92],
        intensity: 0.62,
      },
      {
        baseY: 0.32,
        ampY: 0.07,
        phase: 2.4,
        halfWidth: 0.042,
        softness: 0.028,
        centerAz: Math.atan2(NIGHT_MOON_DIR[2], NIGHT_MOON_DIR[0]) + 2.1,
        halfSpan: 1.05,
        azSoftness: 0.45,
        color: [0.3, 0.42, 0.7],
        intensity: 0.34,
      },
    ],
  },
};

function clamp01(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function powSafe(base: number, exponent: number): number {
  const b = base < 1e-4 ? 1e-4 : base > 1 ? 1 : base;
  return Math.pow(b, exponent);
}

function sanitizeChannel(value: number, maxValue: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value > maxValue ? maxValue : value;
}

/**
 * Pure-CPU equirectangular HDR environment pixels (RGBA float, row 0 = nadir).
 * y = cos(phi) maps row -> elevation; theta = (u - 0.5) * 2PI maps column -> azimuth.
 */
export function generateEnvEquirectPixels(
  preset: EnvIblPreset,
  width = ENV_WIDTH,
  height = ENV_HEIGHT,
): Float32Array {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const cfg = PRESET_CONFIGS[preset];
  const out = new Float32Array(w * h * 4);

  const [sx, sy, sz] = cfg.sunDir;
  const sunTheta = Math.atan2(sz, sx);
  const cosSun = Math.cos(sunTheta);
  const sinSun = Math.sin(sunTheta);

  const cosTheta = new Float64Array(w);
  const sinTheta = new Float64Array(w);
  const cosAz = new Float64Array(w);
  const arcCenterY: Float64Array[] = [];
  const arcAzMask: Float64Array[] = [];

  for (let i = 0; i < cfg.arcs.length; i++) {
    arcCenterY.push(new Float64Array(w));
    arcAzMask.push(new Float64Array(w));
  }

  for (let px = 0; px < w; px++) {
    const u = (px + 0.5) / w;
    const theta = (u - 0.5) * Math.PI * 2;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    cosTheta[px] = ct;
    sinTheta[px] = st;
    cosAz[px] = ct * cosSun + st * sinSun;

    for (let j = 0; j < cfg.arcs.length; j++) {
      const band = cfg.arcs[j];
      arcCenterY[j][px] = band.baseY + band.ampY * Math.sin(theta + band.phase);
      if (band.halfSpan >= Math.PI - 1e-4) {
        arcAzMask[j][px] = 1;
      } else {
        const delta = theta - band.centerAz;
        const angDist = Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)));
        arcAzMask[j][px] = 1 - smoothstep(band.halfSpan, band.halfSpan + band.azSoftness, angDist);
      }
    }
  }

  for (let py = 0; py < h; py++) {
    const v = (py + 0.5) / h;
    const phi = (1 - v) * Math.PI;
    const y = Math.cos(phi);
    const sinPhi = Math.sin(phi);

    const wZen = smoothstep(0.18, 0.86, y);
    const wMid = smoothstep(0.09, 0.42, y);
    const wGround = smoothstep(0.015, 0.55, clamp01(-y));
    const horizonMask =
      smoothstep(-0.018, 0.02, y) * (1 - smoothstep(0.105, 0.155, y));
    const isSky = y >= 0;
    const rowOffset = py * w * 4;

    for (let px = 0; px < w; px++) {
      const idx = rowOffset + px * 4;
      const ct = cosTheta[px];
      const st = sinTheta[px];
      const dirX = sinPhi * ct;
      const dirZ = sinPhi * st;
      const warmSide = 0.5 + 0.5 * cosAz[px];

      let r: number;
      let g: number;
      let b: number;

      if (isSky) {
        const zr = mix(cfg.zenithCool[0], cfg.zenithWarm[0], warmSide);
        const zg = mix(cfg.zenithCool[1], cfg.zenithWarm[1], warmSide);
        const zb = mix(cfg.zenithCool[2], cfg.zenithWarm[2], warmSide);
        const mr = mix(cfg.midCool[0], cfg.midWarm[0], warmSide);
        const mg = mix(cfg.midCool[1], cfg.midWarm[1], warmSide);
        const mb = mix(cfg.midCool[2], cfg.midWarm[2], warmSide);
        const hr = mix(cfg.hazeCool[0], cfg.hazeWarm[0], warmSide);
        const hg = mix(cfg.hazeCool[1], cfg.hazeWarm[1], warmSide);
        const hb = mix(cfg.hazeCool[2], cfg.hazeWarm[2], warmSide);
        r = mix(hr, mix(mr, zr, wZen), wMid);
        g = mix(hg, mix(mg, zg, wZen), wMid);
        b = mix(hb, mix(mb, zb, wZen), wMid);
      } else {
        r = mix(cfg.groundHorizon[0], cfg.groundNadir[0], wGround);
        g = mix(cfg.groundHorizon[1], cfg.groundNadir[1], wGround);
        b = mix(cfg.groundHorizon[2], cfg.groundNadir[2], wGround);
      }

      if (horizonMask > 0) {
        const k = horizonMask * cfg.horizonIntensity;
        r += cfg.horizonBand[0] * k;
        g += cfg.horizonBand[1] * k;
        b += cfg.horizonBand[2] * k;
        if (cfg.horizonGlowIntensity > 0) {
          const gk =
            powSafe(cosAz[px], cfg.horizonGlowExponent) *
            horizonMask *
            cfg.horizonGlowIntensity;
          r += cfg.horizonGlowColor[0] * gk;
          g += cfg.horizonGlowColor[1] * gk;
          b += cfg.horizonGlowColor[2] * gk;
        }
      }

      const sunDot = Math.max(dirX * sx + y * sy + dirZ * sz, 1e-4);
      const core = powSafe(sunDot, cfg.sunCoreExponent) * cfg.sunCoreIntensity;
      const glow = powSafe(sunDot, cfg.sunGlowExponent) * cfg.sunGlowIntensity;
      const wide = powSafe(sunDot, cfg.sunWideExponent) * cfg.sunWideIntensity;
      const glowTotal = glow + wide;
      r += cfg.sunCoreColor[0] * core + cfg.sunGlowColor[0] * glowTotal;
      g += cfg.sunCoreColor[1] * core + cfg.sunGlowColor[1] * glowTotal;
      b += cfg.sunCoreColor[2] * core + cfg.sunGlowColor[2] * glowTotal;

      for (let j = 0; j < cfg.arcs.length; j++) {
        const band = cfg.arcs[j];
        const dy = Math.abs(y - arcCenterY[j][px]);
        const edge = band.halfWidth + band.softness;
        if (dy < edge) {
          const azMask = arcAzMask[j][px];
          if (azMask > 0) {
            const profile =
              (1 - smoothstep(band.halfWidth, edge, dy)) * azMask * band.intensity;
            r += band.color[0] * profile;
            g += band.color[1] * profile;
            b += band.color[2] * profile;
          }
        }
      }

      out[idx] = sanitizeChannel(r, cfg.maxValue);
      out[idx + 1] = sanitizeChannel(g, cfg.maxValue);
      out[idx + 2] = sanitizeChannel(b, cfg.maxValue);
      out[idx + 3] = 1;
    }
  }

  return out;
}

function resolveSourceTextureType(renderer: THREE.WebGLRenderer): THREE.TextureDataType {
  const isWebGL2 = Boolean(renderer.capabilities.isWebGL2);
  if (isWebGL2 || renderer.extensions.has('OES_texture_float')) {
    return THREE.FloatType;
  }
  if (renderer.extensions.has('OES_texture_half_float')) {
    return THREE.HalfFloatType;
  }
  return THREE.UnsignedByteType;
}

function buildTextureData(
  pixels: Float32Array,
  type: THREE.TextureDataType,
): Float32Array | Uint16Array | Uint8Array {
  if (type === THREE.FloatType) {
    return pixels;
  }
  if (type === THREE.HalfFloatType) {
    const data = new Uint16Array(pixels.length);
    for (let i = 0; i < pixels.length; i++) {
      data[i] = THREE.DataUtils.toHalfFloat(pixels[i]);
    }
    return data;
  }
  const data = new Uint8Array(pixels.length);
  for (let i = 0; i < pixels.length; i += 4) {
    // Reinhard compress keeps relative horizon/ground contrast in the 8-bit fallback.
    for (let c = 0; c < 3; c++) {
      const x = pixels[i + c];
      data[i + c] = Math.round((x / (1 + x)) * 255);
    }
    data[i + 3] = 255;
  }
  return data;
}

function createEquirectSourceTexture(
  pixels: Float32Array,
  width: number,
  height: number,
  type: THREE.TextureDataType,
): THREE.DataTexture {
  const data = buildTextureData(pixels, type);
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, type);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

export function createMultiTimeEnvIbl(renderer: THREE.WebGLRenderer): MultiTimeEnvIbl {
  const sourceType = resolveSourceTextureType(renderer);
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const renderTargets: Partial<Record<EnvIblPreset, THREE.WebGLRenderTarget>> = {};

  try {
    pmremGenerator.compileEquirectangularShader();
    for (const preset of PRESETS) {
      const pixels = generateEnvEquirectPixels(preset, ENV_WIDTH, ENV_HEIGHT);
      const sourceTexture = createEquirectSourceTexture(
        pixels,
        ENV_WIDTH,
        ENV_HEIGHT,
        sourceType,
      );
      try {
        renderTargets[preset] = pmremGenerator.fromEquirectangular(sourceTexture);
      } finally {
        sourceTexture.dispose();
      }
    }
  } catch (error) {
    for (const preset of PRESETS) {
      renderTargets[preset]?.dispose();
    }
    throw error;
  } finally {
    pmremGenerator.dispose();
  }

  const dayTarget = renderTargets.day!;
  const sunsetTarget = renderTargets.sunset!;
  const nightTarget = renderTargets.night!;
  const textures: Record<EnvIblPreset, THREE.Texture> = Object.freeze({
    day: dayTarget.texture,
    sunset: sunsetTarget.texture,
    night: nightTarget.texture,
  });

  let disposed = false;
  return {
    textures,
    getTexture(preset: EnvIblPreset): THREE.Texture {
      return textures[preset];
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      dayTarget.dispose();
      sunsetTarget.dispose();
      nightTarget.dispose();
    },
  };
}
