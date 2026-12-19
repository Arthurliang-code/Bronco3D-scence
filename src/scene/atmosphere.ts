import * as THREE from 'three';
import { getLocalBiomeFactor, getTerrainHeight, getTrailCenterX } from './terrain';
import type { ProceduralTexturePack } from './textures';

const SPAN_Z = 110;
const HALF_SPAN_Z = SPAN_Z * 0.5;

// Pre-allocated scratch math helpers (zero GC in render loop)
const _camForward = new THREE.Vector3();
const _sunWorldPos = new THREE.Vector3();
const _sunNdc = new THREE.Vector3();
const _flarePos = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _beamDir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _instPos = new THREE.Vector3();
const _instMat = new THREE.Matrix4();
const _unitScale = new THREE.Vector3(1, 1, 1);

const _fogDayLow = new THREE.Color(0x9ab8b0);
const _fogDayHigh = new THREE.Color(0xd2e4dc);
const _fogSunsetLow = new THREE.Color(0x7c5a54);
const _fogSunsetHigh = new THREE.Color(0xc88d6e);
const _fogNightLow = new THREE.Color(0x162436);
const _fogNightHigh = new THREE.Color(0x314a64);
const _fogSnowDayLow = new THREE.Color(0xb8cfe0);
const _fogSnowDayHigh = new THREE.Color(0xe6f2fa);
const _fogSnowSunsetLow = new THREE.Color(0x88728c);
const _fogSnowSunsetHigh = new THREE.Color(0xdbaaa6);
const _fogSnowNightLow = new THREE.Color(0x1b2e48);
const _fogSnowNightHigh = new THREE.Color(0x44688c);
const _fogCurLow = new THREE.Color();
const _fogCurHigh = new THREE.Color();
const _fogSnowCurLow = new THREE.Color();
const _fogSnowCurHigh = new THREE.Color();

const _rayDayCol = new THREE.Color(0xdcf0c2);
const _raySunsetCol = new THREE.Color(0xffbe7a);
const _raySnowDayCol = new THREE.Color(0xcce6ff);
const _raySnowSunsetCol = new THREE.Color(0xf6bca8);
const _rayCurCol = new THREE.Color();
const _raySnowCurCol = new THREE.Color();

const _dustDayGrain = new THREE.Color(0xe6b57e);
const _dustNightGrain = new THREE.Color(0x4a5568);
const _dustDayHaze = new THREE.Color(0xd9a166);
const _dustNightHaze = new THREE.Color(0x283448);

interface FogPatchSlot {
  side: number;
  trailOffset: number;
  baseZ: number;
  baseY: number;
  scaleX: number;
  scaleY: number;
  driftSpeed: number;
  phase: number;
}

interface GodRaySlot {
  side: number;
  trailOffset: number;
  baseZ: number;
  phase: number;
  baseOpacity: number;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface AtmosphericEffectsSystem {
  group: THREE.Group;
  /** Returns dynamic canopy-dapple multiplier (0.72..1.0) for key light modulation in forest */
  update: (
    dt: number,
    time: number,
    travelZ: number,
    speed: number,
    broncoX: number,
    broncoY: number,
    biomeProgress: number,
    waveRadius: number,
    waveDirection: number,
    sunDirection: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    weatherEnabled: boolean,
    nightFactor: number,
    sunsetFactor: number,
    snowFactor?: number,
  ) => { sunGlareFactor: number; canopyDappleLight: number };
  dispose: () => void;
}

export function createAtmosphericEffects(
  textures: ProceduralTexturePack,
): AtmosphericEffectsSystem {
  const group = new THREE.Group();
  group.name = 'AtmosphericEffectsSystem';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const rand = seededRand(7741);

  // =========================================================================
  // 1. DESERT: HIGH-VELOCITY BLOWING DUST GRAINS + LOW SAND HAZE BILLOWS
  // =========================================================================
  const grainCount = 380;
  const grainPos = new Float32Array(grainCount * 3);
  const grainSeeds = new Float32Array(grainCount * 3);

  for (let i = 0; i < grainCount; i++) {
    grainPos[i * 3] = (rand() - 0.5) * 56;
    grainPos[i * 3 + 1] = 0.25 + rand() * 8.5;
    grainPos[i * 3 + 2] = (rand() - 0.5) * 56;
    grainSeeds[i * 3] = 0.65 + rand() * 1.15; // wind speed multiplier
    grainSeeds[i * 3 + 1] = rand() * Math.PI * 2; // turbulence phase
    grainSeeds[i * 3 + 2] = 0.5 + rand() * 0.8; // vertical drift
  }

  const grainGeo = trackGeo(new THREE.BufferGeometry());
  const grainPosAttr = new THREE.BufferAttribute(grainPos, 3);
  grainGeo.setAttribute('position', grainPosAttr);

  const grainMat = trackMat(
    new THREE.PointsMaterial({
      size: 0.24,
      map: textures.particleSprite,
      color: 0xe6b57e,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );

  const dustGrains = new THREE.Points(grainGeo, grainMat);
  dustGrains.frustumCulled = false;
  group.add(dustGrains);

  // Low-altitude swirling desert sand haze clouds (large soft warm puffs)
  const hazeCount = 28;
  const hazePos = new Float32Array(hazeCount * 3);
  const hazeSeeds = new Float32Array(hazeCount * 2);

  for (let i = 0; i < hazeCount; i++) {
    hazePos[i * 3] = (rand() - 0.5) * 64;
    hazePos[i * 3 + 1] = 0.55 + rand() * 3.4;
    hazePos[i * 3 + 2] = (rand() - 0.5) * 64;
    hazeSeeds[i * 2] = 0.7 + rand() * 0.9;
    hazeSeeds[i * 2 + 1] = rand() * Math.PI * 2;
  }

  const hazeGeo = trackGeo(new THREE.BufferGeometry());
  const hazePosAttr = new THREE.BufferAttribute(hazePos, 3);
  hazeGeo.setAttribute('position', hazePosAttr);

  const hazeMat = trackMat(
    new THREE.PointsMaterial({
      size: 5.4,
      map: textures.particleSprite,
      color: 0xd9a166,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );

  const desertHaze = new THREE.Points(hazeGeo, hazeMat);
  desertHaze.frustumCulled = false;
  group.add(desertHaze);

  // =========================================================================
  // 2. DESERT: HARSH SUN GLARE (SOLAR CORONA STARBURST + OPTICAL LENS FLARES)
  // =========================================================================
  const glareUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 1.0 },
  };

  const sunGlareGeo = trackGeo(new THREE.PlaneGeometry(58, 58));
  const sunGlareMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: glareUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        varying vec2 vUv;

        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;

          float ang = atan(p.y, p.x + 1e-6);

          // Intense solar core + wide golden atmospheric bloom
          float core = exp(-r * r * 38.0) * 1.45;
          float innerHalo = exp(-r * 5.2) * 0.78;
          float outerGlare = pow(max(1e-4, 1.0 - r), 2.8) * 0.34;

          // Sharp 6-spike optical starburst + subtle anamorphic horizontal streak
          float rays6 = pow(max(1e-4, abs(cos(ang * 3.0 + 0.25))), 14.0) * exp(-r * 3.4) * 0.55;
          float rays12 = pow(max(1e-4, abs(cos(ang * 6.0 - uTime * 0.18))), 22.0) * exp(-r * 5.0) * 0.32;
          float anamorphic = exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 2.4) * 0.42;

          // Faint chromatic outer diffraction ring
          float ringDelta = (r - 0.56) * 18.0;
          float ring = exp(-(ringDelta * ringDelta)) * 0.12;

          vec3 coreCol = vec3(1.0, 0.98, 0.90);
          vec3 glareCol = vec3(1.0, 0.78, 0.42);
          vec3 streakCol = vec3(1.0, 0.88, 0.62);

          vec3 col = coreCol * core + glareCol * (innerHalo + outerGlare + ring) + streakCol * (rays6 + rays12 + anamorphic);
          float alpha = clamp((core + innerHalo + outerGlare + rays6 + rays12 + anamorphic + ring) * uIntensity, 0.0, 1.0);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(col * uIntensity, alpha);
        }
      `,
    }),
  );

  const sunGlareMesh = new THREE.Mesh(sunGlareGeo, sunGlareMat);
  sunGlareMesh.frustumCulled = false;
  sunGlareMesh.renderOrder = 10;
  group.add(sunGlareMesh);

  // 4 Optical Lens Flare Ghosts positioned dynamically along camera-to-sun axis
  const flareConfigs = [
    { t: 0.42, scale: 0.42, color: 0xffd28a, opacity: 0.26 },
    { t: 0.78, scale: 0.24, color: 0xffe8b8, opacity: 0.32 },
    { t: -0.32, scale: 0.55, color: 0xffb366, opacity: 0.18 },
    { t: -0.74, scale: 0.34, color: 0xffe49e, opacity: 0.22 },
  ];
  const flareGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const flareMeshes: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; t: number; scale: number; baseOpacity: number }[] = [];

  for (const fc of flareConfigs) {
    const fMat = trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        uniforms: {
          uColor: { value: new THREE.Color(fc.color) },
          uOpacity: { value: 0 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            vec2 p = vUv * 2.0 - 1.0;
            float r = length(p);
            if (r > 1.0) discard;
            // Subtle aperture ring + soft fill
            float ring = smoothstep(0.62, 0.88, r) * smoothstep(1.0, 0.88, r) * 0.9;
            float fill = (1.0 - smoothstep(0.0, 0.92, r)) * 0.45;
            float a = (ring + fill) * uOpacity;
            if (a < 0.003) discard;
            gl_FragColor = vec4(uColor, a);
          }
        `,
      }),
    );
    const fMesh = new THREE.Mesh(flareGeo, fMat);
    fMesh.frustumCulled = false;
    fMesh.renderOrder = 11;
    fMesh.visible = false;
    group.add(fMesh);
    flareMeshes.push({ mesh: fMesh, mat: fMat, t: fc.t, scale: fc.scale, baseOpacity: fc.opacity });
  }

  // =========================================================================
  // 3. FOREST: VOLUMETRIC LAYERED GROUND MIST & CANOPY FOG BANKS (INSTANCED)
  // =========================================================================
  const fogCount = 18;
  const fogBankGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const fogPhases = new Float32Array(fogCount);
  const fogOpacities = new Float32Array(fogCount);
  const fogPhaseAttr = new THREE.InstancedBufferAttribute(fogPhases, 1);
  fogPhaseAttr.setUsage(THREE.DynamicDrawUsage);
  const fogOpacityAttr = new THREE.InstancedBufferAttribute(fogOpacities, 1);
  fogOpacityAttr.setUsage(THREE.DynamicDrawUsage);
  fogBankGeo.setAttribute('aPhase', fogPhaseAttr);
  fogBankGeo.setAttribute('aOpacity', fogOpacityAttr);

  const fogUniforms = {
    uTime: { value: 0 },
    uColorLow: { value: new THREE.Color(0x9ab8b0) },
    uColorHigh: { value: new THREE.Color(0xd2e4dc) },
  };

  const fogMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      fog: false,
      uniforms: fogUniforms,
      vertexShader: `
        attribute float aPhase;
        attribute float aOpacity;
        varying vec2 vUv;
        varying float vPhase;
        varying float vOpacity;
        void main() {
          vUv = uv;
          vPhase = aPhase;
          vOpacity = aOpacity;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColorLow;
        uniform vec3 uColorHigh;
        varying vec2 vUv;
        varying float vPhase;
        varying float vOpacity;

        // Lightweight smooth 2D value noise for billowing volumetric mist
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          if (vOpacity < 0.004) discard;
          vec2 centered = vUv * 2.0 - 1.0;
          // Soft elliptical cloud mask so plane edges are completely invisible
          float radial = 1.0 - smoothstep(0.15, 0.98, length(centered * vec2(1.0, 1.08)));
          float bottomFade = smoothstep(0.0, 0.26, vUv.y);
          float topFade = smoothstep(1.0, 0.35, vUv.y);

          vec2 uv1 = vUv * vec2(2.8, 2.0) + vec2(uTime * 0.045 + vPhase, -uTime * 0.015);
          vec2 uv2 = vUv * vec2(5.4, 3.8) - vec2(uTime * 0.03, vPhase * 0.7);
          float fbm = noise(uv1) * 0.65 + noise(uv2) * 0.35;
          float wisps = smoothstep(0.24, 0.82, fbm);

          float alpha = radial * bottomFade * topFade * wisps * vOpacity;
          if (alpha < 0.004) discard;

          vec3 col = mix(uColorLow, uColorHigh, vUv.y * 0.75 + wisps * 0.25);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    }),
  );

  const fogInstancedMesh = new THREE.InstancedMesh(fogBankGeo, fogMat, fogCount);
  fogInstancedMesh.frustumCulled = false;
  fogInstancedMesh.renderOrder = 5;
  fogInstancedMesh.visible = false;
  fogInstancedMesh.count = 0;
  fogInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(fogInstancedMesh);

  const fogSlots: FogPatchSlot[] = [];
  for (let i = 0; i < fogCount; i++) {
    const side = i % 3 === 0 ? 0 : i % 2 === 0 ? -1 : 1;
    const trailOffset = side === 0 ? (rand() - 0.5) * 6.5 : 4.5 + rand() * 24;
    const baseZ = ((i + rand() * 0.85) / fogCount) * SPAN_Z;
    const scaleX = 12 + rand() * 14;
    const scaleY = 4.2 + rand() * 4.8;
    const phase = rand() * Math.PI * 2;

    fogSlots.push({
      side,
      trailOffset,
      baseZ,
      baseY: 0.75 + rand() * 3.1,
      scaleX,
      scaleY,
      driftSpeed: 0.22 + rand() * 0.35,
      phase,
    });
  }

  // =========================================================================
  // 4. FOREST: VOLUMETRIC DIAGONAL DAPPLED SUNBEAM SHAFTS (GOD-RAYS, INSTANCED)
  // =========================================================================
  const rayCount = 14;
  const rayGeo = trackGeo(new THREE.CylinderGeometry(1.15, 3.1, 22, 12, 1, true));
  const rayPhases = new Float32Array(rayCount);
  const rayOpacities = new Float32Array(rayCount);
  const rayPhaseAttr = new THREE.InstancedBufferAttribute(rayPhases, 1);
  rayPhaseAttr.setUsage(THREE.DynamicDrawUsage);
  const rayOpacityAttr = new THREE.InstancedBufferAttribute(rayOpacities, 1);
  rayOpacityAttr.setUsage(THREE.DynamicDrawUsage);
  rayGeo.setAttribute('aPhase', rayPhaseAttr);
  rayGeo.setAttribute('aOpacity', rayOpacityAttr);

  const rayUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(0xdcf0c2) },
  };

  const rayMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: rayUniforms,
      vertexShader: `
        attribute float aPhase;
        attribute float aOpacity;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying float vPhase;
        varying float vOpacity;
        void main() {
          vUv = uv;
          vPhase = aPhase;
          vOpacity = aOpacity;
          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * normal + vec3(1e-6));
          vViewDir = normalize(-mvPos.xyz + vec3(1e-6));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying float vPhase;
        varying float vOpacity;

        void main() {
          if (vOpacity < 0.003) discard;
          // Soft cylindrical edge falloff (thickest through center, zero at silhouette edge)
          float edgeSoft = pow(max(1e-4, abs(dot(vNormalView, vViewDir))), 1.6);
          // Smooth top & bottom longitudinal fade
          float vFade = smoothstep(0.0, 0.30, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
          // Shimmering dappled canopy striations streaming along the light shaft
          float streaks = 0.58 + 0.42 * sin(vUv.x * 18.85 + vPhase + sin(uTime * 0.65 + vPhase) * 1.4);
          float pulse = 0.82 + 0.18 * sin(uTime * 0.9 + vPhase);

          float alpha = edgeSoft * vFade * streaks * pulse * vOpacity;
          if (alpha < 0.003) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    }),
  );

  const rayInstancedMesh = new THREE.InstancedMesh(rayGeo, rayMat, rayCount);
  rayInstancedMesh.frustumCulled = false;
  rayInstancedMesh.renderOrder = 6;
  rayInstancedMesh.visible = false;
  rayInstancedMesh.count = 0;
  rayInstancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(rayInstancedMesh);

  const raySlots: GodRaySlot[] = [];
  for (let i = 0; i < rayCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const trailOffset = 2.6 + rand() * 19;
    const baseZ = ((i + rand() * 0.75) / rayCount) * SPAN_Z;
    const phase = rand() * Math.PI * 2;

    raySlots.push({
      side,
      trailOffset,
      baseZ,
      phase,
      baseOpacity: 0.11 + rand() * 0.075,
    });
  }

  let weatherScale = 1.0;
  let flaresHidden = true;
  const _atmoResult = { sunGlareFactor: 0, canopyDappleLight: 1 };

  function wrapLocalZ(baseZ: number, travelZ: number): number {
    const shifted = (((baseZ + travelZ) % SPAN_Z) + SPAN_Z) % SPAN_Z;
    return shifted - HALF_SPAN_Z;
  }

  return {
    group,
    update: (
      dt: number,
      time: number,
      travelZ: number,
      speed: number,
      broncoX: number,
      broncoY: number,
      biomeProgress: number,
      waveRadius: number,
      waveDirection: number,
      sunDirection: THREE.Vector3,
      camera: THREE.PerspectiveCamera,
      weatherEnabled: boolean,
      nightFactor: number,
      sunsetFactor: number,
      snowFactor?: number,
    ) => {
      // Smoothly ramp weather intensity when toggled
      weatherScale = THREE.MathUtils.damp(weatherScale, weatherEnabled ? 1.0 : 0.0, 4.5, dt);

      const snow = THREE.MathUtils.clamp(snowFactor ?? 0, 0, 1);
      const nonSnow = 1 - snow;
      const desertStrength = (1 - biomeProgress) * nonSnow * weatherScale;
      const forestStrength = biomeProgress * nonSnow * weatherScale;
      const dayLightFactor = THREE.MathUtils.clamp(1.0 - nightFactor * 1.35, 0, 1);

      // -----------------------------------------------------------------------
      // 1. Update Desert Blowing Dust Grains & Sand Haze Billows
      // -----------------------------------------------------------------------
      const showDesertDust = desertStrength > 0.01;
      dustGrains.visible = showDesertDust;
      desertHaze.visible = showDesertDust;

      if (showDesertDust) {
        // Periodic desert wind gusts
        const gust = 1.0 + 0.55 * Math.sin(time * 0.72) + 0.3 * Math.sin(time * 1.9);
        grainMat.color.copy(_dustDayGrain).lerp(_dustNightGrain, nightFactor * 0.85);
        hazeMat.color.copy(_dustDayHaze).lerp(_dustNightHaze, nightFactor * 0.88);
        grainMat.opacity = 0.68 * desertStrength * (0.8 + 0.2 * gust) * (0.45 + 0.55 * dayLightFactor);
        // Squared strength clears the huge haze quads out early in a transfer so they never
        // stack on top of the forest mist / god-ray sheets at full opacity
        hazeMat.opacity =
          0.22 * desertStrength * desertStrength * (0.82 + 0.18 * gust) * (0.35 + 0.65 * dayLightFactor);
        desertHaze.visible = hazeMat.opacity > 0.004;

        // Skip particle advection and GPU buffer uploads when frozen (dt === 0)
        if (dt > 0) {
          for (let i = 0; i < grainCount; i++) {
            const i3 = i * 3;
            let x = grainPos[i3];
            let y = grainPos[i3 + 1];
            let z = grainPos[i3 + 2];

            const spd = grainSeeds[i3];
            const ph = grainSeeds[i3 + 1];
            const vDrift = grainSeeds[i3 + 2];

            x += (6.8 * gust * spd) * dt;
            y += (Math.sin(time * 2.2 + ph) * 0.65 * vDrift) * dt;
            z += (speed * 0.85 + 1.8 * gust) * dt;

            if (x > broncoX + 28) x -= 56;
            if (x < broncoX - 28) x += 56;
            if (z > 28) z -= 56;
            if (z < -28) z += 56;
            if (y < 0.25) y = 7.8;
            if (y > 8.6) y = 0.35;

            grainPos[i3] = x;
            grainPos[i3 + 1] = y;
            grainPos[i3 + 2] = z;
          }
          grainPosAttr.needsUpdate = true;

          for (let i = 0; i < hazeCount; i++) {
            const i3 = i * 3;
            let x = hazePos[i3];
            let y = hazePos[i3 + 1];
            let z = hazePos[i3 + 2];

            const spd = hazeSeeds[i * 2];
            const ph = hazeSeeds[i * 2 + 1];

            x += 3.6 * gust * spd * dt;
            y += Math.sin(time * 0.9 + ph) * 0.18 * dt;
            z += (speed * 0.6 + 0.9 * gust) * dt;

            if (x > broncoX + 32) x -= 64;
            if (x < broncoX - 32) x += 64;
            if (z > 32) z -= 64;
            if (z < -32) z += 64;
            if (y < 0.5) y = 3.2;
            if (y > 4.1) y = 0.65;

            hazePos[i3] = x;
            hazePos[i3 + 1] = y;
            hazePos[i3 + 2] = z;
          }
          hazePosAttr.needsUpdate = true;
        }
      }

      // -----------------------------------------------------------------------
      // 2. Update Desert Harsh Sun Glare & Optical Lens Flare Ghosts
      // -----------------------------------------------------------------------
      camera.getWorldDirection(_camForward);
      _beamDir.copy(sunDirection).normalize();
      const lookDot = _camForward.dot(_beamDir);
      // Harsh glare intensifies noticeably as camera looks toward the desert sun,
      // and suppresses smoothly as nightFactor rises or sun drops below horizon
      const sunAboveFactor = THREE.MathUtils.smoothstep(_beamDir.y, -0.06, 0.14);
      const glareDayGate = dayLightFactor * sunAboveFactor;
      const viewGlare = THREE.MathUtils.smoothstep(lookDot, -0.05, 0.92);
      const sunGlareFactor = desertStrength * (0.35 + 0.65 * viewGlare) * glareDayGate;

      const showGlare = desertStrength * glareDayGate > 0.01 && lookDot > -0.15;
      sunGlareMesh.visible = showGlare;

      if (showGlare) {
        // Place solar glare billboard far along sun direction relative to camera
        _sunWorldPos.copy(camera.position).addScaledVector(_beamDir, 145);
        sunGlareMesh.position.copy(_sunWorldPos);
        sunGlareMesh.quaternion.copy(camera.quaternion);
        glareUniforms.uTime.value = time;
        glareUniforms.uIntensity.value = desertStrength * glareDayGate * (0.55 + 0.85 * viewGlare);

        // Project sun to NDC to place optical lens flare ghosts along the optical axis
        _sunNdc.copy(_sunWorldPos).project(camera);
        const onScreen =
          _sunNdc.z < 1.0 && Math.abs(_sunNdc.x) < 1.35 && Math.abs(_sunNdc.y) < 1.35;

        const flareVis = onScreen
          ? desertStrength * glareDayGate * THREE.MathUtils.smoothstep(lookDot, 0.25, 0.96)
          : 0;
        const flareDist = 2.6;
        const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * flareDist;
        const halfW = halfH * camera.aspect;

        // project(camera) includes the view-offset NDC shift; undo it when placing world-space
        // flare ghosts so they stay aligned on the sun's rendered screen axis.
        const view = camera.view;
        const viewOffsetNdcX =
          view !== null && view.enabled ? (view.offsetX / view.fullWidth) * 2 : 0;
        const viewOffsetNdcY =
          view !== null && view.enabled ? (view.offsetY / view.fullHeight) * 2 : 0;

        _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
        _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);

        if (flareVis > 0.01) {
          flaresHidden = false;
          for (let i = 0; i < flareMeshes.length; i++) {
            const fl = flareMeshes[i];
            fl.mesh.visible = true;

            const fx = (_sunNdc.x * fl.t + viewOffsetNdcX) * halfW;
            const fy = (_sunNdc.y * fl.t - viewOffsetNdcY) * halfH;
            _flarePos
              .copy(camera.position)
              .addScaledVector(_camForward, flareDist)
              .addScaledVector(_camRight, fx)
              .addScaledVector(_camUp, fy);

            fl.mesh.position.copy(_flarePos);
            fl.mesh.quaternion.copy(camera.quaternion);
            fl.mesh.scale.setScalar(fl.scale * (0.85 + 0.3 * viewGlare));
            fl.mat.uniforms.uOpacity.value = fl.baseOpacity * flareVis;
          }
        } else if (!flaresHidden) {
          for (let i = 0; i < flareMeshes.length; i++) {
            flareMeshes[i].mesh.visible = false;
          }
          flaresHidden = true;
        }
      } else if (!flaresHidden) {
        for (let i = 0; i < flareMeshes.length; i++) {
          flareMeshes[i].mesh.visible = false;
        }
        flaresHidden = true;
      }

      // -----------------------------------------------------------------------
      // 3. Update Forest & Alpine Snow Volumetric Layered Ground Mist & Fog Banks (1 InstancedMesh)
      // -----------------------------------------------------------------------
      const anyMistFog = weatherScale > 0.01 && (biomeProgress > 0.01 || snow > 0.01);
      if (!anyMistFog) {
        fogInstancedMesh.visible = false;
        fogInstancedMesh.count = 0;
      } else {
        fogUniforms.uTime.value = time;
        _fogCurLow.copy(_fogDayLow).lerp(_fogSunsetLow, sunsetFactor).lerp(_fogNightLow, nightFactor);
        _fogCurHigh.copy(_fogDayHigh).lerp(_fogSunsetHigh, sunsetFactor).lerp(_fogNightHigh, nightFactor);
        if (snow > 0.005) {
          _fogSnowCurLow
            .copy(_fogSnowDayLow)
            .lerp(_fogSnowSunsetLow, sunsetFactor)
            .lerp(_fogSnowNightLow, nightFactor);
          _fogSnowCurHigh
            .copy(_fogSnowDayHigh)
            .lerp(_fogSnowSunsetHigh, sunsetFactor)
            .lerp(_fogSnowNightHigh, nightFactor);
          _fogCurLow.lerp(_fogSnowCurLow, snow);
          _fogCurHigh.lerp(_fogSnowCurHigh, snow);
        }
        fogUniforms.uColorLow.value.copy(_fogCurLow);
        fogUniforms.uColorHigh.value.copy(_fogCurHigh);

        const camX = camera.position.x;
        const camZ = camera.position.z;
        const opacityScale =
          weatherScale * (THREE.MathUtils.lerp(0.31, 0.26, snow) + nightFactor * 0.07);
        const fogMatArr = fogInstancedMesh.instanceMatrix.array as Float32Array;
        let fogWriteIdx = 0;

        for (let i = 0; i < fogSlots.length; i++) {
          const slot = fogSlots[i];
          const localZ = wrapLocalZ(slot.baseZ, travelZ * 0.85);
          const wz = localZ - travelZ;
          const trailX = getTrailCenterX(wz);
          const driftX = Math.sin(time * slot.driftSpeed + slot.phase) * 2.2;
          const localX = trailX + (slot.side === 0 ? slot.trailOffset : slot.side * slot.trailOffset) + driftX;

          // Distance-cull first: sheets that are fully faded by the near/far fades skip the
          // trig-heavy biome and terrain evaluation entirely
          const camDx = localX - camX;
          const camDz = localZ - camZ;
          const distToCamSq = camDx * camDx + camDz * camDz;
          if (distToCamSq < 20.25 || distToCamSq > 3844) continue;

          const localMorph = getLocalBiomeFactor(
            localX,
            localZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
          );
          const localMistFactor = Math.max(localMorph * nonSnow, snow);
          // Squared so emerging mist never stacks at full opacity on top of the desert haze quads
          const mistShaped = localMistFactor * localMistFactor;

          // Distance fade so fog sheets never clip harshly right against the lens
          const distToCam = Math.sqrt(distToCamSq);
          const nearFade = THREE.MathUtils.smoothstep(distToCam, 4.5, 13.0);
          const farFade = 1.0 - THREE.MathUtils.smoothstep(distToCam, 42.0, 62.0);
          const opacity = mistShaped * nearFade * farFade * opacityScale;

          if (opacity <= 0.005) continue;

          const groundY = getTerrainHeight(localX, localZ, travelZ, localMorph, snow);
          // Upright yaw-only billboarding toward camera written straight into the instance
          // matrix (zero Object3D.lookAt / Quaternion / Matrix4.compose overhead)
          const yaw = Math.atan2(camX - localX, camZ - localZ);
          const cosY = Math.cos(yaw);
          const sinY = Math.sin(yaw);
          const m = fogWriteIdx * 16;
          fogMatArr[m] = cosY * slot.scaleX;
          fogMatArr[m + 1] = 0;
          fogMatArr[m + 2] = -sinY * slot.scaleX;
          fogMatArr[m + 3] = 0;
          fogMatArr[m + 4] = 0;
          fogMatArr[m + 5] = slot.scaleY;
          fogMatArr[m + 6] = 0;
          fogMatArr[m + 7] = 0;
          fogMatArr[m + 8] = sinY;
          fogMatArr[m + 9] = 0;
          fogMatArr[m + 10] = cosY;
          fogMatArr[m + 11] = 0;
          fogMatArr[m + 12] = localX;
          fogMatArr[m + 13] = groundY + slot.baseY;
          fogMatArr[m + 14] = localZ;
          fogMatArr[m + 15] = 1;

          fogPhases[fogWriteIdx] = slot.phase;
          fogOpacities[fogWriteIdx] = opacity;
          fogWriteIdx++;
        }

        fogInstancedMesh.count = fogWriteIdx;
        fogInstancedMesh.visible = fogWriteIdx > 0;
        if (fogWriteIdx > 0) {
          fogInstancedMesh.instanceMatrix.clearUpdateRanges();
          fogInstancedMesh.instanceMatrix.addUpdateRange(0, fogWriteIdx * 16);
          fogInstancedMesh.instanceMatrix.needsUpdate = true;
          fogPhaseAttr.clearUpdateRanges();
          fogPhaseAttr.addUpdateRange(0, fogWriteIdx);
          fogPhaseAttr.needsUpdate = true;
          fogOpacityAttr.clearUpdateRanges();
          fogOpacityAttr.addUpdateRange(0, fogWriteIdx);
          fogOpacityAttr.needsUpdate = true;
        }
      }

      // -----------------------------------------------------------------------
      // 4. Update Forest & Winter Alpine Volumetric Diagonal Sunbeam God-Rays (1 InstancedMesh)
      // -----------------------------------------------------------------------
      const rayDayVis = dayLightFactor * sunAboveFactor;
      const anyForestRays = anyMistFog && rayDayVis > 0.01;
      if (!anyForestRays) {
        rayInstancedMesh.visible = false;
        rayInstancedMesh.count = 0;
      } else {
        rayUniforms.uTime.value = time;
        _rayCurCol.copy(_rayDayCol).lerp(_raySunsetCol, sunsetFactor);
        if (snow > 0.005) {
          _raySnowCurCol.copy(_raySnowDayCol).lerp(_raySnowSunsetCol, sunsetFactor);
          _rayCurCol.lerp(_raySnowCurCol, snow);
        }
        rayUniforms.uColor.value.copy(_rayCurCol);
        // Align sunbeam shaft axis with sun direction
        _quat.setFromUnitVectors(_upAxis, _beamDir);

        const rayScale = weatherScale * rayDayVis;
        let rayWriteIdx = 0;

        for (let i = 0; i < raySlots.length; i++) {
          const slot = raySlots[i];
          const localZ = wrapLocalZ(slot.baseZ, travelZ);
          const wz = localZ - travelZ;
          const trailX = getTrailCenterX(wz);
          const localX = trailX + slot.side * slot.trailOffset;

          const localMorph = getLocalBiomeFactor(
            localX,
            localZ,
            broncoX,
            biomeProgress,
            waveRadius,
            waveDirection,
          );
          const localRayFactor = Math.max(localMorph * nonSnow, snow * 0.72);
          const opacity = slot.baseOpacity * localRayFactor * rayScale;

          if (opacity <= 0.004) continue;

          const groundY = getTerrainHeight(localX, localZ, travelZ, localMorph, snow);
          _instPos.set(localX, groundY + 8.5, localZ);
          _instMat.compose(_instPos, _quat, _unitScale);

          rayInstancedMesh.setMatrixAt(rayWriteIdx, _instMat);
          rayPhases[rayWriteIdx] = slot.phase;
          rayOpacities[rayWriteIdx] = opacity;
          rayWriteIdx++;
        }

        rayInstancedMesh.count = rayWriteIdx;
        rayInstancedMesh.visible = rayWriteIdx > 0;
        if (rayWriteIdx > 0) {
          rayInstancedMesh.instanceMatrix.clearUpdateRanges();
          rayInstancedMesh.instanceMatrix.addUpdateRange(0, rayWriteIdx * 16);
          rayInstancedMesh.instanceMatrix.needsUpdate = true;
          rayPhaseAttr.clearUpdateRanges();
          rayPhaseAttr.addUpdateRange(0, rayWriteIdx);
          rayPhaseAttr.needsUpdate = true;
          rayOpacityAttr.clearUpdateRanges();
          rayOpacityAttr.addUpdateRange(0, rayWriteIdx);
          rayOpacityAttr.needsUpdate = true;
        }
      }

      // Dappled upper-canopy sunlight flicker on the Bronco as it drives beneath forest pines
      const canopyWave =
        0.5 +
        0.5 *
          (Math.sin(travelZ * 0.42 + time * 0.65) * 0.55 +
            Math.cos(travelZ * 0.89 - time * 1.15 + broncoY) * 0.45);
      const canopyDappleLight = THREE.MathUtils.lerp(1.0, 0.78 + canopyWave * 0.34, forestStrength);

      _atmoResult.sunGlareFactor = sunGlareFactor;
      _atmoResult.canopyDappleLight = canopyDappleLight;
      return _atmoResult;
    },
    dispose: () => {
      fogInstancedMesh.dispose();
      rayInstancedMesh.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
