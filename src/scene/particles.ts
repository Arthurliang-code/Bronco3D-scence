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
  ) => void;
  dispose: () => void;
}

const _desertMoteColor = new THREE.Color(0xf2c58a);
const _forestMoteColor = new THREE.Color(0xb6f0a8);
const _frontierMoteColor = new THREE.Color(0xfff1b8);
const _fireflyWarmColor = new THREE.Color(0xffe066);
const _fireflyForestColor = new THREE.Color(0xd2ff6e);
const _fireflyTarget = new THREE.Color();
const _tmpColor = new THREE.Color();

const _dustDesertColor = new THREE.Color(0xd29c68);
const _dustForestColor = new THREE.Color(0x7d8f7e);
const _dustNightTint = new THREE.Color(0x2d3748);
const _goatTintColor = new THREE.Color();

export function createSceneParticles(textures: ProceduralTexturePack): SceneParticlesSystem {
  const group = new THREE.Group();
  group.name = 'SceneParticlesSystem';

  // --- 1. Atmospheric Floating Motes (Desert Sand Dust <-> Forest Pollen & Fireflies) ---
  const moteCount = 260;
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
  const moteColAttr = new THREE.BufferAttribute(moteColors, 3);
  moteGeo.setAttribute('position', motePosAttr);
  moteGeo.setAttribute('color', moteColAttr);

  const moteMat = new THREE.PointsMaterial({
    size: 0.36,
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
  const ringGeo = new THREE.CylinderGeometry(1, 1, 5.2, 64, 1, true);
  ringGeo.translate(0, 2.3, 0);

  const ringUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
    uBiome: { value: 0 },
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
      varying vec2 vUv;
      varying vec3 vPos;

      void main() {
        // Soft vertical fade at base and top so the atmospheric veil melts into air
        float vFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
        float wisp = 0.65 + 0.35 * sin(vUv.x * 37.699 + uTime * 2.4) * cos(vUv.y * 9.0 - uTime * 3.1);
        float streak = 0.6 + 0.4 * sin(vUv.x * 75.398 - uTime * 3.8);

        vec3 desertGold = vec3(1.0, 0.78, 0.44);
        vec3 forestSage = vec3(0.50, 0.94, 0.72);
        vec3 col = mix(desertGold, forestSage, clamp(uBiome * 0.75 + vUv.y * 0.35, 0.0, 1.0));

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

  let dustCursor = 0;
  let spawnTimer = 0;
  let dustDirty = false;
  let prevMoteNight = Number.NaN;
  let prevMoteBiome = Number.NaN;
  let prevMoteWaveRadius = Number.NaN;
  let prevMoteWaveIntensity = Number.NaN;

  return {
    group,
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
    ) => {
      // 1. Update floating atmospheric motes (morph into warm pulsing fireflies at night!)
      moteMat.size = THREE.MathUtils.lerp(0.36, 0.52, nightFactor);
      moteMat.opacity = THREE.MathUtils.lerp(0.72, 0.96, nightFactor);

      const moteAppearanceChanged =
        Number.isNaN(prevMoteNight) ||
        Math.abs(nightFactor - prevMoteNight) > 0.002 ||
        Math.abs(biomeProgress - prevMoteBiome) > 0.001 ||
        Math.abs(waveRadius - prevMoteWaveRadius) > 0.05 ||
        Math.abs(waveIntensity - prevMoteWaveIntensity) > 0.005;

      // Skip all mote loops & buffer uploads while Photo Frozen unless lighting/biome changed
      if (dt > 0 || moteAppearanceChanged) {
        const moveMotes = dt > 0;
        const hasWave = waveIntensity > 0.005;
        const isNight = nightFactor > 0.01;
        const isMidBiome = biomeProgress > 0.0005 && biomeProgress < 0.9995;
        const updateColors = moteAppearanceChanged || isNight || hasWave || isMidBiome;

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
            // Desert wind blows briskly sideways; forest pollen & night fireflies meander gently
            const baseWindX = THREE.MathUtils.lerp(2.4, 0.45, localMorph) * drift;
            const fireflyWanderX = isNight
              ? Math.cos(time * (0.9 + drift * 0.6) + phase) * 0.65
              : 0;
            const windX = isNight
              ? THREE.MathUtils.lerp(baseWindX, fireflyWanderX, nightFactor * 0.85)
              : baseWindX;
            const bobY =
              Math.sin(time * (1.1 + localMorph + nightFactor * 0.7) + phase) *
                (0.35 + nightFactor * 0.25) +
              localMorph * (1 - nightFactor * 0.6) * 0.35;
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
            if (isNight) {
              const pulseWave = 0.5 + 0.5 * Math.sin(time * (2.0 + drift * 2.4) + phase * 3.1);
              const fireflyBlink = 0.18 + 1.25 * pulseWave * pulseWave;
              _fireflyTarget.copy(_fireflyWarmColor).lerp(_fireflyForestColor, localMorph);
              _fireflyTarget.multiplyScalar(fireflyBlink);
              _tmpColor.lerp(_fireflyTarget, nightFactor);
            }
            if (hasWave) {
              const distToWave = Math.abs(Math.hypot(x - broncoX, z) - waveRadius);
              const onWave = Math.exp(-distToWave * distToWave * 0.06) * waveIntensity;
              if (onWave > 0.05) {
                _tmpColor.lerp(_frontierMoteColor, Math.min(1, onWave * 0.85));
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
        prevMoteWaveRadius = waveRadius;
        prevMoteWaveIntensity = waveIntensity;
      }

      // 2. Update rear tire dust/mud/roostertail kickup (G.O.A.T. + Drift + Night reactive)
      const goat = GOAT_MODE_MAP[goatMode];
      const absSpeed = Math.abs(speed);
      const activeDrift = THREE.MathUtils.clamp(driftIntensity, 0, 1);

      dustMat.color.copy(_dustDesertColor).lerp(_dustForestColor, biomeProgress);
      if (goat.plumeTintMix > 0.01) {
        _goatTintColor.setHex(goat.plumeTintHex);
        dustMat.color.lerp(_goatTintColor, goat.plumeTintMix);
      }
      dustMat.color.lerp(_dustNightTint, nightFactor * 0.72);

      const isKicking = absSpeed > 0.25;
      const baseOpacity = THREE.MathUtils.lerp(0.46, 0.34, biomeProgress);
      const modeOpacityScale =
        goatMode === 'rock' ? 0.55 : goatMode === 'mud' ? 1.28 : goatMode === 'baja' ? 1.18 : 1.0;
      dustMat.opacity = isKicking
        ? Math.min(0.74, baseOpacity * modeOpacityScale + activeDrift * 0.22)
        : 0.0;
      dustMat.size = 0.95 * goat.plumeSize * (1 + activeDrift * 0.35);

      // Skip tire plume simulation & GPU buffer upload while Photo Frozen (dt === 0)
      if (dt > 0) {
        if (isKicking) {
          const spawnBoost = goat.plumeRate * (1 + activeDrift * 1.85);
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

          const gravity = goatMode === 'mud' ? 2.4 : 0.6;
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
      }
    },
    dispose: () => {
      moteGeo.dispose();
      moteMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    },
  };
}
