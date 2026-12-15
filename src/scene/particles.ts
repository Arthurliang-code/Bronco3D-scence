import * as THREE from 'three';
import { GOAT_MODE_MAP, type GoatModeId } from '../types/scene';
import { getLocalBiomeFactor } from './terrain';
import type { ProceduralTexturePack } from './textures';

export interface SceneParticlesSystem {
  group: THREE.Group;
  update: (
    dt: number,
    time: number,
    speed: number,
    broncoX: number,
    biomeProgress: number,
    waveRadius: number,
    waveDirection: number,
    waveIntensity: number,
    rearLeftPos: THREE.Vector3,
    rearRightPos: THREE.Vector3,
    broncoGroundY: number,
    nightFactor: number,
    goatMode: GoatModeId,
    driftIntensity: number,
    snowFactor?: number,
    weatherEnabled?: boolean,
  ) => void;
  emitCollisionBurst: (
    pos: THREE.Vector3,
    kind: string,
    intensity?: number,
  ) => void;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const _desertMoteColor = new THREE.Color(0xf2c58a);
const _forestMoteColor = new THREE.Color(0xb6f0a8);
const _snowMoteColor = new THREE.Color(0xdcf0ff);
const _frontierMoteColor = new THREE.Color(0xfff1b8);
const _snowFrontierColor = new THREE.Color(0xb8ecff);
const _fireflyWarmColor = new THREE.Color(0xffe066);
const _fireflyForestColor = new THREE.Color(0xd2ff6e);
const _winterGlintColor = new THREE.Color(0xb8e4ff);
const _fireflyTarget = new THREE.Color();
const _tmpColor = new THREE.Color();

const _dustDesertColor = new THREE.Color(0xd29c68);
const _dustForestColor = new THREE.Color(0x7d8f7e);
const _dustSnowColor = new THREE.Color(0xeef6ff);
const _dustNightTint = new THREE.Color(0x2d3748);
const _dustSnowNightTint = new THREE.Color(0x6e88ab);
const _dustActiveNightTint = new THREE.Color();
const _goatTintColor = new THREE.Color();

const _snowDayColor = new THREE.Color(0xf0f7ff);
const _snowNightColor = new THREE.Color(0x90b4dc);

// Pre-allocated scratch objects for zero-alloc collision burst updates
const _burstColorA = new THREE.Color();
const _burstColorB = new THREE.Color();
const _burstColorTmp = new THREE.Color();
const _ringColorTmp = new THREE.Color();
const _shockPos = new THREE.Vector3();
const _shockQuat = new THREE.Quaternion();
const _shockScale = new THREE.Vector3();
const _shockMat4 = new THREE.Matrix4();

interface ShockwaveRingSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  maxAge: number;
  maxRadius: number;
  r: number;
  g: number;
  b: number;
}

export function createSceneParticles(textures: ProceduralTexturePack): SceneParticlesSystem {
  const group = new THREE.Group();
  group.name = 'SceneParticlesSystem';

  // --- 1. Atmospheric Floating Motes (Desert Sand Dust <-> Forest Pollen & Fireflies) ---
  const moteCount = 180;
  const motePositions = new Float32Array(moteCount * 3);
  const moteColors = new Float32Array(moteCount * 3);
  const moteSeeds = new Float32Array(moteCount * 3);

  for (let i = 0; i < moteCount; i++) {
    motePositions[i * 3] = (Math.random() - 0.5) * 62;
    motePositions[i * 3 + 1] = 0.5 + Math.random() * 11;
    motePositions[i * 3 + 2] = (Math.random() - 0.5) * 62;

    moteSeeds[i * 3] = Math.random() * Math.PI * 2;
    moteSeeds[i * 3 + 1] = 0.5 + Math.random() * 1.1;
    moteSeeds[i * 3 + 2] = Math.random();

    moteColors[i * 3] = _desertMoteColor.r;
    moteColors[i * 3 + 1] = _desertMoteColor.g;
    moteColors[i * 3 + 2] = _desertMoteColor.b;
  }

  const moteGeo = new THREE.BufferGeometry();
  const motePosAttr = new THREE.BufferAttribute(motePositions, 3);
  motePosAttr.setUsage(THREE.DynamicDrawUsage);
  const moteColAttr = new THREE.BufferAttribute(moteColors, 3);
  moteGeo.setAttribute('position', motePosAttr);
  moteGeo.setAttribute('color', moteColAttr);

  const moteMat = new THREE.PointsMaterial({
    size: 0.4,
    map: textures.particleSprite,
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const motePoints = new THREE.Points(moteGeo, moteMat);
  motePoints.frustumCulled = false;
  group.add(motePoints);

  // --- 2. Rear Tire Trail Kickup Plumes (Desert Sand Plumes <-> Forest Mist/Soil) ---
  const dustCount = 140;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustVelocities = new Float32Array(dustCount * 3);
  const dustAges = new Float32Array(dustCount);
  const dustMaxAges = new Float32Array(dustCount);

  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = 0;
    dustPositions[i * 3 + 1] = -20;
    dustPositions[i * 3 + 2] = 0;
    dustAges[i] = Math.random() * 1.2;
    dustMaxAges[i] = 0.75 + Math.random() * 0.55;
  }

  const dustGeo = new THREE.BufferGeometry();
  const dustPosAttr = new THREE.BufferAttribute(dustPositions, 3);
  dustPosAttr.setUsage(THREE.DynamicDrawUsage);
  dustGeo.setAttribute('position', dustPosAttr);

  const dustMat = new THREE.PointsMaterial({
    size: 0.95,
    map: textures.particleSprite,
    color: _dustDesertColor.clone(),
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;
  dustPoints.visible = false;
  group.add(dustPoints);

  // --- 3. Volumetric Radial Biome Transfer Frontier Veil (Cylindrical Atmospheric Curtain) ---
  const ringGeo = new THREE.CylinderGeometry(1, 1, 5.2, 40, 1, true);
  ringGeo.translate(0, 2.3, 0);

  const ringUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
    uBiome: { value: 0 },
    uSnow: { value: 0 },
  };

  const ringMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    uniforms: ringUniforms,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uBiome;
      uniform float uSnow;
      varying vec2 vUv;
      varying vec3 vPos;

      void main() {
        // Soft vertical fade at base and top so the atmospheric veil melts into air
        float vFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
        float wisp = 0.65 + 0.35 * sin(vUv.x * 37.699 + uTime * 2.4) * cos(vUv.y * 9.0 - uTime * 3.1);
        float streak = 0.6 + 0.4 * sin(vUv.x * 75.398 - uTime * 3.8);

        vec3 desertGold = vec3(1.0, 0.78, 0.44);
        vec3 forestSage = vec3(0.50, 0.94, 0.72);
        vec3 snowFrost = vec3(0.62, 0.90, 1.0);
        vec3 baseCol = mix(desertGold, forestSage, clamp(uBiome * 0.75 + vUv.y * 0.35, 0.0, 1.0));
        vec3 col = mix(baseCol, snowFrost, clamp(uSnow, 0.0, 1.0));

        float alpha = vFade * wisp * streak * uIntensity * 0.34;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const frontierRing = new THREE.Mesh(ringGeo, ringMat);
  frontierRing.frustumCulled = false;
  frontierRing.renderOrder = 4;
  group.add(frontierRing);

  // --- 4. Alpine Snowfall Particle System (Zero-alloc volume around vehicle) ---
  const snowCount = 300;
  const snowPositions = new Float32Array(snowCount * 3);
  const snowSeeds = new Float32Array(snowCount * 3);
  const snowRand = seededRand(9317);

  for (let i = 0; i < snowCount; i++) {
    const i3 = i * 3;
    snowPositions[i3] = (snowRand() - 0.5) * 56;
    snowPositions[i3 + 1] = 0.3 + snowRand() * 15.8;
    snowPositions[i3 + 2] = (snowRand() - 0.5) * 56;
    snowSeeds[i3] = 0.65 + snowRand() * 1.1; // fall speed multiplier
    snowSeeds[i3 + 1] = snowRand() * Math.PI * 2; // wind flutter phase
    snowSeeds[i3 + 2] = 0.55 + snowRand() * 0.95; // lateral flutter amplitude
  }

  const snowGeo = new THREE.BufferGeometry();
  const snowPosAttr = new THREE.BufferAttribute(snowPositions, 3);
  snowPosAttr.setUsage(THREE.DynamicDrawUsage);
  snowGeo.setAttribute('position', snowPosAttr);

  const snowMat = new THREE.PointsMaterial({
    size: 0.32,
    map: textures.particleSprite,
    color: _snowDayColor.clone(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  snowPoints.visible = false;
  group.add(snowPoints);

  // --- 5. Zero-Alloc Pre-Allocated Collision Burst (Debris/Powder Pool + Shockwave Ring Pool) ---
  const burstCount = 96;
  const burstPositions = new Float32Array(burstCount * 3);
  const burstVelocities = new Float32Array(burstCount * 3);
  const burstColors = new Float32Array(burstCount * 3);
  const burstAges = new Float32Array(burstCount);
  const burstMaxAges = new Float32Array(burstCount);
  const burstGravities = new Float32Array(burstCount);

  for (let i = 0; i < burstCount; i++) {
    const i3 = i * 3;
    burstPositions[i3] = 0;
    burstPositions[i3 + 1] = -30;
    burstPositions[i3 + 2] = 0;
    burstAges[i] = 10;
    burstMaxAges[i] = 1;
    burstGravities[i] = 6.5;
  }

  const burstGeo = new THREE.BufferGeometry();
  const burstPosAttr = new THREE.BufferAttribute(burstPositions, 3);
  burstPosAttr.setUsage(THREE.DynamicDrawUsage);
  const burstColAttr = new THREE.BufferAttribute(burstColors, 3);
  burstColAttr.setUsage(THREE.DynamicDrawUsage);
  burstGeo.setAttribute('position', burstPosAttr);
  burstGeo.setAttribute('color', burstColAttr);

  const burstMat = new THREE.PointsMaterial({
    size: 0.52,
    map: textures.particleSprite,
    vertexColors: true,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    sizeAttenuation: true,
  });

  const burstPoints = new THREE.Points(burstGeo, burstMat);
  burstPoints.frustumCulled = false;
  burstPoints.visible = false;
  burstPoints.renderOrder = 7;
  group.add(burstPoints);

  // Pre-allocated Shockwave Impact Ring Pool (4 concurrent impacts, 1 draw call when active)
  const ringPoolCount = 4;
  const shockGeo = new THREE.RingGeometry(0.42, 1.0, 32, 1);
  shockGeo.rotateX(-Math.PI / 2);
  const shockProgressArr = new Float32Array(ringPoolCount);
  const shockColorArr = new Float32Array(ringPoolCount * 3);
  const shockProgressAttr = new THREE.InstancedBufferAttribute(shockProgressArr, 1);
  shockProgressAttr.setUsage(THREE.DynamicDrawUsage);
  const shockColorAttr = new THREE.InstancedBufferAttribute(shockColorArr, 3);
  shockColorAttr.setUsage(THREE.DynamicDrawUsage);
  shockGeo.setAttribute('aProgress', shockProgressAttr);
  shockGeo.setAttribute('aColor', shockColorAttr);

  const shockMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float aProgress;
      attribute vec3 aColor;
      varying vec2 vLocalXZ;
      varying float vProgress;
      varying vec3 vColor;
      void main() {
        vLocalXZ = position.xz;
        vProgress = aProgress;
        vColor = aColor;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vLocalXZ;
      varying float vProgress;
      varying vec3 vColor;
      void main() {
        float r = length(vLocalXZ);
        float ang = atan(vLocalXZ.y, vLocalXZ.x + 1e-6);
        // Sculpted jagged directional burst silhouette (avoids plain flat torus look)
        float spikes = 0.86 + 0.14 * sin(ang * 9.0 + vProgress * 6.0) * cos(ang * 5.0 - vProgress * 4.0);
        float rNorm = clamp((r - 0.42) / 0.58, 0.0, 1.0);
        float outerEdge = smoothstep(1.0, 0.65, rNorm) * smoothstep(0.0, 0.28, rNorm);
        float hotRim = exp(-((rNorm - 0.72) * 8.0) * ((rNorm - 0.72) * 8.0));
        float fade = pow(max(1e-4, 1.0 - clamp(vProgress, 0.0, 1.0)), 1.65);
        float alpha = (outerEdge * 0.55 + hotRim * 0.72) * spikes * fade * 0.68;
        if (alpha < 0.004) discard;
        vec3 col = mix(vColor, vec3(1.0, 0.98, 0.94), hotRim * 0.45 * fade);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const shockInstancedMesh = new THREE.InstancedMesh(shockGeo, shockMat, ringPoolCount);
  shockInstancedMesh.frustumCulled = false;
  shockInstancedMesh.renderOrder = 7;
  shockInstancedMesh.count = 0;
  shockInstancedMesh.visible = false;
  group.add(shockInstancedMesh);

  const shockPool: ShockwaveRingSlot[] = [];
  for (let i = 0; i < ringPoolCount; i++) {
    shockPool.push({
      active: false,
      x: 0,
      y: -30,
      z: 0,
      age: 1,
      maxAge: 0.45,
      maxRadius: 2.4,
      r: 1,
      g: 0.9,
      b: 0.7,
    });
  }

  const burstRand = seededRand(5151);
  let burstCursor = 0;
  let shockCursor = 0;
  let activeBurstParticles = 0;
  let activeShockRings = 0;

  let dustCursor = 0;
  let spawnTimer = 0;
  let dustDirty = false;
  let prevMoteNight = Number.NaN;
  let prevMoteBiome = Number.NaN;
  let prevMoteSnow = Number.NaN;
  let prevMoteWaveRadius = Number.NaN;
  let prevMoteWaveIntensity = Number.NaN;
  let prevMoteTransition = false;
  let moteColorTick = 0;

  const emitCollisionBurst = (
    pos: THREE.Vector3,
    kind: string,
    intensity = 1.0,
  ) => {
    const clampedIntensity = THREE.MathUtils.clamp(intensity, 0.2, 2.0);
    const kindKey = kind.toLowerCase();

    let gravity = 7.2;
    let speedScale = 1.0;

    if (kindKey.includes('snow') || kindKey.includes('ice') || kindKey.includes('frost')) {
      _burstColorA.setHex(0xf2f8ff);
      _burstColorB.setHex(0xb6dff8);
      _ringColorTmp.setHex(0xcbeeff);
      gravity = 3.2;
      speedScale = 1.15;
    } else if (kindKey.includes('tree') || kindKey.includes('pine') || kindKey.includes('wood') || kindKey.includes('fern')) {
      _burstColorA.setHex(0x3f6e42);
      _burstColorB.setHex(0x6e4e34);
      _ringColorTmp.setHex(0x84c98a);
      gravity = 6.4;
      speedScale = 0.95;
    } else if (kindKey.includes('cactus') || kindKey.includes('agave') || kindKey.includes('sand')) {
      _burstColorA.setHex(0x5e8c4d);
      _burstColorB.setHex(0xdca86e);
      _ringColorTmp.setHex(0xf0b86e);
      gravity = 6.8;
      speedScale = 1.0;
    } else if (kindKey.includes('rock') || kindKey.includes('boulder') || kindKey.includes('mesa')) {
      _burstColorA.setHex(0xffd28a);
      _burstColorB.setHex(0xa88a72);
      _ringColorTmp.setHex(0xffc978);
      gravity = 9.4;
      speedScale = 1.22;
    } else {
      _burstColorA.setHex(0xffe0a4);
      _burstColorB.setHex(0xcfb08a);
      _ringColorTmp.setHex(0xf5cf8e);
      gravity = 7.4;
      speedScale = 1.05;
    }

    const spawnCount = Math.min(32, Math.round(12 + clampedIntensity * 12));
    for (let s = 0; s < spawnCount; s++) {
      const idx = burstCursor % burstCount;
      burstCursor++;
      const i3 = idx * 3;

      const az = burstRand() * Math.PI * 2;
      const radialSpd = (1.6 + burstRand() * 4.2) * clampedIntensity * speedScale;
      const upSpd = (1.8 + burstRand() * 3.6) * clampedIntensity * speedScale;

      burstPositions[i3] = pos.x + (burstRand() - 0.5) * 0.35;
      burstPositions[i3 + 1] = pos.y + 0.18 + burstRand() * 0.35;
      burstPositions[i3 + 2] = pos.z + (burstRand() - 0.5) * 0.35;

      burstVelocities[i3] = Math.cos(az) * radialSpd;
      burstVelocities[i3 + 1] = upSpd;
      burstVelocities[i3 + 2] = Math.sin(az) * radialSpd;

      _burstColorTmp.copy(_burstColorA).lerp(_burstColorB, burstRand());
      burstColors[i3] = _burstColorTmp.r;
      burstColors[i3 + 1] = _burstColorTmp.g;
      burstColors[i3 + 2] = _burstColorTmp.b;

      burstAges[idx] = 0;
      burstMaxAges[idx] = 0.36 + burstRand() * 0.42 + clampedIntensity * 0.12;
      burstGravities[idx] = gravity;
    }

    activeBurstParticles = burstCount;
    burstPoints.visible = true;
    burstPosAttr.needsUpdate = true;
    burstColAttr.needsUpdate = true;

    // Activate next shockwave ring slot
    const slot = shockPool[shockCursor % ringPoolCount];
    shockCursor++;
    slot.active = true;
    slot.x = pos.x;
    slot.y = pos.y + 0.08;
    slot.z = pos.z;
    slot.age = 0;
    slot.maxAge = 0.34 + clampedIntensity * 0.14;
    slot.maxRadius = 1.45 + clampedIntensity * 1.9;
    slot.r = _ringColorTmp.r;
    slot.g = _ringColorTmp.g;
    slot.b = _ringColorTmp.b;
    activeShockRings = ringPoolCount;
  };

  return {
    group,
    emitCollisionBurst,
    update: (
      dt: number,
      time: number,
      speed: number,
      broncoX: number,
      biomeProgress: number,
      waveRadius: number,
      waveDirection: number,
      waveIntensity: number,
      rearLeftPos: THREE.Vector3,
      rearRightPos: THREE.Vector3,
      broncoGroundY: number,
      nightFactor: number,
      goatMode: GoatModeId,
      driftIntensity: number,
      snowFactor?: number,
      weatherEnabled = true,
    ) => {
      const snow = THREE.MathUtils.clamp(snowFactor ?? 0, 0, 1);

      // 1. Update floating atmospheric motes (morph into warm pulsing fireflies or winter glints at night!)
      moteMat.size = THREE.MathUtils.lerp(0.4, 0.52, nightFactor) * THREE.MathUtils.lerp(1.0, 0.85, snow);
      moteMat.opacity = THREE.MathUtils.lerp(0.72, 0.96, nightFactor) * THREE.MathUtils.lerp(1.0, 0.78, snow);

      const moteAppearanceChanged =
        Number.isNaN(prevMoteNight) ||
        Math.abs(nightFactor - prevMoteNight) > 0.002 ||
        Math.abs(biomeProgress - prevMoteBiome) > 0.001 ||
        Math.abs(snow - prevMoteSnow) > 0.002 ||
        Math.abs(waveRadius - prevMoteWaveRadius) > 0.05 ||
        Math.abs(waveIntensity - prevMoteWaveIntensity) > 0.005;

      // Skip all mote loops & buffer uploads while Photo Frozen unless lighting/biome changed
      if (dt > 0 || moteAppearanceChanged) {
        const moveMotes = dt > 0;
        const hasWave = waveIntensity > 0.005;
        const isNight = nightFactor > 0.01;
        const isMidBiome = biomeProgress > 0.0005 && biomeProgress < 0.9995;
        const transitionActive = hasWave || isMidBiome;
        const transitionEnded = prevMoteTransition && !transitionActive;
        moteColorTick = (moteColorTick + 1) & 1023;
        // Mid-transfer the mote tint only needs refreshing every other frame; the settled
        // biome colors are always flushed on the frame the transfer ends.
        const throttledColors = transitionActive && moveMotes && (moteColorTick & 1) === 1;
        const updateColors =
          (moteAppearanceChanged || isNight || transitionActive || transitionEnded) &&
          !throttledColors;

        for (let i = 0; i < moteCount; i++) {
          const i3 = i * 3;
          let x = motePositions[i3];
          let y = motePositions[i3 + 1];
          let z = motePositions[i3 + 2];

          const phase = moteSeeds[i3];
          const drift = moteSeeds[i3 + 1];

          const localMorph = isMidBiome
            ? getLocalBiomeFactor(x, z, broncoX, biomeProgress, waveRadius, waveDirection)
            : biomeProgress <= 0.0005
              ? 0
              : 1;

          if (moveMotes) {
            // Desert wind blows briskly sideways; forest pollen & night fireflies meander gently; snow drifts softly
            const baseWindX = THREE.MathUtils.lerp(
              THREE.MathUtils.lerp(2.4, 0.45, localMorph),
              0.85,
              snow,
            ) * drift;
            const fireflyWanderX = isNight
              ? Math.cos(time * (0.9 + drift * 0.6) + phase) * 0.65
              : 0;
            const windX = isNight
              ? THREE.MathUtils.lerp(baseWindX, fireflyWanderX, nightFactor * 0.85)
              : baseWindX;
            const bobY =
              Math.sin(time * (1.1 + localMorph + nightFactor * 0.7) + phase) *
                (0.35 + nightFactor * 0.25) +
              localMorph * (1 - snow) * (1 - nightFactor * 0.6) * 0.35 -
              snow * 0.42;
            x += windX * dt;
            y += bobY * dt;
            z += speed * 0.72 * dt;

            // Wrap within 62m volume around Bronco
            if (x > broncoX + 31) x -= 62;
            if (x < broncoX - 31) x += 62;
            if (z > 31) z -= 62;
            if (z < -31) z += 62;
            if (y > 12.5) y = 0.6;
            if (y < 0.4) y = 11.5;

            motePositions[i3] = x;
            motePositions[i3 + 1] = y;
            motePositions[i3 + 2] = z;
          }

          if (updateColors) {
            _tmpColor.copy(_desertMoteColor).lerp(_forestMoteColor, localMorph);
            if (snow > 0.005) {
              _tmpColor.lerp(_snowMoteColor, snow);
            }
            if (isNight) {
              const pulseWave = 0.5 + 0.5 * Math.sin(time * (2.0 + drift * 2.4) + phase * 3.1);
              const fireflyBlink = 0.18 + 1.25 * pulseWave * pulseWave;
              _fireflyTarget.copy(_fireflyWarmColor).lerp(_fireflyForestColor, localMorph);
              if (snow > 0.005) {
                _fireflyTarget.lerp(_winterGlintColor, snow);
              }
              _fireflyTarget.multiplyScalar(fireflyBlink);
              _tmpColor.lerp(_fireflyTarget, nightFactor);
            }
            if (hasWave) {
              const distToWave = Math.abs(Math.hypot(x - broncoX, z) - waveRadius);
              const onWave = Math.exp(-distToWave * distToWave * 0.06) * waveIntensity;
              if (onWave > 0.05) {
                _tmpColor.lerp(
                  snow > 0.5 ? _snowFrontierColor : _frontierMoteColor,
                  Math.min(1, onWave * 0.85),
                );
              }
            }
            moteColors[i3] = _tmpColor.r;
            moteColors[i3 + 1] = _tmpColor.g;
            moteColors[i3 + 2] = _tmpColor.b;
          }
        }
        if (moveMotes) {
          motePosAttr.needsUpdate = true;
        }
        if (updateColors) {
          moteColAttr.needsUpdate = true;
        }
        prevMoteNight = nightFactor;
        prevMoteBiome = biomeProgress;
        prevMoteSnow = snow;
        prevMoteWaveRadius = waveRadius;
        prevMoteWaveIntensity = waveIntensity;
        prevMoteTransition = transitionActive;
      }

      // 2. Update rear tire dust/mud/snow-powder kickup (G.O.A.T. + Drift + Snow + Night reactive)
      const goat = GOAT_MODE_MAP[goatMode];
      const absSpeed = Math.abs(speed);
      const activeDrift = THREE.MathUtils.clamp(driftIntensity, 0, 1);

      dustMat.color.copy(_dustDesertColor).lerp(_dustForestColor, biomeProgress);
      if (snow > 0.005) {
        dustMat.color.lerp(_dustSnowColor, snow);
      }
      if (goat.plumeTintMix > 0.01) {
        _goatTintColor.setHex(goat.plumeTintHex);
        // Preserve crisp white powder snow roostertails even in Mud/Baja modes
        const effectiveGoatMix = goat.plumeTintMix * (1 - snow * 0.75);
        if (effectiveGoatMix > 0.01) {
          dustMat.color.lerp(_goatTintColor, effectiveGoatMix);
        }
      }
      _dustActiveNightTint.copy(_dustNightTint).lerp(_dustSnowNightTint, snow);
      dustMat.color.lerp(_dustActiveNightTint, nightFactor * THREE.MathUtils.lerp(0.72, 0.52, snow));

      const isKicking = absSpeed > 0.25;
      const baseOpacity = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(0.46, 0.34, biomeProgress),
        0.54,
        snow,
      );
      const modeOpacityScale =
        goatMode === 'rock' ? 0.55 : goatMode === 'mud' ? 1.28 : goatMode === 'baja' ? 1.18 : 1.0;
      dustMat.opacity = isKicking
        ? Math.min(0.78, baseOpacity * modeOpacityScale + activeDrift * 0.22)
        : 0.0;
      dustMat.size = 0.95 * goat.plumeSize * (1 + activeDrift * 0.35) * (1 + snow * 0.18);

      // Skip tire plume simulation & GPU buffer upload while Photo Frozen (dt === 0)
      if (dt > 0) {
        if (isKicking) {
          const spawnBoost = goat.plumeRate * (1 + activeDrift * 1.85) * (1 + snow * 0.2);
          spawnTimer += dt * absSpeed * 9.5 * spawnBoost;
          let safety = 0;
          while (spawnTimer >= 1 && safety < 14) {
            spawnTimer -= 1;
            safety++;
            const idx = dustCursor % dustCount;
            dustCursor++;
            const src = idx % 2 === 0 ? rearLeftPos : rearRightPos;
            const i3 = idx * 3;
            dustPositions[i3] = src.x + (Math.random() - 0.5) * (0.28 + activeDrift * 0.22);
            dustPositions[i3 + 1] = src.y + 0.12 + Math.random() * 0.14;
            dustPositions[i3 + 2] = src.z + (speed >= 0 ? 0.25 : -0.25);

            const velScale = goat.plumeVelocity * (1 + activeDrift * 0.65);
            const lateralSpray = (0.85 + activeDrift * 2.4) * (Math.random() - 0.5);
            dustVelocities[i3] = lateralSpray;
            dustVelocities[i3 + 1] = (0.75 + Math.random() * 0.9) * velScale;
            dustVelocities[i3 + 2] =
              (speed >= 0 ? 1 : -1) * (absSpeed * 0.48 + Math.random() * 1.15) * velScale;

            dustAges[idx] = 0;
            dustMaxAges[idx] =
              (0.6 + Math.random() * 0.55) * (goatMode === 'baja' ? 1.2 : goatMode === 'mud' ? 0.88 : 1.0);
          }
          if (spawnTimer > 2) spawnTimer = 0;

          const baseGravity = goatMode === 'mud' ? 2.4 : 0.6;
          const gravity = THREE.MathUtils.lerp(baseGravity, 0.44, snow);
          for (let i = 0; i < dustCount; i++) {
            dustAges[i] += dt;
            const i3 = i * 3;
            if (dustAges[i] >= dustMaxAges[i]) {
              dustPositions[i3 + 1] = -25;
            } else {
              dustPositions[i3] += dustVelocities[i3] * dt;
              dustPositions[i3 + 1] += dustVelocities[i3 + 1] * dt;
              dustPositions[i3 + 2] += dustVelocities[i3 + 2] * dt;
              dustVelocities[i3 + 1] = dustVelocities[i3 + 1] * 0.96 - gravity * dt;
            }
          }
          dustPoints.visible = true;
          dustPosAttr.needsUpdate = true;
          dustDirty = true;
        } else if (dustDirty) {
          // Tuck active plumes underground once when parked, then stop uploading every frame
          for (let i = 0; i < dustCount; i++) {
            dustPositions[i * 3 + 1] = -25;
          }
          dustPoints.visible = false;
          dustPosAttr.needsUpdate = true;
          dustDirty = false;
        }
      }

      // 3. Update expanding radial biome frontier veil
      const showRing = waveIntensity > 0.015 && waveRadius > 1.2 && waveRadius < 76;
      frontierRing.visible = showRing;
      if (showRing) {
        frontierRing.position.set(broncoX, broncoGroundY - 0.6, 0);
        frontierRing.scale.set(waveRadius, 1, waveRadius);
        ringUniforms.uTime.value = time;
        ringUniforms.uIntensity.value = waveIntensity;
        ringUniforms.uBiome.value = biomeProgress;
        ringUniforms.uSnow.value = snow;
      }

      // 4. Update Alpine Snowfall Particle Mode (active only when snow > 0.01 && weatherEnabled)
      const showSnowfall = snow > 0.01 && weatherEnabled;
      snowPoints.visible = showSnowfall;
      if (showSnowfall) {
        snowMat.color.copy(_snowDayColor).lerp(_snowNightColor, nightFactor * 0.72);
        snowMat.opacity = Math.min(0.88, snow * (0.76 + 0.12 * Math.sin(time * 0.6)));

        if (dt > 0) {
          const windGust = 1.2 + 0.65 * Math.sin(time * 0.55) + 0.3 * Math.cos(time * 1.3);
          for (let i = 0; i < snowCount; i++) {
            const i3 = i * 3;
            let x = snowPositions[i3];
            let y = snowPositions[i3 + 1];
            let z = snowPositions[i3 + 2];

            const fallSpd = snowSeeds[i3];
            const phase = snowSeeds[i3 + 1];
            const amp = snowSeeds[i3 + 2];

            x += (windGust + Math.sin(time * 1.35 + phase) * 1.15 * amp) * dt;
            y -= (2.0 + fallSpd * 1.85) * dt;
            z += (speed * 0.8 + Math.cos(time * 1.05 + phase) * 0.45) * dt;

            if (x > broncoX + 28) x -= 56;
            if (x < broncoX - 28) x += 56;
            if (z > 28) z -= 56;
            if (z < -28) z += 56;
            if (y < 0.15) y = 16.0;

            snowPositions[i3] = x;
            snowPositions[i3 + 1] = y;
            snowPositions[i3 + 2] = z;
          }
          snowPosAttr.needsUpdate = true;
        }
      }

      // 5. Update Zero-Alloc Collision Burst Debris & Shockwave Rings (dormant fast-path when idle)
      if (dt > 0 && activeBurstParticles > 0) {
        let aliveCount = 0;
        for (let i = 0; i < burstCount; i++) {
          if (burstAges[i] >= burstMaxAges[i]) continue;
          burstAges[i] += dt;
          const i3 = i * 3;
          if (burstAges[i] >= burstMaxAges[i]) {
            burstPositions[i3 + 1] = -30;
          } else {
            burstPositions[i3] += burstVelocities[i3] * dt;
            burstPositions[i3 + 1] += burstVelocities[i3 + 1] * dt;
            burstPositions[i3 + 2] += burstVelocities[i3 + 2] * dt;
            const drag = Math.max(0.5, 1 - 1.6 * dt);
            burstVelocities[i3] *= drag;
            burstVelocities[i3 + 2] *= drag;
            burstVelocities[i3 + 1] -= burstGravities[i] * dt;
            aliveCount++;
          }
        }
        activeBurstParticles = aliveCount;
        burstPoints.visible = aliveCount > 0;
        burstPosAttr.needsUpdate = true;
      }

      if (dt > 0 && activeShockRings > 0) {
        let writeIdx = 0;
        for (let i = 0; i < ringPoolCount; i++) {
          const slot = shockPool[i];
          if (!slot.active) continue;
          slot.age += dt;
          if (slot.age >= slot.maxAge) {
            slot.active = false;
            continue;
          }
          const progress = THREE.MathUtils.clamp(slot.age / slot.maxAge, 0, 1);
          // Fast initial snap expansion with smooth ease-out deceleration
          const easeOut = 1 - (1 - progress) * (1 - progress);
          const radius = 0.25 + easeOut * slot.maxRadius;

          _shockPos.set(slot.x, slot.y, slot.z);
          _shockQuat.identity();
          _shockScale.set(radius, 1, radius);
          _shockMat4.compose(_shockPos, _shockQuat, _shockScale);

          shockInstancedMesh.setMatrixAt(writeIdx, _shockMat4);
          shockProgressArr[writeIdx] = progress;
          const c3 = writeIdx * 3;
          shockColorArr[c3] = slot.r;
          shockColorArr[c3 + 1] = slot.g;
          shockColorArr[c3 + 2] = slot.b;
          writeIdx++;
        }
        activeShockRings = writeIdx;
        shockInstancedMesh.count = writeIdx;
        shockInstancedMesh.visible = writeIdx > 0;
        if (writeIdx > 0) {
          shockInstancedMesh.instanceMatrix.needsUpdate = true;
          shockProgressAttr.needsUpdate = true;
          shockColorAttr.needsUpdate = true;
        }
      }
    },
    dispose: () => {
      moteGeo.dispose();
      moteMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      snowGeo.dispose();
      snowMat.dispose();
      burstGeo.dispose();
      burstMat.dispose();
      shockInstancedMesh.dispose();
      shockGeo.dispose();
      shockMat.dispose();
    },
  };
}
